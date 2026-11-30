import "server-only";

import fs from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { AiUnavailableError } from "@/lib/ai/errors";
import { getAiProvider } from "@/lib/ai/provider";

import { COLUMN_BREAK, type CvSkills, readCvSkills, type ToolVocabulary } from "./cv-skills";
import type { CareerStatus } from "./schema";

export const MAX_RESUME_BYTES = 4 * 1024 * 1024;
const MAX_TEXT_CHARS = 15_000; // a long CV fits; keeps the prompt inside the model's context

/** A problem the user can fix (wrong file type, scanned PDF...). `message` is safe to show. */
export class ResumeError extends Error {}

// ---------- 1. File -> plain text (in memory only: nothing is written to disk or the database) ----------

function kindOf(bytes: Uint8Array, name: string): "pdf" | "docx" | "text" | null {
  const head = String.fromCharCode(...bytes.slice(0, 5));
  if (head.startsWith("%PDF")) return "pdf";
  // .docx is a zip archive ("PK\x03\x04"); other zips (or old .doc files) are not supported
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return name.toLowerCase().endsWith(".docx") ? "docx" : null;
  }
  return /\.(txt|md)$/i.test(name) ? "text" : null;
}

// ---------- PDF layout: read two-column CVs column by column ----------

type TextRun = { x: number; y: number; w: number; h: number; str: string };

/** Lines of a set of runs, top to bottom, each line left to right. */
function toLines(runs: TextRun[]): string[] {
  const sorted = [...runs].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; h: number; runs: TextRun[] }[] = [];
  for (const r of sorted) {
    const line = lines.find((l) => Math.abs(l.y - r.y) <= Math.max(l.h, r.h) * 0.5);
    if (line) line.runs.push(r);
    else lines.push({ y: r.y, h: r.h || 10, runs: [r] });
  }
  return lines
    .sort((a, b) => b.y - a.y)
    .map((l) =>
      l.runs
        .sort((a, b) => a.x - b.x)
        .map((r) => r.str)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
}

/**
 * Finds a vertical gap that (almost) no text crosses, splitting the page into two real columns.
 * Text crossing it (a full-width name or header) is read first. Returns null for one-column pages.
 */
function splitColumns(runs: TextRun[], pageWidth: number) {
  const chars = (rs: TextRun[]) => rs.reduce((n, r) => n + r.str.length, 0);
  const total = chars(runs);
  let best: { split: number; crossing: number; balance: number } | null = null;
  for (let split = pageWidth * 0.2; split <= pageWidth * 0.8; split += 2) {
    const crossing = chars(runs.filter((r) => r.x < split && r.x + r.w > split));
    const left = chars(runs.filter((r) => r.x + r.w <= split));
    const balance = Math.min(left, total - left - crossing);
    if (crossing > total * 0.06 || balance < total * 0.15) continue;
    if (!best || crossing < best.crossing || (crossing === best.crossing && balance > best.balance)) {
      best = { split, crossing, balance };
    }
  }
  if (!best) return null;
  const s = best.split;
  return {
    header: runs.filter((r) => r.x < s && r.x + r.w > s),
    left: runs.filter((r) => r.x + r.w <= s),
    right: runs.filter((r) => r.x >= s),
  };
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 6); i++) {
    const page = await pdf.getPage(i);
    const { width } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const runs: TextRun[] = [];
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      runs.push({ x: item.transform[4], y: item.transform[5], w: item.width, h: item.height, str: item.str });
    }
    const cols = splitColumns(runs, width);
    // Columns and pages are separated by a break marker, so a section never runs on into the next column
    pages.push(
      cols
        ? [toLines(cols.header), toLines(cols.left), toLines(cols.right)]
            .filter((l) => l.length)
            .map((l) => l.join("\n"))
            .join(`\n${COLUMN_BREAK}\n`)
        : toLines(runs).join("\n"),
    );
  }
  return pages.join(`\n${COLUMN_BREAK}\n`);
}

