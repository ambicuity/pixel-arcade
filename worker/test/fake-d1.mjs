// Made By Ritesh Rana, contact@riteshrana.engineer
// Minimal in-memory stand-in for the D1 binding, backed by node:sqlite,
// so the Worker's real SQL runs in tests with no extra dependencies.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

const MIGRATIONS = new URL('../migrations/', import.meta.url);

// Applies migrations in order, like `wrangler d1 migrations apply`.
// `upTo` stops after the named file, to test a migration against old data.
export function applyMigrations(sqlite, upTo) {
  for (const file of readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8'));
    if (file === upTo) return;
  }
}

export function createFakeD1(sqlite = new DatabaseSync(':memory:'), { migrate = true } = {}) {
  if (migrate) applyMigrations(sqlite);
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
  // D1 runs a batch in one transaction.
  const batch = async statements => {
    sqlite.exec('BEGIN');
    try {
      const results = [];
      for (const st of statements) results.push(await st.run());
      sqlite.exec('COMMIT');
      return results;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  };
  return { prepare: sql => statement(sql), batch, sqlite };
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
