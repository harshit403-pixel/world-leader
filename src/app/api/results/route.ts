import { NextResponse } from "next/server";
import { getRoundOneResults } from "@/lib/game";
import { PRIVATE_HEADERS } from "@/lib/http-cache";

export async function GET(req: Request) {
  const gameId = Number(new URL(req.url).searchParams.get("gameId"));
  if (!Number.isSafeInteger(gameId) || gameId <= 0)
    return NextResponse.json({ error: "Invalid game." }, { status: 400, headers: PRIVATE_HEADERS });
  try {
    const results = await getRoundOneResults(gameId);
    if (!results) return NextResponse.json({ error: "Round 1 results are not available yet." }, { status: 409, headers: PRIVATE_HEADERS });
    return NextResponse.json(results, { headers: {
      "Cache-Control": "public, max-age=300",
      "CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      "Vercel-CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    } });
  } catch {
    return NextResponse.json({ error: "Results are temporarily unavailable." }, { status: 503, headers: PRIVATE_HEADERS });
  }
}
