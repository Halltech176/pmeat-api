type LocalDatabaseCheck = {
  allowed: boolean;
  host: string;
  database: string;
  schema: string;
  reason: string;
};

const SAFE_ENVIRONMENTS = new Set(['development', 'test']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', 'postgres']);
const SAFE_NAME_PATTERN = /(local|dev|test)/i;
const BLOCKED_NAME_PATTERN = /(prod|production|staging|stage|live)/i;

export function inspectLocalDatabaseTarget(
  connectionUrl: string,
  nodeEnv: string,
): LocalDatabaseCheck {
  if (!SAFE_ENVIRONMENTS.has(nodeEnv)) {
    return {
      allowed: false,
      host: '[unknown]',
      database: '[unknown]',
      schema: 'public',
      reason: `NODE_ENV=${nodeEnv} is not allowed. Use this only in development/test.`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(connectionUrl);
  } catch {
    return {
      allowed: false,
      host: '[invalid]',
      database: '[invalid]',
      schema: 'public',
      reason: 'DATABASE_URL is not a valid URL.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const database = parsed.pathname.replace(/^\/+/, '');
  const schema = parsed.searchParams.get('schema') ?? 'public';

  if (!LOCAL_HOSTS.has(host)) {
    return {
      allowed: false,
      host,
      database,
      schema,
      reason: `Host "${host}" is not an approved local database host.`,
    };
  }

  const nameSignals = [host, database, schema].join(' ');

  if (BLOCKED_NAME_PATTERN.test(nameSignals)) {
    return {
      allowed: false,
      host,
      database,
      schema,
      reason: `Database target "${database}" looks like a non-local environment.`,
    };
  }

  if (!SAFE_NAME_PATTERN.test(nameSignals)) {
    return {
      allowed: false,
      host,
      database,
      schema,
      reason: `Database target "${database}" must include a local/dev/test marker.`,
    };
  }

  return {
    allowed: true,
    host,
    database,
    schema,
    reason: 'Database target is approved for local clearing.',
  };
}
