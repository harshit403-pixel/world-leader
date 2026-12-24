"use client";
import { useEffect, useRef, useState } from "react";

type API = { render: (element: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void };
declare global { interface Window { turnstile?: API } }
let loading: Promise<API> | null = null;
function load(): Promise<API> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loading) return loading;
  loading = new Promise<API>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => { clearTimeout(timer); script.remove(); loading = null; reject(new Error("Verification unavailable")); };
    const timer = setTimeout(fail, 15_000);
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => { clearTimeout(timer); if (window.turnstile) resolve(window.turnstile); else fail(); };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return loading;
}

export default function Turnstile({ onToken }: { onToken: (token: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    let disposed = false;
    let widget: string | undefined;
    let api: API | undefined;
    onToken("");
    setError("");
    const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    if (!sitekey || (process.env.NODE_ENV !== "development" && /^[123]x0{20}(AA|AB|BB|FF)$/.test(sitekey))) {
      setError("Verification is not configured. Please try again later.");
      return;
    }
    const failed = (message: string) => { if (!disposed) { onToken(""); setError(message); } };
    void load().then(loaded => {
      if (disposed || !container.current) return;
      api = loaded;
      widget = api.render(container.current, {
        sitekey, action: "vote", size: "compact", theme: "light", retry: "never",
        "response-field": false,
        callback: (token: string) => { if (!disposed) { setError(""); onToken(token); } },
        "expired-callback": () => failed("Verification expired. Please verify again."),
        "timeout-callback": () => failed("Verification timed out. Please try again."),
        "error-callback": () => { failed("Verification could not load. Please try again."); return true; },
      });
    }).catch(() => failed("Verification could not load. Check your connection and try again."));
    return () => { disposed = true; onToken(""); if (widget !== undefined) api?.remove(widget); };
  }, [attempt, onToken]);
  return <div className="mb-3 flex flex-col items-center gap-2">
    <div ref={container} />
    {error && <p role="status" className="text-center text-sm font-bold">{error} <button type="button" onClick={() => setAttempt(n => n + 1)} className="underline">Retry verification</button></p>}
  </div>;
}
