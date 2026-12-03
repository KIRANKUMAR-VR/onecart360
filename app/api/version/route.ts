import { NextResponse } from "next/server"

// The deploy the server is running now. Phones compare it with the version
// they loaded, and offer a refresh when a newer one is live.
export const dynamic = "force-dynamic"

export function GET() {
  return NextResponse.json(
    { version: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev" },
    { headers: { "Cache-Control": "no-store" } },
  )
}
