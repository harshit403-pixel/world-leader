import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';

// Concurrent transaction simulator: only the actual advisory-lock query serializes
// callers. Counts yield after taking their snapshot, exposing the original race.
async function fixture({ skipLock = false, existing = 0 } = {}) {
  const votes = Array.from({ length: existing }, (_, i) => ({ voter: `old-${i}`, ip: 'a' }));
  const locks = new Map();
  let tally = existing;
  let now = 1000;
  const game = { id: 1, starts_at: new Date(0), round_ms: 100000, finalists: null, winner: null, finished_at: null };
  async function query(sql, args = [], tx) {
    if (sql.startsWith('set transaction')) return { rows: [] };
    if (sql.includes('pg_advisory_xact_lock')) {
      assert(tx);
      assert.deepEqual(JSON.parse(args[0]), ['vote-ip', 1, 1, tx.ip = JSON.parse(args[0])[3]]);
      if (!skipLock) {
        const previous = locks.get(args[0]) ?? Promise.resolve();
        let release;
        locks.set(args[0], new Promise(r => { release = r; }));
        await previous;
        tx.release = release;
      }
      return { rows: [] };
    }
    if (sql.includes('from games')) return { rows: [game] };
    if (sql.includes('clock_timestamp() as now')) return { rows: [{ now: new Date(now) }] };
    if (sql.includes('from tallies')) return { rows: [] };
    if (sql.startsWith('select 1 from votes')) return { rows: votes.filter(v => v.voter === args[2]) };
    if (sql.includes('count(*)')) {
      const n = votes.filter(v => v.ip === args[2]).length;
      await new Promise(r => setImmediate(r));
      return { rows: [{ n }] };
    }
    if (sql.startsWith('insert into votes')) {
      if (votes.some(v => v.voter === args[2])) return { rows: [] };
      tx.vote = { voter: args[2], ip: args[3] };
      return { rows: [{}] };
    }
    if (sql.includes('insert into tallies')) { tx.tally = 1; return { rows: [] }; }
    throw new Error(`Unexpected query: ${sql}`);
  }
  const db = { query, async transaction(fn) {
    const tx = {};
    try {
      const result = await fn({ query: (sql, args) => query(sql, args, tx) });
      if (tx.vote) votes.push(tx.vote);
      tally += tx.tally ?? 0;
      return result;
    } finally { tx.release?.(); }
  } };
  const context = vm.createContext({ Date, process: { env: { NODE_ENV: 'production', MAX_VOTES_PER_IP: '50' } } });
  const module = new vm.SourceTextModule(stripTypeScriptTypes(await readFile('src/lib/game.ts', 'utf8')), { context });
  await module.link(name => {
    const exports = name === './db' ? { getDb: async () => db } : name === './leaders' ? { byCode: new Map([['in', {}]]), LEADERS: [] } : {};
    return new vm.SyntheticModule(Object.keys(exports), function () { for (const [k,v] of Object.entries(exports)) this.setExport(k,v); }, { context });
  });
  await module.evaluate();
  return { cast: module.namespace.castVote, votes, tally: () => tally, advance: () => { now = 200001; } };
}

test('840 concurrent same-IP attempts accept exactly 50 and keep tallies consistent', async () => {
  const f = await fixture();
  const results = await Promise.all(Array.from({ length: 840 }, (_, i) => f.cast(`v-${i}`, 'a', 'in')));
  assert.equal(results.filter(r => r.ok).length, 50);
  assert.equal(results.filter(r => r.status === 429).length, 790);
  assert.equal(f.votes.length, 50);
  assert.equal(f.tally(), 50);
});

test('existing votes consume the budget; different IPs have independent budgets', async () => {
  const f = await fixture({ existing: 49 });
  const results = await Promise.all(Array.from({ length: 100 }, (_, i) => f.cast(`v-${i}`, i < 50 ? 'a' : 'b', 'in')));
  assert.equal(results.filter(r => r.ok).length, 51);
  assert.equal(f.votes.filter(v => v.ip === 'a').length, 50);
  assert.equal(f.votes.filter(v => v.ip === 'b').length, 50);
  assert.equal(f.tally(), 100);
});

test('regression harness reproduces overshoot if advisory locking is removed', async () => {
  const f = await fixture({ skipLock: true });
  const results = await Promise.all(Array.from({ length: 80 }, (_, i) => f.cast(`v-${i}`, 'a', 'in')));
  assert(results.filter(r => r.ok).length > 50);
});
