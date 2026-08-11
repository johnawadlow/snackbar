import { db } from "@/lib/supabase";

// Supabase pauses a free-tier project after 7 idle days, and the snackbar is
// idle by design. A daily cron hits this route to keep the database awake.
// It must issue a real query — a route that returns ok without touching
// Postgres would keep passing while the project pauses underneath it.

// A GET handler that reads nothing from the request can be prerendered at
// build time, which would serve the cron a cached body and never reach the db.
export const dynamic = "force-dynamic";

export async function GET() {
  const { count, error } = await db()
    .from("notes")
    .select("id", { count: "exact", head: true });

  if (error) {
    return Response.json({ ok: false, error: error.message }, { status: 503 });
  }

  return Response.json({ ok: true, notes: count });
}