export async function extractResumeText(file: File): Promise<string> {
  if (file.size === 0) throw new ResumeError("The file is empty.");
  if (file.size > MAX_RESUME_BYTES) throw new ResumeError("The file is larger than 4 MB.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = kindOf(bytes, file.name);
  if (!kind) throw new ResumeError("Upload your CV as a PDF, a Word file (.docx) or a text file.");

  let text: string;
  try {
    if (kind === "pdf") {
      text = await pdfText(bytes);
    } else if (kind === "docx") {
      const mammoth = await import("mammoth");
      text = (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
    } else {
      text = new TextDecoder("utf-8").decode(bytes);
    }
  } catch {
    throw new ResumeError("This file could not be read. Try exporting your CV again as a PDF.");
  }

  text = text
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length < 80) {
    throw new ResumeError(
      "No text was found in this file. If it is a scanned CV (an image), export it as a text PDF from Word or Google Docs.",
    );
  }
  return text.slice(0, MAX_TEXT_CHARS);
}

// ---------- 2. Text -> structured profile (local Ollama model) ----------

export type ResumeProfile = {
  status: CareerStatus | null;
  targetRole: string | null;
  country: string | null; // one of the app's countries, or null
  skills: string[]; // read by rules from the CV's skills section: never invented
  suggestions: string[]; // other tools / spoken languages named in the CV, for the user to add
  skillsSource: CvSkills["source"];
};

// The model only decides what needs judgement. Skills are read by rules (cv-skills.ts), because a small
// model lists every technical word it sees (project algorithms, job duties) instead of the person's skills.
// Small models judge categories poorly but read facts well: the model reports facts about studies and
// work, and statusFromFacts() decides student / graduate / employee by a fixed rule.
const RESUME_JSON_SCHEMA = {
  type: "object",
  properties: {
    stillStudying: { type: "boolean" },
    graduationYear: { type: ["integer", "null"] },
    yearsOfFullTimeWork: { type: "number" },
    targetRole: { type: "string" },
    country: { type: "string" },
  },
  required: ["stillStudying", "graduationYear", "yearsOfFullTimeWork", "targetRole", "country"],
} as const;

const resumeAnswerSchema = z.object({
  stillStudying: z.boolean(),
  graduationYear: z.number().int().nullable(),
  yearsOfFullTimeWork: z.number().min(0).max(60),
  targetRole: z.string(),
  country: z.string(),
});

function statusFromFacts(a: z.infer<typeof resumeAnswerSchema>): CareerStatus | null {
  const year = new Date().getFullYear();
  const graduated = a.graduationYear != null && a.graduationYear <= year;
  if (a.stillStudying && !(graduated && a.yearsOfFullTimeWork >= 2)) return "STUDENT";
  if (a.yearsOfFullTimeWork >= 2) return "EMPLOYEE";
  if (graduated && (a.graduationYear as number) >= year - 2) return "GRADUATE";
  if (a.yearsOfFullTimeWork > 0 || graduated) return a.yearsOfFullTimeWork >= 1 ? "EMPLOYEE" : "GRADUATE";
  return null;
}

// The pipeline's tool dictionary (export_tool_vocabulary.py), so CV skills use the offers' spellings
let vocabulary: ToolVocabulary | null = null;
async function getVocabulary(): Promise<ToolVocabulary> {
  if (!vocabulary) {
    try {
      const raw = await fs.readFile(path.join(process.cwd(), "data", "tool_vocabulary.json"), "utf-8");
      vocabulary = JSON.parse(raw) as ToolVocabulary;
    } catch {
      return { tools: [], aliases: {} }; // without it, only the skills section is read
    }
  }
  return vocabulary;
}

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// Country names the model may answer with (English or French) -> the app's country names
const COUNTRY_ALIASES: Record<string, string> = {
  tunisie: "Tunisia",
  uk: "United Kingdom",
  "royaume-uni": "United Kingdom",
  "royaume uni": "United Kingdom",
  england: "United Kingdom",
  angleterre: "United Kingdom",
  "great britain": "United Kingdom",
};

function matchCountry(answer: string, countries: string[]): string | null {
  const a = normalize(answer);
  if (!a) return null;
  const alias = COUNTRY_ALIASES[a];
  return countries.find((c) => normalize(c) === a || c === alias) ?? null;
}

// The model sometimes answers with the contract ("stage PFE de développement web") instead of the job:
// drop contract words and turn the field into the job ("Développeur web"), which is what offers are titled.
const CONTRACT_WORDS =
  /\b(stages?|stagiaires?|pfe|projet de fin d['’]?[ée]tudes|internships?|interns?|alternance|apprentissage|cdi|cdd|sivp|de fin d['’]?[ée]tudes)\b/gi;

function cleanRole(role: string): string | null {
  let r = role.replace(CONTRACT_WORDS, " ").replace(/\s+/g, " ").trim();
  r = r.replace(/^(?:(?:de|du|des|en|d['’]|in|of|as|a|an)\s*)+/i, "").trim(); // "de développement web" -> "développement web"
  r = r.replace(/^d[ée]veloppement\b/i, "Développeur").replace(/^development\b/i, "Developer");
  r = r.charAt(0).toUpperCase() + r.slice(1);
  return r.length >= 2 ? r.slice(0, 80) : null;
}

export async function parseResume(text: string, countries: string[]): Promise<ResumeProfile> {
  const cvSkills = readCvSkills(text, await getVocabulary());

  const today = new Date().toISOString().slice(0, 10);
  const system = `You read CVs and fill in a short career profile. The CV may be in French, English or Arabic.
Use only what the CV says.`;
  const prompt = `Today is ${today}. Read this CV and return:
- stillStudying: true if they are currently enrolled in a degree (its end date is after today, or it says
  "en cours", "current", "5e année", or they look for an end-of-studies internship / PFE); false otherwise.
- graduationYear: the year their most recent degree ended or will end; null if the CV gives none.
- yearsOfFullTimeWork: total years of full-time jobs (not internships, not student jobs); 0 if none.
- targetRole: the job they are aiming for (their stated objective or the title under their name); otherwise
  their most recent job title, or the job their degree leads to. A short job title, e.g. "Data analyst" or
  "Web developer". Never a contract type such as "stage", "PFE", "internship" or "CDI": name the job itself.
- country: where they live or want to work, chosen from exactly this list: ${countries.join(", ")}.
  Use "" if it is none of them or the CV does not say.

CV:
"""
${text.replaceAll(COLUMN_BREAK, "")}
"""`;

  const raw = await getAiProvider().generateJson({ system, prompt, schema: RESUME_JSON_SCHEMA });
  const parsed = resumeAnswerSchema.safeParse(raw);
  if (!parsed.success) throw new AiUnavailableError("The AI model could not read this CV. Please try again.");
  const a = parsed.data;

  return {
    status: statusFromFacts(a),
    targetRole: cleanRole(a.targetRole),
    country: matchCountry(a.country, countries),
    skills: cvSkills.skills,
    suggestions: cvSkills.suggestions,
    skillsSource: cvSkills.source,
  };
}
