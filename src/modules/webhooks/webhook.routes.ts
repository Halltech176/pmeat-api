import { Router } from 'express';
import { WebhookController } from './webhook.controller';

export const webhookRoutes = Router();

webhookRoutes.post('/safehaven', WebhookController.safehaven);
webhookRoutes.get('/safehaven', WebhookController.safehaven);
