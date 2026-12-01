// npm run import:jobs [path/to/jobs.json]
// Imports the pipeline's export (default data/jobs.json). The same import runs from the admin page;
// the logic lives in src/lib/import-jobs.ts and every run is logged in the ImportRun table.
import { PrismaClient } from "@prisma/client";
import fs from "node:fs";
import path from "node:path";

import { importJobs } from "../src/lib/import-jobs";

const prisma = new PrismaClient();

async function main() {
  const file = path.resolve(process.argv[2] ?? "data/jobs.json");
  const records = JSON.parse(fs.readFileSync(file, "utf-8"));

  const r = await importJobs(prisma, records, { fileName: path.basename(file), trigger: "cli" });
  for (const s of r.invalidSamples) console.warn(`Record ${s.index} skipped:`, s.errors);
  if (r.warning) console.warn(r.warning);
  console.log(
    `Processed: ${r.processed}, skipped (invalid): ${r.skipped}, marked inactive: ${r.deactivated}, ` +
      `active offers: ${r.activeOffers} of ${r.totalOffers} in database`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
