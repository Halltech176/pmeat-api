import request from 'supertest';
import { createApp } from '../../app';
import { RoleNames } from '../../common/constants/app.constants';
import { prisma } from '../../database/prisma';
import { UserRepository } from '../users/user.repository';
import { RoleRepository } from '../roles/role.repository';
import { createTestUser, getAuthToken } from '../../../tests/helpers/auth.helper';

const app = createApp();

describe('Analytics routes', () => {
  it('returns role-scoped relationship stats for the authenticated user and supports filtering for supervisors', async () => {
    const supervisor = await createTestUser(RoleNames.SUPERVISOR);
    const pm = await createTestUser(RoleNames.PM);
    const onboardedPm = await createTestUser(RoleNames.PM);
    const ba = await createTestUser(RoleNames.BA);
    const lci = await createTestUser(RoleNames.LCI);
    const region = await prisma.region.create({
      data: { name: 'Scoped Analytics Region', code: 'SAR', isDefault: true },
    });

    await prisma.user.updateMany({
      where: { id: { in: [supervisor.id, pm.id, onboardedPm.id, ba.id, lci.id] } },
      data: { regionId: region.id },
    });
    await prisma.user.updateMany({
      where: { id: pm.id },
      data: { supervisorId: supervisor.id },
    });
    await prisma.user.updateMany({
      where: { id: { in: [onboardedPm.id, ba.id, lci.id] } },
      data: {
        onboardedById: supervisor.id,
        onboardedByRole: RoleNames.SUPERVISOR,
      },
    });
    await prisma.user.update({
      where: { id: onboardedPm.id },
      data: {
        status: 'pending',
      },
    });
    await prisma.pmAssignment.createMany({
      data: [
        { pmId: pm.id, assigneeId: ba.id, createdById: supervisor.id },
        { pmId: pm.id, assigneeId: lci.id, createdById: supervisor.id },
      ],
      skipDuplicates: true,
    });

    await request(app)
      .get('/api/v1/analytics/users/me')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.role).toBe(RoleNames.SUPERVISOR);
        expect(res.body.data.summary.totalUsers).toBe(4);
        expect(res.body.data.summary.byStatus).toEqual({
          active: 3,
          pending: 1,
          inactive: 0,
          suspended: 0,
        });
        expect(res.body.data.summary.byRole).toEqual({ PM: 2, BA: 1, LCI: 1 });
        expect(res.body.data.managedPms).toHaveLength(2);
        expect(res.body.data.stakeholders).toHaveLength(2);
      });

    await request(app)
      .get('/api/v1/analytics/users/me?role=PM&status=pending')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.role).toBe(RoleNames.SUPERVISOR);
        expect(res.body.data.summary.totalUsers).toBe(1);
        expect(res.body.data.summary.byStatus).toEqual({
          active: 0,
          pending: 1,
          inactive: 0,
          suspended: 0,
        });
        expect(res.body.data.managedPms).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ id: onboardedPm.id, status: 'pending' }),
          ]),
        );
      });

    await request(app)
      .get('/api/v1/analytics/users/me')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.role).toBe(RoleNames.PM);
        expect(res.body.data.summary).toMatchObject({
          totalAssignedStakeholders: 2,
          totalAssignedBas: 1,
          totalAssignedLcis: 1,
        });
      });

    await request(app)
      .get('/api/v1/analytics/users/me')
      .set('Authorization', `Bearer ${getAuthToken(ba.id, RoleNames.BA)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.role).toBe(RoleNames.BA);
        expect(res.body.data.summary).toMatchObject({
          totalAssignedPms: 1,
        });
        expect(res.body.data.assignedPms).toEqual(
          expect.arrayContaining([expect.objectContaining({ id: pm.id })]),
        );
      });

    await request(app)
      .get('/api/v1/analytics/users/me')
      .set('Authorization', `Bearer ${getAuthToken(lci.id, RoleNames.LCI)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.role).toBe(RoleNames.LCI);
        expect(res.body.data.summary).toMatchObject({
          totalAssignedPms: 1,
        });
      });
  });

  it('returns filterable user totals grouped by status and role', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const supervisorRole = await RoleRepository.create({
      name: RoleNames.SUPERVISOR,
      permissions: [],
    });
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });

    await UserRepository.create({
      firstName: 'Active',
      lastName: 'Supervisor',
      email: 'active-supervisor-analytics@test.com',
      status: 'active',
      roles: [supervisorRole.id],
    });
    await UserRepository.create({
      firstName: 'Pending',
      lastName: 'Pm',
      email: 'pending-pm-analytics@test.com',
      status: 'pending',
      roles: [pmRole.id],
    });

    await request(app)
      .get('/api/v1/analytics/admin/users?role=supervisor')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          filters: { role: RoleNames.SUPERVISOR },
          totalUsers: 1,
          byStatus: { active: 1, pending: 0, inactive: 0, suspended: 0 },
          byRole: { ADMIN: 1, SUPERVISOR: 1, PM: 1, BA: 0, LCI: 0 },
        });
      });
  });

  it('returns a structured validation response for invalid analytics filters', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);

    await request(app)
      .get('/api/v1/analytics/admin/users?role=unknown')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(400)
      .expect((res) => {
        expect(res.body.error).toMatchObject({
          code: 'VALIDATION_ERROR',
          message: 'Validation failed',
        });
        expect(res.body.error.details).toEqual(
          expect.arrayContaining([expect.objectContaining({ field: 'role' })]),
        );
      });
  });

  it('returns assessment flow analytics with normalized role filters', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const region = await prisma.region.create({
      data: { name: 'Analytics Region', code: 'ANL', isDefault: true },
    });
    const pm = await UserRepository.create({
      firstName: 'Portfolio',
      lastName: 'Manager',
      email: 'flow-pm-analytics@test.com',
      status: 'active',
      roles: [pmRole.id],
      regionId: region.id,
    });
    const ba = await UserRepository.create({
      firstName: 'Business',
      lastName: 'Analyst',
      email: 'flow-ba-analytics@test.com',
      status: 'active',
      roles: [baRole.id],
      regionId: region.id,
    });
    const template = await prisma.assessmentTemplate.create({
      data: { name: 'Analytics Flow Template', isActive: true, status: 'ACTIVE' },
    });
    const cycle = await prisma.assessmentCycle.create({
      data: {
        name: 'Analytics Flow Cycle',
        frequency: 'QUARTERLY',
        period: 'Q2',
        year: 2026,
        startDate: new Date('2026-06-01T00:00:00.000Z'),
        endDate: new Date('2026-06-30T23:59:59.999Z'),
        reviewEndDate: new Date('2026-07-05T23:59:59.999Z'),
        roleTemplateIds: { PM: template.id },
        targetRoles: [RoleNames.PM],
        status: 'ACTIVE',
        createdById: admin.id,
      },
    });
    await prisma.assessmentParticipant.create({
      data: {
        assessmentCycleId: cycle.id,
        userId: pm.id,
        role: RoleNames.PM,
        status: 'IN_PROGRESS',
      },
    });
    await prisma.feedbackRequest.create({
      data: {
        assessmentCycleId: cycle.id,
        stakeholderId: ba.id,
        targetPmId: pm.id,
        status: 'PENDING',
        dueAt: new Date('2026-06-20T00:00:00.000Z'),
      },
    });
    await prisma.assessmentAttempt.create({
      data: {
        assessmentCycleId: cycle.id,
        userId: pm.id,
        targetPmId: pm.id,
        audience: 'SELF',
        status: 'IN_PROGRESS',
      },
    });

    await request(app)
      .get('/api/v1/analytics/assessment-flows?role=pm&cycleStatus=active')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.filters).toMatchObject({
          role: RoleNames.PM,
          cycleStatus: 'ACTIVE',
        });
        expect(res.body.data.cycles.total).toBe(1);
        expect(res.body.data.participants.total).toBe(1);
        expect(res.body.data.selfAssessments.total).toBe(1);
        expect(res.body.data.feedbackRequests.total).toBe(0);
      });
  });

  it('filters assessment flow analytics by region', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const [regionA, regionB] = await Promise.all([
      prisma.region.create({ data: { name: 'Analytics Region A', code: 'ANA' } }),
      prisma.region.create({ data: { name: 'Analytics Region B', code: 'ANB' } }),
    ]);
    const [pmA, pmB] = await Promise.all([
      UserRepository.create({
        firstName: 'Region',
        lastName: 'Alpha',
        email: 'flow-region-a@test.com',
        status: 'active',
        roles: [pmRole.id],
        regionId: regionA.id,
      }),
      UserRepository.create({
        firstName: 'Region',
        lastName: 'Beta',
        email: 'flow-region-b@test.com',
        status: 'active',
        roles: [pmRole.id],
        regionId: regionB.id,
      }),
    ]);
    const template = await prisma.assessmentTemplate.create({
      data: { name: 'Analytics Regional Flow Template', isActive: true, status: 'ACTIVE' },
    });
    const cycle = await prisma.assessmentCycle.create({
      data: {
        name: 'Analytics Regional Flow Cycle',
        frequency: 'QUARTERLY',
        period: 'Q2',
        year: 2026,
        startDate: new Date('2026-06-01T00:00:00.000Z'),
        endDate: new Date('2026-06-30T23:59:59.999Z'),
        reviewEndDate: new Date('2026-07-05T23:59:59.999Z'),
        roleTemplateIds: { PM: template.id },
        targetRoles: [RoleNames.PM],
        status: 'ACTIVE',
        createdById: admin.id,
        regions: { create: [{ regionId: regionA.id }] },
      },
    });
    await prisma.assessmentParticipant.createMany({
      data: [
        {
          assessmentCycleId: cycle.id,
          userId: pmA.id,
          role: RoleNames.PM,
          status: 'IN_PROGRESS',
        },
        {
          assessmentCycleId: cycle.id,
          userId: pmB.id,
          role: RoleNames.PM,
          status: 'IN_PROGRESS',
        },
      ],
    });

    await request(app)
      .get(`/api/v1/analytics/assessment-flows?regionId=${regionA.id}`)
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.filters.regionId).toBe(regionA.id);
        expect(res.body.data.cycles.total).toBe(1);
        expect(res.body.data.participants.total).toBe(1);
      });
  });

  it('returns insight analytics for completed PM reports', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const region = await prisma.region.create({
      data: { name: 'Insight Region', code: 'INS', isDefault: true },
    });
    const pm = await UserRepository.create({
      firstName: 'Insight',
      lastName: 'Pm',
      email: 'insight-pm-analytics@test.com',
      status: 'active',
      roles: [pmRole.id],
      regionId: region.id,
    });
    const template = await prisma.assessmentTemplate.create({
      data: { name: 'Analytics Insight Template', isActive: true, status: 'ACTIVE' },
    });
    const cycle = await prisma.assessmentCycle.create({
      data: {
        name: 'Analytics Insight Cycle',
        frequency: 'QUARTERLY',
        period: 'Q2',
        year: 2026,
        startDate: new Date('2026-06-01T00:00:00.000Z'),
        endDate: new Date('2026-06-30T23:59:59.999Z'),
        reviewEndDate: new Date('2026-07-05T23:59:59.999Z'),
        roleTemplateIds: { PM: template.id },
        targetRoles: [RoleNames.PM],
        status: 'COMPLETED',
        createdById: admin.id,
      },
    });
    const result = await prisma.assessmentResult.create({
      data: {
        assessmentCycleId: cycle.id,
        pmId: pm.id,
        status: 'COMPLETED',
        overallScore: 88,
        overallClassification: 'STRONG',
        responseCount: 4,
        stakeholderCount: 1,
        executiveSummary: 'Strong delivery.',
        generatedAt: new Date('2026-06-12T12:00:00.000Z'),
      },
    });
    await prisma.assessmentInsight.create({
      data: {
        assessmentResultId: result.id,
        type: 'STRENGTH',
        title: 'Great communication',
        narrative: 'Clear and concise updates.',
        evidence: [],
        confidence: 92,
        order: 1,
      },
    });
    await prisma.developmentRecommendation.create({
      data: {
        assessmentResultId: result.id,
        title: 'Keep the cadence',
        rationale: 'Maintain consistency.',
        action: 'Continue monthly reviews.',
        successMeasure: 'Monthly reviews recorded.',
        priority: 'MEDIUM',
        order: 1,
      },
    });
    await prisma.partnershipHealthResult.create({
      data: {
        assessmentResultId: result.id,
        classification: 'STABLE',
        narrative: 'Stable partnership.',
        dimensions: [],
      },
    });
    await prisma.riskAlert.create({
      data: {
        assessmentResultId: result.id,
        severity: 'HIGH',
        title: 'Escalation risk',
        description: 'A dependency needs follow-up.',
        evidence: [],
      },
    });

    await request(app)
      .get('/api/v1/analytics/insights?role=PM')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.filters.role).toBe(RoleNames.PM);
        expect(res.body.data.results.totalCompleted).toBe(1);
        expect(res.body.data.insights.total).toBe(1);
        expect(res.body.data.recommendations.total).toBe(1);
        expect(res.body.data.risks.open).toBe(1);
      });
  });

  it('returns a PM self-assessment summary with draft recommendations for a cycle', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const pm = await createTestUser(RoleNames.PM);
    const region = await prisma.region.create({
      data: { name: 'Self Result Region', code: 'SRR', isDefault: true },
    });
    await prisma.user.updateMany({
      where: { id: { in: [admin.id, pm.id] } },
      data: { regionId: region.id },
    });
    const template = await prisma.assessmentTemplate.create({
      data: { name: 'Self Result Template', isActive: true, status: 'ACTIVE' },
    });
    const cycle = await prisma.assessmentCycle.create({
      data: {
        name: 'Self Result Cycle',
        frequency: 'QUARTERLY',
        period: 'Q2',
        year: 2026,
        startDate: new Date('2026-06-01T00:00:00.000Z'),
        endDate: new Date('2026-06-30T23:59:59.999Z'),
        reviewEndDate: new Date('2026-07-05T23:59:59.999Z'),
        roleTemplateIds: { PM: template.id },
        targetRoles: [RoleNames.PM],
        status: 'ACTIVE',
        createdById: admin.id,
      },
    });
    const section = await prisma.assessmentCycleSection.create({
      data: {
        cycleId: cycle.id,
        title: 'Communication',
        order: 1,
        audience: 'SELF',
      },
    });
    const question = await prisma.assessmentCycleQuestion.create({
      data: {
        cycleSectionId: section.id,
        questionText: 'How strong is your communication?',
        questionType: 'RATING',
        isRequired: true,
        requiresNarrative: true,
        order: 1,
        scaleSize: 5,
        options: {
          create: [
            { label: 'Very Poor', value: 'very_poor', score: 1, order: 1 },
            { label: 'Poor', value: 'poor', score: 2, order: 2 },
            { label: 'Average', value: 'average', score: 3, order: 3 },
            { label: 'Good', value: 'good', score: 4, order: 4 },
            { label: 'Excellent', value: 'excellent', score: 5, order: 5 },
          ],
        },
      },
    });
    await prisma.assessmentParticipant.create({
      data: {
        assessmentCycleId: cycle.id,
        userId: pm.id,
        role: RoleNames.PM,
        status: 'SUBMITTED',
        startedAt: new Date('2026-06-11T12:19:13.779Z'),
        submittedAt: new Date('2026-06-11T15:55:06.429Z'),
      },
    });
    const attempt = await prisma.assessmentAttempt.create({
      data: {
        assessmentCycleId: cycle.id,
        userId: pm.id,
        audience: 'SELF',
        status: 'SUBMITTED',
        startedAt: new Date('2026-06-11T12:19:13.748Z'),
        submittedAt: new Date('2026-06-11T15:55:06.371Z'),
      },
    });
    await prisma.assessmentResponse.create({
      data: {
        assessmentAttemptId: attempt.id,
        cycleQuestionId: question.id,
        ratingValue: 3,
        narrativeEvidence: 'I communicate clearly with partners but can improve follow-through.',
        aiValidationStatus: 'PASSED',
        aiValidationSummary: 'Looks good.',
        aiFollowUps: [],
      },
    });
    await prisma.learningResource.create({
      data: {
        title: 'Communication Fundamentals',
        provider: 'PMEAT Academy',
        url: 'https://example.com/communication',
        resourceType: 'COURSE',
        competencyTags: ['communication-and-collaboration'],
        isActive: true,
      },
    });

    await request(app)
      .get(`/api/v1/analytics/pm/self-assessment/${cycle.id}`)
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.assessmentCycle).toMatchObject({
          id: cycle.id,
          status: 'ACTIVE',
        });
        expect(res.body.data.attempt).toMatchObject({
          id: attempt.id,
          status: 'SUBMITTED',
        });
        expect(res.body.data.basedOn).toEqual(['SELF']);
        expect(res.body.data.isDraftAnalysis).toBe(true);
        expect(res.body.data.finalReportAvailable).toBe(false);
        expect(res.body.data.overallClassification).toBe('DEVELOPING');
        expect(res.body.data.competencies).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              competencyKey: 'communication-and-collaboration',
              selfScore: 60,
            }),
          ]),
        );
        expect(res.body.data.recommendations).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              competencyKey: 'communication-and-collaboration',
              priority: 'MEDIUM',
              resources: expect.arrayContaining([
                expect.objectContaining({ title: 'Communication Fundamentals' }),
              ]),
            }),
          ]),
        );
      });

    await request(app)
      .get('/api/v1/analytics/pm/me')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.latestResult).toBeNull();
        expect(res.body.data.resultStatus).toBe('WAITING_FOR_SUPERVISOR_COMMENTARY');
        expect(res.body.data.latestSelfAssessment).toMatchObject({
          assessmentCycle: { id: cycle.id },
          attempt: { id: attempt.id, status: 'SUBMITTED' },
          basedOn: ['SELF'],
          isDraftAnalysis: true,
        });
      });

    await prisma.assessmentResponse.update({
      where: {
        id: (
          await prisma.assessmentResponse.findFirstOrThrow({
            where: { assessmentAttemptId: attempt.id },
            select: { id: true },
          })
        ).id,
      },
      data: { ratingValue: 5 },
    });

    await request(app)
      .get(`/api/v1/analytics/pm/self-assessment/${cycle.id}`)
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.overallClassification).toBe('EXCEPTIONAL');
        expect(res.body.data.recommendations).toEqual([]);
      });
  });
});
