import "reflect-metadata";
import { Controller, Get, Inject, Module, type DynamicModule } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { SkipThrottle, ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { Accounts, AccountsController, VERIFY_GOOGLE } from "./accounts.ts";
import type { ApiConfig } from "./config.ts";
import { CLOCK, Daily, DAILY_SECRET, DailyController } from "./daily.ts";
import { Database } from "./database.ts";
import type { VerifyGoogle } from "./google.ts";
import { FailureFilter, opensAccount, SERVICE_TOKEN } from "./http.ts";
import { Matches, MatchesController } from "./matches.ts";
import { AccessTokens } from "./tokens.ts";

const MINUTE = 60_000;
/** Per address. */
const REQUESTS_PER_MINUTE = 120;

@Controller("health")
@SkipThrottle()
class HealthController {
  private readonly db: Database;

  constructor(@Inject(Database) db: Database) {
    this.db = db;
  }

  @Get()
  async check(): Promise<{ ok: true }> {
    await this.db.$queryRaw`SELECT 1`;
    return { ok: true };
  }
}

@Module({})
class AppModule {}

export interface AppParts {
  config: Omit<ApiConfig, "port" | "databaseUrl" | "googleClientId">;
  database: Database;
  verifyGoogle: VerifyGoogle;
  /** For tests. */
  now?: () => Date;
}

/** The account service, ready to `listen`. */
export async function createApi(parts: AppParts): Promise<NestExpressApplication> {
  const { config, database, verifyGoogle } = parts;
  const tokens = new AccessTokens(config.jwtSecret);
  const module: DynamicModule = {
    module: AppModule,
    imports: [
      ThrottlerModule.forRoot([
        { name: "default", ttl: MINUTE, limit: REQUESTS_PER_MINUTE },
        {
          ...{ name: "accounts", ttl: MINUTE, limit: config.accountsPerMinute },
          skipIf: (context) => !opensAccount(context),
        },
      ]),
    ],
    controllers: [HealthController, AccountsController, MatchesController, DailyController],
    providers: [
      Accounts,
      Matches,
      Daily,
      { provide: DAILY_SECRET, useValue: config.jwtSecret },
      { provide: CLOCK, useValue: parts.now ?? (() => new Date()) },
      { provide: Database, useValue: database },
      { provide: AccessTokens, useValue: tokens },
      { provide: VERIFY_GOOGLE, useValue: verifyGoogle },
      { provide: SERVICE_TOKEN, useValue: config.serviceToken },
      { provide: APP_GUARD, useClass: ThrottlerGuard },
    ],
  };
  const app = await NestFactory.create<NestExpressApplication>(module, {
    logger: ["warn", "error"],
    abortOnError: false,
  });
  if (config.trustProxy) app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.useGlobalFilters(new FailureFilter());
  if (config.corsOrigins.length) {
    // Nothing here depends on cookies, so letting every page in (development) gives nothing away.
    const origin = config.corsOrigins.includes("*") ? "*" : config.corsOrigins;
    app.enableCors({ origin, maxAge: 86_400 });
  }
  app.enableShutdownHooks();
  return app;
}
