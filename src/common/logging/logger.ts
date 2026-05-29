import pino from 'pino';
import pinoHttp from 'pino-http';
import { Request, Response } from 'express';
import { appConfig, loggingConfig } from '../../config';
import type {} from '../types/express';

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

function buildTransportTargets(): pino.TransportTargetOptions[] {
  const targets: pino.TransportTargetOptions[] = [];

  if (loggingConfig.transports.includes('console')) {
    targets.push(
      appConfig.isDevelopment
        ? {
            target: 'pino-pretty',
            level: loggingConfig.level,
            options: {
              colorize: true,
              translateTime: 'SYS:standard',
              ignore: 'pid,hostname',
            },
          }
        : {
            target: 'pino/file',
            level: loggingConfig.level,
            options: { destination: 1 },
          },
    );
  }

  if (loggingConfig.transports.includes('file')) {
    targets.push({
      target: 'pino-roll',
      level: loggingConfig.level,
      options: {
        file: loggingConfig.file.path,
        frequency: loggingConfig.file.frequency,
        size: loggingConfig.file.size,
        dateFormat: loggingConfig.file.dateFormat,
        mkdir: true,
        limit: {
          count: loggingConfig.file.retain,
          removeOtherLogFiles: false,
        },
      },
    });
  }

  if (loggingConfig.transports.includes('betterstack') && loggingConfig.betterStack.sourceToken) {
    targets.push({
      target: '@logtail/pino',
      level: loggingConfig.level,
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
    });
  }

  return targets;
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

  const targets = buildTransportTargets();
  return targets.length > 0 ? pino(options, pino.transport({ targets })) : pino(options);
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
