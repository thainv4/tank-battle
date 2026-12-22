import { createHmac } from "node:crypto";
import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  ForbiddenException,
  Inject,
  Injectable,
  Post,
  UnauthorizedException,
  UnprocessableEntityException,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { RULES_VERSION } from "@tank/core";
import {
  DAILY,
  dailyConfig,
  judgeRun,
  vietnamDay,
  type DailyBoard,
  type DailyChallenge,
  type DailyRow,
  type DailyRun,
  type DailyScore,
  type DailyVerdict,
} from "@tank/protocol";
import { ArrayMaxSize, IsArray, IsInt, IsString, Matches, Max, Min } from "class-validator";
import { Database } from "./database.ts";
import { SignedInGuard, UserId, valid } from "./http.ts";

export const DAILY_SECRET = Symbol("DAILY_SECRET");
export const CLOCK = Symbol("CLOCK");

const BOARD_SIZE = 50;
/** Runs begun before midnight still count for this long after it, in ms. */
const GRACE = 15 * 60_000;
/** Replaying costs time, so each address may only ask for so many per minute. */
const RUNS_PER_MINUTE = 10;

class RunDto implements DailyRun {
  @Matches(/^\d{4}-\d\d-\d\d$/)
  day!: string;

  @IsInt()
  rules!: number;

  @IsInt()
  @Min(1)
  @Max(DAILY.maxTicks)
  ticks!: number;

  @IsArray()
  @ArrayMaxSize(DAILY.maxInputs)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(DAILY.maxTicks * 8 + 7, { each: true })
  inputs!: number[];

  @IsString()
  @Matches(/^[0-9a-f]{8}$/)
  hash!: string;
}

@Injectable()
export class Daily {
  private readonly db: Database;
  private readonly secret: string;
  private readonly now: () => Date;

  constructor(
    @Inject(Database) db: Database,
    @Inject(DAILY_SECRET) secret: string,
    @Inject(CLOCK) now: () => Date,
  ) {
    this.db = db;
    this.secret = secret;
    this.now = now;
  }

  today(): DailyChallenge {
    return this.challenge(vietnamDay(this.now()));
  }

  async submit(userId: string, run: DailyRun): Promise<DailyVerdict> {
    const { day } = run;
    const now = this.now();
    const open = [now, new Date(now.getTime() - GRACE)].map(vietnamDay);
    if (!open.includes(day)) throw new UnprocessableEntityException("This day is over");
    if (run.rules !== RULES_VERSION) throw new ConflictException("Played by other rules");
    if (!(await this.db.user.count({ where: { id: userId } })))
      throw new UnauthorizedException("This account no longer exists");
    // Counted before the work is done, and also when the run turns out to be no good.
    const key = { day_userId: { day, userId } };
    const { attempts } = await this.db.dailyResult.upsert({
      where: key,
      create: { day, userId, attempts: 1 },
      update: { attempts: { increment: 1 } },
    });
    if (attempts > DAILY.attempts) throw new ForbiddenException("No attempts left today");
    const score = judgeRun(this.challenge(day), run);
    if (!score) throw new UnprocessableEntityException("This run cannot be replayed");
    const { points, ticks } = score;
    await this.db.dailyResult.updateMany({
      where: {
        ...{ day, userId },
        OR: [{ ticks: null }, { points: { lt: points } }, { points, ticks: { gt: ticks } }],
      },
      data: score,
    });
    const row = await this.db.dailyResult.findUniqueOrThrow({ where: key });
    const best = toScore(row);
    return {
      ...{ score, best, attemptsLeft: DAILY.attempts - attempts },
      rank: 1 + (await this.db.dailyResult.count({ where: { day, ...better(best) } })),
    };
  }

  async board(): Promise<DailyBoard> {
    const { day } = this.today();
    const found = await this.db.dailyResult.findMany({
      where: { day, ticks: { not: null } },
      orderBy: [{ points: "desc" }, { ticks: "asc" }, { userId: "asc" }],
      take: BOARD_SIZE,
      include: { user: { select: { name: true } } },
    });
    const same = (a: DailyScore, b: DailyScore) => a.points === b.points && a.ticks === b.ticks;
    const rows = found.map((r) => ({ id: r.userId, name: r.user.name, ...toScore(r) }));
    return {
      day,
      rows: rows.map((r): DailyRow => ({ ...r, rank: 1 + rows.findIndex((o) => same(o, r)) })),
    };
  }

  /** The seed depends on a secret, so that nobody can practise for tomorrow. */
  private challenge(day: string): DailyChallenge {
    const digest = createHmac("sha256", this.secret).update(`daily ${day}`).digest();
    return { day, seed: digest.readInt32LE(0), config: dailyConfig(day), rules: RULES_VERSION };
  }
}

function toScore(r: { points: number; wins: number; kills: number; ticks: number | null }) {
  return { points: r.points, wins: r.wins, kills: r.kills, ticks: r.ticks ?? 0 };
}

function better({ points, ticks }: DailyScore) {
  return {
    ticks: { not: null },
    OR: [{ points: { gt: points } }, { points, ticks: { lt: ticks } }],
  };
}

@Controller("daily")
export class DailyController {
  private readonly daily: Daily;

  constructor(@Inject(Daily) daily: Daily) {
    this.daily = daily;
  }

  @Get()
  today(): DailyChallenge {
    return this.daily.today();
  }

  @Get("leaderboard")
  board(): Promise<DailyBoard> {
    return this.daily.board();
  }

  @Post("runs")
  @Throttle({ default: { ttl: 60_000, limit: RUNS_PER_MINUTE } })
  @UseGuards(SignedInGuard)
  @HttpCode(200)
  submit(@UserId() id: string, @Body(valid(RunDto)) run: RunDto): Promise<DailyVerdict> {
    return this.daily.submit(id, run);
  }
}
