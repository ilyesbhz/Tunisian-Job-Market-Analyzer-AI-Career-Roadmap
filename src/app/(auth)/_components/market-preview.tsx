import { TrendingDown, TrendingUp } from "lucide-react";

import { DailyTrendChart, HBarChart } from "@/components/charts";
import { Badge } from "@/components/ui/badge";
import { getTrends } from "@/lib/trends";

const fmt = (n: number) => n.toLocaleString("en-US");
const monthFmt = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Compact stat tile: proportional figures (no tabular-nums at display size)
function Tile({ label, value, hint }: { label: string; value: string; hint?: React.ReactNode }) {
  return (
    <div className="bg-muted/40 rounded-lg border p-3">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 text-xl leading-none font-medium tracking-tight">{value}</p>
      {hint && <div className="text-muted-foreground mt-1.5 text-xs">{hint}</div>}
    </div>
  );
}

/**
 * Public market snapshot for signed-out visitors (login / signup). Only market-wide aggregates
 * from the pipeline's analytics files: nothing about any user. Returns null when there is no data.
 */
export async function MarketPreview() {
  const t = await getTrends("tn");
  if (!t.overview) return null;

  const last30 = t.daily.slice(-30);

  return (
    <section
      aria-label="Live Tunisian job market snapshot"
      className="bg-card text-card-foreground flex min-h-0 flex-col gap-4 overflow-hidden rounded-2xl p-5 shadow-lg"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Tunisian job market today</p>
          <p className="text-muted-foreground text-xs">
            {t.generatedAt ? `Updated ${dateFmt.format(new Date(t.generatedAt))}` : "From our latest data"}
          </p>
        </div>
        <Badge variant="secondary">
          <span aria-hidden className="size-1.5 rounded-full bg-emerald-500" />
          Live data
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Tile label="Active offers" value={fmt(t.overview.activeJobs)} />
        <Tile
          label="Companies posting"
          value={fmt(t.overview.companies)}
          hint={`since ${monthFmt.format(new Date(t.overview.firstPosting))}`}
        />
        <Tile
          label="Median salary"
          value={t.overview.medianMonthly ? `${fmt(t.overview.medianMonthly)} TND` : "-"}
          hint="per month, when stated"
        />
        <Tile
          label="New offers / day"
          value={t.lastWeek ? fmt(t.lastWeek.perDay) : "-"}
          hint={
            t.lastWeek?.change != null && (
              <span className="flex items-center gap-1">
                {t.lastWeek.change >= 0 ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
                {t.lastWeek.change >= 0 ? "+" : ""}
                {t.lastWeek.change}% vs last week
              </span>
            )
          }
        />
      </div>

      {last30.length > 0 && (
        <div className="min-h-0">
          <p className="mb-1 text-xs font-medium">New offers per day, last 30 days</p>
          <DailyTrendChart data={last30} className="h-44" />
        </div>
      )}

      {/* Only on screens tall enough, so the panel never needs to scroll */}
      {t.topTools.length > 0 && (
        <div className="hidden [@media(min-height:900px)]:block">
          <p className="mb-1 text-xs font-medium">Most requested tools</p>
          <HBarChart data={t.topTools.slice(0, 6)} label="Offers" className="h-44" />
        </div>
      )}

      <p className="text-muted-foreground mt-auto text-xs">
        Sign in to filter every offer by sector, city and level, compare salaries and get your AI career roadmap.
      </p>
    </section>
  );
}
