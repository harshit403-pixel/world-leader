import { NextResponse } from "next/server";
import { castVote, getMyVote, getState } from "@/lib/game";
import { ipHash, readVoter } from "@/lib/voter";
import { PRIVATE_HEADERS } from "@/lib/http-cache";
import { verifyTurnstile } from "@/lib/turnstile";

export async function POST(req: Request) {
  try {
    return await vote(req);
  } catch {
    return NextResponse.json({ error: "Voting is temporarily unavailable. Please try again." }, { status: 503, headers: PRIVATE_HEADERS });
  }
}

async function vote(req: Request) {
  const voter = await readVoter();
  if (!voter) return NextResponse.json({ error: "Turn on cookies for this site, then reload and vote again." }, { status: 401, headers: PRIVATE_HEADERS });
  const body = await req.json().catch(() => null);
  const country = body?.country;
  if (typeof country !== "string") return NextResponse.json({ error: "Pick a leader first." }, { status: 400, headers: PRIVATE_HEADERS });

  const verification = await verifyTurnstile(body?.turnstileToken);
  if (!verification.ok) return NextResponse.json({ error: verification.error }, { status: verification.status, headers: PRIVATE_HEADERS });
  const result = await castVote(voter, ipHash(req), country);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status, headers: PRIVATE_HEADERS });
  const state = await getState();
  return NextResponse.json({ ...state, myVote: await getMyVote(voter, state) }, { headers: PRIVATE_HEADERS });
}
