import { NextResponse } from "next/server";
import { getMyVote, getState } from "@/lib/game";
import { ensureVoter } from "@/lib/voter";

export const dynamic = "force-dynamic";

export async function GET() {
  const voter = await ensureVoter();
  const state = await getState();
  return NextResponse.json({ ...state, myVote: await getMyVote(voter, state) }, { headers: { "cache-control": "no-store" } });
}
