import "server-only";
import { getDb, type Tx } from "./db";
import { byCode, LEADERS } from "./leaders";
import type { GameState, Phase, Tally, VoteState, RoundOneResults } from "./types";

const FINALISTS = 10;
export const isLocal = process.env.NODE_ENV !== "production" && !process.env.DATABASE_URL;

type Game = {
  id: number; start: number; roundMs: number; now: number;
  finalists: string[] | null; winner: string | null; finished: boolean;
};

async function latestGame(tx: Tx, lock: "" | "for share" | "for update" = ""): Promise<Game | null> {
  const { rows } = await tx.query(`select * from games order by id desc limit 1 ${lock}`);
  const r = rows[0];
  if (!r) return null;
  // Read the clock after the lock is held, so nobody votes into a closed round
  const clock = await tx.query("select clock_timestamp() as now");
  return {
    id: r.id, start: +new Date(r.starts_at), roundMs: Number(r.round_ms), now: +new Date(clock.rows[0].now),
    finalists: r.finalists, winner: r.winner, finished: !!r.finished_at,
  };
}

function phaseOf(g: Game): Phase {
  if (g.now < g.start) return "waiting";
  if (g.now < g.start + g.roundMs) return "world";
  if (g.now < g.start + g.roundMs * 2) return "final";
  return "done";
}
const roundOf = (p: Phase) => (p === "world" ? 1 : 2);

/** Best first. On a tie, whoever reached that count first is ahead. */
async function standings(tx: Tx, gameId: number, round: number): Promise<Tally[]> {
  const { rows } = await tx.query(
    `select country, votes from tallies where game_id = $1 and round = $2
     order by votes desc, last_vote_at asc, country asc`,
    [gameId, round],
  );
  return rows.map((r) => ({ code: r.country, votes: r.votes }));
}

const needsSettling = (g: Game) => {
  const p = phaseOf(g);
  return ((p === "final" || p === "done") && !g.finalists) || (p === "done" && !g.finished);
};

/** Locks in the top 10, then the winner, once each deadline has passed. */
async function settle(tx: Tx) {
  const g = await latestGame(tx, "for update");
  if (!g || !needsSettling(g)) return;
  if (!g.finalists) {
    const top = (await standings(tx, g.id, 1)).map((t) => t.code);
    const fill = LEADERS.map((l) => l.code).filter((c) => !top.includes(c));
    await tx.query("update games set finalists = $2 where id = $1", [g.id, [...top, ...fill].slice(0, FINALISTS)]);
  }
  if (phaseOf(g) === "done") {
    const [first] = await standings(tx, g.id, 2);
    await tx.query("update games set winner = $2, finished_at = now() where id = $1", [g.id, first?.code ?? null]);
  }
}

export async function getState(): Promise<GameState> {
  const db = await getDb();
  let g = await latestGame(db);
  if (!g && isLocal) {
    await startGame(12);
    g = await latestGame(db);
  }
  if (!g) {
    return { phase: "waiting", gameId: null, now: Date.now(), endsAt: null, tallies: [], totalVotes: 0, finalists: null, winner: null };
  }
  if (needsSettling(g)) {
    await db.transaction(settle);
    g = (await latestGame(db))!;
  }
  const phase = phaseOf(g);
  const tallies = phase === "waiting" ? [] : await standings(db, g.id, roundOf(phase));
  if ((phase === "final" || phase === "done") && g.finalists) {
    const ranked = new Set(tallies.map(t => t.code));
    tallies.push(...g.finalists.filter(code => !ranked.has(code)).map(code => ({ code, votes: 0 })));
  }
  return {
    phase, gameId: g.id, now: g.now, tallies,
    endsAt: { waiting: g.start, world: g.start + g.roundMs, final: g.start + g.roundMs * 2, done: null }[phase],
    totalVotes: tallies.reduce((n, t) => n + t.votes, 0),
    finalists: phase === "world" || phase === "waiting" ? null : g.finalists,
    winner: g.winner,
  };
}

export async function getMyVote(voter: string, s: Pick<GameState, "gameId" | "phase">): Promise<string | null> {
  if (!s.gameId || s.phase === "waiting") return null;
  const db = await getDb();
  const { rows } = await db.query("select country from votes where game_id = $1 and round = $2 and voter = $3", [
    s.gameId, roundOf(s.phase), voter,
  ]);
  return rows[0]?.country ?? null;
}

/** Personal state needs only the current game/round, not leaderboard queries. */
export async function getVoteState(voter: string): Promise<VoteState> {
  const g = await latestGame(await getDb());
  const context = { gameId: g?.id ?? null, phase: g ? phaseOf(g) : "waiting" as Phase };
  return { ...context, myVote: await getMyVote(voter, context) };
}

export type VoteResult = { ok: true } | { ok: false; status: number; error: string };

