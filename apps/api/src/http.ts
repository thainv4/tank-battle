import {
  Catch,
  createParamDecorator,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  SetMetadata,
  UnauthorizedException,
  ValidationPipe,
  type ArgumentsHost,
  type CanActivate,
  type ExceptionFilter,
  type ExecutionContext,
  type Type,
} from "@nestjs/common";
import type { ApiFailure } from "@tank/protocol";
import type { Request, Response } from "express";
import { AccessTokens, sameSecret } from "./tokens.ts";

type Authenticated = Request & { userId?: string };

/** The token of an `Authorization: Bearer` header. */
export function bearer(request: Request): string {
  return /^Bearer (\S+)$/i.exec(request.headers.authorization ?? "")?.[1] ?? "";
}

export const SERVICE_TOKEN = Symbol("SERVICE_TOKEN");

/** Lets only signed-in people through; `@UserId()` then says who it is. */
@Injectable()
export class SignedInGuard implements CanActivate {
  private readonly tokens: AccessTokens;

  constructor(@Inject(AccessTokens) tokens: AccessTokens) {
    this.tokens = tokens;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Authenticated>();
    const userId = await this.tokens.verify(bearer(request));
    if (userId === null) throw new UnauthorizedException("Not signed in");
    request.userId = userId;
    return true;
  }
}

/** Lets only the game server through. */
@Injectable()
export class ServiceGuard implements CanActivate {
  private readonly token: string;

  constructor(@Inject(SERVICE_TOKEN) token: string) {
    this.token = token;
  }

  canActivate(context: ExecutionContext): boolean {
    if (!sameSecret(bearer(context.switchToHttp().getRequest<Request>()), this.token))
      throw new UnauthorizedException("Service token required");
    return true;
  }
}

export const UserId = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const { userId } = context.switchToHttp().getRequest<Authenticated>();
  if (userId === undefined) throw new UnauthorizedException("Not signed in");
  return userId;
});

const OPENS_ACCOUNT = "opens-account";
/** Marks endpoints that open accounts or let people into them; limited per address. */
export const OpensAccount = () => SetMetadata(OPENS_ACCOUNT, true);
export const opensAccount = (context: ExecutionContext): boolean =>
  Reflect.getMetadata(OPENS_ACCOUNT, context.getHandler()) === true;

/** Check and convert a request body or query; unknown properties are refused. */
export function valid(type: Type<unknown>): ValidationPipe {
  return new ValidationPipe({
    expectedType: type,
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
}

/** Gives every failure the same shape and keeps the details of unexpected ones to the log. */
@Catch()
export class FailureFilter implements ExceptionFilter {
  private readonly logger = new Logger("Api");

  catch(error: unknown, host: ArgumentsHost): void {
    const known = error instanceof HttpException;
    if (!known) this.logger.error(error instanceof Error ? error.stack : error);
    const statusCode = known ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const failure: ApiFailure = { statusCode, message: known ? detail(error) : "Internal error" };
    host.switchToHttp().getResponse<Response>().status(statusCode).json(failure);
  }
}

/** Validation errors come as a list in the body, everything else as the message. */
function detail(error: HttpException): string {
  const body = error.getResponse();
  const message = typeof body === "string" ? body : (body as { message?: unknown }).message;
  if (Array.isArray(message)) return message.join("; ");
  return typeof message === "string" ? message : error.message;
}
