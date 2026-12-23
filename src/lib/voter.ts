import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE = "voter";

function secret() {
  const s = process.env.VOTE_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("VOTE_SECRET is not set");
  return "local-only-secret";
}
const sign = (v: string) => createHmac("sha256", secret()).update(v).digest("base64url");

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(sign(a)), y = Buffer.from(sign(b));
  return timingSafeEqual(x, y);
}

/** The signed anonymous id for this browser, or null if it's missing or forged. */
export async function readVoter(): Promise<string | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  const [id, sig] = raw?.split(".") ?? [];
  return id && sig && safeEqual(sig, sign(id)) ? id : null;
}

export async function ensureVoter(): Promise<string> {
  const existing = await readVoter();
  if (existing) return existing;
  const id = randomUUID();
  (await cookies()).set(COOKIE, `${id}.${sign(id)}`, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 90,
  });
  return id;
}

/** IPs are only ever stored as a keyed hash. */
export function ipHash(req: Request) {
  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  return sign(`ip:${ip}`);
}
