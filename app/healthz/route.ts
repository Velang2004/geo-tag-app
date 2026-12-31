import { db } from "../db";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    await db.prepare(
      "SELECT sessions.expires, staff.enabled, cases.assignedAt, photos.path FROM sessions, staff, cases, photos LIMIT 0",
    ).all();
    return Response.json({ ready: true }, { headers });
  } catch {
    return Response.json({ ready: false }, { status: 503, headers });
  }
}
