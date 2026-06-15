import { BadRequestError } from '../errors/http.errors';

export type QueryOrder = 'asc' | 'desc';
type QueryOperator = 'gte' | 'lte' | 'gt' | 'lt' | 'not' | 'in' | 'notIn' | 'exists';

export interface QueryBuilderOptions {
  allowedSortFields: string[];
  allowedFilterFields: string[];
  searchableFields: string[];
  defaultSort?: { field: string; order: QueryOrder };
  sensitiveFields?: string[];
  allowedSelectFields?: string[];
  maxLimit?: number;
  maxSkip?: number;
  maxSearchFields?: number;
  maxSearchLength?: number;
}

export interface QueryPaginationMeta {
  page: number;
  limit: number;
  skip: number;
  total?: number;
  totalPages?: number;
  hasNextPage?: boolean;
  hasPrevPage?: boolean;
}

export interface QueryBuildResult {
  filter: Record<string, unknown>;
  sort: Record<string, 1 | -1>;
  skip: number;
  limit: number;
  projection?: Record<string, 0 | 1>;
  meta: QueryPaginationMeta;
}

const reservedQueryKeys = new Set([
  'page',
  '_page',
  'limit',
  '_limit',
  'skip',
  '_skip',
  'offset',
  '_offset',
  'sort',
  '_sort',
  'sortBy',
  '_sortBy',
  'order',
  '_order',
  'sortOrder',
  '_sortOrder',
  'groupBy',
  '_groupBy',
  'search',
  '_search',
  'q',
  '_q',
  'searchFields',
  '_searchFields',
  'fields',
  '_fields',
  'select',
  '_select',
  'period',
  '_period',
  'from',
  '_from',
  'to',
  '_to',
]);

const suffixOperators: Record<string, QueryOperator> = {
  From: 'gte',
  To: 'lte',
  Gte: 'gte',
  Lte: 'lte',
  Gt: 'gt',
  Lt: 'lt',
  Ne: 'not',
  In: 'in',
  Nin: 'notIn',
  Exists: 'exists',
};

const bracketOperators: Record<string, QueryOperator> = {
  gte: 'gte',
  lte: 'lte',
  gt: 'gt',
  lt: 'lt',
  ne: 'not',
  in: 'in',
  nin: 'notIn',
  exists: 'exists',
};

const datePresets: Record<string, () => { from: Date; to: Date }> = {
  today: () => {
    const now = new Date();
    const from = new Date(now);
    const to = new Date(now);
    from.setHours(0, 0, 0, 0);
    to.setHours(23, 59, 59, 999);
    return { from, to };
  },
  last7days: () => daysBack(7),
  last30days: () => daysBack(30),
  thisMonth: () => monthRange(0),
  lastMonth: () => monthRange(-1),
  thisYear: () => yearRange(0),
};

function daysBack(days: number): { from: Date; to: Date } {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - days + 1);
  from.setHours(0, 0, 0, 0);
  return { from, to };
}

function monthRange(offset: number): { from: Date; to: Date } {
  const now = new Date();
  return {
    from: new Date(now.getFullYear(), now.getMonth() + offset, 1),
    to: new Date(now.getFullYear(), now.getMonth() + offset + 1, 0, 23, 59, 59, 999),
  };
}

function yearRange(offset: number): { from: Date; to: Date } {
  const now = new Date();
  const year = now.getFullYear() + offset;
  return {
    from: new Date(year, 0, 1),
    to: new Date(year, 11, 31, 23, 59, 59, 999),
  };
}

function first(value: unknown): string | undefined {
  if (Array.isArray(value)) return value[0] === undefined ? undefined : String(value[0]);
  if (typeof value === 'object' && value !== null) return undefined;
  return value === undefined ? undefined : String(value);
}

function pick(query: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = first(query[key]);
    if (value !== undefined && value !== '') return value;
  }
  return undefined;
}

function numberParam(
  value: string | undefined,
  fallback: number,
  min: number,
  max?: number,
): number {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value)) throw BadRequestError('Invalid numeric query parameter');
  return Math.min(max ?? Number.MAX_SAFE_INTEGER, Math.max(min, Number(value)));
}

function parseDate(value: string, field: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) throw BadRequestError(`Invalid date for ${field}`);
  return date;
}

function parseScalar(value: string, operator?: QueryOperator): unknown {
  if (operator === 'exists') return value === 'true' || value === '1';
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return parseDate(value, 'date filter');
  return value;
}

function parseFilterValue(value: string, operator?: QueryOperator): unknown {
  if (operator === 'in' || operator === 'notIn') {
    return value
      .split(',')
      .filter(Boolean)
      .map((item) => parseScalar(item));
  }
  if (!operator && value.includes(',')) {
    return {
      in: value
        .split(',')
        .filter(Boolean)
        .map((item) => parseScalar(item)),
    };
  }
  return parseScalar(value, operator);
}

