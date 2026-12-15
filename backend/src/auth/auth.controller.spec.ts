import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import cookieParser = require('cookie-parser');
import request = require('supertest');
import { UserDocument } from '../users/schemas/user.schema';
import { UsersService } from '../users/users.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CsrfGuard } from './guards/csrf.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { JwtStrategy } from './strategies/jwt.strategy';

interface InMemoryUser {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

describe('AuthController (HTTP integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let userStore: Map<string, InMemoryUser>;

  const jwtSecret = 'integration-test-jwt-secret-min-32-chars!!';

  beforeEach(async () => {
    userStore = new Map<string, InMemoryUser>();

    const inMemoryUsersService = {
      create: jest.fn(async ({ fullName, email, passwordHash }) => {
        const normalized = email.trim().toLowerCase();
        const id = `507f1f77bcf86cd79943902${userStore.size + 1}`;
        const user: InMemoryUser = {
          id,
          fullName: fullName.trim(),
          email: normalized,
          passwordHash,
          tokenVersion: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        userStore.set(normalized, user);
        return user as unknown as UserDocument;
      }),
      findByEmail: jest.fn(async (email: string) => {
        return (userStore.get(email.trim().toLowerCase()) ??
          null) as unknown as UserDocument | null;
      }),
      findById: jest.fn(async (id: string) => {
        for (const user of userStore.values()) {
          if (user.id === id) {
            return user as unknown as UserDocument;
          }
        }
        return null;
      }),
      incrementTokenVersion: jest.fn(async (userId: string) => {
        for (const user of userStore.values()) {
          if (user.id === userId) {
            user.tokenVersion += 1;
          }
        }
      }),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              nodeEnv: 'test',
              jwtSecret,
              jwtExpiresIn: '1h',
              jwtCookieName: 'pace_ai_access_token',
              csrfCookieName: 'pace_ai_csrf_token',
              bcryptSaltRounds: 10,
              throttleTtlMs: 60000,
              throttleAuthLimit: 5,
            }),
          ],
        }),
        ThrottlerModule.forRootAsync({
          inject: [ConfigService],
          useFactory: (configService: ConfigService) => ({
            throttlers: [
              {
                ttl: configService.get<number>('throttleTtlMs', 60000),
                limit: configService.get<number>('throttleAuthLimit', 5),
              },
            ],
          }),
        }),
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({
          secret: jwtSecret,
          signOptions: { expiresIn: '1h' },
        }),
      ],
      controllers: [AuthController],
      providers: [
        AuthService,
        JwtStrategy,
        JwtAuthGuard,
        CsrfGuard,
        {
          provide: UsersService,
          useValue: inMemoryUsersService,
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    jwtService = moduleRef.get(JwtService);
  });

  afterEach(async () => {
    await app.close();
  });

  function extractCookies(setCookieHeader: string[] | string | undefined): Record<string, string> {
    const rawList = Array.isArray(setCookieHeader)
      ? setCookieHeader
      : setCookieHeader
        ? [setCookieHeader]
        : [];
    const cookies: Record<string, string> = {};
    for (const entry of rawList) {
      const [pair] = entry.split(';');
      const idx = pair.indexOf('=');
      if (idx > 0) {
        cookies[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
      }
    }
    return cookies;
  }

  it('registers a new user, sets HTTP-only cookie, and omits passwordHash', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Selamawit Tadesse',
        email: 'Selam@Example.com',
        password: 'StrongPass123',
        confirmPassword: 'StrongPass123',
      })
      .expect(201);

    expect(res.body.user).toMatchObject({
      fullName: 'Selamawit Tadesse',
      email: 'selam@example.com',
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.accessToken).toBeUndefined();

    const setCookie = res.headers['set-cookie'] as unknown as string[];
    expect(setCookie.some((c) => c.startsWith('pace_ai_access_token=') && c.includes('HttpOnly'))).toBe(true);
    expect(setCookie.some((c) => c.startsWith('pace_ai_csrf_token='))).toBe(true);
  });

  it('rejects duplicate email registration with 409', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Selamawit Tadesse',
        email: 'selam@example.com',
        password: 'StrongPass123',
        confirmPassword: 'StrongPass123',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Duplicate User',
        email: 'SELAM@example.com',
        password: 'StrongPass123',
        confirmPassword: 'StrongPass123',
      })
      .expect(409);
  });

  it('rejects invalid registration payloads with 400', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'A',
        email: 'not-an-email',
        password: 'weak',
        confirmPassword: 'mismatch',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Valid Name',
        email: 'valid@example.com',
        password: 'StrongPass123',
        confirmPassword: 'StrongPass123',
        role: 'admin',
      })
      .expect(400);
  });

  it('logs in with valid credentials and rejects invalid credentials', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Dawit Mekonnen',
        email: 'dawit@example.com',
        password: 'StrongPass123',
        confirmPassword: 'StrongPass123',
      })
      .expect(201);

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'dawit@example.com',
        password: 'StrongPass123',
      })
      .expect(200);

    expect(loginRes.body.accessToken).toBeUndefined();
    expect(loginRes.body.user.email).toBe('dawit@example.com');
    expect(loginRes.body.user.passwordHash).toBeUndefined();

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'dawit@example.com',
        password: 'WrongPassword123',
      })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'nobody@example.com',
        password: 'StrongPass123',
      })
      .expect(401);
  });

  it('protects /auth/me against missing, malformed, and expired JWTs, and supports Bearer & cookie auth', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer malformed.jwt.token')
      .expect(401);

    const registerRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Hanna Tesfaye',
        email: 'hanna@example.com',
        password: 'StrongPass123',
        confirmPassword: 'StrongPass123',
      })
      .expect(201);

    const expiredToken = await jwtService.signAsync(
      { sub: registerRes.body.user.id, email: 'hanna@example.com', tv: 0 },
      { expiresIn: '-10s' },
    );

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`)
      .expect(401);

    const sessionCookies = extractCookies(registerRes.headers['set-cookie']);
    const meBearer = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', [`pace_ai_access_token=${sessionCookies.pace_ai_access_token}`])
      .expect(200);

    expect(meBearer.body.user.email).toBe('hanna@example.com');
    expect(meBearer.body.user.passwordHash).toBeUndefined();

    const cookies = extractCookies(registerRes.headers['set-cookie']);
    const meCookie = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', [`pace_ai_access_token=${cookies.pace_ai_access_token}`])
      .expect(200);

    expect(meCookie.body.user.email).toBe('hanna@example.com');
  });

  it('enforces CSRF on cookie logout, clears cookies, and revokes the JWT', async () => {
    const registerRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Yonas Girma',
        email: 'yonas@example.com',
        password: 'StrongPass123',
        confirmPassword: 'StrongPass123',
      })
      .expect(201);

    const cookies = extractCookies(registerRes.headers['set-cookie']);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', [`pace_ai_access_token=${cookies.pace_ai_access_token}`])
      .expect(403);

    const logoutRes = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', [
        `pace_ai_access_token=${cookies.pace_ai_access_token}`,
        `pace_ai_csrf_token=${cookies.pace_ai_csrf_token}`,
      ])
      .set('X-CSRF-Token', cookies.pace_ai_csrf_token)
      .expect(200);

    expect(logoutRes.body.message).toBe('Logged out successfully');
    const clearedCookies = logoutRes.headers['set-cookie'] as unknown as string[];
    expect(clearedCookies.some((c) => c.startsWith('pace_ai_access_token=;'))).toBe(true);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', [`pace_ai_access_token=${cookies.pace_ai_access_token}`])
      .expect(401);
  });

  it('rate limits repeated login attempts with 429', async () => {
    for (let i = 0; i < 5; i += 1) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'nobody@example.com',
          password: 'WrongPassword1',
        })
        .expect(401);
    }

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'nobody@example.com',
        password: 'WrongPassword1',
      })
      .expect(429);
  });
});
