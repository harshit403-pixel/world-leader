"use client";
import { useEffect, useState } from "react";
import type { GameState } from "@/lib/types";

const pad = (n: number) => String(n).padStart(2, "0");
const LABEL = { waiting: "Voting opens in", world: "World round ends in", final: "The final ends in", done: "" };

export default function Countdown({ state, offset, onZero }: { state: GameState; offset: number; onZero: () => void }) {
  const { endsAt, phase } = state;
  // The first render uses the server's clock so the page hydrates cleanly
  const [now, setNow] = useState(state.now);
  const left = endsAt ? Math.max(0, endsAt - now) : 0;

  useEffect(() => {
    const tick = () => setNow(Date.now() + offset);
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [offset]);

  const atZero = !!endsAt && left === 0;
  useEffect(() => {
    if (!atZero) return;
    onZero();
    const t = setInterval(onZero, 2000);
    return () => clearInterval(t);
  }, [atZero, onZero]);

  if (phase === "done") return <Bar className="bg-gold"><p className="font-display text-xl sm:text-2xl">Voting is closed. Earth has a boss.</p></Bar>;
  if (!endsAt) return <Bar className="bg-gold"><p className="font-display text-xl sm:text-2xl">The game starts soon</p></Bar>;

  const s = Math.floor(left / 1000);
  const time = `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  const live = phase !== "waiting";
  return (
    <Bar className={live ? `alarm ${left < 3_600_000 ? "alarm-fast" : ""}` : "bg-gold"}>
      <p className="text-sm font-extrabold leading-tight sm:text-xl">{LABEL[phase]}</p>
      <p role="timer" className="flex font-display text-[2.6rem] leading-none sm:text-6xl">
        {time.split("").map((c, i) => (
          <span key={i} className={`text-center ${c === ":" ? "w-[.4em]" : "w-[.66em]"}`}>{c}</span>
        ))}
      </p>
    </Bar>
  );
}

function Bar({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <div className={`sticky top-0 z-30 border-b-4 border-ink ${className}`}>
      <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:min-h-20">{children}</div>
    </div>
  );
}
