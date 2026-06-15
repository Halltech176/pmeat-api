import { inspectLocalDatabaseTarget } from './local-database.guard';

describe('inspectLocalDatabaseTarget', () => {
  it('allows localhost development databases', () => {
    expect(
      inspectLocalDatabaseTarget(
        'postgresql://postgres:postgres@localhost:5432/pmeat_dev?schema=public',
        'development',
      ),
    ).toMatchObject({ allowed: true, host: 'localhost', database: 'pmeat_dev', schema: 'public' });
  });

  it('allows docker-compose postgres host when the database is clearly dev', () => {
    expect(
      inspectLocalDatabaseTarget(
        'postgresql://postgres:postgres@postgres:5432/pmeat_dev?schema=public',
        'development',
      ),
    ).toMatchObject({ allowed: true, host: 'postgres', database: 'pmeat_dev' });
  });

  it('blocks production-like database names', () => {
    expect(
      inspectLocalDatabaseTarget(
        'postgresql://postgres:postgres@localhost:5432/pmeat_production?schema=public',
        'development',
      ),
    ).toMatchObject({ allowed: false });
  });

  it('blocks non-local hosts even in development', () => {
    expect(
      inspectLocalDatabaseTarget(
        'postgresql://postgres:postgres@db.company.internal:5432/pmeat_dev?schema=public',
        'development',
      ),
    ).toMatchObject({ allowed: false, host: 'db.company.internal' });
  });
});
