import request from 'supertest';
import { createApp } from '../../app';
import { RoleNames } from '../../common/constants/app.constants';
import { prisma } from '../../database/prisma';
import { EmailService } from '../../email/email.service';
import { JobEvents } from '../../jobs/job.types';
import { dispatchOutboxEvent } from '../../jobs/outbox.dispatcher';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { OutboxService } from '../outbox/outbox.service';
import { createTestUser, getAuthToken } from '../../../tests/helpers/auth.helper';
import { ReportAiService } from './report.ai';

const app = createApp();

describe('Report, workspace, analytics, and export routes', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('scopes report scores by role and exports a PM report as PDF', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const pm = await createTestUser(RoleNames.PM);
    const region = await prisma.region.create({
      data: { name: 'Report Region', code: 'REPORT', isDefault: true },
    });
    await prisma.user.updateMany({
      where: { id: { in: [admin.id, pm.id] } },
      data: { regionId: region.id },
    });
    const template = await prisma.assessmentTemplate.create({
      data: { name: 'Report Template', isActive: true, status: 'ACTIVE' },
    });
    const cycle = await prisma.assessmentCycle.create({
      data: {
        name: 'Report Cycle',
        frequency: 'QUARTERLY',
        period: 'Q3',
        year: new Date(Date.now() - 172_800_000).getUTCFullYear(),
        startDate: new Date(Date.now() - 172_800_000),
        endDate: new Date(Date.now() - 86_400_000),
        reviewEndDate: new Date(Date.now() + 86_400_000),
        roleTemplateIds: { PM: template.id },
        targetRoles: [RoleNames.PM],
        status: 'CLOSED',
        createdById: admin.id,
      },
    });
    const result = await prisma.assessmentResult.create({
      data: {
        assessmentCycleId: cycle.id,
        pmId: pm.id,
        status: 'COMPLETED',
        overallScore: 82,
        overallClassification: 'STRONG',
        responseCount: 5,
        stakeholderCount: 2,
        executiveSummary:
          'The PM demonstrates strong partnership delivery with a focused development opportunity.',
        generatedAt: new Date(),
        approvedAt: new Date(),
        competencies: {
          create: {
            competencyKey: 'communication',
            competencyName: 'Communication',
            selfScore: 85,
            stakeholderScore: 80,
            combinedScore: 82,
            classification: 'STRONG',
            alignmentGap: 5,
            evidenceCount: 5,
            order: 1,
          },
        },
        insights: {
          create: {
            type: 'STRENGTH',
            title: 'Clear communication',
            narrative: 'Submitted evidence consistently demonstrates clear communication.',
            competencyKey: 'communication',
            evidence: [
              {
                audience: 'STAKEHOLDER',
                question: 'How clearly did the PM communicate?',
                narrative: 'The PM communicated clearly.',
                score: 80,
              },
            ],
            confidence: 90,
            order: 1,
          },
        },
        recommendations: {
          create: {
            title: 'Deepen strategic communication',
            rationale: 'Build on an established strength.',
            action: 'Document communication outcomes in monthly partnership reviews.',
            successMeasure: 'Three documented reviews are completed.',
            competencyKey: 'communication',
            priority: 'MEDIUM',
            order: 1,
          },
        },
        partnershipHealth: {
          create: {
            classification: 'STABLE',
            alignmentScore: 95,
            narrative: 'The partnership is stable.',
            dimensions: [],
          },
        },
      },
    });

    await request(app)
      .get(`/api/v1/reports/${result.id}`)
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.overallClassification).toBe('STRONG');
        expect(res.body.data.overallScore).toBe(82);
        expect(res.body.data.competencies[0].combinedScore).toBe(82);
        expect(res.body.data.competencies[0].selfScore).toBe(85);
        expect(res.body.data.competencies[0].stakeholderScore).toBe(80);
        expect(res.body.data.competencies[0].lciScore).toBeNull();
        expect(res.body.data.competencies[0].baScore).toBeNull();
        expect(res.body.data.insights[0].evidence).toBeUndefined();
      });

    await request(app)
      .get(`/api/v1/reports/${result.id}`)
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => expect(res.body.data.overallScore).toBe(82));

    await request(app)
      .post('/api/v1/reports/generate')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .set('Idempotency-Key', 'duplicate-report-generation')
      .send({ assessmentCycleId: cycle.id, pmId: pm.id })
      .expect(409)
      .expect((res) =>
        expect(res.body.error.message).toBe(
          'A completed report already exists for this PM and assessment cycle.',
        ),
      );

    await request(app)
      .post('/api/v1/reports/generate/bulk')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .set('Idempotency-Key', 'bulk-report-generation')
      .send({ assessmentCycleId: cycle.id, pmIds: [pm.id] })
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          requestedCount: 1,
          generatedCount: 0,
          skippedCount: 1,
          failedCount: 0,
        });
      });

    await request(app)
      .get('/api/v1/workspaces/me')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.role).toBe(RoleNames.PM);
        expect(res.body.data.latestResult).toBeUndefined();
      });

    await request(app)
      .get('/api/v1/analytics/pm/me')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.latestResult.overallClassification).toBe('STRONG');
        expect(res.body.data.latestResult.overallScore).toBe(82);
      });

    await request(app)
      .get('/api/v1/analytics/admin/overview')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(403);

    await request(app)
      .get('/api/v1/analytics/admin/overview')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.resultsByClassification).toEqual(
          expect.arrayContaining([expect.objectContaining({ overallClassification: 'STRONG' })]),
        );
      });

    await request(app)
      .get('/api/v1/dashboards/me')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(404);

    BackgroundJobService.clearRecordedEvents();

    const exported = await request(app)
      .post('/api/v1/report-exports')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .set('Idempotency-Key', 'report-export-pdf')
      .send({ assessmentResultId: result.id, format: 'PDF' })
      .expect(201);
    expect(exported.body.data).toEqual(
      expect.objectContaining({
        storageUrl: expect.stringContaining('mock-storage.local/'),
        previewUrl: expect.stringContaining(
          `/api/v1/report-exports/${exported.body.data.id}/download?disposition=inline`,
        ),
        downloadUrl: expect.stringContaining(
          `/api/v1/report-exports/${exported.body.data.id}/download`,
        ),
      }),
    );

    const pdfDownload = await request(app)
      .get(`/api/v1/report-exports/${exported.body.data.id}/download`)
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect('Content-Type', /application\/pdf/)
      .expect(200);
    const pdf = Buffer.isBuffer(pdfDownload.body)
      ? pdfDownload.body
      : Buffer.from(pdfDownload.text, 'binary');
    const pageCount = pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 0;
    expect(pageCount).toBeGreaterThan(0);
    expect(pageCount).toBeLessThan(10);
    expect(
      BackgroundJobService.recordedEvents().filter((event) => event.event === JobEvents.SEND_EMAIL),
    ).toEqual([
      expect.objectContaining({
        event: JobEvents.SEND_EMAIL,
        sideEffects: expect.objectContaining({
          email: expect.objectContaining({
            type: 'report_ready',
            to: pm.email,
            attachments: [
              expect.objectContaining({
                filename: expect.stringMatching(/\.pdf$/),
                contentType: 'application/pdf',
                contentBase64: expect.stringMatching(/^JVBER/),
              }),
            ],
          }),
        }),
      }),
    ]);

    await request(app)
      .post('/api/v1/report-exports')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .set('Idempotency-Key', 'report-export-csv-private')
      .send({ assessmentResultId: result.id, format: 'CSV' })
      .expect(201);

    await request(app)
      .post('/api/v1/report-exports')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .set('Idempotency-Key', 'report-export-xlsx-private')
      .send({ assessmentResultId: result.id, format: 'XLSX' })
      .expect(201);

    const emailedExports = BackgroundJobService.recordedEvents()
      .filter((event) => event.event === JobEvents.SEND_EMAIL)
      .map((event) => event.sideEffects.email);
    expect(emailedExports).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          to: pm.email,
          attachments: [expect.objectContaining({ contentType: 'application/pdf' })],
        }),
        expect.objectContaining({
          to: pm.email,
          attachments: [expect.objectContaining({ contentType: 'text/csv' })],
        }),
        expect.objectContaining({
          to: pm.email,
          attachments: [
            expect.objectContaining({
              contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            }),
          ],
        }),
      ]),
    );

    const jsonExport = await request(app)
      .post('/api/v1/report-exports')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .set('Idempotency-Key', 'report-export-json-private')
      .send({ assessmentResultId: result.id, format: 'JSON' })
      .expect(201);
    expect(jsonExport.body.data.storageUrl).toContain('mock-storage.local/');

    await request(app)
      .get(`/api/v1/report-exports/${jsonExport.body.data.id}/download`)
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect('Content-Type', /application\/json/)
      .expect(200)
      .expect((res) => {
        const report = JSON.parse(Buffer.isBuffer(res.body) ? res.body.toString('utf8') : res.text);
        expect(report.insights[0].evidence).toBeUndefined();
      });
    expect(
      BackgroundJobService.recordedEvents().filter((event) => event.event === JobEvents.SEND_EMAIL),
    ).toHaveLength(3);
  });

  it('keeps a generated report private until the supervisor edits and approves it', async () => {
    jest
      .spyOn(ReportAiService, 'analyze')
      .mockRejectedValue(new Error('Use deterministic analysis'));
    const admin = await createTestUser(RoleNames.ADMIN);
    const supervisor = await createTestUser(RoleNames.SUPERVISOR);
    const pm = await createTestUser(RoleNames.PM);
    const region = await prisma.region.create({
      data: { name: 'Generated Report Region', code: 'GRR', isDefault: true },
    });
    await prisma.user.updateMany({
      where: { id: { in: [admin.id, supervisor.id, pm.id] } },
      data: { regionId: region.id },
    });
    await prisma.user.update({
      where: { id: pm.id },
      data: { supervisorId: supervisor.id },
    });
    const template = await prisma.assessmentTemplate.create({
      data: { name: 'Generated Report Template', isActive: true, status: 'ACTIVE' },
    });
    const cycle = await prisma.assessmentCycle.create({
      data: {
        name: 'Generated Report Cycle',
        frequency: 'QUARTERLY',
        period: 'Q3',
        year: new Date(Date.now() - 172_800_000).getUTCFullYear(),
        startDate: new Date(Date.now() - 172_800_000),
        endDate: new Date(Date.now() - 86_400_000),
        reviewEndDate: new Date(Date.now() + 86_400_000),
        roleTemplateIds: { PM: template.id },
        targetRoles: [RoleNames.PM],
        status: 'CLOSED',
        createdById: admin.id,
      },
    });
    const section = await prisma.assessmentCycleSection.create({
      data: { cycleId: cycle.id, title: 'Communication', audience: 'SELF', order: 1 },
    });
    const question = await prisma.assessmentCycleQuestion.create({
      data: {
        cycleSectionId: section.id,
        questionText: 'How effectively did you communicate?',
        questionType: 'RATING',
        scaleSize: 5,
        order: 1,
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
    const attempt = await prisma.assessmentAttempt.create({
      data: {
        assessmentCycleId: cycle.id,
        userId: pm.id,
        audience: 'SELF',
        status: 'SUBMITTED',
        submittedAt: new Date(),
      },
    });
    await prisma.assessmentResponse.create({
      data: {
        assessmentAttemptId: attempt.id,
        cycleQuestionId: question.id,
        ratingValue: 4,
        narrativeEvidence: 'I consistently documented decisions and followed up with partners.',
      },
    });
    await prisma.supervisorCommentary.create({
      data: {
        assessmentCycleId: cycle.id,
        pmId: pm.id,
        supervisorId: supervisor.id,
        status: 'SUBMITTED',
        commentary:
          'The PM communicates consistently and should continue strengthening strategic planning.',
        submittedAt: new Date(),
      },
    });
    await prisma.learningResource.create({
      data: {
        title: 'Communication Practice Guide',
        provider: 'PMEAT Academy',
        url: 'https://example.com/communication-guide',
        resourceType: 'GUIDE',
        competencyTags: ['communication'],
        createdById: admin.id,
      },
    });

    const generated = await request(app)
      .post('/api/v1/reports/generate')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .set('Idempotency-Key', 'fresh-report-generation')
      .send({ assessmentCycleId: cycle.id, pmId: pm.id })
      .expect(201);

    expect(generated.body.data.status).toBe('COMPLETED');
    expect(generated.body.data.executiveSummary).toContain('your self-assessment');
    expect(generated.body.data.executiveSummary).not.toContain('the PM');
    const generationEvents = await prisma.outboxEvent.findMany({
      where: { aggregateId: generated.body.data.id },
      orderBy: { type: 'asc' },
    });
    expect(generationEvents).toHaveLength(1);
    expect(generationEvents[0]).toMatchObject({ type: 'AUDIT_LOG_DELIVERY' });
    expect(generated.body.data.approvedAt).toBeNull();

    await request(app)
      .get(`/api/v1/reports/${generated.body.data.id}`)
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(404);

    const recommendation = generated.body.data.recommendations[0];
    const resource = recommendation.resources[0];
    await request(app)
      .patch(`/api/v1/reports/${generated.body.data.id}/recommendations/${recommendation.id}`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .send({ action: 'Run a documented communication review every month.' })
      .expect(200)
      .expect((res) =>
        expect(res.body.data.action).toBe('Run a documented communication review every month.'),
      );
    await request(app)
      .patch(
        `/api/v1/reports/${generated.body.data.id}/recommendations/${recommendation.id}/resources/${resource.id}`,
      )
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .send({ title: 'Supervisor-selected Communication Guide' })
      .expect(200)
      .expect((res) => expect(res.body.data.title).toBe('Supervisor-selected Communication Guide'));

    const approved = await request(app)
      .post(`/api/v1/reports/${generated.body.data.id}/approve`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .set('Idempotency-Key', 'approve-fresh-report')
      .expect(200);
    expect(approved.body.data.approvedAt).toBeTruthy();

    await request(app)
      .get(`/api/v1/reports/${generated.body.data.id}`)
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.recommendations[0].action).toBe(
          'Run a documented communication review every month.',
        );
        expect(res.body.data.recommendations[0].resources[0].title).toBe(
          'Supervisor-selected Communication Guide',
        );
      });

    const events = await prisma.outboxEvent.findMany({
      where: { aggregateId: generated.body.data.id },
      orderBy: { type: 'asc' },
    });
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'REPORT_READY_EMAIL', status: 'PENDING' }),
        expect.objectContaining({ type: 'REPORT_READY_NOTIFICATION', status: 'PENDING' }),
        expect.objectContaining({ type: 'REPORT_SUPERVISOR_CONFIRMATION', status: 'PENDING' }),
      ]),
    );

    const emailSpy = jest.spyOn(EmailService, 'send');
    const delivery = await OutboxService.processPending(dispatchOutboxEvent);
    expect(delivery).toMatchObject({ claimed: 5, completed: 5, retried: 0, failed: 0 });
    expect(emailSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'report_ready',
        to: pm.email,
        attachments: [
          expect.objectContaining({
            contentType: 'application/pdf',
            contentBase64: expect.stringMatching(/^JVBER/),
          }),
        ],
      }),
    );
    await expect(
      prisma.notification.count({
        where: {
          userId: pm.id,
          type: 'report_ready',
          entityId: generated.body.data.id,
        },
      }),
    ).resolves.toBe(1);
    expect(emailSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'supervisor_results_published',
        to: supervisor.email,
      }),
    );
    await expect(
      prisma.outboxEvent.count({
        where: { aggregateId: generated.body.data.id, status: 'COMPLETED' },
      }),
    ).resolves.toBe(5);

    await request(app)
      .post('/api/v1/reports/generate')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .set('Idempotency-Key', 'fresh-report-generation-duplicate')
      .send({ assessmentCycleId: cycle.id, pmId: pm.id })
      .expect(409);
  });

  it('generates a stakeholder-only report when coverage is sufficient and marks self-assessment missing', async () => {
    jest
      .spyOn(ReportAiService, 'analyze')
      .mockRejectedValue(new Error('Use deterministic analysis'));
    const admin = await createTestUser(RoleNames.ADMIN);
    const supervisor = await createTestUser(RoleNames.SUPERVISOR);
    const pm = await createTestUser(RoleNames.PM);
    const lci = await createTestUser(RoleNames.LCI);
    const region = await prisma.region.create({
      data: { name: 'Stakeholder Only Region', code: 'SOR', isDefault: true },
    });
    await prisma.user.updateMany({
      where: { id: { in: [admin.id, supervisor.id, pm.id, lci.id] } },
      data: { regionId: region.id },
    });
    await prisma.user.update({
      where: { id: pm.id },
      data: { supervisorId: supervisor.id, status: 'pending' },
    });
    const cycle = await prisma.assessmentCycle.create({
      data: {
        name: 'Stakeholder Only Cycle',
        frequency: 'QUARTERLY',
        period: 'Q3',
        year: new Date().getUTCFullYear(),
        startDate: new Date(Date.now() - 172_800_000),
        endDate: new Date(Date.now() - 86_400_000),
        reviewEndDate: new Date(Date.now() + 86_400_000),
        roleTemplateIds: {},
        targetRoles: [RoleNames.PM, RoleNames.LCI],
        status: 'CLOSED',
        createdById: admin.id,
      },
    });
    const section = await prisma.assessmentCycleSection.create({
      data: {
        cycleId: cycle.id,
        title: 'Stakeholder Communication',
        audience: 'STAKEHOLDER',
        targetRole: RoleNames.LCI,
        order: 1,
      },
    });
    const question = await prisma.assessmentCycleQuestion.create({
      data: {
        cycleSectionId: section.id,
        questionText: 'How effectively did the PM communicate?',
        questionType: 'RATING',
        scaleSize: 5,
        order: 1,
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
    const stakeholderAttempt = await prisma.assessmentAttempt.create({
      data: {
        assessmentCycleId: cycle.id,
        userId: lci.id,
        targetPmId: pm.id,
        audience: 'STAKEHOLDER',
        respondentRole: RoleNames.LCI,
        status: 'SUBMITTED',
        submittedAt: new Date(),
        totalScore: 4,
        averageScore: 80,
        maxScore: 5,
      },
    });
    await prisma.assessmentResponse.create({
      data: {
        assessmentAttemptId: stakeholderAttempt.id,
        cycleQuestionId: question.id,
        ratingValue: 4,
        narrativeEvidence: 'The PM consistently documented decisions and followed up clearly.',
      },
    });
    await prisma.supervisorCommentary.create({
      data: {
        assessmentCycleId: cycle.id,
        pmId: pm.id,
        supervisorId: supervisor.id,
        status: 'SUBMITTED',
        commentary:
          'Stakeholder evidence is sufficient to prepare a focused development report for this cycle.',
        submittedAt: new Date(),
      },
    });

    await request(app)
      .post('/api/v1/reports/generate')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .set('Idempotency-Key', 'stakeholder-only-report')
      .send({ assessmentCycleId: cycle.id, pmId: pm.id })
      .expect(201)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          status: 'COMPLETED',
          pmSelfAssessmentScore: null,
          selfAssessmentStatus: 'MISSING',
          lciAverageScore: 80,
          finalPhiScore: 80,
        });
        expect(res.body.data.executiveSummary).toContain('self-assessment was not submitted');
      });
  });

  it('allows commentary only after closure and includes submitted BA/LCI participants', async () => {
    jest
      .spyOn(ReportAiService, 'analyze')
      .mockRejectedValue(new Error('Use deterministic analysis'));
    const admin = await createTestUser(RoleNames.ADMIN);
    const supervisor = await createTestUser(RoleNames.SUPERVISOR);
    const pm = await createTestUser(RoleNames.PM);
    const ba = await createTestUser(RoleNames.BA);
    const lci = await createTestUser(RoleNames.LCI);
    const region = await prisma.region.create({
      data: { name: 'Commentary Region', code: 'CMT', isDefault: true },
    });
    await prisma.user.updateMany({
      where: { id: { in: [admin.id, supervisor.id, pm.id, ba.id, lci.id] } },
      data: { regionId: region.id },
    });
    await prisma.user.update({
      where: { id: pm.id },
      data: { supervisorId: supervisor.id },
    });
    await prisma.pmAssignment.createMany({
      data: [
        { pmId: pm.id, assigneeId: ba.id, createdById: supervisor.id },
        { pmId: pm.id, assigneeId: lci.id, createdById: supervisor.id },
      ],
      skipDuplicates: true,
    });
    const cycle = await prisma.assessmentCycle.create({
      data: {
        name: 'Active Commentary Cycle',
        frequency: 'QUARTERLY',
        period: 'Q3',
        year: new Date(Date.now() - 86_400_000).getUTCFullYear(),
        startDate: new Date(Date.now() - 86_400_000),
        endDate: new Date(Date.now() + 86_400_000),
        reviewEndDate: new Date(Date.now() + 172_800_000),
        targetRoles: [RoleNames.PM, RoleNames.BA, RoleNames.LCI],
        roleTemplateIds: {},
        status: 'ACTIVE',
        createdById: admin.id,
      },
    });
    const commentary = await prisma.supervisorCommentary.create({
      data: {
        assessmentCycleId: cycle.id,
        pmId: pm.id,
        supervisorId: supervisor.id,
      },
    });
    await prisma.assessmentAttempt.create({
      data: {
        assessmentCycleId: cycle.id,
        userId: pm.id,
        audience: 'SELF',
        status: 'SUBMITTED',
        submittedAt: new Date(),
      },
    });
    await prisma.assessmentAttempt.createMany({
      data: [
        {
          assessmentCycleId: cycle.id,
          userId: ba.id,
          targetPmId: pm.id,
          audience: 'STAKEHOLDER',
          respondentRole: RoleNames.BA,
          status: 'SUBMITTED',
          submittedAt: new Date(),
        },
        {
          assessmentCycleId: cycle.id,
          userId: lci.id,
          targetPmId: pm.id,
          audience: 'STAKEHOLDER',
          respondentRole: RoleNames.LCI,
          status: 'SUBMITTED',
          submittedAt: new Date(),
        },
      ],
    });

    await request(app)
      .get('/api/v1/reports/commentaries')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: commentary.id,
              participants: expect.objectContaining({
                pm: expect.objectContaining({
                  user: expect.objectContaining({ id: pm.id }),
                }),
                stakeholders: expect.arrayContaining([
                  expect.objectContaining({
                    user: expect.objectContaining({ id: ba.id, roles: [RoleNames.BA] }),
                  }),
                  expect.objectContaining({
                    user: expect.objectContaining({ id: lci.id, roles: [RoleNames.LCI] }),
                  }),
                ]),
              }),
            }),
          ]),
        );
      });

    await request(app)
      .patch(`/api/v1/reports/commentaries/${commentary.id}`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .send({
        commentary:
          'The submitted PM, BA, and LCI evidence is clear. Keep using concrete examples and close the loop on follow-up actions.',
        submit: false,
      })
      .expect(422);

    await prisma.assessmentCycle.update({
      where: { id: cycle.id },
      data: { status: 'CLOSED', closedAt: new Date(), closedById: admin.id },
    });

    await request(app)
      .patch(`/api/v1/reports/commentaries/${commentary.id}`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .send({
        commentary:
          'The submitted PM, BA, and LCI evidence is clear. Keep using concrete examples and close the loop on follow-up actions.',
        generateReport: true,
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.status).toBe('SUBMITTED');
        expect(res.body.data.report).toEqual(
          expect.objectContaining({ status: 'COMPLETED', approvedAt: null }),
        );
        expect(res.body.data.participants.stakeholders).toHaveLength(2);
      });
  });
});
