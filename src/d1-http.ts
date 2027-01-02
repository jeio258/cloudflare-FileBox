import type { SqlBatchResult, SqlDatabase } from './types';

const ACCOUNT_ID = 'ea2143f29e816a521fc066bda417c798';
const DATABASE_ID = '64ed02dd-5ce9-4c8b-9ef3-005542ac6389';
const BASE_URL = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${DATABASE_ID}`;

interface QueryOutcome {
  results?: unknown[];
  success?: boolean;
  meta?: { changes?: number };
}

interface ApiPayload {
  success?: boolean;
  errors?: { message?: string }[];
  result?: unknown;
}

class HttpStatement {
  constructor(
    private readonly client: D1HttpClient,
    readonly sql: string,
    readonly params: unknown[],
  ) {}

  bind(...values: unknown[]): HttpStatement {
    return new HttpStatement(this.client, this.sql, values);
  }

  async exec(): Promise<QueryOutcome> {
    const result = await this.client.request<QueryOutcome[]>('/query', {
      sql: this.sql,
      params: this.params,
    });
    const outcome = result[0];
    if (!outcome || outcome.success === false) throw new Error(this.client.failure(result));
    return outcome;
  }

  async all<T = Record<string, unknown>>(): Promise<{ results?: T[] }> {
    const outcome = await this.exec();
    return { results: (outcome.results ?? []) as T[] };
  }

  async first<T = Record<string, unknown>>(): Promise<T | null> {
    const { results } = await this.all<T>();
    return results?.[0] ?? null;
  }

  async run(): Promise<{ meta: { changes?: number } }> {
    const outcome = await this.exec();
    return { meta: outcome.meta ?? {} };
  }
}

class D1HttpClient implements SqlDatabase {
  constructor(private readonly token: string) {}

  failure(payload: unknown): string {
    const body = payload as { errors?: { message?: string }[] } | null;
    const detail = body?.errors?.map((e) => e.message).filter(Boolean).join('; ');
    return detail || 'D1 request failed';
  }

  async request<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const payload = (await res.json().catch(() => null)) as ApiPayload | null;
    if (!res.ok || !payload?.success) throw new Error(this.failure(payload));
    return payload.result as T;
  }

  prepare(sql: string): HttpStatement {
    return new HttpStatement(this, sql, []);
  }

  async batch(statements: HttpStatement[]): Promise<SqlBatchResult[]> {
    if (!statements.length) return [];
    const outcomes = await this.request<QueryOutcome[]>('/query/batch', {
      batch: statements.map((s) => ({ sql: s.sql, params: s.params })),
    });
    return outcomes.map((outcome) => {
      if (outcome.success === false) throw new Error(this.failure(outcome));
      return { results: outcome.results, meta: outcome.meta };
    });
  }
}

export function createSqlDatabase(token: string | undefined): SqlDatabase {
  const value = token?.trim();
  if (!value) throw new Error('CF_API_TOKEN is not configured');
  return new D1HttpClient(value);
}
