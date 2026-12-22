import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { PrismaClient } from "./generated/client.ts";

/** The database, disconnected together with the application. */
@Injectable()
export class Database extends PrismaClient implements OnModuleDestroy {
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
