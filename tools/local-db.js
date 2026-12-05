// Node preview of the Site's D1 binding. Production uses the hosted DB binding.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const migrations = new URL('../drizzle/', import.meta.url);
const { entries } = JSON.parse(readFileSync(new URL('meta/_journal.json', migrations), 'utf8'));

export function localDB(path = ':memory:') {
  const sqlite = new DatabaseSync(path);
  sqlite.function('unixepoch', () => Math.floor(Date.now() / 1000));

  function transact(callback) {
    sqlite.exec('BEGIN');
    try {
      const result = callback();
      sqlite.exec('COMMIT');
      return result;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  }

  sqlite.exec('CREATE TABLE IF NOT EXISTS preview_migrations (tag TEXT PRIMARY KEY)');
  transact(() => {
    const applied = sqlite.prepare('SELECT tag FROM preview_migrations WHERE tag = ?');
    const record = sqlite.prepare('INSERT INTO preview_migrations (tag) VALUES (?)');
    for (const { tag } of entries) {
      if (applied.get(tag)) continue;
      sqlite.exec(readFileSync(new URL(tag + '.sql', migrations), 'utf8'));
      record.run(tag);
    }
  });

  const batchExecute = new WeakMap();
  const changes = sqlite.prepare('SELECT total_changes() AS value');

  return {
    close: () => sqlite.close(),
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      function bound(args) {
        const query = {
          bind: (...values) => bound(values),
          first: async () => statement.get(...args),
          run: async () => ({ meta: { changes: statement.run(...args).changes } })
        };
        batchExecute.set(query, () => {
          const before = changes.get().value;
          const results = statement.all(...args);
          return { results, meta: { changes: changes.get().value - before } };
        });
        return query;
      }
      return bound([]);
    },
    async batch(queries) {
      return transact(() => queries.map(query => batchExecute.get(query)()));
    }
  };
}
