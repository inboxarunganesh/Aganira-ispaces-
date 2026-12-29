export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ status: "ok", service: "aganira-ispaces", time: new Date().toISOString() });
}
