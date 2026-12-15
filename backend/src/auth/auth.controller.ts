import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { randomBytes } from 'crypto';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { CsrfGuard } from './guards/csrf.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { AuthenticatedUser, AuthResponse } from './interfaces/auth.interfaces';
import { parseDurationToMs } from './utils/duration.util';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  private get isProduction(): boolean {
    return (
      this.configService.get<string>('nodeEnv', 'development') === 'production'
    );
  }

  private get jwtCookieName(): string {
    return this.configService.get<string>(
      'jwtCookieName',
      'pace_ai_access_token',
    );
  }

  private get csrfCookieName(): string {
    return this.configService.get<string>(
      'csrfCookieName',
      'pace_ai_csrf_token',
    );
  }

  private issueCsrfCookie(res: Response, maxAgeMs: number): string {
    const csrfToken = randomBytes(32).toString('hex');
    res.cookie(this.csrfCookieName, csrfToken, {
      httpOnly: false,
      secure: this.isProduction,
      sameSite: 'lax',
      path: '/',
      maxAge: maxAgeMs,
    });
    return csrfToken;
  }

  private setAuthCookies(
    res: Response,
    accessToken: string,
    expiresIn: string,
  ): void {
    const maxAgeMs = parseDurationToMs(expiresIn);
    res.cookie(this.jwtCookieName, accessToken, {
      httpOnly: true,
      secure: this.isProduction,
      sameSite: 'lax',
      path: '/',
      maxAge: maxAgeMs,
    });
    this.issueCsrfCookie(res, maxAgeMs);
  }

  private clearAuthCookies(res: Response): void {
    res.clearCookie(this.jwtCookieName, {
      httpOnly: true,
      secure: this.isProduction,
      sameSite: 'lax',
      path: '/',
    });
    res.clearCookie(this.csrfCookieName, {
      httpOnly: false,
      secure: this.isProduction,
      sameSite: 'lax',
      path: '/',
    });
  }

  private extractRawToken(req: Request): string | undefined {
    const cookieToken = req.cookies?.[this.jwtCookieName] as string | undefined;
    if (typeof cookieToken === 'string' && cookieToken.length > 0) {
      return cookieToken;
    }

    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }

    return undefined;
  }

  @Post('register')
  @UseGuards(ThrottlerGuard)
  @ApiOperation({ summary: 'Register a new user account' })
  @ApiResponse({ status: 201, description: 'User registered and authenticated' })
  @ApiResponse({ status: 400, description: 'Invalid registration input' })
  @ApiResponse({ status: 409, description: 'Email already registered' })
  @ApiResponse({ status: 429, description: 'Too many registration attempts' })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: AuthResponse['user']; expiresIn: string }> {
    const result = await this.authService.register(dto);
    this.setAuthCookies(res, result.accessToken, result.expiresIn);
    return { user: result.user, expiresIn: result.expiresIn };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @ApiOperation({ summary: 'Authenticate user with email and password' })
  @ApiResponse({ status: 200, description: 'Authenticated successfully' })
  @ApiResponse({ status: 400, description: 'Invalid login payload' })
  @ApiResponse({ status: 401, description: 'Invalid email or password' })
  @ApiResponse({ status: 429, description: 'Too many login attempts' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: AuthResponse['user']; expiresIn: string }> {
    const result = await this.authService.login(dto);
    this.setAuthCookies(res, result.accessToken, result.expiresIn);
    return { user: result.user, expiresIn: result.expiresIn };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @SkipThrottle()
  @UseGuards(CsrfGuard)
  @ApiOperation({ summary: 'Log out and revoke current authentication token' })
  @ApiResponse({ status: 200, description: 'Logged out successfully' })
  @ApiResponse({ status: 403, description: 'Invalid or missing CSRF token' })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ message: string }> {
    const token = this.extractRawToken(req);
    await this.authService.logout(token);
    this.clearAuthCookies(res);
    return { message: 'Logged out successfully' };
  }

  @Get('me')
  @SkipThrottle()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiCookieAuth('pace_ai_access_token')
  @ApiOperation({ summary: 'Get currently authenticated user profile' })
  @ApiResponse({ status: 200, description: 'Authenticated user details' })
  @ApiResponse({ status: 401, description: 'Unauthorized or expired token' })
  getMe(
    @CurrentUser() user: AuthenticatedUser,
  ): { user: AuthenticatedUser } {
    return { user };
  }

  @Get('csrf')
  @SkipThrottle()
  @ApiOperation({ summary: 'Issue a CSRF token cookie for browser clients' })
  @ApiResponse({ status: 200, description: 'CSRF token issued' })
  getCsrfToken(
    @Res({ passthrough: true }) res: Response,
  ): { csrfToken: string } {
    const maxAgeMs = parseDurationToMs(
      this.configService.get<string>('jwtExpiresIn', '7d'),
    );
    const csrfToken = this.issueCsrfCookie(res, maxAgeMs);
    return { csrfToken };
  }
}
