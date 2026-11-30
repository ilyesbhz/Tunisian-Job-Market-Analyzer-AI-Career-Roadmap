// Rule-based skill reading for CVs. No AI: every skill returned is literally written in the CV.
// 1. The skills section ("Compétences", "Skills"...) is parsed line by line ("Data & BI: SQL, dbt, Power BI").
// 2. Known tools named anywhere else in the CV (from the pipeline's tool dictionary) become suggestions.

export type ToolVocabulary = {
  tools: { name: string; caseSensitive: boolean }[];
  aliases: Record<string, string>; // lower-case spelling -> canonical name
};

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// A heading is a short line on its own: "COMPÉTENCES", "Skills:", "Compétences techniques"
const SKILL_HEADINGS = [
  "competences", "competences techniques", "competences cles", "competences informatiques",
  "competences professionnelles", "competences & outils", "competences et outils", "competences numeriques",
  "skills", "technical skills", "hard skills", "key skills", "skills & tools", "skills and tools",
  "outils", "outils et technologies", "outils & technologies", "technologies", "stack", "stack technique",
  "tech stack", "savoir-faire", "tools", "tools & technologies", "logiciels", "informatique",
];
const LANGUAGE_HEADINGS = ["langues", "languages", "langues parlees"];
// Any other section heading ends the skills section
const OTHER_HEADINGS = [
  "experience", "experiences", "experience professionnelle", "experiences professionnelles", "work experience",
  "professional experience", "employment", "projets", "projects", "projets academiques", "academic projects",
  "projets personnels", "personal projects", "formation", "formations", "education", "parcours academique",
  "diplomes", "certifications", "certificats", "certificates", "centres d'interet", "centres d interet",
  "interests", "loisirs", "hobbies", "references", "profil", "profile", "a propos", "about", "about me",
  "contact", "publications", "benevolat", "volunteering", "activites", "activites associatives",
  "vie associative", "stages", "internships", "resume", "summary", "objectif", "objective", "soft skills",
  "qualites", "qualites personnelles", "atouts",
];

// Proficiency levels written next to a skill or a language ("Excel (avancé)", "Anglais : B2"): not skills
const LEVEL_WORDS =
  /^(natif|native|maternelle|langue maternelle|courant|fluent|bilingue|bilingual|intermediaire|intermediate|debutant|beginner|notions|basic|basique|professionnel|professional|lu|ecrit|parle|[abc][12]|avance|advanced|expert|maitrise|bonne maitrise|bon niveau|tres bon niveau|good|very good|excellent|confirme|novice|scolaire)$/;

function headingOf(line: string): "skills" | "languages" | "other" | null {
  const l = fold(line).replace(/[:•\-–—|]+$/g, "").replace(/^[•\-–—|]+/g, "").trim();
  if (!l || l.length > 40) return null;
  if (SKILL_HEADINGS.includes(l)) return "skills";
  if (LANGUAGE_HEADINGS.includes(l)) return "languages";
  if (OTHER_HEADINGS.includes(l)) return "other";
  return null;
}

/** Splits one list into items: "Python (Pandas, scikit-learn), JavaScript/TypeScript" -> 5 items. */
export function splitSkillList(list: string): string[] {
  // "Python (Pandas, scikit-learn)" -> "Python, Pandas, scikit-learn" (a parenthesis lists sub-skills)
  const flat = list.replace(/\(([^)]*)\)/g, ", $1, ");
  const out: string[] = [];
  for (const part of flat.split(/[,;•·|\n]|\s[-–]\s/)) {
    // "Git/GitHub" -> Git, GitHub; but keep short pairs like "CI/CD", "UI/UX"
    const sides = part.split("/").map((s) => s.trim());
    const pieces = sides.length > 1 && sides.every((s) => s.length >= 3) ? sides : [part];
    for (const p of pieces) {
      const item = p.replace(/^[\s\-–•*·]+|[\s.·:]+$/g, "").replace(/\s+/g, " ").trim();
      const words = item.split(" ").length;
      if (item.length >= 1 && item.length <= 40 && words <= 5 && /[A-Za-zÀ-ÿ]/.test(item) && !LEVEL_WORDS.test(fold(item))) {
        out.push(item);
      }
    }
  }
  return out;
}

/** Marks the end of a PDF column or page: a section never continues across it. */
export const COLUMN_BREAK = "\f";

const languageNames = (line: string) => {
  const clean = line.replace(/\([^)]*\)/g, "");
  const colon = clean.indexOf(":");
  // "Anglais : B2" -> Anglais; "Arabe, Français" -> both
  const names = colon > 0 && colon <= 40 && !clean.slice(0, colon).includes(",") ? [clean.slice(0, colon)] : splitSkillList(clean);
  return names.map((n) => n.trim()).filter((n) => n && !LEVEL_WORDS.test(fold(n)));
};

