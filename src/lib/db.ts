import "server-only";

type Row = Record<string, any>;
export type Tx = { query: (sql: string, params?: any[]) => Promise<{ rows: Row[] }> };
export type Db = Tx & { transaction: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T> };

const SCHEMA = [
  `create table if not exists games (
     id serial primary key,
     starts_at timestamptz not null,
     round_ms bigint not null,
     finalists text[],
     winner text,
     finished_at timestamptz
   )`,
  `create table if not exists votes (
     game_id int not null references games(id) on delete cascade,
     round smallint not null,
     voter text not null,
     ip_hash text not null,
     country text not null,
     created_at timestamptz not null default now(),
     primary key (game_id, round, voter)
   )`,
  `create index if not exists votes_ip on votes (game_id, round, ip_hash)`,
  `create table if not exists tallies (
     game_id int not null references games(id) on delete cascade,
     round smallint not null,
     country text not null,
     votes int not null default 0,
     last_vote_at timestamptz not null default now(),
     primary key (game_id, round, country)
   )`,
];

async function connect(): Promise<Db> {
  let db: Db;
  if (process.env.DATABASE_URL) {
    const { Pool } = (await import("pg")).default;
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
    pool.on("error", (e) => console.error("Database connection lost", e));
    db = {
      query: (sql, params) => pool.query(sql, params),
      async transaction(fn) {
        const client = await pool.connect();
        try {
          await client.query("begin");
          const out = await fn(client);
          await client.query("commit");
          return out;
        } catch (e) {
          await client.query("rollback").catch(() => {});
          throw e;
        } finally {
          client.release();
        }
      },
    };
  } else {
    if (process.env.VERCEL) throw new Error("DATABASE_URL is not set");
    const { PGlite } = await import("@electric-sql/pglite");
    db = (await PGlite.create("./.localdb")) as unknown as Db;
  }
  await db.transaction(async (tx) => {
    await tx.query("select pg_advisory_xact_lock(724001)");
    for (const sql of SCHEMA) await tx.query(sql);
  });
  return db;
}

const g = globalThis as unknown as { __db?: Promise<Db> };
export function getDb() {
  g.__db ??= connect().catch((e) => {
    g.__db = undefined;
    throw e;
  });
  return g.__db;
}
