import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { WorkspaceController } from './workspace.controller';

export const workspaceRoutes = Router();
workspaceRoutes.use(authenticate);
workspaceRoutes.get('/me', authorize('workspaces.read'), WorkspaceController.me);
