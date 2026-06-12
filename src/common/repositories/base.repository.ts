import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { BadRequestError } from '../errors/http.errors';
import { QueryBuilder, QueryBuildResult, QueryPaginationMeta } from '../query/query.builder';

export interface BaseRecord {
  id: string;
  deletedAt?: Date | null;
}

export interface FindManyResult<T> {
  data: T[];
  meta: QueryPaginationMeta;
}

type DelegateName = keyof typeof prisma;
type SortOrderMap = Record<string, Prisma.SortOrder>;
interface PrismaFindManyDelegate {
  findMany(args: unknown): Promise<unknown[]>;
  count(args: unknown): Promise<number>;
}

function camelToSnake(value: string): string {
  return value.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

export interface PrismaQueryOptions {
  includeDeleted?: boolean;
  fieldPathMap?: Record<string, string>;
  listRelationFields?: string[];
  jsonFields?: string[];
  enumFields?: Record<string, string[]>;
}

function toPrismaField(field: string, fieldPathMap: Record<string, string> = {}): string {
  return fieldPathMap[field] ?? field;
}

const queryOperatorKeys = new Set([
  'gte',
  'lte',
  'gt',
  'lt',
  'not',
  'in',
  'notIn',
  'exists',
  'contains',
  'mode',
  'equals',
]);

function enumContainsFilter(
  value: Record<string, unknown>,
  field: string,
  enumFields: Record<string, string[]>,
): Record<string, unknown> | undefined {
  const allowedValues = enumFields[field];
  if (!allowedValues || typeof value.contains !== 'string') return undefined;

  const matched = allowedValues.find(
    (allowedValue) => allowedValue.toLowerCase() === value.contains?.toString().toLowerCase(),
  );
  return matched ? { equals: matched } : {};
}

function normalizeEnumValue(value: unknown, field: string, allowedValues: string[]): unknown {
  if (typeof value !== 'string') return value;
  const matched = allowedValues.find(
    (allowedValue) => allowedValue.toLowerCase() === value.toLowerCase(),
  );
  if (matched) return matched;
  throw BadRequestError(`Invalid value for ${field}`, {
    field,
    value,
    allowedValues,
  });
}

function normalizeEnumCondition(
  value: unknown,
  field: string,
  enumFields: Record<string, string[]>,
): unknown {
  const allowedValues = enumFields[field];
  if (!allowedValues) return value;
  if (Array.isArray(value)) {
    return value.map((item) => normalizeEnumValue(item, field, allowedValues));
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([operator, operand]) => [
        operator,
        operator === 'in' || operator === 'notIn'
          ? (Array.isArray(operand) ? operand : [operand]).map((item) =>
              normalizeEnumValue(item, field, allowedValues),
            )
          : normalizeEnumValue(operand, field, allowedValues),
      ]),
    );
  }
  return normalizeEnumValue(value, field, allowedValues);
}

function operatorFilter(value: Record<string, unknown>): Record<string, unknown> {
  const mapped: Record<string, unknown> = {};
  for (const [operator, operand] of Object.entries(value)) {
    if (operator === 'exists') {
      if (operand) mapped.not = null;
      else mapped.equals = null;
    } else if (queryOperatorKeys.has(operator)) mapped[operator] = operand;
  }
  return mapped;
}

function deepMerge(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
): Record<string, unknown> {
  for (const [key, value] of Object.entries(source)) {
    const current = target[key];
    if (
      current &&
      value &&
      typeof current === 'object' &&
      typeof value === 'object' &&
      !Array.isArray(current) &&
      !Array.isArray(value) &&
      !(current instanceof Date) &&
      !(value instanceof Date)
    ) {
      target[key] = deepMerge(current as Record<string, unknown>, value as Record<string, unknown>);
    } else {
      target[key] = value;
    }
  }
  return target;
}

function toCondition(
  rawValue: unknown,
  field = '',
  enumFields: Record<string, string[]> = {},
): unknown {
  if (
    rawValue &&
    typeof rawValue === 'object' &&
    !Array.isArray(rawValue) &&
    !(rawValue instanceof Date)
  ) {
    const value = rawValue as Record<string, unknown>;
    if (Object.keys(value).some((key) => queryOperatorKeys.has(key))) {
      return (
        enumContainsFilter(value, field, enumFields) ??
        normalizeEnumCondition(operatorFilter(value), field, enumFields)
      );
    }
  }
  return normalizeEnumCondition(rawValue, field, enumFields);
}

function buildNestedCondition(
  path: string,
  condition: unknown,
  listRelationFields: string[],
): Record<string, unknown> {
  const [head, ...tail] = path.split('.');
  if (!head) return {};
  if (tail.length === 0) return { [head]: condition };

  const nested = buildNestedCondition(tail.join('.'), condition, listRelationFields);
  return {
    [head]: listRelationFields.includes(head) ? { some: nested } : nested,
  };
}

