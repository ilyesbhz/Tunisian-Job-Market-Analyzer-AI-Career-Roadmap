"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { AiUnavailableError } from "@/lib/ai/errors";
import { getCurrentUser } from "@/lib/dal";
import { prisma } from "@/lib/db";
import { getFilterOptions } from "@/lib/jobs";
import { generateRoadmapPlan } from "@/lib/roadmap/generate";
import { computeMarketFacts } from "@/lib/roadmap/market";
import { roadmapInputSchema } from "@/lib/roadmap/schema";
import { extractResumeText, parseResume, ResumeError, type ResumeProfile } from "@/lib/roadmap/resume";

const DAILY_LIMIT = 10;

export type RoadmapFormState =
  | {
      errors?: Record<string, string[] | undefined>;
      message?: string;
    }
  | undefined;

export async function createRoadmap(_prev: RoadmapFormState, formData: FormData): Promise<RoadmapFormState> {
  const user = await getCurrentUser();

  const parsed = roadmapInputSchema.safeParse({
    status: formData.get("status"),
    targetRole: formData.get("targetRole"),
    country: formData.get("country"),
    skills: formData.get("skills") ?? "",
    goal: formData.get("goal") ?? "",
  });
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const input = parsed.data;

  const { countries } = await getFilterOptions();
  if (!countries.includes(input.country)) return { errors: { country: ["Choose a country from the list"] } };

  const recent = await prisma.roadmap.count({
    where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
  });
  if (recent >= DAILY_LIMIT) {
    return { message: `You can create up to ${DAILY_LIMIT} roadmaps a day. Try again tomorrow.` };
  }

  let id: number;
  try {
    const market = await computeMarketFacts(input);
    const { plan, model } = await generateRoadmapPlan(input, market);
    const saved = await prisma.roadmap.create({
      data: { userId: user.id, targetRole: input.targetRole, input, market, plan, model },
      select: { id: true },
    });
    id = saved.id;
  } catch (e) {
    if (e instanceof AiUnavailableError) return { message: e.message };
    throw e;
  }

  revalidatePath("/dashboard/roadmap");
  redirect(`/dashboard/roadmap/${id}`); // keep redirect() outside try/catch
}

export async function deleteRoadmap(formData: FormData) {
  const user = await getCurrentUser();
  const id = Number(formData.get("id"));
  if (Number.isInteger(id)) {
    // deleteMany scoped to the user, so nobody can delete someone else's roadmap
    await prisma.roadmap.deleteMany({ where: { id, userId: user.id } });
  }
  revalidatePath("/dashboard/roadmap");
  redirect("/dashboard/roadmap");
}

// ---------- Resume import ----------

export type ResumeImportState =
  | { ok: true; profile: ResumeProfile; savedToProfile: boolean; filled: string[] }
  | { ok: false; message: string }
  | undefined;

// Each import keeps the local model busy for a while: at most this many per user per hour.
// In memory on purpose (one server process); nothing about the CV is stored anywhere.
const IMPORTS_PER_HOUR = 10;
const recentImports = new Map<number, number[]>();

export async function importResume(_prev: ResumeImportState, formData: FormData): Promise<ResumeImportState> {
  const user = await getCurrentUser();

  const now = Date.now();
  const times = (recentImports.get(user.id) ?? []).filter((t) => now - t < 60 * 60 * 1000);
  if (times.length >= IMPORTS_PER_HOUR) {
    return { ok: false, message: "You have imported several CVs in the last hour. Try again a bit later." };
  }

  const file = formData.get("resume");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose your CV file first." };

  try {
    const text = await extractResumeText(file);
    const { countries } = await getFilterOptions();
    recentImports.set(user.id, [...times, now]);
    const profile = await parseResume(text, countries);

    const filled = [
      profile.status && "your situation",
      profile.targetRole && "target role",
      profile.country && "country",
      profile.skills.length > 0 && `${profile.skills.length} skills`,
    ].filter((x): x is string => Boolean(x));
    if (filled.length === 0) {
      return { ok: false, message: "We could not find your role or skills in this CV. Fill in the form by hand." };
    }

    const saveToProfile = formData.get("saveToProfile") === "on";
    if (saveToProfile) {
      // Only overwrite what the CV actually gave us
      await prisma.user.update({
        where: { id: user.id },
        data: {
          ...(profile.status && { careerStatus: profile.status }),
          ...(profile.targetRole && { targetRole: profile.targetRole }),
          ...(profile.country && { preferredCountry: profile.country }),
          ...(profile.skills.length > 0 && { skills: profile.skills }),
        },
      });
      revalidatePath("/dashboard/profile");
    }
    return { ok: true, profile, savedToProfile: saveToProfile, filled };
  } catch (e) {
    if (e instanceof ResumeError || e instanceof AiUnavailableError) return { ok: false, message: e.message };
    // Anything else is a bug or an outage: log it for the admin (Vercel > Logs), keep the page working
    console.error("[resume] CV import failed:", e);
    return {
      ok: false,
      message: "Something went wrong while reading your CV. Try again, or fill in the form by hand.",
    };
  }
}
