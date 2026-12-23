import { NextResponse } from "next/server";
import { castVote, getMyVote, getState } from "@/lib/game";
import { ipHash, readVoter } from "@/lib/voter";

export async function POST(req: Request) {
  const voter = await readVoter();
  if (!voter) return NextResponse.json({ error: "Turn on cookies for this site, then reload and vote again." }, { status: 401 });
  const body = await req.json().catch(() => null);
  const country = body?.country;
  if (typeof country !== "string") return NextResponse.json({ error: "Pick a country first." }, { status: 400 });

  const result = await castVote(voter, ipHash(req), country);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  const state = await getState();
  return NextResponse.json({ ...state, myVote: await getMyVote(voter, state) });
}
