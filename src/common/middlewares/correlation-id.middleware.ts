import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
export const correlationIdMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const header = req.headers['x-correlation-id'];
  const correlationId = Array.isArray(header) ? header[0] : (header ?? uuidv4());
  req.correlationId = correlationId;
  req.startTime = Date.now();
  res.setHeader('X-Correlation-Id', correlationId);
  next();
};
