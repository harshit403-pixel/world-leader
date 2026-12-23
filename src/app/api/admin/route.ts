import { NextResponse } from "next/server";
import { addFakeVotes, isLocal, skipAhead, startGame } from "@/lib/game";
import { safeEqual } from "@/lib/voter";

export async function POST(req: Request) {
  const key = process.env.ADMIN_KEY || (isLocal ? "admin" : "");
  if (!key) return NextResponse.json({ error: "Set ADMIN_KEY on the server first." }, { status: 503 });
  if (!safeEqual(req.headers.get("x-admin-key") ?? "", key))
    return NextResponse.json({ error: "Wrong admin key." }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  if (body.action === "start") {
    const hours = Number(body.hours ?? 12);
    const startsAt = body.startsAt ? new Date(body.startsAt) : new Date();
    if (!(hours > 0 && hours <= 168) || isNaN(+startsAt))
      return NextResponse.json({ error: "Rounds must last between 0 and 168 hours, with a valid start time." }, { status: 400 });
    await startGame(hours, startsAt);
  } else if (isLocal && body.action === "skip") await skipAhead();
  else if (isLocal && body.action === "fake") await addFakeVotes();
  else return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
