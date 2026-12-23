"use client";
import { useState } from "react";

export default function AdminPanel({ local }: { local: boolean }) {
  const [key, setKey] = useState("");
  const [hours, setHours] = useState("12");
  const [startsAt, setStartsAt] = useState("");
  const [msg, setMsg] = useState("");

  async function run(body: object, done: string) {
    setMsg("Working...");
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "content-type": "application/json", "x-admin-key": key },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      setMsg(res.ok ? done : (data.error ?? "That didn't work. Check the server logs."));
    } catch {
      setMsg("Can't reach the server. Check your connection.");
    }
  }
  const field = "mt-1 w-full rounded-lg border-3 border-ink bg-white px-3 py-2.5 text-base";

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <h1 className="font-display text-4xl">Game control</h1>
      <form
        className="mt-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!confirm("Start a new game? It replaces the one that's live now.")) return;
          run({ action: "start", hours: Number(hours), startsAt: startsAt ? new Date(startsAt).toISOString() : undefined }, "New game is set.");
        }}
      >
        <label className="block font-bold">Admin key
          <input type="password" required value={key} onChange={(e) => setKey(e.target.value)} className={field} />
        </label>
        <label className="block font-bold">Hours per round
          <input type="number" step="any" min="0.01" max="168" required value={hours} onChange={(e) => setHours(e.target.value)} className={field} />
        </label>
        <label className="block font-bold">Start time (empty starts now)
          <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={field} />
        </label>
        <button className="btn w-full bg-gold">Start new game</button>
      </form>
      {local && (
        <div className="mt-8 border-t-3 border-dashed border-ink pt-6">
          <p className="mb-3">Testing tools. These only exist on your own machine, where the key is “admin”.</p>
          <div className="flex gap-3">
            <button onClick={() => run({ action: "fake" }, "Fake votes added.")} className="btn flex-1 bg-white">Add fake votes</button>
            <button onClick={() => run({ action: "skip" }, "10 seconds left in this round.")} className="btn flex-1 bg-white">Skip to end</button>
          </div>
        </div>
      )}
      <p role="status" className="mt-6 font-bold">{msg}</p>
    </main>
  );
}
