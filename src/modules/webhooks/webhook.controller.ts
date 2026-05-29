import { Request, Response } from 'express';
import { ApiResponse } from '../../common/responses/api.response';
import { logger } from '../../common/logging/logger';
import { asyncWrapper } from '../../common/utils/app.utils';

export const WebhookController = {
  safehaven: asyncWrapper(async (req: Request, res: Response) => {
    logger.info(
      {
        event: 'safehaven_webhook_received',
        headers: req.headers,
        body: req.body,
        query: req.query,
        ip: req.ip,
      },
      'SafeHaven webhook received',
    );

    return ApiResponse.success(res, {
      message: 'Webhook received',
      data: { received: true },
    });
  }),
};
