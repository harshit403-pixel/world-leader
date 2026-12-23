import { NextResponse } from "next/server";
import { addFakeVotes, isLocal, skipAhead, startGame } from "@/lib/game";
import { safeEqual } from "@/lib/voter";
import { PRIVATE_HEADERS } from "@/lib/http-cache";

export async function POST(req: Request) {
  try {
    return await admin(req);
  } catch {
    return NextResponse.json({ error: "Admin actions are temporarily unavailable." }, { status: 503, headers: PRIVATE_HEADERS });
  }
}

async function admin(req: Request) {
  const key = process.env.ADMIN_KEY || (isLocal ? "admin" : "");
  if (!key) return NextResponse.json({ error: "Set ADMIN_KEY on the server first." }, { status: 503, headers: PRIVATE_HEADERS });
  if (!safeEqual(req.headers.get("x-admin-key") ?? "", key))
    return NextResponse.json({ error: "Wrong admin key." }, { status: 401, headers: PRIVATE_HEADERS });

  const body = await req.json().catch(() => ({}));
  if (body.action === "start") {
    const hours = Number(body.hours ?? 12);
    const startsAt = body.startsAt ? new Date(body.startsAt) : new Date();
    if (!(hours > 0 && hours <= 168) || isNaN(+startsAt))
      return NextResponse.json({ error: "Rounds must last between 0 and 168 hours, with a valid start time." }, { status: 400, headers: PRIVATE_HEADERS });
    await startGame(hours, startsAt);
  } else if (isLocal && body.action === "skip") await skipAhead();
  else if (isLocal && body.action === "fake") await addFakeVotes();
  else return NextResponse.json({ error: "Unknown action." }, { status: 400, headers: PRIVATE_HEADERS });
  return NextResponse.json({ ok: true }, { headers: PRIVATE_HEADERS });
}
