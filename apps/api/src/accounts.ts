import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Patch,
  Post,
  Put,
  Req,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import {
  LOOKS,
  mayWear,
  NAME_MAX,
  parseLook,
  parseName,
  type Account,
  type Look,
  type LookSlot,
  type NewSession,
  type SignedIn,
} from "@tank/protocol";
import { Transform } from "class-transformer";
import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";
import type { Request } from "express";
import { Database } from "./database.ts";
import { START_RATING } from "./elo.ts";
import type { VerifyGoogle } from "./google.ts";
import { bearer, OpensAccount, SignedInGuard, UserId, valid } from "./http.ts";
import { Matches } from "./matches.ts";
import { randomName } from "./names.ts";
import { AccessTokens, hashToken, newRefreshToken } from "./tokens.ts";

export const VERIFY_GOOGLE = Symbol("VERIFY_GOOGLE");
/** A device that has not been used for this long has to sign in again. */
const SESSION_DAYS = 180;

const cleanName = Transform(({ value }: { value: unknown }) => parseName(value) ?? "");

class GuestDto {
  @IsOptional()
  @cleanName
  @IsString()
  @MaxLength(NAME_MAX * 4)
  name?: string;
}
class RenameDto {
  @cleanName
  @IsString()
  @IsNotEmpty()
  name!: string;
}
class LookDto implements Look {
  @IsIn(Object.keys(LOOKS.model))
  model!: Look["model"];

  @IsIn(Object.keys(LOOKS.pattern))
  pattern!: Look["pattern"];

  @IsIn(Object.keys(LOOKS.track))
  track!: Look["track"];

  @IsIn(Object.keys(LOOKS.boom))
  boom!: Look["boom"];
}
class RefreshDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  refresh!: string;
}
class GoogleDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  credential!: string;
}

type UserRow = { id: string; name: string; googleSub: string | null } & Record<LookSlot, string> & {
    rating: { value: number } | null;
  };
const WITH_RATING = { rating: { select: { value: true } } } as const;

@Injectable()
export class Accounts {
  private readonly db: Database;
  private readonly tokens: AccessTokens;
  private readonly verifyGoogle: VerifyGoogle;
  private readonly matches: Matches;

  constructor(
    @Inject(Database) db: Database,
    @Inject(AccessTokens) tokens: AccessTokens,
    @Inject(VERIFY_GOOGLE) verifyGoogle: VerifyGoogle,
    @Inject(Matches) matches: Matches,
  ) {
    this.db = db;
    this.tokens = tokens;
    this.verifyGoogle = verifyGoogle;
    this.matches = matches;
  }

  async guest(name: string | undefined): Promise<NewSession> {
    return this.newSession(await this.create({ name: name || randomName() }));
  }

  /** Sign in with Google. `current`: the guest on this device, who keeps rating and history. */
  async google(credential: string, current: string | null): Promise<NewSession> {
    const person = await this.verifyGoogle(credential);
    if (!person) throw new UnauthorizedException("Google did not confirm this sign-in");
    const known = await this.db.user.findUnique({
      where: { googleSub: person.sub },
      include: WITH_RATING,
    });
    if (known) return this.newSession(known);
    if (current !== null) {
      const { count } = await this.db.user.updateMany({
        where: { id: current, googleSub: null },
        data: { googleSub: person.sub },
      });
      if (count) return this.newSession(await this.find(current));
    }
    const name = parseName(person.name) ?? randomName();
    return this.newSession(await this.create({ name, googleSub: person.sub }));
  }

  /** A new access token for a device; keeps the device signed in for longer. */
  async refresh(refresh: string): Promise<SignedIn> {
    const tokenHash = hashToken(refresh);
    const { count } = await this.db.session.updateMany({
      where: { tokenHash, expiresAt: { gt: new Date() } },
      data: { expiresAt: sessionEnd() },
    });
    const session = count
      ? await this.db.session.findUnique({
          where: { tokenHash },
          include: { user: { include: WITH_RATING } },
        })
      : null;
    if (!session) throw new UnauthorizedException("This session has ended");
    return this.signedIn(session.user);
  }

