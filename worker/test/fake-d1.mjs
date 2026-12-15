// Minimal in-memory stand-in for the D1 binding, backed by node:sqlite,
// so the Worker's real SQL runs in tests with no extra dependencies.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const MIGRATION = new URL('../migrations/0001_create_scores.sql', import.meta.url);

export function createFakeD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(MIGRATION, 'utf8'));
  const statement = (sql, params = []) => ({
    bind: (...values) => statement(sql, values),
    all: async () => ({ results: sqlite.prepare(sql).all(...params).map(row => ({ ...row })) }),
    first: async () => {
      const row = sqlite.prepare(sql).get(...params);
      return row ? { ...row } : null;
    },
    run: async () => {
      const info = sqlite.prepare(sql).run(...params);
      return { success: true, meta: { changes: Number(info.changes) } };
    }
  });
  return { prepare: sql => statement(sql), sqlite };
}

export function createLimiter(allowed = Infinity) {
  const counts = new Map();
  return {
    async limit({ key }) {
      const next = (counts.get(key) || 0) + 1;
      counts.set(key, next);
      return { success: next <= allowed };
    }
  };
}
