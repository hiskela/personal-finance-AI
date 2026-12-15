import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { UserDocument } from '../users/schemas/user.schema';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import {
  AuthenticatedUser,
  AuthResponse,
  JwtPayload,
} from './interfaces/auth.interfaces';

const INSECURE_SECRETS = new Set([
  'dev-only-change-in-production',
  'replace-with-a-strong-random-secret-at-least-32-chars',
]);

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);
  private dummyHashPromise: Promise<string> | null = null;

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    const nodeEnv = this.configService.get<string>('nodeEnv', 'development');
    const jwtSecret = this.configService.get<string>('jwtSecret', '');

    if (nodeEnv === 'production') {
      if (!jwtSecret || INSECURE_SECRETS.has(jwtSecret) || jwtSecret.length < 32) {
        throw new Error(
          'JWT_SECRET must be configured with a strong secret (at least 32 characters) in production',
        );
      }
    } else if (!jwtSecret || INSECURE_SECRETS.has(jwtSecret)) {
      this.logger.warn(
        'JWT_SECRET is using a default placeholder. Set a unique secret in backend/.env before deploying.',
      );
    }
  }

  private get saltRounds(): number {
    const configured = this.configService.get<number>('bcryptSaltRounds', 12);
    return Number.isFinite(configured) && configured >= 10 && configured <= 14
      ? configured
      : 12;
  }

  private get jwtExpiresIn(): string {
    return this.configService.get<string>('jwtExpiresIn', '7d');
  }

  private getDummyHash(): Promise<string> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = bcrypt.hash(
        'pace-ai-timing-protection-placeholder',
        this.saltRounds,
      );
    }
    return this.dummyHashPromise;
  }

  private toAuthenticatedUser(user: UserDocument): AuthenticatedUser {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  private async buildAuthResponse(user: UserDocument): Promise<AuthResponse> {
    const expiresIn = this.jwtExpiresIn;
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      tv: user.tokenVersion ?? 0,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      expiresIn: expiresIn as JwtSignOptions['expiresIn'],
    });

    return {
      user: this.toAuthenticatedUser(user),
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
    };
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 11000
    );
  }

  async register(dto: RegisterDto): Promise<AuthResponse> {
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }

    const existing = await this.usersService.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, this.saltRounds);

    try {
      const user = await this.usersService.create({
        fullName: dto.fullName,
        email: dto.email,
        passwordHash,
      });
      return this.buildAuthResponse(user);
    } catch (error) {
      if (this.isDuplicateKeyError(error)) {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const user = await this.usersService.findByEmail(dto.email, true);
    if (!user) {
      await bcrypt.compare(dto.password, await this.getDummyHash());
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordMatches = await bcrypt.compare(
      dto.password,
      user.passwordHash,
    );
    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.buildAuthResponse(user);
  }

  async logout(token?: string): Promise<void> {
    if (!token) {
      return;
    }

    try {
      const secret = this.configService.get<string>('jwtSecret');
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret,
      });
      if (payload?.sub) {
        await this.usersService.incrementTokenVersion(payload.sub);
      }
    } catch {
      // Expired or invalid tokens still clear cookies cleanly on logout.
    }
  }

  async getCurrentUser(userId: string): Promise<AuthenticatedUser> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }
    return this.toAuthenticatedUser(user);
  }
}