  async signOut(refresh: string): Promise<void> {
    await this.db.session.deleteMany({ where: { tokenHash: hashToken(refresh) } });
  }

  async rename(id: string, name: string): Promise<SignedIn> {
    await this.db.user.updateMany({ where: { id }, data: { name } });
    return this.signedIn(await this.find(id));
  }

  /** Put on a look; every item in it must have been earned. */
  async dress(id: string, { model, pattern, track, boom }: Look): Promise<SignedIn> {
    const look = { model, pattern, track, boom };
    if (!mayWear(look, await this.matches.totals(id)))
      throw new ForbiddenException("Not earned yet");
    await this.db.user.updateMany({ where: { id }, data: look });
    return this.signedIn(await this.find(id));
  }

  async me(id: string): Promise<Account> {
    return toAccount(await this.find(id));
  }

  private create(data: { name: string; googleSub?: string }): Promise<UserRow> {
    return this.db.user.create({ data: { ...data, rating: { create: {} } }, include: WITH_RATING });
  }

  private async find(id: string): Promise<UserRow> {
    const user = await this.db.user.findUnique({ where: { id }, include: WITH_RATING });
    if (!user) throw new UnauthorizedException("This account no longer exists");
    return user;
  }

  private async newSession(user: UserRow): Promise<NewSession> {
    const refresh = newRefreshToken();
    await this.db.session.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } });
    await this.db.session.create({
      data: { tokenHash: hashToken(refresh), userId: user.id, expiresAt: sessionEnd() },
    });
    return { ...(await this.signedIn(user)), refresh };
  }

  private async signedIn(user: UserRow): Promise<SignedIn> {
    const account = toAccount(user);
    const { id: sub, name, rating, look } = account;
    return { access: await this.tokens.sign({ sub, name, rating, look }), account };
  }
}

function toAccount(user: UserRow): Account {
  const { id, name, googleSub, rating } = user;
  return {
    ...{ id, name, linked: googleSub !== null, rating: rating?.value ?? START_RATING },
    look: parseLook(user),
  };
}

function sessionEnd(): Date {
  return new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
}

@Controller()
export class AccountsController {
  private readonly accounts: Accounts;
  private readonly tokens: AccessTokens;

  constructor(@Inject(Accounts) accounts: Accounts, @Inject(AccessTokens) tokens: AccessTokens) {
    this.accounts = accounts;
    this.tokens = tokens;
  }

  @Post("auth/guest")
  @OpensAccount()
  guest(@Body(valid(GuestDto)) { name }: GuestDto): Promise<NewSession> {
    return this.accounts.guest(name);
  }

  @Post("auth/google")
  @OpensAccount()
  async google(
    @Body(valid(GoogleDto)) { credential }: GoogleDto,
    @Req() request: Request,
  ): Promise<NewSession> {
    return this.accounts.google(credential, await this.tokens.verify(bearer(request)));
  }

  @Post("auth/refresh")
  @HttpCode(200)
  refresh(@Body(valid(RefreshDto)) { refresh }: RefreshDto): Promise<SignedIn> {
    return this.accounts.refresh(refresh);
  }

  @Delete("auth/session")
  @HttpCode(204)
  signOut(@Body(valid(RefreshDto)) { refresh }: RefreshDto): Promise<void> {
    return this.accounts.signOut(refresh);
  }

  @Get("me")
  @UseGuards(SignedInGuard)
  me(@UserId() id: string): Promise<Account> {
    return this.accounts.me(id);
  }

  @Put("me/look")
  @UseGuards(SignedInGuard)
  dress(@UserId() id: string, @Body(valid(LookDto)) look: LookDto): Promise<SignedIn> {
    return this.accounts.dress(id, look);
  }

  @Patch("me")
  @UseGuards(SignedInGuard)
  rename(@UserId() id: string, @Body(valid(RenameDto)) { name }: RenameDto): Promise<SignedIn> {
    return this.accounts.rename(id, name);
  }
}