function parseFilterKey(key: string): { field: string; operator?: QueryOperator } {
  const bracket = key.match(/^(.+)\[(gte|lte|gt|lt|ne|in|nin|exists)\]$/);
  if (bracket?.[1] && bracket[2])
    return { field: bracket[1], operator: bracketOperators[bracket[2]] };
  for (const [suffix, operator] of Object.entries(suffixOperators)) {
    if (key.endsWith(suffix) && key.length > suffix.length) {
      return { field: key.slice(0, -suffix.length), operator };
    }
  }
  return { field: key };
}

function assertAllowed(field: string, allowed: string[], type: string): void {
  if (!allowed.includes(field)) throw BadRequestError(`${type} is not allowed: ${field}`);
}

function assertSafeFieldName(field: string, type: string): void {
  if (!/^[A-Za-z0-9_.-]+$/.test(field) || field.includes('..') || field.startsWith('$')) {
    throw BadRequestError(`${type} is invalid: ${field}`);
  }
}

function setOperator(
  filter: Record<string, unknown>,
  field: string,
  operator: QueryOperator,
  value: unknown,
): void {
  const existing = filter[field];
  const bucket =
    existing && typeof existing === 'object' && !Array.isArray(existing)
      ? (existing as Record<string, unknown>)
      : {};
  bucket[operator] = value;
  filter[field] = bucket;
}

function splitCsv(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function containsSearch(value: string): { contains: string; mode: 'insensitive' } {
  return { contains: value, mode: 'insensitive' };
}

function normalizeSearchTerm(value: string, maxSearchLength: number): string {
  const term = value.trim();
  if (term.length > maxSearchLength)
    throw BadRequestError(`Search term is too long. Maximum is ${maxSearchLength} characters`);
  return term;
}

function parseScopedKeys(
  queryParams: Record<string, unknown>,
  names: string[],
): Record<string, string> {
  const scoped: Record<string, string> = {};
  const bracketPattern = new RegExp(`^(${names.join('|')})\\[([^\\]]+)\\]$`);

  for (const [key, raw] of Object.entries(queryParams)) {
    const match = key.match(bracketPattern);
    if (!match?.[2]) continue;
    const value = first(raw);
    if (value !== undefined && value !== '') scoped[match[2]] = value;
  }

  for (const name of names) {
    const rawObject = queryParams[name];
    if (typeof rawObject !== 'object' || rawObject === null || Array.isArray(rawObject)) continue;
    for (const [field, raw] of Object.entries(rawObject)) {
      const value = first(raw);
      if (value !== undefined && value !== '') scoped[field] = value;
    }
  }

  return scoped;
}

function buildSearch(
  queryParams: Record<string, unknown>,
  options: QueryBuilderOptions,
): Record<string, unknown>[] {
  const searchableFields = options.searchableFields;
  const maxSearchFields = options.maxSearchFields ?? 12;
  const maxSearchLength = options.maxSearchLength ?? 128;
  const clauses: Record<string, unknown>[] = [];
  const globalSearch = pick(queryParams, '_search', 'search', '_q', 'q');
  const requestedSearchFields = splitCsv(pick(queryParams, '_searchFields', 'searchFields'));
  const selectedFields =
    requestedSearchFields.length > 0 ? unique(requestedSearchFields) : searchableFields;

  if (selectedFields.length > maxSearchFields)
    throw BadRequestError(`Too many search fields. Maximum is ${maxSearchFields}`);

  for (const field of selectedFields) {
    assertSafeFieldName(field, 'Search field');
    assertAllowed(field, searchableFields, 'Search field');
  }

  if (globalSearch && selectedFields.length > 0) {
    const search = normalizeSearchTerm(globalSearch, maxSearchLength);
    clauses.push(...selectedFields.map((field) => ({ [field]: containsSearch(search) })));
  }

  const fieldSearches = parseScopedKeys(queryParams, ['search', '_search', 'q', '_q']);
  for (const [field, rawTerm] of Object.entries(fieldSearches)) {
    assertSafeFieldName(field, 'Search field');
    assertAllowed(field, searchableFields, 'Search field');
    const search = normalizeSearchTerm(rawTerm, maxSearchLength);
    clauses.push({ [field]: containsSearch(search) });
  }

  return clauses;
}

export const PaginationUtil = {
  compute(
    page: string | number = 1,
    limit: string | number = 20,
  ): { skip: number; limit: number; page: number } {
    const p = Math.max(1, parseInt(String(page), 10) || 1);
    const l = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 20));
    return { skip: (p - 1) * l, limit: l, page: p };
  },

  buildMeta(total: number, page: number, limit: number): QueryPaginationMeta {
    const totalPages = Math.max(1, Math.ceil(total / limit));
    return {
      total,
      page,
      limit,
      skip: (page - 1) * limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    };
  },
};

export const SortUtil = {
  build(
    sort = 'createdAt',
    order: QueryOrder = 'desc',
    allowedFields: string[] = ['createdAt'],
  ): Record<string, 1 | -1> {
    const field = allowedFields.includes(sort) ? sort : 'createdAt';
    return { [field]: order === 'asc' ? 1 : -1 };
  },
};

