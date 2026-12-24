"use client";
import Flag from "./Flag";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { byCode, LEADERS, matches, type Leader } from "@/lib/leaders";
import type { GameState, StateResponse } from "@/lib/types";
import { GamePoller, POLL_INTERVAL } from "@/lib/game-poller";
import Ballot from "./Ballot";
import RoundOneResults from "./RoundOneResults";
import Countdown from "./Countdown";
import Leaderboard from "./Leaderboard";
import Podium from "./Podium";
import Portrait from "./Portrait";

const REGIONS = ["All", "Africa", "Americas", "Asia", "Europe", "Oceania"];

export default function Game({ initial }: { initial: GameState }) {
  const [state, setState] = useState<StateResponse>({ ...initial, myVote: null });
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [voteReady, setVoteReady] = useState(false);
  const [offline, setOffline] = useState(false);

  const poller = useRef<GamePoller | null>(null);
  const refresh = useCallback(() => {
    if (document.visibilityState === "visible") void poller.current?.refresh();
  }, []);
  const apply = useCallback((s: StateResponse) => poller.current?.acceptVote(s), []);

  useEffect(() => {
    const client = new GamePoller(initial, (s, clockOffset, ready) => {
      setVoteReady(!!ready);
      setState(s);
      if (clockOffset !== undefined) setOffset(clockOffset);
    }, setOffline);
    poller.current = client;
    refresh();
    const t = setInterval(() => { if (document.visibilityState === "visible") void client.poll(); }, POLL_INTERVAL);
    const back = () => {
      if (document.visibilityState === "visible") void client.refresh(true);
    };
    document.addEventListener("visibilitychange", back);
    // Shared links like /?pick=in open straight on that ballot
    const pick = new URLSearchParams(location.search).get("pick");
    if (pick && byCode.has(pick)) setPicked(pick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", back);
      client.stop();
      poller.current = null;
    };
  }, [initial, refresh]);

  const { phase, tallies, myVote } = state;
  const final = phase === "final";
  const mine = myVote ? byCode.get(myVote) : undefined;
  const leader = picked ? byCode.get(picked) : undefined;
  const winner = state.winner ? byCode.get(state.winner) : undefined;

  return (
    <>
      <Countdown state={state} offset={offset} onZero={refresh} />
      {offline && <p role="status" className="bg-ink px-4 py-2 text-center font-bold text-white">Live scores are paused. Reconnecting...</p>}

      <main className="mx-auto max-w-6xl px-4 pb-28">
        {phase === "done" ? (
          <Winner leader={winner} votes={tallies[0]?.votes ?? 0} total={state.totalVotes} />
        ) : (
          <div className="grid grid-cols-1 items-end gap-x-10 gap-y-8 pt-7 sm:pt-12 lg:grid-cols-[1.1fr_1fr]">
            <div className="lg:pb-10">
              <h1 className="text-balance font-display text-[2.7rem] leading-[.98] sm:text-7xl">
                {final ? "Ten left. One gets the planet." : "Who should run the whole planet?"}
              </h1>
              <p className="mt-4 max-w-md text-lg leading-snug">
                {final
                  ? "Scores are back to zero and you have a fresh vote. Most votes when the clock hits zero wins."
                  : "195 leaders and you get one vote. When the clock hits zero, only the top 10 go to the final."}
              </p>
              <a href="#vote" className="btn mt-5 inline-block bg-go text-xl">{mine ? "See everyone" : "Pick your leader"}</a>
            </div>
            <div className="border-b-8 border-ink"><Podium tallies={tallies} onPick={setPicked} /></div>
          </div>
        )}

        {state.gameId && (final || phase === "done") && <RoundOneResults key={state.gameId} gameId={state.gameId} />}

        <div className="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="lg:sticky lg:top-28 lg:order-2">
            <Leaderboard tallies={tallies} phase={phase} myVote={myVote} onPick={setPicked} />
            <p className="mt-3 px-1 font-bold tabular-nums">
              {state.totalVotes.toLocaleString("en")} {state.totalVotes === 1 ? "vote" : "votes"} {phase === "final" || phase === "done" ? "in the final" : "so far"}
            </p>
          </div>
          <Roster state={state} onPick={setPicked} />
        </div>

        <footer className="mt-14 max-w-2xl text-sm leading-relaxed">
          Boss of Earth is a game for fun. It isn't a real election or a scientific poll, and it has no link to any government, party or leader.
          We use one cookie and a scrambled copy of your network address to keep it to one vote each.
        </footer>
      </main>

      {mine && (phase === "world" || final) && !leader && (
        <button onClick={() => setPicked(mine.code)} className="fixed inset-x-0 bottom-0 z-20 flex w-full items-center justify-center gap-3 border-t-4 border-ink bg-gold px-4 py-3 font-extrabold">
          <Flag code={mine.code} className="h-5 w-8 border-2 border-ink object-cover" />
          You voted for {mine.leader}. Get friends in
        </button>
      )}

      {leader && <Ballot voteReady={voteReady} key={leader.code} leader={leader} state={state} onVoted={apply} onClose={() => setPicked(null)} />}
    </>
  );
}

