import {
  DateFilterUtil,
  FilterUtil,
  PaginationUtil,
  QueryBuilder,
  SortUtil,
} from './query.builder';
import { toPrismaOrderBy, toPrismaSelect, toPrismaWhere } from '../repositories/base.repository';

const options = {
  allowedFilterFields: ['status', 'amount', 'createdAt', 'regionId', 'profile.state'],
  allowedSortFields: ['createdAt', 'amount', 'email', 'profile.state'],
  searchableFields: [
    'email',
    'firstName',
    'profile.state',
    'roles.name',
    'roles.permissions.action',
  ],
};

describe('query utilities', () => {
  it('handles pagination edge cases', () => {
    expect(PaginationUtil.compute('0', '500')).toEqual({ page: 1, limit: 100, skip: 0 });
  });

  it('sorts only allowed fields in the legacy helper', () => {
    expect(SortUtil.build('email', 'asc', ['email'])).toEqual({ email: 1 });
    expect(SortUtil.build('bad', 'desc', ['email', 'createdAt'])).toEqual({ createdAt: -1 });
  });

  it('strips unknown filters in the legacy helper', () => {
    expect(FilterUtil.sanitize({ status: 'active', bad: true }, ['status'])).toEqual({
      status: 'active',
    });
  });

  it('builds date ranges in the legacy helper', () => {
    expect(DateFilterUtil.build('createdAt', '2026-01-01', '2026-01-31')).toHaveProperty(
      'createdAt',
    );
  });

  it('builds pagination, search, sort, projection, operators, and date ranges', () => {
    const built = QueryBuilder.build(
      {
        page: '2',
        limit: '10',
        search: 'ada@example.com',
        sort: 'amount,createdAt',
        order: 'asc,desc',
        fields: 'email,firstName,password',
        status: 'active,pending',
        amountGte: '100',
        from: '2026-01-01',
        to: '2026-01-31',
      },
      { ...options, sensitiveFields: ['password'] },
    );

    expect(built.skip).toBe(10);
    expect(built.limit).toBe(10);
    expect(built.sort).toEqual({ amount: 1, createdAt: -1 });
    expect(built.filter.status).toEqual({ in: ['active', 'pending'] });
    expect(built.filter.amount).toEqual({ gte: 100 });
    expect(built.filter.createdAt).toEqual({ gte: expect.any(Date), lte: expect.any(Date) });
    expect(built.filter.OR).toEqual([
      { email: { contains: 'ada@example.com', mode: 'insensitive' } },
      { firstName: { contains: 'ada@example.com', mode: 'insensitive' } },
      { 'profile.state': { contains: 'ada@example.com', mode: 'insensitive' } },
      { 'roles.name': { contains: 'ada@example.com', mode: 'insensitive' } },
      { 'roles.permissions.action': { contains: 'ada@example.com', mode: 'insensitive' } },
    ]);
    expect(built.projection).toEqual({ email: 1, firstName: 1 });
  });

  it('supports nested field search, restricted search fields, and nested filters', () => {
    const built = QueryBuilder.build(
      {
        search: 'Ada',
        searchFields: 'email,profile.state',
        'search[roles.name]': 'Admin',
        'profile.state': 'Lagos',
      },
      { ...options, sensitiveFields: ['password'] },
    );

    expect(built.filter['profile.state']).toBe('Lagos');
    expect(built.filter.OR).toEqual([
      { email: { contains: 'Ada', mode: 'insensitive' } },
      { 'profile.state': { contains: 'Ada', mode: 'insensitive' } },
      { 'roles.name': { contains: 'Admin', mode: 'insensitive' } },
    ]);
  });

  it('supports sortOrder and ignores grouping controls as filters', () => {
    const built = QueryBuilder.build(
      {
        groupBy: 'region',
        sortBy: 'email',
        sortOrder: 'asc',
      },
      options,
    );

    expect(built.filter).toEqual({});
    expect(built.sort).toEqual({ email: 1 });
  });

  it('rejects unsafe filters and sorts', () => {
    expect(() => QueryBuilder.build({ password: 'secret' }, options)).toThrow(
      'Filter field is not allowed: password',
    );
    expect(() => QueryBuilder.build({ sort: 'password' }, options)).toThrow(
      'Sort field is not allowed: password',
    );
    expect(() => QueryBuilder.build({ searchFields: 'password' }, options)).toThrow(
      'Search field is not allowed: password',
    );
  });

  it('limits large offsets and validates selected fields', () => {
    const built = QueryBuilder.build(
      { skip: '999999', fields: 'email,password' },
      {
        ...options,
        sensitiveFields: ['password'],
        allowedSelectFields: ['email', 'firstName'],
        maxSkip: 50,
      },
    );

    expect(built.skip).toBe(50);
    expect(built.projection).toEqual({ email: 1 });
    expect(() =>
      QueryBuilder.build({ fields: 'deletedAt' }, { ...options, allowedSelectFields: ['email'] }),
    ).toThrow('Selected field is not allowed: deletedAt');
  });

  it('converts filters, search, json paths, relation paths, exists, order, and projection for Prisma', () => {
    expect(
      toPrismaWhere(
        {
          status: 'active',
          deletedAt: { exists: true },
          'roles.name': { contains: 'ADMIN', mode: 'insensitive' },
          'metadata.module': { contains: 'users', mode: 'insensitive' },
          OR: [{ 'regionId.name': { contains: 'Africa', mode: 'insensitive' } }],
        },
        {
          fieldPathMap: {
            'roles.name': 'roles.role.name',
            'regionId.name': 'region.name',
          },
          listRelationFields: ['roles'],
          jsonFields: ['metadata'],
          enumFields: { 'roles.role.name': ['ADMIN', 'SUPERVISOR'] },
        },
      ),
    ).toEqual({
      deletedAt: { not: null },
      status: 'active',
      roles: { some: { role: { name: { equals: 'ADMIN' } } } },
      metadata: { path: ['module'], string_contains: 'users', mode: 'insensitive' },
      OR: [
        {
          region: { name: { contains: 'Africa', mode: 'insensitive' } },
        },
      ],
    });

    expect(toPrismaOrderBy({ 'regionId.name': 1 }, { 'regionId.name': 'region.name' })).toEqual([
      { region: { name: 'asc' } },
    ]);
    expect(toPrismaSelect({ email: 1, password: 0 })).toEqual({ email: true, id: true });
  });

  it('uses literal Prisma contains values and skips unmatched enum searches', () => {
    expect(
      toPrismaWhere(
        {
          OR: [
            { email: { contains: 'devhalltech@gmail.com', mode: 'insensitive' } },
            { 'roles.name': { contains: 'devhalltech@gmail.com', mode: 'insensitive' } },
          ],
        },
        {
          fieldPathMap: { 'roles.name': 'roles.role.name' },
          listRelationFields: ['roles'],
          enumFields: { 'roles.role.name': ['ADMIN', 'SUPERVISOR'] },
        },
      ),
    ).toEqual({
      deletedAt: null,
      OR: [{ email: { contains: 'devhalltech@gmail.com', mode: 'insensitive' } }],
    });
  });

  it('normalizes enum equality and list filters without requiring uppercase query values', () => {
    const options = {
      fieldPathMap: { 'roles.name': 'roles.role.name' },
      listRelationFields: ['roles'],
      enumFields: { 'roles.role.name': ['ADMIN', 'SUPERVISOR'] },
    };

    expect(toPrismaWhere({ 'roles.name': 'supervisor' }, options)).toEqual({
      deletedAt: null,
      roles: { some: { role: { name: 'SUPERVISOR' } } },
    });
    expect(toPrismaWhere({ 'roles.name': { in: ['admin', 'Supervisor'] } }, options)).toEqual({
      deletedAt: null,
      roles: { some: { role: { name: { in: ['ADMIN', 'SUPERVISOR'] } } } },
    });
  });

  it('rejects invalid enum filter values before they reach Prisma', () => {
    expect(() =>
      toPrismaWhere(
        { 'roles.name': 'unknown-role' },
        {
          fieldPathMap: { 'roles.name': 'roles.role.name' },
          listRelationFields: ['roles'],
          enumFields: { 'roles.role.name': ['ADMIN', 'SUPERVISOR'] },
        },
      ),
    ).toThrow('Invalid value for roles.role.name');
  });
});
