import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../../users/users.service';
import { AuthenticatedUser, JwtPayload } from '../interfaces/auth.interfaces';

function extractJwtFromCookieOrHeader(cookieName: string) {
  return (req: Request): string | null => {
    const cookieToken = req?.cookies?.[cookieName] as string | undefined;
    if (typeof cookieToken === 'string' && cookieToken.length > 0) {
      return cookieToken;
    }
    return ExtractJwt.fromAuthHeaderAsBearerToken()(req);
  };
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
  ) {
    const cookieName = configService.get<string>(
      'jwtCookieName',
      'pace_ai_access_token',
    );
    const jwtSecret = configService.get<string>(
      'jwtSecret',
      'dev-only-change-in-production',
    );

    super({
      jwtFromRequest: extractJwtFromCookieOrHeader(cookieName),
      ignoreExpiration: false,
      secretOrKey: jwtSecret,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    if (!payload?.sub || typeof payload.tv !== 'number') {
      throw new UnauthorizedException('Invalid authentication token');
    }

    const user = await this.usersService.findById(payload.sub);
    if (!user || user.tokenVersion !== payload.tv) {
      throw new UnauthorizedException(
        'Authentication token is invalid or has been revoked',
      );
    }

    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
