"use client";
import { motion } from "motion/react";
import { byCode } from "@/lib/leaders";
import type { Tally } from "@/lib/types";
import Portrait from "./Portrait";

const STEP = [
  { h: "min-h-28 sm:min-h-36", bg: "bg-gold", order: "order-2", size: "h-32 sm:h-44" },
  { h: "min-h-20 sm:min-h-24", bg: "bg-white", order: "order-1", size: "h-24 sm:h-36" },
  { h: "min-h-16", bg: "bg-blush", order: "order-3", size: "h-24 sm:h-36" },
];

export default function Podium({ tallies, onPick }: { tallies: Tally[]; onPick: (code: string) => void }) {
  return (
    <ol className="flex items-end gap-2 sm:gap-3">
      {STEP.map((step, i) => {
        const t = tallies[i];
        const l = t && byCode.get(t.code);
        return (
          <li key={i} className={`flex min-w-0 flex-1 flex-col ${step.order}`}>
            {l ? (
              <motion.button
                key={l.code}
                initial={{ y: -40, scale: 0.9 }}
                animate={{ y: 0, scale: 1 }}
                transition={{ type: "spring", stiffness: 420, damping: 16 }}
                onClick={() => onPick(l.code)}
                aria-label={`View ${l.leader} (${l.country})`}
                className="block w-full px-1.5 text-center"
              >
                <Portrait l={l} className={`${step.size} rounded-t-xl border-3 border-b-0 border-ink`} />
              </motion.button>
            ) : (
              <div className={`${step.size} mx-1.5 grid place-items-center rounded-t-xl border-3 border-b-0 border-dashed border-ink font-display text-4xl`}>?</div>
            )}
            <div className={`${step.h} ${step.bg} border-4 border-b-0 border-ink px-1 py-1.5 text-center`}>
              <p className="break-words text-sm font-extrabold leading-tight sm:text-base">{l ? l.leader : "Open spot"}</p>
              {l && <p className="truncate text-xs sm:text-sm">{l.country}</p>}
              <p className="font-display text-2xl leading-none sm:text-3xl">
                {i + 1}<span className="sr-only"> place</span>
              </p>
              {t && i < 2 && <p className="text-xs font-bold tabular-nums sm:text-sm">{t.votes.toLocaleString("en")} {t.votes === 1 ? "vote" : "votes"}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
