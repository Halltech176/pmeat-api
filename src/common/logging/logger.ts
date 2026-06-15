import pino from 'pino';
import pinoHttp from 'pino-http';
import { Request, Response } from 'express';
import { appConfig, loggingConfig } from '../../config';
import type {} from '../types/express';

const logtailTarget = require.resolve('@logtail/pino');

const redact = {
  paths: [
    'req.headers.authorization',
    'req.headers.cookie',
    'req.headers.x-api-key',
    'req.headers["x-api-key"]',
    'req.body.password',
    'req.body.token',
    'req.body.refreshToken',
    'req.body.resetPasswordToken',
    'req.body.inviteToken',
    'password',
    'token',
    'refreshToken',
    'accessToken',
    'resetPasswordToken',
    'inviteToken',
    'apiKey',
    'authorization',
    'smtp.pass',
    'gmail.appPassword',
    'resend.apiKey',
    'brevo.apiKey',
  ],
  censor: '[REDACTED]',
};

function streamLevel(): pino.Level {
  return loggingConfig.level === 'silent' ? 'info' : loggingConfig.level;
}

function requestContext(req: Request, res?: Response) {
  return {
    requestId: req.correlationId,
    correlationId: req.correlationId,
    method: req.method,
    path: req.path,
    url: req.originalUrl ?? req.url,
    route: req.route?.path,
    statusCode: res?.statusCode,
    userId: req.currentUser?.id?.toString(),
    userRoles: req.currentUserRoleNames,
    ip: req.ip,
    userAgent: req.get('user-agent'),
    contentLength: res?.getHeader('content-length'),
  };
}

function createLogger(): pino.Logger {
  const options: pino.LoggerOptions = {
    level: appConfig.isTest ? 'silent' : loggingConfig.level,
    redact,
    messageKey: 'message',
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level(label) {
        return { level: label };
      },
    },
    base: {
      app: appConfig.name,
      version: appConfig.version,
      env: appConfig.env,
      service: appConfig.name,
    },
  };

  if (appConfig.isTest) return pino(options);
  const streams: pino.StreamEntry[] = [];

  if (loggingConfig.transports.includes('console')) {
    streams.push({
      level: streamLevel(),
      stream: pino.destination(1),
    });
  }

  if (loggingConfig.transports.includes('file')) {
    streams.push({
      level: streamLevel(),
      stream: pino.destination({
        dest: loggingConfig.file.path,
        mkdir: true,
        sync: false,
      }),
    });
  }

  if (loggingConfig.transports.includes('betterstack') && loggingConfig.betterStack.sourceToken) {
    streams.push({
      level: streamLevel(),
      stream: pino.transport({
        target: logtailTarget,
        options: {
          sourceToken: loggingConfig.betterStack.sourceToken,
          options: {
            endpoint: loggingConfig.betterStack.endpoint,
            batchInterval: loggingConfig.betterStack.batchInterval,
            sendLogsToConsoleOutput: false,
            sendLogsToBetterStack: true,
            captureStackContext: false,
          },
        },
      }),
    });
  }

  return streams.length > 0 ? pino(options, pino.multistream(streams)) : pino(options);
}

export const logger = createLogger();
export const httpLogger = pinoHttp({
  logger,
  genReqId: (req: Request) => req.correlationId,
  customLogLevel: (_req, res, err) =>
    err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
  customSuccessMessage: (req, res) => req.method + ' ' + req.url + ' ' + res.statusCode,
  customErrorMessage: (req, res, err) =>
    req.method + ' ' + req.url + ' ' + res.statusCode + ' ' + err.message,
  customAttributeKeys: {
    req: 'request',
    res: 'response',
    err: 'error',
    responseTime: 'durationMs',
  },
  customProps: (req: Request, res: Response) => requestContext(req, res),
  customSuccessObject: (req: Request, res: Response, value: Record<string, unknown>) => ({
    ...value,
    event: 'http_request_completed',
    ...requestContext(req, res),
  }),
  customErrorObject: (req: Request, res: Response, err: Error, value: Record<string, unknown>) => ({
    ...value,
    event: 'http_request_failed',
    errorName: err.name,
    errorMessage: err.message,
    ...requestContext(req, res),
  }),
  redact,
});

export function logError(req: Request, err: unknown, message = 'Request failed'): void {
  const context = {
    event: 'request_error',
    ...requestContext(req),
    err,
  };

  logger.error(context, message);
}
