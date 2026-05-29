import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  APP_NAME: z.string().min(1),
  APP_PORT: z.coerce.number().int().positive().default(3000),
  APP_VERSION: z.string().default('1.0.0'),
  API_PREFIX: z.string().default('/api/v1'),
  START_WORKERS_WITH_API: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  APP_BASE_URL: z.string().url(),
  FRONTEND_URL: z.string().url(),
  ALLOWED_ORIGINS: z.string().min(1),

  DATABASE_URL: z.string().min(1),

  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  PASSWORD_RESET_TOKEN_EXPIRES_IN: z.string().default('1h'),
  INVITE_TOKEN_EXPIRES_IN: z.string().default('72h'),

  REDIS_URL: z.string().min(1),

  EMAIL_PROVIDER: z.enum(['smtp', 'gmail', 'resend', 'brevo', 'mock']).default('smtp'),
  EMAIL_FROM: z.string().email(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  GMAIL_USER: z.string().email().optional(),
  GMAIL_APP_PASSWORD: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  BREVO_API_KEY: z.string().optional(),

  DEFAULT_REGION_CODE: z.string().default('AFRICA'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  LOG_TRANSPORTS: z.string().default('file'),
  LOG_FILE_PATH: z.string().default('logs/app.log'),
  LOG_FILE_FREQUENCY: z.string().default('daily'),
  LOG_FILE_SIZE: z.string().default('10m'),
  LOG_FILE_RETAIN: z.coerce.number().int().positive().default(14),
  LOG_FILE_DATE_FORMAT: z.string().min(1).default('yyyy-MM-dd'),
  BETTER_STACK_SOURCE_TOKEN: z.string().optional(),
  BETTER_STACK_ENDPOINT: z.string().url().default('https://in.logs.betterstack.com'),
  BETTER_STACK_BATCH_INTERVAL_MS: z.coerce.number().int().positive().default(1000),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),

  SEED_ADMIN_EMAIL: z.string().email().optional(),
  SEED_ADMIN_PASSWORD: z.string().min(8).optional(),
  SEED_ADMIN_FIRST_NAME: z.string().optional(),
  SEED_ADMIN_LAST_NAME: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:');
  console.error(JSON.stringify(parsed.error.flatten().fieldErrors, null, 2));
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;

const providerRequiredEnv: Partial<Record<Env['EMAIL_PROVIDER'], (keyof Env)[]>> = {
  smtp: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS'],
  gmail: ['GMAIL_USER', 'GMAIL_APP_PASSWORD'],
  resend: ['RESEND_API_KEY'],
  brevo: ['BREVO_API_KEY'],
};

const missingEmailConfig = (providerRequiredEnv[env.EMAIL_PROVIDER] ?? []).filter(
  (key) => !env[key],
);

if (missingEmailConfig.length > 0) {
  console.error('Invalid environment variables:');
  console.error(
    JSON.stringify(
      {
        EMAIL_PROVIDER: [`${env.EMAIL_PROVIDER} requires: ${missingEmailConfig.join(', ')}`],
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

export const appConfig = {
  env: env.NODE_ENV,
  name: env.APP_NAME,
  port: env.APP_PORT,
  version: env.APP_VERSION,
  apiPrefix: env.API_PREFIX,
  startWorkersWithApi: env.START_WORKERS_WITH_API,
  baseUrl: env.APP_BASE_URL,
  frontendUrl: env.FRONTEND_URL,
  allowedOrigins: env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()),
  isProduction: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  isDevelopment: env.NODE_ENV === 'development',
  defaultRegionCode: env.DEFAULT_REGION_CODE,
  rateLimit: {
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX,
    authMax: env.AUTH_RATE_LIMIT_MAX,
  },
};

export const databaseConfig = {
  url: env.DATABASE_URL,
};

export const redisConfig = {
  url: env.REDIS_URL,
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
};

export const jwtConfig = {
  accessSecret: env.JWT_ACCESS_SECRET,
  refreshSecret: env.JWT_REFRESH_SECRET,
  accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
  refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
  passwordResetExpiresIn: env.PASSWORD_RESET_TOKEN_EXPIRES_IN,
  inviteExpiresIn: env.INVITE_TOKEN_EXPIRES_IN,
};

export const emailConfig = {
  provider: env.EMAIL_PROVIDER,
  from: env.EMAIL_FROM,
  smtp: {
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
  },
  gmail: {
    user: env.GMAIL_USER,
    appPassword: env.GMAIL_APP_PASSWORD,
  },
  resend: {
    apiKey: env.RESEND_API_KEY,
  },
  brevo: {
    apiKey: env.BREVO_API_KEY,
  },
};

const logTransports = env.LOG_TRANSPORTS.split(',')
  .map((transport) => transport.trim().toLowerCase())
  .filter(Boolean);
const allowedLogTransports = ['console', 'file', 'betterstack'];
const unsupportedLogTransports = logTransports.filter(
  (transport) => !allowedLogTransports.includes(transport),
);

if (unsupportedLogTransports.length > 0) {
  console.error('Invalid environment variables:');
  console.error(
    JSON.stringify(
      {
        LOG_TRANSPORTS: [
          `Unsupported transport(s): ${unsupportedLogTransports.join(', ')}. Use console, file, betterstack.`,
        ],
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

if (logTransports.includes('betterstack') && !env.BETTER_STACK_SOURCE_TOKEN) {
  console.error('Invalid environment variables:');
  console.error(
    JSON.stringify(
      { BETTER_STACK_SOURCE_TOKEN: ['Required when LOG_TRANSPORTS includes betterstack'] },
      null,
      2,
    ),
  );
  process.exit(1);
}

export const loggingConfig = {
  level: env.LOG_LEVEL,
  transports: logTransports.length > 0 ? logTransports : ['file'],
  file: {
    path: env.LOG_FILE_PATH,
    frequency: env.LOG_FILE_FREQUENCY,
    size: env.LOG_FILE_SIZE,
    retain: env.LOG_FILE_RETAIN,
    dateFormat: env.LOG_FILE_DATE_FORMAT,
  },
  betterStack: {
    sourceToken: env.BETTER_STACK_SOURCE_TOKEN,
    endpoint: env.BETTER_STACK_ENDPOINT,
    batchInterval: env.BETTER_STACK_BATCH_INTERVAL_MS,
  },
};
