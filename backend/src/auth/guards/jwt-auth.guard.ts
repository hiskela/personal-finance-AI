import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser = unknown>(
    err: unknown,
    user: TUser,
  ): TUser {
    if (err || !user) {
      if (err instanceof Error && err instanceof UnauthorizedException) {
        throw err;
      }
      throw new UnauthorizedException(
        'Authentication required. Please sign in to continue.',
      );
    }
    return user;
  }
}