export async function castVote(voter: string, ipHash: string, country: string): Promise<VoteResult> {
  if (!byCode.has(country)) return { ok: false, status: 400, error: "That leader isn't in the game." };
  const db = await getDb();
  await getState(); // settles the top 10 if the round just ended
  const maxPerIp = Number(process.env.MAX_VOTES_PER_IP) || 50;

  const result = await db.transaction(async (tx): Promise<VoteResult> => {
    // Each statement must see votes committed by the previous lock holder.
    await tx.query("set transaction isolation level read committed");
    const g = await latestGame(tx, "for share");
    const phase = g ? phaseOf(g) : "waiting";
    if (!g || phase === "waiting") return { ok: false, status: 409, error: "Voting hasn't opened yet." };
    if (phase === "done") return { ok: false, status: 409, error: "Voting has closed." };
    if (phase === "final" && !g.finalists?.includes(country))
      return { ok: false, status: 409, error: "The final has started. Pick one of the top 10." };

    const round = roundOf(phase);
    // Transaction-scoped locks work with Neon's transaction pooler and release
    // on commit/rollback. Include game and round so budgets remain independent.
    await tx.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      JSON.stringify(["vote-ip", g.id, round, ipHash]),
    ]);
    // A queued request may have waited across the round deadline.
    const clock = await tx.query("select clock_timestamp() as now");
    if (phaseOf({ ...g, now: +new Date(clock.rows[0].now) }) !== phase)
      return { ok: false, status: 409, error: "The round has ended. Refresh and try again." };
    const mine = await tx.query("select 1 from votes where game_id = $1 and round = $2 and voter = $3", [g.id, round, voter]);
    if (mine.rows.length) return { ok: false, status: 409, error: "You've already voted this round." };
    const ip = await tx.query("select count(*)::int as n from votes where game_id = $1 and round = $2 and ip_hash = $3", [g.id, round, ipHash]);
    if (ip.rows[0].n >= maxPerIp)
      return { ok: false, status: 429, error: "Too many votes from this network. Try mobile data instead." };

    const added = await tx.query(
      `insert into votes (game_id, round, voter, ip_hash, country) values ($1, $2, $3, $4, $5)
       on conflict do nothing returning 1`,
      [g.id, round, voter, ipHash, country],
    );
    if (!added.rows.length) return { ok: false, status: 409, error: "You've already voted this round." };
    await tx.query(
      `insert into tallies (game_id, round, country, votes, last_vote_at) values ($1, $2, $3, 1, clock_timestamp())
       on conflict (game_id, round, country)
       do update set votes = tallies.votes + 1, last_vote_at = clock_timestamp()`,
      [g.id, round, country],
    );
    return { ok: true };
  });
  return result;
}

export async function startGame(hoursPerRound: number, startsAt = new Date()) {
  const db = await getDb();
  await db.query("insert into games (starts_at, round_ms) values ($1, $2)", [
    startsAt.toISOString(), Math.round(hoursPerRound * 3_600_000),
  ]);
}

/** Local testing only: jump to 10 seconds before the current round ends. */
export async function skipAhead() {
  const s = await getState();
  if (!s.gameId || !s.endsAt) return;
  const db = await getDb();
  await db.query("update games set starts_at = starts_at - make_interval(secs => $2) where id = $1", [
    s.gameId, Math.max(0, (s.endsAt - s.now) / 1000 - 10),
  ]);
}

/** Local testing only: fill the board with made-up votes. */
export async function addFakeVotes() {
  const s = await getState();
  if (!s.gameId || (s.phase !== "world" && s.phase !== "final")) return;
  const db = await getDb();
  const pool = s.finalists ?? [...LEADERS].sort(() => Math.random() - 0.5).slice(0, 30).map((l) => l.code);
  for (const code of pool) {
    await db.query(
      `insert into tallies (game_id, round, country, votes) values ($1, $2, $3, $4)
       on conflict (game_id, round, country) do update set votes = tallies.votes + excluded.votes, last_vote_at = now()`,
      [s.gameId, roundOf(s.phase), code, 1 + Math.floor(Math.random() ** 2 * 900)],
    );
  }
}

/** Frozen Round 1 standings, fetched only when requested for this game. */
export async function getRoundOneResults(gameId: number): Promise<RoundOneResults | null> {
  const db = await getDb();
  const { rows } = await db.query("select id, finalists, starts_at, round_ms, clock_timestamp() as now from games where id = $1", [gameId]);
  const g = rows[0];
  if (!g || !g.finalists || +new Date(g.now) < +new Date(g.starts_at) + Number(g.round_ms)) return null;
  const tallies = await standings(db, gameId, 1);
  const ranked = new Set(tallies.map(t => t.code));
  return { gameId, finalists: g.finalists, totalVotes: tallies.reduce((n, t) => n + t.votes, 0),
    tallies: [...tallies, ...LEADERS.filter(l => !ranked.has(l.code)).map(l => ({ code: l.code, votes: 0 }))] };
}
