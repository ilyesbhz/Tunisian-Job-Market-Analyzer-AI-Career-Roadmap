import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/dal";
import { prisma } from "@/lib/db";

import { ImportButton } from "../_components/import-button";
import { getJobsFileInfo } from "../data-file";

// The import (a server action on this page) upserts ~6,000 offers: on Vercel, talking to a remote database,
// that can take a few minutes, longer than the default function time limit
export const maxDuration = 300;

const fmt = (n: number) => n.toLocaleString("en-US");
const dateTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function duration(start: Date, end: Date | null) {
  if (!end) return "-";
  const s = Math.round((end.getTime() - start.getTime()) / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

export default async function AdminImportPage() {
  await requireAdmin();
  const [file, runs] = await Promise.all([
    getJobsFileInfo(),
    prisma.importRun.findMany({
      orderBy: { startedAt: "desc" },
      take: 20,
      include: { user: { select: { name: true } } },
    }),
  ]);
  const running = runs.some((r) => r.status === "RUNNING");

  return (
    <>
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle>Import the latest pipeline export</CardTitle>
          <CardDescription>
            Same import as <code className="text-xs">npm run import:jobs</code>: offers in the file are added or updated,
            and offers no longer in it are marked as not listed (kept, so saved offers keep working).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {file.exists ? (
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              <div className="bg-muted/40 rounded-lg border p-3">
                <p className="text-muted-foreground text-xs">File</p>
                <p className="font-medium">data/jobs.json · {file.sizeMb.toFixed(1)} MB</p>
                <p className="text-muted-foreground text-xs">Written {dateTime.format(file.modifiedAt)}</p>
              </div>
              <div className="bg-muted/40 rounded-lg border p-3">
                <p className="text-muted-foreground text-xs">Offers in the file</p>
                <p className="text-xl font-medium">{fmt(file.offers)}</p>
              </div>
              <div className="bg-muted/40 rounded-lg border p-3">
                <p className="text-muted-foreground text-xs">By country</p>
                <ul className="text-sm">
                  {file.byCountry.map(([c, n]) => (
                    <li key={c} className="flex justify-between gap-2">
                      <span>{c}</span>
                      <span className="tabular-nums">{fmt(n)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <p className="text-destructive text-sm">
              data/jobs.json was not found. Run the pipeline export (python -m src.export.export_jobs) first.
            </p>
          )}
          <ImportButton disabled={!file.exists || running} />
          {running && <p className="text-muted-foreground text-sm">An import is running. Reload this page to see when it ends.</p>}
        </CardContent>
      </Card>

      <Card className="py-0 shadow-xs">
        <CardHeader className="pt-4">
          <CardTitle>Import history</CardTitle>
          <CardDescription>The last 20 runs, from this page or the command line.</CardDescription>
        </CardHeader>
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="px-4">Started</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>By</TableHead>
              <TableHead className="text-right">Imported</TableHead>
              <TableHead className="text-right">Invalid</TableHead>
              <TableHead className="text-right">No longer listed</TableHead>
              <TableHead className="text-right">Active after</TableHead>
              <TableHead className="px-4">Duration</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.map((r) => (
              <TableRow key={r.id} className="align-top">
                <TableCell className="px-4 whitespace-nowrap">{dateTime.format(r.startedAt)}</TableCell>
                <TableCell>
                  {r.status === "SUCCEEDED" ? (
                    <Badge variant="secondary">Succeeded</Badge>
                  ) : r.status === "FAILED" ? (
                    <Badge variant="destructive">Failed</Badge>
                  ) : (
                    <Badge variant="outline">Running</Badge>
                  )}
                  {r.message && <p className="text-muted-foreground mt-1 max-w-64 text-xs whitespace-normal">{r.message}</p>}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {r.trigger === "web" ? (r.user?.name ?? "Deleted admin") : "Command line"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{fmt(r.processed)}</TableCell>
                <TableCell className="text-right tabular-nums">{fmt(r.skipped)}</TableCell>
                <TableCell className="text-right tabular-nums">{fmt(r.deactivated)}</TableCell>
                <TableCell className="text-right tabular-nums">{r.activeOffers != null ? fmt(r.activeOffers) : "-"}</TableCell>
                <TableCell className="text-muted-foreground px-4 whitespace-nowrap">{duration(r.startedAt, r.finishedAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {runs.length === 0 && (
          <p className="text-muted-foreground px-5 pb-8 text-center text-sm">
            No import recorded yet. Runs are logged from now on.
          </p>
        )}
      </Card>
    </>
  );
}
