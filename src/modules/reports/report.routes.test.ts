import request from 'supertest';
import { createApp } from '../../app';
import { RoleNames } from '../../common/constants/app.constants';
import { prisma } from '../../database/prisma';
import { createTestUser, getAuthToken } from '../../../tests/helpers/auth.helper';

const app = createApp();

describe('Report, workspace, analytics, and export routes', () => {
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
      data: { name: 'Report Template', isActive: true },
    });
    const cycle = await prisma.assessmentCycle.create({
      data: {
        name: 'Report Cycle',
        frequency: 'QUARTERLY',
        startDate: new Date(Date.now() - 172_800_000),
        endDate: new Date(Date.now() - 86_400_000),
        reviewEndDate: new Date(Date.now() + 86_400_000),
        assessmentTemplateId: template.id,
        targetRoles: [RoleNames.PM],
        status: 'COMPLETED',
        regionId: region.id,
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
        expect(res.body.data.overallScore).toBeUndefined();
        expect(res.body.data.competencies[0].combinedScore).toBeUndefined();
        expect(res.body.data.insights[0].evidence).toBeUndefined();
      });

    await request(app)
      .get(`/api/v1/reports/${result.id}`)
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => expect(res.body.data.overallScore).toBe(82));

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
        expect(res.body.data.latestResult.overallScore).toBeUndefined();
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

    const exported = await request(app)
      .post('/api/v1/report-exports')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .set('Idempotency-Key', 'report-export-pdf')
      .send({ assessmentResultId: result.id, format: 'PDF' })
      .expect(201);

    await request(app)
      .get(`/api/v1/report-exports/${exported.body.data.id}/download`)
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect('Content-Type', /application\/pdf/)
      .expect(200);

    const jsonExport = await request(app)
      .post('/api/v1/report-exports')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .set('Idempotency-Key', 'report-export-json-private')
      .send({ assessmentResultId: result.id, format: 'JSON' })
      .expect(201);

    await request(app)
      .get(`/api/v1/report-exports/${jsonExport.body.data.id}/download`)
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect('Content-Type', /application\/json/)
      .expect(200)
      .expect((res) => {
        const report = JSON.parse(Buffer.isBuffer(res.body) ? res.body.toString('utf8') : res.text);
        expect(report.insights[0].evidence).toBeUndefined();
      });
  });
});
