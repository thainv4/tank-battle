import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import type { ControlMode, MapStyle } from "@tank/core";
import {
  ROOM_CHOICES,
  type HistoryPage,
  type LeaderboardRow,
  type MatchResult,
  type PlayerResult,
  type PlayerTotals,
  type Profile,
} from "@tank/protocol";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsHexColor,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { Database } from "./database.ts";
import { rate, START_RATING } from "./elo.ts";
import { ServiceGuard, valid } from "./http.ts";

const LEADERBOARD_SIZE = 50;
const PAGE_SIZE = 20;
const MAX_COUNT = 1_000_000;

class PlayerDto implements PlayerResult {
  @ValidateIf((p: PlayerDto) => p.userId !== null)
  @IsUUID()
  userId!: string | null;

  @ValidateIf((p: PlayerDto) => p.botId !== null)
  @IsString()
  @MaxLength(32)
  botId!: string | null;

  @IsString()
  @MaxLength(64)
  name!: string;

  @IsHexColor()
  color!: string;

  @IsInt()
  @Min(0)
  @Max(MAX_COUNT)
  wins!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_COUNT)
  kills!: number;

  @IsInt()
  @Min(1)
  @Max(100)
  place!: number;

  @IsBoolean()
  left!: boolean;
}

class MatchDto implements MatchResult {
  @IsUUID()
  id!: string;

  @IsISO8601()
  startedAt!: string;

  @IsISO8601()
  endedAt!: string;

  @IsIn(ROOM_CHOICES.control)
  control!: ControlMode;

  @IsIn(ROOM_CHOICES.map)
  map!: MapStyle;

  @IsInt()
  @Min(0)
  @Max(100)
  target!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_COUNT)
  rounds!: number;

  @IsBoolean()
  rated!: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(24)
  @ValidateNested({ each: true })
  @Type(() => PlayerDto)
  players!: PlayerDto[];
}

class HistoryQuery {
  @IsOptional()
  @IsNumberString({ no_symbols: true })
  @MaxLength(18)
  before?: string;
}

@Injectable()
export class Matches {
  private readonly db: Database;

  constructor(@Inject(Database) db: Database) {
    this.db = db;
  }

  /** Store a finished match and adjust the ratings; a match that is already known is ignored. */
  async store(result: MatchResult): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const { id, control, map, target, rounds } = result;
      const accounts = result.players.flatMap((p) => p.userId ?? []);
      const ids = [...new Set(accounts)].sort();
      // Locked in one order, so that two matches with the same people cannot block each other.
      const rows = await tx.$queryRaw<{ userId: string; value: number }[]>`
        SELECT "userId"::text AS "userId", "value" FROM "Rating"
        WHERE "userId" = ANY(${ids}::uuid[]) ORDER BY "userId" FOR UPDATE`;
      const before = new Map(rows.map((r) => [r.userId, r.value]));

      const rivals = result.players.filter((p) => p.userId !== null && before.has(p.userId));
      const rated = result.rated && rivals.length > 1;
      const { count } = await tx.match.createMany({
        data: [
          {
            ...{ id, control, map, target, rounds, rated },
            startedAt: new Date(result.startedAt),
            endedAt: new Date(result.endedAt),
          },
        ],
        skipDuplicates: true,
      });
      if (!count) return;

