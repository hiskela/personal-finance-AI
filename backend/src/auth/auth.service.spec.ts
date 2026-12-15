import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { UserDocument } from '../users/schemas/user.schema';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

interface MockUserRecord {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

describe('AuthService', () => {
  let authService: AuthService;
  let jwtService: JwtService;
  let usersService: jest.Mocked<UsersService>;
  let store: Map<string, MockUserRecord>;

  const jwtSecret = 'test-jwt-secret-at-least-32-characters-long';

  beforeEach(async () => {
    store = new Map<string, MockUserRecord>();

    const mockUsersService = {
      create: jest.fn(async ({ fullName, email, passwordHash }) => {
        const normalized = email.trim().toLowerCase();
        const id = `507f1f77bcf86cd79943901${store.size + 1}`;
        const record: MockUserRecord = {
          id,
          fullName: fullName.trim(),
          email: normalized,
          passwordHash,
          tokenVersion: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        store.set(normalized, record);
        return record as unknown as UserDocument;
      }),
      findByEmail: jest.fn(async (email: string) => {
        const normalized = email.trim().toLowerCase();
        return (store.get(normalized) ?? null) as unknown as UserDocument | null;
      }),
      findById: jest.fn(async (id: string) => {
        for (const user of store.values()) {
          if (user.id === id) {
            return user as unknown as UserDocument;
          }
        }
        return null;
      }),
      incrementTokenVersion: jest.fn(async (userId: string) => {
        for (const user of store.values()) {
          if (user.id === userId) {
            user.tokenVersion += 1;
          }
        }
      }),
    };

    const configValues: Record<string, unknown> = {
      nodeEnv: 'test',
      jwtSecret,
      jwtExpiresIn: '1h',
      bcryptSaltRounds: 10,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: UsersService,
          useValue: mockUsersService,
        },
        {
          provide: JwtService,
          useFactory: () =>
            new JwtService({
              secret: jwtSecret,
              signOptions: { expiresIn: '1h' },
            }),
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn(
              <T>(key: string, fallback?: T): T =>
                (key in configValues ? configValues[key] : fallback) as T,
            ),
          },
        },
      ],
    }).compile();

    authService = module.get(AuthService);
    jwtService = module.get(JwtService);
    usersService = module.get(UsersService);
  });

  it('registers a user, hashes the password with bcrypt, and omits passwordHash', async () => {
    const result = await authService.register({
      fullName: 'Abebe Bikila',
      email: 'Abebe@Example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });

    expect(result.user.email).toBe('abebe@example.com');
    expect(result.user.fullName).toBe('Abebe Bikila');
    expect(result.accessToken).toBeDefined();
    expect(result.tokenType).toBe('Bearer');
    expect((result.user as unknown as Record<string, unknown>).passwordHash).toBeUndefined();

    const stored = store.get('abebe@example.com');
    expect(stored).toBeDefined();
    expect(stored?.passwordHash).not.toBe('Password123');
    expect(await bcrypt.compare('Password123', stored!.passwordHash)).toBe(true);
  });

  it('rejects mismatched passwords on registration', async () => {
    await expect(
      authService.register({
        fullName: 'Abebe Bikila',
        email: 'abebe@example.com',
        password: 'Password123',
        confirmPassword: 'Different123',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects duplicate email registration', async () => {
    await authService.register({
      fullName: 'Abebe Bikila',
      email: 'abebe@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });

    await expect(
      authService.register({
        fullName: 'Another User',
        email: 'ABEBE@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('maps MongoDB duplicate key errors to ConflictException', async () => {
    usersService.create.mockRejectedValueOnce({ code: 11000 });

    await expect(
      authService.register({
        fullName: 'Race Condition User',
        email: 'race@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('authenticates valid user credentials and rejects incorrect passwords', async () => {
    await authService.register({
      fullName: 'Abebe Bikila',
      email: 'abebe@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });

    const loginResult = await authService.login({
      email: 'abebe@example.com',
      password: 'Password123',
    });
    expect(loginResult.accessToken).toBeDefined();
    expect(loginResult.user.email).toBe('abebe@example.com');

    await expect(
      authService.login({
        email: 'abebe@example.com',
        password: 'WrongPassword1',
      }),
    ).rejects.toThrow(UnauthorizedException);

    await expect(
      authService.login({
        email: 'unknown@example.com',
        password: 'Password123',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('revokes token version on logout for a valid token', async () => {
    const registered = await authService.register({
      fullName: 'Abebe Bikila',
      email: 'abebe@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });

    await authService.logout(registered.accessToken);
    expect(usersService.incrementTokenVersion).toHaveBeenCalledWith(
      registered.user.id,
    );
    expect(store.get('abebe@example.com')?.tokenVersion).toBe(1);

    const expiredToken = await jwtService.signAsync(
      { sub: registered.user.id, email: registered.user.email, tv: 1 },
      { expiresIn: '-1s' },
    );
    await expect(authService.logout(expiredToken)).resolves.toBeUndefined();
  });

  it('throws on module init in production if JWT_SECRET is insecure', () => {
    const prodConfig = {
      get: jest.fn((key: string, fallback?: unknown) => {
        if (key === 'nodeEnv') return 'production';
        if (key === 'jwtSecret') return 'dev-only-change-in-production';
        return fallback;
      }),
    } as unknown as ConfigService;

    const prodAuthService = new AuthService(
      usersService,
      jwtService,
      prodConfig,
    );
    expect(() => prodAuthService.onModuleInit()).toThrow();
  });
});
