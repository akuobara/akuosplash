import { NextResponse } from "next/server";

// Health check para AkuoSplash
export async function GET() {
  return NextResponse.json({
    ok: true,
    app: "AkuoSplash",
    version: "1.0.0",
    timestamp: new Date().toISOString(),
  });
}
