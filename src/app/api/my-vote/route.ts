import { NextResponse } from "next/server";
import { getVoteState } from "@/lib/game";
import { PRIVATE_HEADERS } from "@/lib/http-cache";
import { ensureVoter } from "@/lib/voter";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const voter = await ensureVoter();
    return NextResponse.json(await getVoteState(voter), { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Your vote is temporarily unavailable." }, {
      status: 503, headers: PRIVATE_HEADERS,
    });
  }
}