      const after = new Map<string, number>();
      if (rated) {
        const contenders = rivals.map((p) => ({
          rating: before.get(p.userId ?? "") ?? START_RATING,
          place: p.place,
        }));
        const best = Math.min(...result.players.map((p) => p.place));
        for (const [i, value] of rate(contenders).entries()) {
          const player = rivals[i];
          if (!player?.userId) continue;
          after.set(player.userId, value);
          await tx.rating.update({
            where: { userId: player.userId },
            data: {
              value,
              games: { increment: 1 },
              wins: { increment: player.place === best ? 1 : 0 },
            },
          });
        }
      }
      await tx.matchPlayer.createMany({
        data: result.players.map((p) => {
          // Somebody whose account has been deleted meanwhile stays in the list by name.
          const userId = p.userId !== null && before.has(p.userId) ? p.userId : null;
          const change = after.get(userId ?? "");
          return {
            ...{ matchId: id, userId, botId: p.botId, name: p.name, color: p.color },
            ...{ wins: p.wins, kills: p.kills, place: p.place, left: p.left },
            ratingBefore: change === undefined ? null : (before.get(userId ?? "") ?? null),
            ratingAfter: change ?? null,
          };
        }),
      });
    });
  }

  async leaderboard(): Promise<LeaderboardRow[]> {
    const rows = await this.db.rating.findMany({
      where: { games: { gt: 0 } },
      orderBy: [{ value: "desc" }, { wins: "desc" }, { userId: "asc" }],
      take: LEADERBOARD_SIZE,
      include: { user: { select: { name: true } } },
    });
    // Equal ratings share a place, as in `profile`.
    return rows.map(({ userId: id, value: rating, games, wins, user }) => ({
      ...{ id, name: user.name, rating, games, wins },
      rank: 1 + rows.findIndex((r) => r.value === rating),
    }));
  }

  async profile(id: string): Promise<Profile> {
    const user = await this.db.user.findUnique({ where: { id }, include: { rating: true } });
    if (!user) throw new NotFoundException("No such player");
    const {
      value: rating,
      games,
      wins,
    } = user.rating ?? { value: START_RATING, games: 0, wins: 0 };
    const better = await this.db.rating.count({
      where: { value: { gt: rating }, games: { gt: 0 } },
    });
    return { id, name: user.name, rating, games, wins, rank: games ? better + 1 : null };
  }

  /** Counted from the stored matches, so that old ones count and none counts twice. */
  async totals(userId: string): Promise<PlayerTotals> {
    const [row] = await this.db.$queryRaw<[PlayerTotals]>`
      SELECT count(*)::int AS "matches",
             (count(*) FILTER (WHERE p."place" = 1))::int AS "wins",
             coalesce(sum(p."kills"), 0)::int AS "kills",
             (count(DISTINCT (m."endedAt" AT TIME ZONE 'UTC' + interval '7 hours')::date))::int
               AS "days"
      FROM "MatchPlayer" p JOIN "Match" m ON m."id" = p."matchId"
      WHERE p."userId" = ${userId}::uuid AND NOT p."left" AND m."rounds" > 0`;
    return row;
  }

  /** Matches of a player, latest first. `before` comes from the previous page. */
  async history(userId: string, before?: string): Promise<HistoryPage> {
    const rows = await this.db.matchPlayer.findMany({
      where: { userId, ...(before === undefined ? {} : { id: { lt: BigInt(before) } }) },
      orderBy: { id: "desc" },
      take: PAGE_SIZE + 1,
      include: { match: { include: { players: { orderBy: [{ place: "asc" }, { id: "asc" }] } } } },
    });
    const page = rows.slice(0, PAGE_SIZE);
    return {
      matches: page.map(({ match: m, ratingBefore, ratingAfter }) => ({
        id: m.id,
        endedAt: m.endedAt.toISOString(),
        seconds: Math.round((m.endedAt.getTime() - m.startedAt.getTime()) / 1000),
        // Checked when the match was stored.
        control: m.control as ControlMode,
        map: m.map as MapStyle,
        target: m.target,
        rated: m.rated,
        ratingChange:
          ratingBefore === null || ratingAfter === null ? null : ratingAfter - ratingBefore,
        players: m.players.map((p) => ({
          ...{ userId: p.userId, bot: p.botId !== null, name: p.name, color: p.color },
          ...{ wins: p.wins, kills: p.kills, place: p.place, left: p.left },
        })),
      })),
      next: rows.length > PAGE_SIZE ? String(page.at(-1)?.id ?? "") : null,
    };
  }
}

@Controller()
export class MatchesController {
  private readonly matches: Matches;

  constructor(@Inject(Matches) matches: Matches) {
    this.matches = matches;
  }

  @Post("internal/matches")
  @SkipThrottle({ default: true })
  @UseGuards(ServiceGuard)
  @HttpCode(204)
  store(@Body(valid(MatchDto)) result: MatchDto): Promise<void> {
    return this.matches.store(result);
  }

  @Get("leaderboard")
  leaderboard(): Promise<LeaderboardRow[]> {
    return this.matches.leaderboard();
  }

  @Get("players/:id")
  profile(@Param("id", ParseUUIDPipe) id: string): Promise<Profile> {
    return this.matches.profile(id);
  }

  @Get("players/:id/totals")
  totals(@Param("id", ParseUUIDPipe) id: string): Promise<PlayerTotals> {
    return this.matches.totals(id);
  }

  @Get("players/:id/matches")
  history(
    @Param("id", ParseUUIDPipe) id: string,
    @Query(valid(HistoryQuery)) { before }: HistoryQuery,
  ): Promise<HistoryPage> {
    return this.matches.history(id, before);
  }
}
