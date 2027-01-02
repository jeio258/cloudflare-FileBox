import type { SqlBatchResult, SqlDatabase, SqlStatement } from './types';

export interface D1BindingStatement {
  bind(...values: unknown[]): D1BindingStatement;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface D1Binding {
  prepare(sql: string): D1BindingStatement;
  batch(statements: D1BindingStatement[]): Promise<{ results?: unknown[]; meta?: { changes?: number } }[]>;
}

class BoundStatement implements SqlStatement {
  constructor(readonly inner: D1BindingStatement) {}

  bind(...values: unknown[]): BoundStatement {
    return new BoundStatement(this.inner.bind(...values));
  }

  async all<T = Record<string, unknown>>(): Promise<{ results?: T[] }> {
    const result = await this.inner.all<T>();
    return { results: result.results };
  }

  async first<T = Record<string, unknown>>(): Promise<T | null> {
    const row = await this.inner.first<T>();
    return row ?? null;
  }

  async run(): Promise<{ meta: { changes?: number } }> {
    const result = await this.inner.run();
    return { meta: result.meta ?? {} };
  }
}

export function fromD1Binding(db: D1Binding): SqlDatabase {
  return {
    prepare(sql: string): SqlStatement {
      return new BoundStatement(db.prepare(sql));
    },
    async batch(statements: SqlStatement[]): Promise<SqlBatchResult[]> {
      if (!statements.length) return [];
      const results = await db.batch(statements.map((statement) => (statement as BoundStatement).inner));
      return results.map((result) => ({ results: result.results, meta: result.meta ?? {} }));
    },
  };
}
