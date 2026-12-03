import { NextResponse } from "next/server";

import { prisma } from "@/lib/db";

// GET /api/health: checks that the deployed app reaches its database (the TP's "/api/students" check).
// Public on purpose (the proxy only guards /dashboard), so it returns counts only: no user data, no config.
export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  try {
    const [activeOffers, lastImport] = await Promise.all([
      prisma.jobOffer.count({ where: { isActive: true } }),
      prisma.importRun.findFirst({
        where: { status: "SUCCEEDED" },
        orderBy: { startedAt: "desc" },
        select: { finishedAt: true },
      }),
    ]);
    return NextResponse.json({
      status: "ok",
      database: "reachable",
      activeOffers,
      lastImport: lastImport?.finishedAt ?? null,
      responseMs: Date.now() - started,
    });
  } catch (e) {
    // Details stay in the server log (Vercel > Logs), never in the public response
    console.error("[health] database check failed:", e);
    return NextResponse.json({ status: "error", database: "unreachable" }, { status: 503 });
  }
}
