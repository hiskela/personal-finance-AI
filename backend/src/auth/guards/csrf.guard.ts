import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import { Request } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();

    if (SAFE_METHODS.has(req.method.toUpperCase())) {
      return true;
    }

    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      return true;
    }

    const jwtCookieName = this.configService.get<string>(
      'jwtCookieName',
      'pace_ai_access_token',
    );
    const hasAuthCookie = Boolean(req.cookies?.[jwtCookieName]);
    if (!hasAuthCookie) {
      return true;
    }

    const csrfCookieName = this.configService.get<string>(
      'csrfCookieName',
      'pace_ai_csrf_token',
    );
    const cookieToken = req.cookies?.[csrfCookieName] as string | undefined;
    const headerValue = req.headers['x-csrf-token'];
    const headerToken = Array.isArray(headerValue)
      ? headerValue[0]
      : headerValue;

    if (!cookieToken || !headerToken) {
      throw new ForbiddenException('Missing CSRF token');
    }

    const cookieBuf = Buffer.from(cookieToken);
    const headerBuf = Buffer.from(headerToken);

    if (
      cookieBuf.length !== headerBuf.length ||
      !timingSafeEqual(cookieBuf, headerBuf)
    ) {
      throw new ForbiddenException('Invalid CSRF token');
    }

    return true;
  }
}
