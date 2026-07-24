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
  ALLOW_OVERLAPPING_ASSESSMENT_CYCLES: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  APP_BASE_URL: z.string().url(),
  FRONTEND_URL: z.string().url(),
  ALLOWED_ORIGINS: z.string().min(1),

  DATABASE_URL: z.string().min(1),

  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRES_IN: z.string().default('3d'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  PASSWORD_RESET_TOKEN_EXPIRES_IN: z.string().default('1h'),
  INVITE_TOKEN_EXPIRES_IN: z.string().default('72h'),
  MAX_FAILED_LOGIN_ATTEMPTS: z.coerce.number().int().positive().default(5),
  LOGIN_LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),

  REDIS_URL: z.string().min(1),

  EMAIL_PROVIDER: z
    .enum(['mailtrap', 'zepto', 'resend', 'sendbyte', 'mock', 'gmail'])
    .default('zepto'),
  EMAIL_FROM: z.string().email(),
  EMAIL_FROM_NAME: z.string().min(1).optional(),
  EMAIL_REPLY_TO: z.string().email().optional(),
  MAILTRAP_HOST: z.string().optional(),
  MAILTRAP_PORT: z.coerce.number().int().positive().optional(),
  MAILTRAP_USER: z.string().optional(),
  MAILTRAP_PASS: z.string().optional(),
  GMAIL_HOST: z.string().optional(),
  GMAIL_PORT: z.coerce.number().int().positive().optional(),
  GMAIL_USER: z.string().optional(),
  GMAIL_PASS: z.string().optional(),
  ZEPTO_API_KEY: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  SENDBYTE_API_KEY: z.string().optional(),
  SENDBYTE_EMAIL_FROM: z.string().email().optional(),
  GOOGLE_OAUTH_CLIENT_ID: z.string().optional(),
  LINKEDIN_OAUTH_CLIENT_ID: z.string().optional(),

  STORAGE_PROVIDER: z.enum(['cloudinary', 's3', 'r2']).default('cloudinary'),
  STORAGE_BASE_FOLDER: z.string().default('pmeat'),
  STORAGE_MAX_FILE_SIZE_MB: z.coerce.number().positive().default(100),
  STORAGE_MAX_FILES_PER_REQUEST: z.coerce.number().int().positive().max(20).default(10),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  CLOUDINARY_FOLDER: z.string().optional(),
  STORAGE_S3_BUCKET: z.string().optional(),
  STORAGE_S3_REGION: z.string().optional(),
  STORAGE_S3_ENDPOINT: z.string().url().optional(),
  STORAGE_S3_PUBLIC_BASE_URL: z.string().url().optional(),
  STORAGE_S3_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_S3_SECRET_ACCESS_KEY: z.string().optional(),
  STORAGE_S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  STORAGE_R2_BUCKET: z.string().optional(),
  STORAGE_R2_REGION: z.string().default('auto'),
  STORAGE_R2_ENDPOINT: z.string().url().optional(),
  STORAGE_R2_PUBLIC_BASE_URL: z.string().url().optional(),
  STORAGE_R2_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_R2_SECRET_ACCESS_KEY: z.string().optional(),
  STORAGE_R2_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),

  OPENAI_API_KEY: z.string().optional(),
  AI_GATEWAY_API_KEY: z.string().optional(),
  AI_API_GATEWAY_KEY: z.string().optional(),
  AI_MODEL: z.string().default('openai/gpt-4.1-mini'),
  AI_MAX_FOLLOW_UPS: z.coerce.number().int().min(1).max(3).default(1),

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

