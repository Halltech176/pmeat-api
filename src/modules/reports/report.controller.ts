import { Request, Response } from 'express';
import { ApiResponse } from '../../common/responses/api.response';
import { asyncWrapper } from '../../common/utils/app.utils';
import { serializeReport, serializeReports } from './report.serializer';
import { ReportService } from './report.service';
import {
  competencyTagValues,
  learningResourceTypeValues,
} from '../../common/constants/learning-resource.constants';

function scope(req: Request) {
  return {
    actorId: req.currentUser?.id ?? '',
    actorRoles: req.currentUserRoleNames,
  };
}

export const ReportController = {
  resourceMetadata: asyncWrapper(async (_req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Learning resource metadata retrieved successfully.',
      data: {
        competencyTags: competencyTagValues,
        resourceTypes: learningResourceTypeValues,
      },
    }),
  ),
  generate: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Assessment report generated successfully.',
      data: serializeReport(
        await ReportService.generate(req.body, scope(req)),
        req.currentUserRoleNames,
      ),
    }),
  ),
  generateBulk: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment report batch processed.',
      data: await ReportService.generateBulk(req.body, scope(req)),
    }),
  ),

  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await ReportService.list(req.query, scope(req));
    return ApiResponse.success(res, {
      message: 'Assessment reports retrieved successfully.',
      data: serializeReports(result.data, req.currentUserRoleNames),
      meta: result.meta,
    });
  }),

  getById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment report retrieved successfully.',
      data: serializeReport(
        await ReportService.getById(req.params.id, scope(req)),
        req.currentUserRoleNames,
      ),
    }),
  ),

  getByCycleAndPm: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment report retrieved successfully.',
      data: serializeReport(
        await ReportService.getByCycleAndPm(req.params.cycleId, req.params.pmId, scope(req)),
        req.currentUserRoleNames,
      ),
    }),
  ),

  listCommentaries: asyncWrapper(async (req: Request, res: Response) => {
    const result = await ReportService.listCommentaries(req.query, scope(req));
    return ApiResponse.success(res, {
      message: 'Supervisor commentary tasks retrieved successfully.',
      data: result.data,
      meta: result.meta,
    });
  }),

  saveCommentary: asyncWrapper(async (req: Request, res: Response) => {
    const result = await ReportService.saveCommentary(req.params.id, req.body, scope(req));
    return ApiResponse.success(res, {
      message:
        req.body.submit || req.body.generateReport
          ? 'Supervisor commentary submitted and report generated successfully.'
          : 'Supervisor commentary draft saved successfully.',
      data: {
        ...result,
        report: result.report
          ? serializeReport(result.report, req.currentUserRoleNames)
          : result.report,
      },
    });
  }),

  updateRecommendation: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Report recommendation updated successfully.',
      data: await ReportService.updateRecommendation(
        req.params.id,
        req.params.recommendationId,
        req.body,
        scope(req),
      ),
    }),
  ),

  updateRecommendedResource: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Recommended learning resource updated successfully.',
      data: await ReportService.updateRecommendedResource(
        req.params.id,
        req.params.recommendationId,
        req.params.resourceId,
        req.body,
        scope(req),
      ),
    }),
  ),

  approve: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment report approved and queued for delivery to the PM.',
      data: serializeReport(
        await ReportService.approve(req.params.id, scope(req)),
        req.currentUserRoleNames,
      ),
    }),
  ),

  acknowledgeRisk: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Risk alert acknowledged successfully.',
      data: await ReportService.acknowledgeRisk(req.params.id, scope(req)),
    }),
  ),

  listResources: asyncWrapper(async (req: Request, res: Response) => {
    const result = await ReportService.listResources(req.query);
    return ApiResponse.success(res, {
      message: 'Learning resources retrieved successfully.',
      data: result.data,
      meta: result.meta,
    });
  }),

  createResource: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Learning resource created successfully.',
      data: await ReportService.createResource(req.body, scope(req)),
    }),
  ),

  updateResource: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Learning resource updated successfully.',
      data: await ReportService.updateResource(req.params.id, req.body, scope(req)),
    }),
  ),

  deleteResource: asyncWrapper(async (req: Request, res: Response) => {
    await ReportService.deleteResource(req.params.id, scope(req));
    return ApiResponse.noContent(res);
  }),
};