function Winner({ leader, votes, total }: { leader?: Leader; votes: number; total: number }) {
  if (!leader) {
    return <h1 className="pt-12 font-display text-5xl">Nobody voted in the final, so Earth stays boss-free.</h1>;
  }
  return (
    <section className="grid items-center gap-8 pt-8 sm:grid-cols-2 sm:pt-12">
      <Portrait l={leader} text="text-9xl" className="aspect-square w-full max-w-md border-8 border-gold outline-4 outline-ink" />
      <div>
        <h1 className="text-balance font-display text-5xl leading-none sm:text-7xl">{leader.leader} is the Boss of Earth</h1>
        <p className="mt-5 flex items-center gap-3 text-xl">
          <Flag code={leader.code} className="h-7 w-11 border-2 border-ink object-cover" />
          {leader.country} · {votes.toLocaleString("en")} of {total.toLocaleString("en")} votes
        </p>
      </div>
    </section>
  );
}

function Roster({ state, onPick }: { state: StateResponse; onPick: (code: string) => void }) {
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("All");
  const ranks = useMemo(() => new Map(state.tallies.map((t, i) => [t.code, i + 1])), [state.tallies]);
  const pool = useMemo(
    () => (state.finalists ? state.finalists.map((c) => byCode.get(c)!) : LEADERS),
    [state.finalists],
  );
  const list = state.finalists ? pool : pool.filter((l) => (region === "All" || l.region === region) && matches(l, query));
  const canVote = (state.phase === "world" || state.phase === "final") && !state.myVote;

  return (
    <section id="vote" aria-labelledby="roster" className="min-w-0">
      <h2 id="roster" className="font-display text-4xl">{state.finalists ? "The top 10" : "Pick your leader"}</h2>
      {!state.finalists && (
        <>
          <input
            type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            aria-label="Search by leader or country" placeholder="Search leader or country"
            className="mt-4 w-full rounded-xl border-4 border-ink bg-white px-4 py-3 text-lg font-bold placeholder:font-medium placeholder:text-ink/70"
          />
          <div role="group" aria-label="Filter by region" className="mt-3 flex flex-wrap gap-2">
            {REGIONS.map((r) => (
              <button
                key={r} aria-pressed={region === r} onClick={() => setRegion(r)}
                className={`rounded-full border-3 border-ink px-3.5 py-1.5 font-bold ${region === r ? "bg-ink text-white" : "bg-white"}`}
              >{r}</button>
            ))}
          </div>
        </>
      )}
      {list.length === 0 ? (
        <div className="mt-6">
          <p className="text-lg">Nobody matches “{query}”{region !== "All" && ` in ${region}`}. Check the spelling or search all regions.</p>
          <button onClick={() => { setQuery(""); setRegion("All"); }} className="btn mt-3 bg-white">Show everyone</button>
        </div>
      ) : (
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          {list.map((l) => {
            const mine = state.myVote === l.code;
            const rank = ranks.get(l.code);
            return (
              <li key={l.code} style={{ contentVisibility: "auto", containIntrinsicSize: "auto 260px" }}>
                <button
                  onClick={() => onPick(l.code)}
                  className={`flex h-[calc(100%-5px)] w-full flex-col border-3 border-ink text-left shadow-[0_5px_0_var(--color-ink)] transition-transform active:translate-y-[5px] active:shadow-none ${mine ? "bg-gold" : "bg-white"}`}
                >
                  <span className="relative block w-full">
                    <Portrait l={l} text="text-5xl" className="aspect-[4/3] w-full border-b-3 border-ink" />
                    {rank && <span className="absolute left-0 top-0 border-b-3 border-r-3 border-ink bg-white px-2 font-display text-lg leading-7">{rank}</span>}
                  </span>
                  <span className="flex flex-1 flex-col p-2.5">
                    <span className="font-extrabold leading-tight">{l.leader}</span>
                    <span className="mb-2.5 mt-0.5 text-sm leading-tight">{l.country}</span>
                    <span className={`mt-auto block rounded-lg border-2 border-ink py-1.5 text-center font-extrabold ${canVote ? "bg-go" : mine ? "bg-white" : "bg-blush"}`}>
                      {canVote ? "Vote" : mine ? "Your vote" : "View"}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
