import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Share concurrent probes on this instance without caching at the CDN.
let probe: Promise<boolean> | undefined;
let expires = 0;

async function ready() {
  try {
    await prisma.$queryRaw`SELECT 1 FROM "Campaign", "Submission", "Session" LIMIT 0`;
    return true;
  } catch {
    console.error("clippulse.health.database_unavailable");
    return false;
  }
}

export async function GET() {
  if (!probe || Date.now() >= expires) {
    expires = Date.now() + 15000;
    probe = ready();
  }
  const ok = await probe;
  return Response.json({ status: ok ? "ok" : "unavailable" }, {
    status: ok ? 200 : 503,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
