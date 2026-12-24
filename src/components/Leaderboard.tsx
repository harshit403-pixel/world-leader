"use client";
import Flag from "./Flag";
import { motion } from "motion/react";
import { byCode } from "@/lib/leaders";
import type { Phase, Tally } from "@/lib/types";

export default function Leaderboard({ tallies, phase, myVote, onPick }: {
  tallies: Tally[]; phase: Phase; myVote: string | null; onPick: (code: string) => void;
}) {
  const world = phase === "world";
  const shown = tallies.slice(0, world ? 13 : 10);
  const max = shown[0]?.votes || 1;
  const myRank = tallies.findIndex((t) => t.code === myVote);

  const row = (t: Tally, i: number) => {
    const l = byCode.get(t.code)!;
    return (
      <motion.li layout="position" key={t.code} transition={{ type: "spring", stiffness: 380, damping: 30 }}>
        {world && i === 10 && (
          <p className="mb-2 mt-1 border-t-4 border-dashed border-alarm pt-1.5 text-sm font-extrabold text-alarm">
            Cut line. Only the top 10 reach the final.
          </p>
        )}
        <button
          onClick={() => onPick(t.code)}
          className={`relative flex w-full items-center gap-2.5 overflow-hidden rounded-lg border-2 px-2 py-1.5 text-left ${t.code === myVote ? "border-ink bg-white" : "border-transparent"}`}
        >
          <motion.span
            aria-hidden
            className={`absolute inset-y-0 left-0 ${i === 0 ? "bg-gold" : "bg-blush"}`}
            initial={false}
            animate={{ width: `${Math.max(3, (t.votes / max) * 100)}%` }}
            transition={{ type: "spring", stiffness: 120, damping: 20 }}
          />
          <span className="relative w-7 shrink-0 text-center font-display text-xl">{i + 1}</span>
          <Flag code={t.code} className="relative h-6 w-9 shrink-0 border-2 border-ink object-cover" />
          <span className="relative min-w-0 flex-1 leading-tight">
            <span className="block truncate font-extrabold">{l.leader}</span>
            <span className="block truncate text-sm">{l.country}</span>
          </span>
          <span className="relative font-extrabold tabular-nums">{t.votes.toLocaleString("en")}</span>
        </button>
      </motion.li>
    );
  };

  return (
    <section aria-labelledby="board" className="rounded-2xl border-4 border-ink bg-white p-3 sm:p-4">
      <h2 id="board" className="px-1 pb-2 font-display text-3xl">{phase === "done" ? "Final rankings" : "Leaderboard"}</h2>
      {shown.length === 0 ? (
        <p className="px-1 pb-2">No votes yet. Cast the first one and your leader takes the lead.</p>
      ) : (
        <ol className="space-y-1">
          {shown.map(row)}
          {myRank >= shown.length && row(tallies[myRank], myRank)}
        </ol>
      )}
    </section>
  );
}
