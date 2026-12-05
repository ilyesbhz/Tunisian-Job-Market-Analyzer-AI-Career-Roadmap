// npm run test:ai -- <model id> [<model id> ...]
//
// Compares hosted AI models on the app's two real AI tasks (CV import, career roadmap), with a fictional
// French CV and fixed market figures: no database needed. Reads the provider from the terminal, e.g.:
//   $env:AI_BASE_URL = 'https://openrouter.ai/api/v1'
//   $env:AI_API_KEY  = 'sk-or-v1-...'
//   npm.cmd run test:ai -- vendor/model-a:free vendor/model-b:free
// Optional: $env:AI_REASONING_EFFORT = 'none' for "thinking" models.

import { parseResume } from "@/lib/roadmap/resume";
import { generateRoadmapPlan } from "@/lib/roadmap/generate";
import { type MarketFacts, roadmapInputSchema } from "@/lib/roadmap/schema";

// Fictional candidate: a French-language CV, as most Tunisian CVs are
const CV = `Amine Khelifi - Développeur Web Junior
Sousse, Tunisie | amine.example@mail.tn
Objectif : premier emploi en développement web full stack.
Compétences
Langages : JavaScript, TypeScript, SQL
Frameworks : React, Next.js, Node.js (Express)
Outils : Git/GitHub, Docker, Figma
Langues : Arabe (natif), Français (courant), Anglais (B2)
Expérience
Fév. 2026 - Juil. 2026 : Stage PFE, développement d'une application de réservation (Next.js, PostgreSQL)
Formation
2023 - 2026 : Licence en informatique de gestion, ISG Sousse (diplômé en juillet 2026)`;

const MARKET: MarketFacts = {
  matchingOffers: 28,
  matchedOn: "developpeur + web",
  skillData: true,
  topSkills: [
    { name: "React", share: 40, has: true },
    { name: "TypeScript", share: 24, has: true },
    { name: "Node.js", share: 21, has: true },
    { name: "Laravel", share: 18, has: false },
    { name: "Docker", share: 14, has: true },
    { name: "REST API", share: 14, has: false },
  ],
  levels: [
    { level: "INTERNSHIP", count: 3 },
    { level: "ENTRY", count: 15 },
    { level: "EXPERIENCED", count: 10 },
  ],
  salaryByLevel: [{ level: "ENTRY", avgTnd: 1300, n: 6 }],
  nextOffers: [],
};

const secs = (t: number) => `${((Date.now() - t) / 1000).toFixed(1)} s`;

async function testModel(model: string): Promise<number> {
  process.env.AI_MODEL = model;
  console.log(`\n=== ${model}`);
  let score = 0;

  // 1. CV import: expected GRADUATE (graduated July 2026, only an internship), a web developer role, Tunisia
  let t = Date.now();
  try {
    const p = await parseResume(CV, ["France", "Tunisia", "United Kingdom"]);
    const checks = [
      ["status GRADUATE", p.status === "GRADUATE"],
      ["role is web developer", /d[ée]velopp|developer/i.test(p.targetRole ?? "")],
      ["country Tunisia", p.country === "Tunisia"],
    ] as const;
    score += checks.filter(([, ok]) => ok).length;
    console.log(`  CV import (${secs(t)}): ${p.status} | ${p.targetRole} | ${p.country}`);
    console.log(`    ${checks.map(([label, ok]) => `${ok ? "OK" : "WRONG"} ${label}`).join(" · ")}`);
  } catch (e) {
    console.log(`  CV import FAILED (${secs(t)}): ${(e as Error).message}`);
  }

  // 2. Roadmap: valid JSON with 3-5 phases, each with skills and actions
  t = Date.now();
  try {
    const input = roadmapInputSchema.parse({
      status: "GRADUATE",
      targetRole: "Développeur web",
      country: "Tunisia",
      skills: "JavaScript, TypeScript, React, Next.js, Node.js, SQL, Git, Docker",
    });
    const { plan } = await generateRoadmapPlan(input, MARKET);
    const complete = plan.phases.every((ph) => ph.skills.length && ph.actions.length);
    if (plan.phases.length >= 3) score++;
    if (complete) score++;
    console.log(`  Roadmap (${secs(t)}): ${plan.phases.length} phases${complete ? "" : " (some phases incomplete)"}`);
    for (const ph of plan.phases) console.log(`    - ${ph.title} (${ph.duration}): ${ph.skills.slice(0, 4).join(", ")}`);
  } catch (e) {
    console.log(`  Roadmap FAILED (${secs(t)}): ${(e as Error).message}`);
  }
  return score;
}

async function main() {
  const models = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  if (!process.env.AI_BASE_URL || !process.env.AI_API_KEY || models.length === 0) {
    console.error("Set $env:AI_BASE_URL and $env:AI_API_KEY in this terminal, then: npm.cmd run test:ai -- <model id> [...]");
    process.exitCode = 1;
    return;
  }
  process.env.AI_PROVIDER = "openai-compatible";

  const summary: string[] = [];
  for (const model of models) summary.push(`${await testModel(model)}/5  ${model}`);
  console.log(`\n=== Score (5 = all checks passed)\n${summary.join("\n")}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => process.exit());