if (env.NODE_ENV === 'production' && env.ALLOW_OVERLAPPING_ASSESSMENT_CYCLES) {
  console.error('Invalid environment variables:');
  console.error(
    JSON.stringify(
      {
        ALLOW_OVERLAPPING_ASSESSMENT_CYCLES: [
          'Overlapping assessment cycles cannot be enabled in production.',
        ],
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

const providerRequiredEnv: Partial<Record<Env['EMAIL_PROVIDER'], (keyof Env)[]>> = {
  mailtrap: ['MAILTRAP_HOST', 'MAILTRAP_PORT', 'MAILTRAP_USER', 'MAILTRAP_PASS'],
  gmail: ['GMAIL_USER', 'GMAIL_PASS'],
  resend: ['RESEND_API_KEY'],
  sendbyte: ['SENDBYTE_API_KEY', 'SENDBYTE_EMAIL_FROM'],
};

const missingEmailConfig = (providerRequiredEnv[env.EMAIL_PROVIDER] ?? []).filter(
  (key) => !env[key],
);

if (env.EMAIL_PROVIDER === 'zepto') {
  if (!env.ZEPTO_API_KEY) {
    console.error('Invalid environment variables:');
    console.error(
      JSON.stringify(
        {
          EMAIL_PROVIDER: ['zepto requires ZEPTO_API_KEY'],
        },
        null,
        2,
      ),
    );
    process.exit(1);
  }
}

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

const storageRequiredEnv: Partial<Record<Env['STORAGE_PROVIDER'], (keyof Env)[]>> = {
  cloudinary: ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'],
  s3: [
    'STORAGE_S3_BUCKET',
    'STORAGE_S3_REGION',
    'STORAGE_S3_ACCESS_KEY_ID',
    'STORAGE_S3_SECRET_ACCESS_KEY',
    'STORAGE_S3_PUBLIC_BASE_URL',
  ],
  r2: [
    'STORAGE_R2_BUCKET',
    'STORAGE_R2_ENDPOINT',
    'STORAGE_R2_ACCESS_KEY_ID',
    'STORAGE_R2_SECRET_ACCESS_KEY',
    'STORAGE_R2_PUBLIC_BASE_URL',
  ],
};

const missingStorageConfig =
  env.NODE_ENV === 'test'
    ? []
    : (storageRequiredEnv[env.STORAGE_PROVIDER] ?? []).filter((key) => !env[key]);

if (missingStorageConfig.length > 0) {
  console.error('Invalid environment variables:');
  console.error(
    JSON.stringify(
      {
        STORAGE_PROVIDER: [`${env.STORAGE_PROVIDER} requires: ${missingStorageConfig.join(', ')}`],
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

const aiGatewayApiKey = env.AI_GATEWAY_API_KEY ?? env.AI_API_GATEWAY_KEY;
if (aiGatewayApiKey && !process.env.AI_GATEWAY_API_KEY) {
  process.env.AI_GATEWAY_API_KEY = aiGatewayApiKey;
}

if (env.NODE_ENV !== 'test' && !env.OPENAI_API_KEY && !aiGatewayApiKey) {
  console.error('Invalid environment variables:');
  console.error(
    JSON.stringify(
      { AI_GATEWAY_API_KEY: ['Required for AI features unless OPENAI_API_KEY is set'] },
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
  rateLimit: {
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX,
    authMax: env.AUTH_RATE_LIMIT_MAX,
  },
  loginLockout: {
    maxFailedAttempts: env.MAX_FAILED_LOGIN_ATTEMPTS,
    lockoutMinutes: env.LOGIN_LOCKOUT_MINUTES,
  },
};

export const databaseConfig = {
  url: env.DATABASE_URL,
};

export const assessmentCycleConfig = {
  allowOverlappingCycles: env.ALLOW_OVERLAPPING_ASSESSMENT_CYCLES,
  trashRetentionDays: 30,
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
  fromName: env.EMAIL_FROM_NAME,
  replyTo: env.EMAIL_REPLY_TO,
  smtp: {
    host: env.EMAIL_PROVIDER === 'gmail' ? (env.GMAIL_HOST ?? 'smtp.gmail.com') : env.MAILTRAP_HOST,
    port: env.EMAIL_PROVIDER === 'gmail' ? (env.GMAIL_PORT ?? 465) : env.MAILTRAP_PORT,
    user: env.EMAIL_PROVIDER === 'gmail' ? env.GMAIL_USER : env.MAILTRAP_USER,
    pass: env.EMAIL_PROVIDER === 'gmail' ? env.GMAIL_PASS : env.MAILTRAP_PASS,
  },
  zepto: {
    apiKey: env.ZEPTO_API_KEY,
  },
  resend: {
    apiKey: env.RESEND_API_KEY,
  },
  sendbyte: {
    apiKey: env.SENDBYTE_API_KEY,
    from: env.SENDBYTE_EMAIL_FROM,
  },
};

export const socialAuthConfig = {
  googleClientId: env.GOOGLE_OAUTH_CLIENT_ID,
  linkedInClientId: env.LINKEDIN_OAUTH_CLIENT_ID,
};

export const storageConfig = {
  provider: env.STORAGE_PROVIDER,
  baseFolder: env.CLOUDINARY_FOLDER ?? env.STORAGE_BASE_FOLDER,
  maxFileSizeBytes: env.STORAGE_MAX_FILE_SIZE_MB * 1024 * 1024,
  maxFilesPerRequest: env.STORAGE_MAX_FILES_PER_REQUEST,
  cloudinary: {
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    apiSecret: env.CLOUDINARY_API_SECRET,
  },
  s3: {
    bucket: env.STORAGE_S3_BUCKET ?? '',
    region: env.STORAGE_S3_REGION ?? '',
    endpoint: env.STORAGE_S3_ENDPOINT,
    publicBaseUrl: env.STORAGE_S3_PUBLIC_BASE_URL,
    accessKeyId: env.STORAGE_S3_ACCESS_KEY_ID ?? '',
    secretAccessKey: env.STORAGE_S3_SECRET_ACCESS_KEY ?? '',
    forcePathStyle: env.STORAGE_S3_FORCE_PATH_STYLE,
  },
  r2: {
    bucket: env.STORAGE_R2_BUCKET ?? '',
    region: env.STORAGE_R2_REGION,
    endpoint: env.STORAGE_R2_ENDPOINT ?? '',
    publicBaseUrl: env.STORAGE_R2_PUBLIC_BASE_URL,
    accessKeyId: env.STORAGE_R2_ACCESS_KEY_ID ?? '',
    secretAccessKey: env.STORAGE_R2_SECRET_ACCESS_KEY ?? '',
    forcePathStyle: env.STORAGE_R2_FORCE_PATH_STYLE,
  },
};

export const aiConfig = {
  model: env.AI_MODEL,
  gatewayApiKey: aiGatewayApiKey,
  openaiApiKey: env.OPENAI_API_KEY,
  maxFollowUps: env.AI_MAX_FOLLOW_UPS,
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
