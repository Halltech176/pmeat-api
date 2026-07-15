import { Request, Response } from 'express';
import { RoleNames } from '../../common/constants/app.constants';
import { ApiResponse } from '../../common/responses/api.response';
import { asyncWrapper } from '../../common/utils/app.utils';
import {
  serializeAssessmentCycle,
  serializeAssessmentCycles,
  serializePublicAssessmentCycle,
} from './assessment-cycles.serializer';
import { AssessmentCycleService } from './assessment-cycles.service';

function actorId(req: Request): string {
  return req.currentUser?.id ?? '';
}

function scope(req: Request) {
  return {
    actorId: actorId(req),
    actorRoles: req.currentUserRoleNames,
  };
}

function isAdmin(req: Request): boolean {
  return req.currentUserRoleNames?.includes(RoleNames.ADMIN) ?? false;
}

export const AssessmentCycleController = {
  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentCycleService.getAssessmentCycles(req.query, scope(req));
    return ApiResponse.success(res, {
      message: 'Assessment cycles retrieved successfully.',
      data: serializeAssessmentCycles(result.data, {
        includeStructure: isAdmin(req),
        includeOptionScores: isAdmin(req),
      }),
      meta: result.meta,
    });
  }),

  trash: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentCycleService.getTrashedAssessmentCycles(req.query);
    return ApiResponse.success(res, {
      message: 'Trashed assessment cycles retrieved successfully.',
      data: serializeAssessmentCycles(result.data, {
        includeStructure: false,
        includeOptionScores: true,
      }),
      meta: result.meta,
    });
  }),

  trashDetails: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Trashed assessment cycle details retrieved successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.getTrashedAssessmentCycleById(req.params.id),
        { includeStructure: true, includeOptionScores: true },
      ),
    }),
  ),

  restoreAll: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'All trashed assessment cycles restored successfully.',
      data: await AssessmentCycleService.restoreAllTrashedAssessmentCycles(actorId(req)),
    }),
  ),

  clearTrash: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle trash cleared successfully.',
      data: await AssessmentCycleService.clearAssessmentCycleTrash(actorId(req)),
    }),
  ),

  getById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle details retrieved successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.getAssessmentCycleById(req.params.id, scope(req)),
        { includeOptionScores: isAdmin(req) },
      ),
    }),
  ),

  activeForMe: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentCycleService.getActiveAssessmentCyclesForUser({
      actorId: actorId(req),
      actorRoles: req.currentUserRoleNames,
    });
    return ApiResponse.success(res, {
      message: 'Active assessment cycles available to you retrieved successfully.',
      data: serializeAssessmentCycles(result.data),
      meta: result.meta,
    });
  }),

  create: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message:
        req.body.status === 'ACTIVE'
          ? 'Assessment cycle created and activated successfully.'
          : 'Assessment cycle draft created successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.createAssessmentCycle(req.body, actorId(req)),
        { includeOptionScores: true },
      ),
    }),
  ),

  update: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle updated successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.updateAssessmentCycle(req.params.id, req.body, actorId(req)),
        { includeOptionScores: true },
      ),
    }),
  ),

  importFromCycle: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle role structure imported successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.importRoleStructureFromCycle(
          req.params.id,
          req.body,
          actorId(req),
        ),
        { includeOptionScores: true },
      ),
    }),
  ),

  withdraw: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message:
        'Assessment cycle withdrawn successfully. All participation data has been cleaned up.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.withdrawAssessmentCycle(req.params.id, actorId(req)),
        { includeStructure: false },
      ),
    }),
  ),

  publish: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle published successfully. Eligible participants are being notified.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.publishAssessmentCycle(req.params.id, actorId(req)),
        { includeStructure: false },
      ),
    }),
  ),

  cancel: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle cancelled successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.cancelAssessmentCycle(req.params.id, req.body, actorId(req)),
        { includeStructure: false },
      ),
    }),
  ),

  complete: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle marked as completed successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.completeAssessmentCycle(req.params.id, actorId(req)),
        { includeStructure: false },
      ),
    }),
  ),

  startReview: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle moved under review successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.startAssessmentCycleReview(req.params.id, actorId(req)),
        { includeStructure: false },
      ),
    }),
  ),
  enablePublicShare: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentCycleService.enablePublicShare(req.params.id);
    return ApiResponse.success(res, {
      message: 'Public assessment cycle preview link created successfully.',
      data: {
        shareUrl: result.shareUrl,
        cycle: serializeAssessmentCycle(result.cycle),
      },
    });
  }),
  revokePublicShare: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Public assessment cycle preview link revoked successfully.',
      data: serializeAssessmentCycle(await AssessmentCycleService.revokePublicShare(req.params.id)),
    }),
  ),
  publicPreview: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Shared assessment cycle preview retrieved successfully.',
      data: serializePublicAssessmentCycle(
        await AssessmentCycleService.getPublicPreview(req.params.token),
      ),
    }),
  ),

  myPms: asyncWrapper(async (req: Request, res: Response) => {
    const data = await AssessmentCycleService.getMyPmsForCycle(req.params.id, actorId(req));
    return ApiResponse.success(res, {
      message: 'Your assigned PMs for this cycle retrieved successfully.',
      data,
    });
  }),

  remove: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle draft deleted successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.deleteAssessmentCycle(req.params.id, actorId(req)),
      ),
    }),
  ),

  restore: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle restored successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.restoreAssessmentCycle(req.params.id, actorId(req)),
      ),
    }),
  ),

  permanentlyDelete: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle permanently deleted successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.permanentlyDeleteAssessmentCycle(req.params.id, actorId(req)),
      ),
    }),
  ),

  addSection: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Assessment cycle section added successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.addSection(req.params.id, req.body, actorId(req)),
      ),
    }),
  ),

  updateSection: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle section updated successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.updateSection(req.params.id, req.body, actorId(req)),
      ),
    }),
  ),

  deleteSection: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle section deleted successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.deleteSection(req.params.id, actorId(req)),
      ),
    }),
  ),

  addQuestion: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Assessment cycle question added successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.addQuestions(req.params.id, req.body, actorId(req)),
      ),
    }),
  ),

  updateQuestion: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle question updated successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.updateQuestion(req.params.id, req.body, actorId(req)),
      ),
    }),
  ),

  deleteQuestion: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle question deleted successfully.',
      data: serializeAssessmentCycle(
        await AssessmentCycleService.deleteQuestion(req.params.id, actorId(req)),
      ),
    }),
  ),
};
