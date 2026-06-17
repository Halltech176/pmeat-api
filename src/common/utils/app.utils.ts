import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import ms from 'ms';
import { v4 as uuidv4 } from 'uuid';
import { appConfig, jwtConfig } from '../../config';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;
const SALT_ROUNDS = 12;

interface TokenPayload {
  sub: string;
  role: string;
  jti: string;
}

export const asyncWrapper = (fn: AsyncHandler) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

export const DateUtil = {
  addDuration(duration: string, from = new Date()): Date {
    return new Date(from.getTime() + ms(duration));
  },

  now(): Date {
    return new Date();
  },
};

export const PasswordUtil = {
  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, SALT_ROUNDS);
  },

  compare(plain: string, hashed: string): Promise<boolean> {
    return bcrypt.compare(plain, hashed);
  },
};

export const TokenHashUtil = {
  hash(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  },

  generate(): { raw: string; hashed: string } {
    const raw = crypto.randomBytes(32).toString('hex');
    return { raw, hashed: this.hash(raw) };
  },
};

export const TokenUtil = {
  generateAccessToken(userId: string, role: string): string {
    return jwt.sign(
      { sub: userId, role, jti: uuidv4() } satisfies TokenPayload,
      jwtConfig.accessSecret,
      { expiresIn: jwtConfig.accessExpiresIn as jwt.SignOptions['expiresIn'] },
    );
  },

  generateRefreshToken(userId: string, role: string): string {
    return jwt.sign(
      { sub: userId, role, jti: uuidv4() } satisfies TokenPayload,
      jwtConfig.refreshSecret,
      { expiresIn: jwtConfig.refreshExpiresIn as jwt.SignOptions['expiresIn'] },
    );
  },

  verifyAccessToken(token: string): TokenPayload {
    return jwt.verify(token, jwtConfig.accessSecret) as TokenPayload;
  },

  verifyRefreshToken(token: string): TokenPayload {
    return jwt.verify(token, jwtConfig.refreshSecret) as TokenPayload;
  },
};

export const UrlUtil = {
  frontend(pathname = '/', params?: Record<string, string | undefined>): string {
    const url = new URL(
      pathname.replace(/^\/+/, ''),
      `${appConfig.frontendUrl.replace(/\/+$/, '')}/`,
    );
    for (const [key, value] of Object.entries(params ?? {})) {
      if (value) url.searchParams.set(key, value);
    }
    return url.toString().replace(/\/$/, url.search ? url.search : '');
  },

  mergeQuery(urlValue: string, params?: Record<string, string | undefined>): string {
    const url = new URL(urlValue);
    for (const [key, value] of Object.entries(params ?? {})) {
      if (value) url.searchParams.set(key, value);
    }
    return url.toString();
  },
};

const sensitiveFieldNames = [
  'password',
  'passwordHash',
  'resetPasswordToken',
  'resetPasswordTokenExpiresAt',
  'inviteToken',
  'inviteTokenExpiresAt',
  'refreshToken',
  'tokenHash',
  'accessToken',
];

export const SanitizeUtil = {
  sensitiveFields: sensitiveFieldNames,

  removeSensitiveFields<T extends Record<string, unknown>>(
    obj: T,
    fields: string[] = sensitiveFieldNames,
  ): Partial<T> {
    const result: Partial<T> = { ...obj };
    for (const field of fields) delete result[field as keyof T];
    return result;
  },

  removeSensitiveFieldsDeep(value: unknown, fields: string[] = sensitiveFieldNames): unknown {
    if (value instanceof Date) return value;
    if (Array.isArray(value))
      return value.map((item) => SanitizeUtil.removeSensitiveFieldsDeep(item, fields));
    if (!value || typeof value !== 'object') return value;

    const sanitized: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (fields.includes(key)) continue;
      sanitized[key] = SanitizeUtil.removeSensitiveFieldsDeep(item, fields);
    }
    return sanitized;
  },
};