/** Items of the skills (or languages) section. */
function sectionItems(lines: string[], kind: "skills" | "languages"): string[] | null {
  let inSection = false;
  let found = false;
  const items: string[] = [];
  for (const rawLine of lines) {
    if (rawLine.includes(COLUMN_BREAK)) {
      inSection = false;
      continue;
    }
    let line = rawLine;
    let h = headingOf(line);
    // "SKILLS: IFRS, SAP, Excel" - a heading and its list on one line
    const colon = line.indexOf(":");
    if (!h && colon > 0 && colon <= 40) {
      const inline = headingOf(line.slice(0, colon));
      if (inline && line.slice(colon + 1).trim()) {
        h = inline;
        line = line.slice(colon + 1);
        inSection = h === kind;
        found ||= inSection;
        if (!inSection) continue;
        items.push(...(kind === "languages" ? languageNames(line) : splitSkillList(line)));
        continue;
      }
    }
    if (h) {
      inSection = h === kind;
      found ||= inSection;
      continue;
    }
    if (!inSection || !line.trim()) continue;
    if (kind === "languages") {
      items.push(...languageNames(line));
      continue;
    }
    // "Langues : Arabe (natif), Français" inside a skills section: the languages, without levels
    if (colon > 0 && colon <= 40 && headingOf(line.slice(0, colon)) === "languages") {
      items.push(...languageNames(line.slice(colon + 1)));
      continue;
    }
    // "Data & BI: SQL, PostgreSQL" -> the list after the label; a line without a label is all list
    const list = colon > 0 && colon <= 40 ? line.slice(colon + 1) : line;
    items.push(...splitSkillList(list));
  }
  return found ? items : null;
}

function buildIndex(vocab: ToolVocabulary) {
  const canonical = new Map<string, string>();
  for (const t of vocab.tools) canonical.set(fold(t.name), t.name);
  for (const [alias, name] of Object.entries(vocab.aliases)) canonical.set(fold(alias), name);
  return canonical;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Known tools named anywhere in the text (whole words; ambiguous names like "Word" only when capitalised). */
export function findTools(text: string, vocab: ToolVocabulary): string[] {
  const names = [
    ...vocab.tools.map((t) => ({ spelling: t.name, name: t.name, cs: t.caseSensitive })),
    ...Object.entries(vocab.aliases).map(([alias, name]) => ({ spelling: alias, name, cs: false })),
  ];
  const found = new Map<string, number>(); // name -> first position
  for (const { spelling, name, cs } of names) {
    const re = new RegExp(`(?<![A-Za-z0-9_])${escapeRe(spelling)}(?![A-Za-z0-9_])`, cs ? "" : "i");
    const m = re.exec(text);
    if (m && !(name === "Excel" && /^\s+(?:at|in|as|on)\b/.test(text.slice(m.index + m[0].length)))) {
      found.set(name, Math.min(found.get(name) ?? Infinity, m.index));
    }
  }
  // Drop a tool found only inside a longer one ("SQL" inside "PostgreSQL" is fine to keep separately,
  // but "Azure" inside "Azure Data Factory" at the same spot is not)
  const list = [...found.entries()].sort((a, b) => a[1] - b[1]);
  return list
    .filter(([name, pos]) => !list.some(([other, p]) => other !== name && other.length > name.length && p === pos))
    .map(([name]) => name);
}

export type CvSkills = {
  skills: string[]; // from the CV's skills section (or, without one, the tools named in the CV)
  suggestions: string[]; // other known tools and spoken languages found in the CV, for the user to add
  source: "section" | "tools" | "none";
};

export function readCvSkills(text: string, vocab: ToolVocabulary): CvSkills {
  const lines = text.split("\n");
  const canonical = buildIndex(vocab);
  const seen = new Set<string>();
  const uniq = (items: string[]) =>
    items
      .map((s) => canonical.get(fold(s)) ?? s) // one spelling per tool, as in the offers ("Microsoft Excel" -> "Excel")
      .filter((s) => (seen.has(fold(s)) ? false : (seen.add(fold(s)), true)));

  const section = sectionItems(lines, "skills");
  const skills = uniq(section ?? findTools(text, vocab)).slice(0, 30);
  const languages = sectionItems(lines, "languages") ?? [];
  const otherTools = section ? findTools(text, vocab) : [];
  const suggestions = uniq([...otherTools, ...languages]).slice(0, 15);

  return { skills, suggestions, source: section ? "section" : skills.length ? "tools" : "none" };
}
