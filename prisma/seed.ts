// npm run import:jobs [path/to/jobs.json] [--force]
// Imports the pipeline's export (default data/jobs.json). The same import runs from the admin page;
// the logic lives in src/lib/import-jobs.ts and every run is logged in the ImportRun table.
// --force: an earlier import crashed and is still marked "running": mark it failed and start anyway.
import { PrismaClient } from "@prisma/client";
import fs from "node:fs";
import path from "node:path";

import { ImportBusyError, importJobs } from "../src/lib/import-jobs";

const prisma = new PrismaClient();

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const file = path.resolve(args.find((a) => !a.startsWith("--")) ?? "data/jobs.json");
  const records = JSON.parse(fs.readFileSync(file, "utf-8"));

  const host = (() => {
    try {
      return new URL(process.env.DATABASE_URL ?? "").host || "?";
    } catch {
      return "?";
    }
  })();
  console.log(`Importing ${path.basename(file)} into the database at ${host}...`);

  const started = Date.now();
  const r = await importJobs(prisma, records, {
    fileName: path.basename(file),
    trigger: "cli",
    force,
    onProgress: (done, total) =>
      console.log(`  ${done.toLocaleString("en-US")} / ${total.toLocaleString("en-US")} offers (${Math.round((Date.now() - started) / 1000)} s)`),
  });
  for (const s of r.invalidSamples) console.warn(`Record ${s.index} skipped:`, s.errors);
  if (r.warning) console.warn(r.warning);
  console.log(
    `Processed: ${r.processed}, skipped (invalid): ${r.skipped}, marked inactive: ${r.deactivated}, ` +
      `active offers: ${r.activeOffers} of ${r.totalOffers} in database (${Math.round((Date.now() - started) / 1000)} s)`,
  );
}

main()
  .catch((e) => {
    if (e instanceof ImportBusyError) {
      console.error(`${e.message}\nIf an earlier import crashed, run again with --force:  npm run import:jobs -- --force`);
    } else {
      console.error(e);
    }
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
