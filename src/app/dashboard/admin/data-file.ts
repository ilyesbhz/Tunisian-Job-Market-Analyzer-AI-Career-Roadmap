import "server-only";

import fs from "node:fs/promises";
import path from "node:path";

// The pipeline's export, written by export_jobs.py (APP_DATA_DIR) and read by the import
export const JOBS_FILE = path.join(process.cwd(), "data", "jobs.json");
const META_FILE = path.join(process.cwd(), "data", "analytics", "meta.json");

/** What is waiting to be imported: file date, size and contents by country. */
export async function getJobsFileInfo() {
  try {
    const [stat, raw] = await Promise.all([fs.stat(JOBS_FILE), fs.readFile(JOBS_FILE, "utf-8")]);
    const records = JSON.parse(raw);
    const byCountry = new Map<string, number>();
    if (Array.isArray(records)) {
      for (const r of records) {
        const c = typeof r?.country === "string" ? r.country : "Unknown";
        byCountry.set(c, (byCountry.get(c) ?? 0) + 1);
      }
    }
    return {
      exists: true as const,
      modifiedAt: stat.mtime,
      sizeMb: stat.size / 1024 / 1024,
      offers: Array.isArray(records) ? records.length : 0,
      byCountry: [...byCountry.entries()].sort((a, b) => b[1] - a[1]),
    };
  } catch {
    return { exists: false as const };
  }
}

export async function getAnalyticsGeneratedAt(): Promise<Date | null> {
  try {
    const meta = JSON.parse(await fs.readFile(META_FILE, "utf-8")) as { generated_at?: string };
    return meta.generated_at ? new Date(meta.generated_at) : null;
  } catch {
    return null;
  }
}
