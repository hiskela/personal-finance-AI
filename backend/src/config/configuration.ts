export interface AppConfig {
  nodeEnv: string;
  port: number;
  mongodbUri: string;
  corsOrigin: string;
  aiServiceUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  jwtCookieName: string;
  csrfCookieName: string;
  bcryptSaltRounds: number;
  throttleTtlMs: number;
  throttleAuthLimit: number;
}

export default (): AppConfig => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '4000', 10),
  mongodbUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/pace_ai',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  aiServiceUrl: process.env.AI_SERVICE_URL ?? 'http://127.0.0.1:8000',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-only-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  jwtCookieName: process.env.JWT_COOKIE_NAME ?? 'pace_ai_access_token',
  csrfCookieName: process.env.CSRF_COOKIE_NAME ?? 'pace_ai_csrf_token',
  bcryptSaltRounds: parseInt(process.env.BCRYPT_SALT_ROUNDS ?? '12', 10),
  throttleTtlMs: parseInt(process.env.THROTTLE_TTL_MS ?? '60000', 10),
  throttleAuthLimit: parseInt(process.env.THROTTLE_AUTH_LIMIT ?? '10', 10),
});
