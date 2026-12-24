"use client";
import Flag from "./Flag";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { Leader } from "@/lib/leaders";
import type { StateResponse } from "@/lib/types";
import Turnstile from "./Turnstile";
import Portrait from "./Portrait";

const BITS = Array.from({ length: 22 }, (_, i) => {
  const a = (i / 22) * Math.PI * 2;
  const d = 90 + ((i * 37) % 70);
  return { x: Math.cos(a) * d, y: Math.sin(a) * d - 20, r: (i * 71) % 360, c: ["#ffc21a", "#e3172e", "#18b87f", "#2b1166"][i % 4] };
});

export default function Ballot({ leader: l, state, onVoted, onClose, voteReady = false }: {
  voteReady?: boolean;
  leader: Leader; state: StateResponse; onVoted: (s: StateResponse) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const calm = useReducedMotion();
  const [token, setToken] = useState("");
  const [verificationAttempt, setVerificationAttempt] = useState(0);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [justVoted, setJustVoted] = useState(false);
  const [error, setError] = useState("");
  const [shared, setShared] = useState("");
  useEffect(() => { setJustVoted(false); setToken(""); }, [state.gameId, state.phase]);

  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  const mine = state.myVote === l.code;
  const open = state.phase === "world" || state.phase === "final";
  const out = state.phase === "final" && !state.finalists?.includes(l.code);
  const rank = state.tallies.findIndex((t) => t.code === l.code) + 1;
  const votes = state.tallies[rank - 1]?.votes ?? 0;

  async function vote() {
    if (!token || !voteReady || submitting.current || !open || out || state.myVote) return;
    submitting.current = true;
    const turnstileToken = token;
    setToken("");
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/vote", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ country: l.code, turnstileToken }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Your vote didn't go through. Try again.");
      else {
        setJustVoted(true);
        navigator.vibrate?.([30, 40, 80]);
        onVoted(data);
      }
    } catch {
      setError("Your vote didn't go through. Check your connection and try again.");
    }
    submitting.current = false;
    setBusy(false);
    setVerificationAttempt(n => n + 1);
  }

  async function share() {
    const url = `${location.origin}/?pick=${l.code}`;
    const text = `I voted for ${l.leader} (${l.country}) to run the whole planet. Back me up:`;
    try {
      if (navigator.share) await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setShared("Link copied");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setShared(`Copy this link: ${url}`);
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      aria-labelledby="ballot-title"
      className="m-auto w-[min(23rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-transparent text-ink"
    >
      <motion.div initial={calm ? false : { y: 260, rotate: 5 }} animate={{ y: 0, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 22 }} className="ballot px-5 pb-6 pt-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id="ballot-title" className="font-display text-2xl leading-tight">{state.phase === "final" ? "Final ballot" : "World ballot"}</h2>
          <button onClick={() => ref.current?.close()} className="-mr-1 -mt-1 rounded-lg px-2 py-1 font-extrabold underline underline-offset-4">Close</button>
        </div>

        <div className="relative mt-3">
          <Portrait l={l} text="text-8xl" className="aspect-[5/4] w-full border-3 border-ink" />
          {mine && (
            <motion.div
              initial={justVoted && !calm ? { scale: 3.2, rotate: -34, opacity: 0 } : false}
              animate={{ scale: 1, rotate: -13, opacity: 1 }}
              transition={{ type: "spring", stiffness: 620, damping: 24 }}
              className="absolute inset-0 grid place-items-center"
            >
              <span className="rounded-xl border-[6px] border-alarm bg-white/90 px-5 py-1 font-display text-6xl text-alarm outline-3 outline-offset-4 outline-alarm">Voted</span>
            </motion.div>
          )}
          {justVoted && !calm && BITS.map((b, i) => (
            <motion.span
              key={i} aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 size-3" style={{ background: b.c }}
              initial={{ x: 0, y: 0, opacity: 1 }}
              animate={{ x: b.x, y: [0, b.y, b.y + 150], rotate: b.r * 3, opacity: [1, 1, 0] }}
              transition={{ duration: 1.1, delay: 0.16, ease: "easeOut" }}
            />
          ))}
        </div>

        <p className="mt-4 text-2xl font-extrabold leading-tight">{l.leader}</p>
        <p className="mt-1 flex items-center gap-2">
          <Flag code={l.code} className="h-4 w-6 border border-ink object-cover" />
          {l.title}, {l.country}
        </p>
        <p className="mt-2 font-bold" aria-live="polite">
          {rank ? `Number ${rank} with ${votes.toLocaleString("en")} ${votes === 1 ? "vote" : "votes"}` : "No votes yet this round"}
        </p>

        <div className="mt-4">
          {mine ? (
            <button onClick={share} className="btn w-full bg-gold text-lg">Get friends to back {l.leader}</button>
          ) : out ? (
            <p className="font-bold">Knocked out. Only the top 10 are in the final.</p>
          ) : state.myVote ? (
            <p className="font-bold">You've already voted this round.{state.phase === "world" && " You get a new vote in the final."}</p>
          ) : open ? (
            <>
            {voteReady && !busy && !justVoted && <Turnstile key={`${state.gameId}-${state.phase}-${verificationAttempt}`} onToken={setToken} />}
            <button onClick={vote} disabled={busy || !token || !voteReady} className="btn w-full bg-go text-xl">{busy ? "Stamping..." : `Vote for ${l.leader}`}</button>
            </>
          ) : (
            <p className="font-bold">{state.phase === "done" ? "Voting has closed." : "Voting hasn't opened yet."}</p>
          )}
          {!mine && open && !state.myVote && !out && <p className="mt-3 text-center text-sm">One vote per round. You can't change it.</p>}
          <p role="alert" className="mt-3 text-center font-bold text-alarm empty:hidden">{error}</p>
          <p role="status" className="mt-3 break-all text-center font-bold empty:hidden">{shared}</p>
        </div>
      </motion.div>
    </dialog>
  );
}