function jsonPathCondition(path: string, rawValue: unknown): Record<string, unknown> | null {
  const [jsonField, ...segments] = path.split('.');
  if (!jsonField || segments.length === 0) return null;

  const condition = toCondition(rawValue);
  if (
    condition &&
    typeof condition === 'object' &&
    !Array.isArray(condition) &&
    !(condition instanceof Date)
  ) {
    const operators = condition as Record<string, unknown>;
    if (typeof operators.contains === 'string') {
      return {
        [jsonField]: {
          path: segments,
          string_contains: operators.contains,
          ...(operators.mode ? { mode: operators.mode } : {}),
        },
      };
    }
    if ('equals' in operators || 'not' in operators) {
      return { [jsonField]: { path: segments, ...operators } };
    }
  }

  return {
    [jsonField]: {
      path: segments,
      equals: condition,
    },
  };
}

export function toPrismaWhere(
  filter: Record<string, unknown>,
  options: boolean | PrismaQueryOptions = {},
): Record<string, unknown> {
  const normalizedOptions: PrismaQueryOptions =
    typeof options === 'boolean' ? { includeDeleted: options } : options;
  const where: Record<string, unknown> = normalizedOptions.includeDeleted
    ? {}
    : { deletedAt: null };
  const fieldPathMap = normalizedOptions.fieldPathMap ?? {};
  const listRelationFields = normalizedOptions.listRelationFields ?? [];
  const jsonFields = normalizedOptions.jsonFields ?? [];

  for (const [rawField, rawValue] of Object.entries(filter)) {
    if (rawField === 'OR' && Array.isArray(rawValue)) {
      const clauses = rawValue
        .map((item) =>
          toPrismaWhere(item as Record<string, unknown>, {
            ...normalizedOptions,
            includeDeleted: true,
          }),
        )
        .filter((clause) => Object.keys(clause).length > 0);
      if (clauses.length > 0) where.OR = clauses;
      continue;
    }

    const field = toPrismaField(rawField, fieldPathMap);
    const enumFields = normalizedOptions.enumFields ?? {};
    const jsonRoot = field.split('.')[0];
    const jsonCondition =
      jsonRoot && jsonFields.includes(jsonRoot) ? jsonPathCondition(field, rawValue) : null;
    if (jsonCondition) {
      deepMerge(where, jsonCondition);
      continue;
    }

    const condition = toCondition(rawValue, field, enumFields);
    if (
      condition &&
      typeof condition === 'object' &&
      !Array.isArray(condition) &&
      !(condition instanceof Date) &&
      Object.keys(condition as Record<string, unknown>).length === 0
    ) {
      continue;
    }

    deepMerge(where, buildNestedCondition(field, condition, listRelationFields));
  }

  return where;
}

export function toPrismaOrderBy(
  sort: Record<string, 1 | -1>,
  fieldPathMap: Record<string, string> = {},
): SortOrderMap[] {
  return Object.entries(sort).map(
    ([field, order]) =>
      buildNestedCondition(
        toPrismaField(field, fieldPathMap),
        order === 1 ? 'asc' : 'desc',
        [],
      ) as SortOrderMap,
  );
}

export function toPrismaSelect(
  projection?: Record<string, 0 | 1>,
  fieldPathMap: Record<string, string> = {},
): Record<string, true> | undefined {
  if (!projection) return undefined;
  const selected = Object.entries(projection)
    .filter(([, value]) => value === 1)
    .map(([field]) => toPrismaField(field, fieldPathMap).split('.')[0])
    .filter((field): field is string => Boolean(field));

  if (selected.length === 0) return undefined;
  return Object.fromEntries([...new Set([...selected, 'id'])].map((field) => [field, true]));
}

export function toDbColumn(field: string): string {
  return camelToSnake(field.replace(/\./g, '_'));
}

export class BaseRepository<T extends BaseRecord> {
  constructor(private readonly delegateName: DelegateName) {}

  private get delegate() {
    return prisma[this.delegateName] as unknown as PrismaFindManyDelegate;
  }

  async findMany(
    query: QueryBuildResult,
    options: boolean | PrismaQueryOptions = {},
  ): Promise<FindManyResult<T & { id: string }>> {
    const normalizedOptions: PrismaQueryOptions =
      typeof options === 'boolean' ? { includeDeleted: options } : options;
    const where = toPrismaWhere(query.filter, normalizedOptions);
    const select = toPrismaSelect(query.projection, normalizedOptions.fieldPathMap);
    const [data, total] = await Promise.all([
      this.delegate.findMany({
        where,
        orderBy: toPrismaOrderBy(query.sort, normalizedOptions.fieldPathMap),
        skip: query.skip,
        take: query.limit,
        ...(select ? { select } : {}),
      }),
      this.delegate.count({ where }),
    ]);

    return {
      data: data as Array<T & { id: string }>,
      meta: QueryBuilder.withTotals(query.meta, total),
    };
  }
}
