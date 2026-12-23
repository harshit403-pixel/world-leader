import { NextResponse } from "next/server";
import { getState } from "@/lib/game";
import { PRIVATE_HEADERS, PUBLIC_STATE_HEADERS } from "@/lib/http-cache";

export async function GET() {
  try {
    // No cookies, request headers, or visitor lookups on this shared response.
    return NextResponse.json(await getState(), { headers: PUBLIC_STATE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Live scores are temporarily unavailable." }, {
      status: 503, headers: PRIVATE_HEADERS,
    });
  }
}
