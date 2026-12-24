"use client";
import { useEffect, useRef, useState } from "react";
import { byCode } from "@/lib/leaders";
import type { RoundOneResults as Results } from "@/lib/types";
import Flag from "./Flag";

export default function RoundOneResults({ gameId }: { gameId: number }) {
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Results | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!open) return;
    const d = dialog.current!;
    d.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { d.close(); document.body.style.overflow = previous; };
  }, [open]);

  async function load() {
    setOpen(true);
    if (results || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(`/api/results?gameId=${gameId}`, { credentials: "omit", signal: controller.signal });
      if (!response.ok) throw new Error();
      setResults(await response.json());
    } catch { setError("Results are temporarily unavailable. Try again."); }
    finally { clearTimeout(timeout); pending.current = false; setBusy(false); }
  }

  return <>
    <button className="btn mt-6 bg-white" onClick={() => void load()}>View Round 1 Results</button>
    {open && <dialog ref={dialog} onClose={() => setOpen(false)} onClick={e => { if (e.target === e.currentTarget) setOpen(false); }} aria-labelledby="round-one-title" className="m-auto max-h-[85dvh] w-[min(48rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border-4 border-ink bg-white p-3 text-ink sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 id="round-one-title" className="font-display text-3xl">Round 1 Results</h2>
        <button autoFocus className="font-extrabold underline underline-offset-4" onClick={() => setOpen(false)}>Close</button>
      </div>
      {busy && <p role="status" className="mt-4">Loading results...</p>}
      {error && <p role="alert" className="mt-4">{error} <button className="underline" onClick={() => void load()}>Try again</button></p>}
      {results && <>
        <p className="my-3 font-bold tabular-nums">{results.totalVotes.toLocaleString("en")} Round 1 votes</p>
        <ol className="space-y-1">
          {results.tallies.map((t, i) => {
            const leader = byCode.get(t.code)!;
            const qualified = results.finalists.includes(t.code);
            return <li key={t.code} className={`flex items-center gap-2 rounded-lg border-2 border-ink p-2 ${qualified ? "bg-gold" : "bg-white"}`}>
              <span className="w-9 shrink-0 text-center font-display text-xl">{i + 1}</span>
              <Flag code={t.code} className="h-6 w-9 shrink-0 border-2 border-ink" />
              <span className="min-w-0 flex-1 leading-tight"><span className="block font-extrabold">{leader.leader}</span><span className="text-sm">{leader.country}</span>{qualified && <span className="ml-2 inline-block rounded border-2 border-ink bg-white px-1 text-xs font-bold">Qualified</span>}</span>
              <span className="font-extrabold tabular-nums">{t.votes.toLocaleString("en")} <span className="sr-only">votes</span></span>
            </li>;
          })}
        </ol>
      </>}
    </dialog>}
  </>;
}
