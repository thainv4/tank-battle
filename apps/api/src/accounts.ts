import {
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  Injectable,
  NotFoundException,
  Patch,
  Post,
  Put,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import {
  LOOKS,
  mayWear,
  NAME_MAX,
  parseLook,
  parseName,
  parseUsername,
  PASSWORD_MAX,
  PASSWORD_MIN,
  type Account,
  type Look,
  type LookSlot,
  type NewSession,
  type SignedIn,
} from "@tank/protocol";
import { Transform } from "class-transformer";
import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import { Database } from "./database.ts";
import { START_RATING } from "./elo.ts";
import { Prisma } from "./generated/client.ts";
import type { VerifyGoogle } from "./google.ts";
import { OpensAccount, SignedInGuard, UserId, valid } from "./http.ts";
import { Matches } from "./matches.ts";
import { randomName } from "./names.ts";
import { checkPassword, hashPassword } from "./passwords.ts";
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
class PasswordDto {
  @IsString()
  @MinLength(PASSWORD_MIN)
  @MaxLength(PASSWORD_MAX)
  password!: string;
}
class ChangePasswordDto extends PasswordDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX)
  current!: string;
}
class CredentialsDto extends PasswordDto {
  @Transform(({ value }: { value: unknown }) => parseUsername(value) ?? "")
  @IsString()
  @IsNotEmpty()
  username!: string;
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
class ResetPasswordDto extends PasswordDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  credential!: string;
}

type UserRow = {
  id: string;
  name: string;
  username: string | null;
  passwordHash: string | null;
  googleSub: string | null;
  rating: { value: number } | null;
} & Record<LookSlot, string>;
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
    const user = await this.db.user.create({
      data: { name: name || randomName(), rating: { create: {} } },
      include: WITH_RATING,
    });
    return this.newSession(user);
  }

  /** Give an account its username and password; it keeps name, rating and history. */
  async register(id: string, { username, password }: CredentialsDto): Promise<SignedIn> {
    const passwordHash = await hashPassword(password);
    const { count } = await this.db.user
      .updateMany({ where: { id, username: null }, data: { username, passwordHash } })
      .catch(taken("This username is taken"));
    const user = await this.find(id);
    if (!count) throw new ForbiddenException("This account already has a username");
    return this.signedIn(user);
  }

  async login({ username, password }: CredentialsDto): Promise<NewSession> {
    const user = await this.db.user.findUnique({ where: { username }, include: WITH_RATING });
    const right = await checkPassword(password, user?.passwordHash ?? null);
    if (!user || !right) throw new UnauthorizedException("Wrong username or password");
    return this.newSession(user);
  }

  /** Sign in with a Google account that was linked before; it never opens an account. */
  async google(credential: string): Promise<NewSession> {
    return this.newSession(await this.findByGoogle(credential));
  }

  /** Every other device has to sign in again. */
  async changePassword(id: string, { current, password }: ChangePasswordDto): Promise<NewSession> {
    const { passwordHash } = await this.find(id);
    if (!(await checkPassword(current, passwordHash)))
      throw new ForbiddenException("Wrong current password");
    return this.setPassword(id, password);
  }

  /** For who forgot the password: the linked Google account vouches for them instead. */
  async resetPassword({ credential, password }: ResetPasswordDto): Promise<NewSession> {
    const { id, username } = await this.findByGoogle(credential);
    if (username === null) throw new ForbiddenException("This account has no username yet");
    return this.setPassword(id, password);
  }

  /** Let a Google account open this account too. Guests have to register first. */
  async linkGoogle(id: string, credential: string): Promise<SignedIn> {
    const googleSub = await this.googleSub(credential);
    const { count } = await this.db.user
      .updateMany({ where: { id, username: { not: null }, googleSub: null }, data: { googleSub } })
      .catch(taken("This Google account is linked to another account"));
    const user = await this.find(id);
    if (!count && user.googleSub !== googleSub)
      throw new ForbiddenException("This account cannot be linked");
    return this.signedIn(user);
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

  private async setPassword(id: string, password: string): Promise<NewSession> {
    const passwordHash = await hashPassword(password);
    // Whoever knew the old password must not stay signed in.
    await this.db.$transaction([
      this.db.user.updateMany({ where: { id }, data: { passwordHash } }),
      this.db.session.deleteMany({ where: { userId: id } }),
    ]);
    return this.newSession(await this.find(id));
  }

  private async findByGoogle(credential: string): Promise<UserRow> {
    const googleSub = await this.googleSub(credential);
    const user = await this.db.user.findUnique({ where: { googleSub }, include: WITH_RATING });
    if (!user) throw new NotFoundException("No account is linked to this Google account");
    return user;
  }

  private async googleSub(credential: string): Promise<string> {
    const sub = await this.verifyGoogle(credential);
    if (sub === null) throw new UnauthorizedException("Google did not confirm this sign-in");
    return sub;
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

/** For `catch`: a value that has to be unique belongs to somebody else. */
function taken(message: string): (error: unknown) => never {
  return (error) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      throw new ConflictException(message);
    throw error;
  };
}

function toAccount(user: UserRow): Account {
  const { id, name, username, googleSub, rating } = user;
  return {
    ...{ id, name, username, linked: googleSub !== null, rating: rating?.value ?? START_RATING },
    look: parseLook(user),
  };
}

function sessionEnd(): Date {
  return new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
}

@Controller()
export class AccountsController {
  private readonly accounts: Accounts;

  constructor(@Inject(Accounts) accounts: Accounts) {
    this.accounts = accounts;
  }

  @Post("auth/guest")
  @OpensAccount()
  guest(@Body(valid(GuestDto)) { name }: GuestDto): Promise<NewSession> {
    return this.accounts.guest(name);
  }

  /** For the guest on this device, who has to be signed in. */
  @Post("auth/register")
  @OpensAccount()
  @UseGuards(SignedInGuard)
  register(
    @UserId() id: string,
    @Body(valid(CredentialsDto)) credentials: CredentialsDto,
  ): Promise<SignedIn> {
    return this.accounts.register(id, credentials);
  }

  @Post("auth/login")
  @OpensAccount()
  login(@Body(valid(CredentialsDto)) credentials: CredentialsDto): Promise<NewSession> {
    return this.accounts.login(credentials);
  }

  @Post("auth/google")
  @OpensAccount()
  google(@Body(valid(GoogleDto)) { credential }: GoogleDto): Promise<NewSession> {
    return this.accounts.google(credential);
  }

  @Post("auth/reset")
  @OpensAccount()
  resetPassword(@Body(valid(ResetPasswordDto)) reset: ResetPasswordDto): Promise<NewSession> {
    return this.accounts.resetPassword(reset);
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

  @Put("me/password")
  @OpensAccount()
  @UseGuards(SignedInGuard)
  changePassword(
    @UserId() id: string,
    @Body(valid(ChangePasswordDto)) change: ChangePasswordDto,
  ): Promise<NewSession> {
    return this.accounts.changePassword(id, change);
  }

  @Put("me/google")
  @OpensAccount()
  @UseGuards(SignedInGuard)
  linkGoogle(
    @UserId() id: string,
    @Body(valid(GoogleDto)) { credential }: GoogleDto,
  ): Promise<SignedIn> {
    return this.accounts.linkGoogle(id, credential);
  }

  @Patch("me")
  @UseGuards(SignedInGuard)
  rename(@UserId() id: string, @Body(valid(RenameDto)) { name }: RenameDto): Promise<SignedIn> {
    return this.accounts.rename(id, name);
  }
}
