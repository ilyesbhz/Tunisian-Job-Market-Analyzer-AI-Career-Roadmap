import Link from "next/link";

import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/lib/dal";
import { prisma } from "@/lib/db";

import { getAnalyticsGeneratedAt, getJobsFileInfo } from "./data-file";

const fmt = (n: number) => n.toLocaleString("en-US");
const dateTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const DAY_MS = 86_400_000;

// Stat tile: proportional figures at display size
function Tile({ label, value, hint }: { label: string; value: string; hint?: React.ReactNode }) {
  return (
    <Card className="gap-1 shadow-xs">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <p className="text-2xl leading-none font-medium tracking-tight">{value}</p>
        {hint && <div className="text-muted-foreground text-sm">{hint}</div>}
      </CardContent>
    </Card>
  );
}

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

function ageLabel(date: Date) {
  const days = Math.floor((Date.now() - date.getTime()) / DAY_MS);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

export default async function AdminOverviewPage() {
  await requireAdmin();
  const weekAgo = daysAgo(7);
  const [users, admins, newUsers, active, total, roadmaps, favorites, searches, lastRun, file, analyticsAt, recentUsers] =
    await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: "ADMIN" } }),
      prisma.user.count({ where: { createdAt: { gte: weekAgo } } }),
      prisma.jobOffer.count({ where: { isActive: true } }),
      prisma.jobOffer.count(),
      prisma.roadmap.count(),
      prisma.favorite.count(),
      prisma.savedSearch.count(),
      prisma.importRun.findFirst({ orderBy: { startedAt: "desc" }, include: { user: { select: { name: true } } } }),
      getJobsFileInfo(),
      getAnalyticsGeneratedAt(),
      prisma.user.findMany({
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, name: true, email: true, role: true, createdAt: true },
      }),
    ]);

  // The export is newer than the last successful import: there is data waiting to be imported
  const pending =
    file.exists && (!lastRun || lastRun.status !== "SUCCEEDED" || file.modifiedAt > lastRun.startedAt);

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Accounts" value={fmt(users)} hint={`${admins} admin${admins === 1 ? "" : "s"} · ${newUsers} new this week`} />
        <Tile label="Active offers" value={fmt(active)} hint={`${fmt(total - active)} older offers kept for history`} />
        <Tile label="AI roadmaps created" value={fmt(roadmaps)} />
        <Tile label="Saved offers / searches" value={`${fmt(favorites)} / ${fmt(searches)}`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-xs">
          <CardHeader>
            <CardTitle>Data freshness</CardTitle>
            <CardDescription>The pipeline writes data/jobs.json; importing it updates the offers.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span>Last import</span>
              {lastRun ? (
                <span className="flex items-center gap-2 text-right">
                  {lastRun.status === "SUCCEEDED" ? (
                    <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" aria-label="Succeeded" />
                  ) : lastRun.status === "FAILED" ? (
                    <XCircle className="text-destructive size-4" aria-label="Failed" />
                  ) : (
                    <Badge variant="secondary">Running</Badge>
                  )}
                  {dateTime.format(lastRun.startedAt)} ({ageLabel(lastRun.startedAt)})
                  {lastRun.trigger === "web" ? ` by ${lastRun.user?.name ?? "a deleted admin"}` : " from the command line"}
                </span>
              ) : (
                <span className="text-muted-foreground">No import recorded yet</span>
              )}
            </div>
            <div className="flex items-center justify-between gap-3">
              <span>Pipeline export (jobs.json)</span>
              <span className="text-right">
                {file.exists ? `${dateTime.format(file.modifiedAt)} · ${fmt(file.offers)} offers` : "Missing"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span>Market analytics</span>
              <span className="text-right">{analyticsAt ? `${dateTime.format(analyticsAt)} (${ageLabel(analyticsAt)})` : "Missing"}</span>
            </div>
            {pending && (
              <p className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-900 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                The pipeline export is newer than the last successful import.
              </p>
            )}
            <Button asChild variant={pending ? "default" : "outline"} className="w-fit">
              <Link href="/dashboard/admin/import">Go to data import</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader>
            <CardTitle>Newest accounts</CardTitle>
            <CardDescription>
              <Link href="/dashboard/admin/users" className="text-foreground underline underline-offset-4">
                Manage all accounts
              </Link>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col divide-y">
              {recentUsers.map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{u.name}</p>
                    <p className="text-muted-foreground truncate text-xs">{u.email}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {u.role === "ADMIN" && <Badge>Admin</Badge>}
                    <span className="text-muted-foreground text-xs">{ageLabel(u.createdAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
