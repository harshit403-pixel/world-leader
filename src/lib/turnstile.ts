import "server-only";

const TEST_SECRETS = ["1", "2", "3"].map(n => `${n}x0000000000000000000000000000000AA`);
const TEST_SITE = /^[123]x0{20}(AA|AB|BB|FF)$/;
type Verification = { ok: true } | { ok: false; status: number; error: string };

export async function verifyTurnstile(token: unknown): Promise<Verification> {
  const invalid = { ok: false as const, status: 403, error: "Verification failed or expired. Please verify again." };
  const unavailable = { ok: false as const, status: 503, error: "Verification is temporarily unavailable. Please try again." };
  if (typeof token !== "string" || !token.trim() || token.length > 2048) return invalid;
  const secret = process.env.TURNSTILE_SECRET_KEY;
  const development = process.env.NODE_ENV === "development" && !process.env.VERCEL;
  const dummy = !!secret && TEST_SECRETS.includes(secret);
  if (!secret || (!development && (dummy || TEST_SITE.test(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "")))) return unavailable;
  // Trust configured deployment identity, never Host/Origin supplied by a caller.
  let hostname: string;
  try {
    const site = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "");
    hostname = site.hostname;
    if (!development && (site.protocol !== "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(hostname))) return unavailable;
  } catch { if (!development) return unavailable; hostname = "localhost"; }
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, response: token }), cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return unavailable;
    const result = await response.json();
    // Siteverify atomically consumes real tokens and rejects expired/replayed ones.
    if (result?.success !== true) return invalid;
    // Official dummy responses omit action and always use example.com.
    if (development && dummy) return result.hostname === "example.com" ? { ok: true } : invalid;
    const allowed = result.hostname === hostname || (development && ["localhost", "127.0.0.1"].includes(result.hostname));
    if (!allowed || result.action !== "vote") return invalid;
    const issued = Date.parse(result.challenge_ts);
    if (!Number.isFinite(issued) || Date.now() - issued > 300_000 || issued > Date.now() + 30_000) return invalid;
    return { ok: true };
  } catch { return unavailable; }
}
