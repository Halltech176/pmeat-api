import { AssessmentService } from './assessment.service';

describe('AssessmentService', () => {
  it('creates a record', async () => {
    const record = await AssessmentService.createAssessment({
      name: 'Test Assessment',
    });

    expect(record.name).toBe('Test Assessment');
  });

  it('returns paginated records through the shared query builder', async () => {
    await AssessmentService.createAssessment({ name: 'Alpha Assessment' });
    await AssessmentService.createAssessment({ name: 'Beta Assessment' });

    const result = await AssessmentService.getAssessments({
      search: 'Alpha',
      sort: 'name',
      order: 'asc',
      page: '1',
      limit: '10',
    });

    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.name).toBe('Alpha Assessment');
    expect(result.meta.total).toBe(1);
  });
});