export const FilterUtil = {
  sanitize(filters: Record<string, unknown>, allowedFields: string[]): Record<string, unknown> {
    const safe: Record<string, unknown> = {};
    for (const key of allowedFields) {
      const value = filters[key];
      if (value !== undefined && value !== null && value !== '') safe[key] = value;
    }
    return safe;
  },
};

export const DateFilterUtil = {
  build(field: string, from?: string, to?: string): Record<string, unknown> {
    const filter: Record<string, Date> = {};
    if (from) filter.gte = parseDate(from, field);
    if (to) filter.lte = parseDate(to, field);
    return Object.keys(filter).length === 0 ? {} : { [field]: filter };
  },
};

export class QueryBuilder {
  static build(
    queryParams: Record<string, unknown>,
    options: QueryBuilderOptions,
  ): QueryBuildResult {
    const maxLimit = options.maxLimit ?? 100;
    const maxSkip = options.maxSkip ?? 10000;
    const page = numberParam(pick(queryParams, '_page', 'page'), 1, 1);
    const limit = numberParam(pick(queryParams, '_limit', 'limit'), 20, 1, maxLimit);
    const explicitSkip = pick(queryParams, '_skip', 'skip', '_offset', 'offset');
    const skip =
      explicitSkip === undefined
        ? Math.min((page - 1) * limit, maxSkip)
        : numberParam(explicitSkip, 0, 0, maxSkip);
    const filter: Record<string, unknown> = {};

    for (const [rawKey, raw] of Object.entries(queryParams)) {
      if (reservedQueryKeys.has(rawKey)) continue;
      if (/^(search|_search|q|_q)\[/.test(rawKey)) continue;
      const value = first(raw);
      if (value === undefined || value === '') continue;
      const { field, operator } = parseFilterKey(rawKey);
      assertSafeFieldName(field, 'Filter field');
      assertAllowed(field, options.allowedFilterFields, 'Filter field');
      const parsed = parseFilterValue(value, operator);
      if (operator) setOperator(filter, field, operator, parsed);
      else filter[field] = parsed;
    }

    const period = pick(queryParams, '_period', 'period');
    const from = pick(queryParams, '_from', 'from');
    const to = pick(queryParams, '_to', 'to');
    if (period && period !== 'custom') {
      assertAllowed('createdAt', options.allowedFilterFields, 'Filter field');
      const preset = datePresets[period];
      if (!preset) throw BadRequestError(`Invalid period: ${period}`);
      const range = preset();
      filter.createdAt = { gte: range.from, lte: range.to };
    }
    if (period === 'custom' || from || to) {
      assertAllowed('createdAt', options.allowedFilterFields, 'Filter field');
      if (!from || !to)
        throw BadRequestError('Both from and to are required for a custom date range');
      filter.createdAt = { gte: parseDate(from, 'from'), lte: parseDate(to, 'to') };
    }

    const searchClauses = buildSearch(queryParams, options);
    if (searchClauses.length > 0) filter.OR = searchClauses;

    const sortFields = splitCsv(
      pick(queryParams, '_sortBy', 'sortBy', '_sort', 'sort') ??
        options.defaultSort?.field ??
        'createdAt',
    );
    const orders = splitCsv(
      pick(queryParams, '_sortOrder', 'sortOrder', '_order', 'order') ??
        options.defaultSort?.order ??
        'desc',
    );
    const sort: Record<string, 1 | -1> = {};
    for (const [index, field] of sortFields.entries()) {
      assertAllowed(field, options.allowedSortFields, 'Sort field');
      const order = orders[index] ?? orders[0] ?? 'desc';
      if (order !== 'asc' && order !== 'desc')
        throw BadRequestError(`Invalid sort order: ${order}`);
      sort[field] = order === 'asc' ? 1 : -1;
    }

    const requestedFields = splitCsv(pick(queryParams, '_fields', 'fields', '_select', 'select'));
    const sensitiveFields = options.sensitiveFields ?? [];
    const selectableFields =
      options.allowedSelectFields ??
      unique([
        ...options.allowedFilterFields,
        ...options.allowedSortFields,
        ...options.searchableFields,
        'id',
      ]);
    const projection = requestedFields.length
      ? Object.fromEntries(
          requestedFields
            .filter((field) => {
              assertSafeFieldName(field, 'Selected field');
              if (sensitiveFields.includes(field)) return false;
              assertAllowed(field, selectableFields, 'Selected field');
              return true;
            })
            .map((field) => [field, 1 as const]),
        )
      : undefined;

    return { filter, sort, skip, limit, projection, meta: { page, limit, skip } };
  }

  static withTotals(meta: QueryPaginationMeta, total: number): QueryPaginationMeta {
    const totalPages = Math.max(1, Math.ceil(total / meta.limit));
    return {
      ...meta,
      total,
      totalPages,
      hasNextPage: meta.skip + meta.limit < total,
      hasPrevPage: meta.skip > 0,
    };
  }
}
