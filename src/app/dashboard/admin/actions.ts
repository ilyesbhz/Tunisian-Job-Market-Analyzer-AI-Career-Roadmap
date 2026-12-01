"use server";

import fs from "node:fs/promises";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/dal";
import { prisma } from "@/lib/db";
import { ImportBusyError, importJobs } from "@/lib/import-jobs";

import { JOBS_FILE } from "./data-file";

// Every action checks the role itself: hiding a button is not a security boundary.

export type AdminActionState = { ok: boolean; message: string } | undefined;

async function targetUser(formData: FormData) {
  const id = Number(formData.get("userId"));
  if (!Number.isInteger(id)) return null;
  return prisma.user.findUnique({ where: { id }, select: { id: true, name: true, email: true, role: true } });
}

async function otherAdminsExist(exceptId: number) {
  return (await prisma.user.count({ where: { role: "ADMIN", id: { not: exceptId } } })) > 0;
}

export async function setUserRole(_prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireAdmin();
  const role = formData.get("role");
  if (role !== "ADMIN" && role !== "USER") return { ok: false, message: "Unknown role." };

  const user = await targetUser(formData);
  if (!user) return { ok: false, message: "This account no longer exists." };
  if (user.id === admin.id) return { ok: false, message: "You cannot change your own role." };
  if (user.role === role) return { ok: true, message: `${user.name} is already ${role === "ADMIN" ? "an admin" : "a user"}.` };
  if (role === "USER" && !(await otherAdminsExist(user.id))) {
    return { ok: false, message: "There must always be at least one admin." };
  }

  await prisma.user.update({ where: { id: user.id }, data: { role } });
  revalidatePath("/dashboard/admin", "layout");
  return {
    ok: true,
    message: role === "ADMIN" ? `${user.name} is now an admin.` : `${user.name} is no longer an admin.`,
  };
}

export async function deleteUser(_prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireAdmin();
  const user = await targetUser(formData);
  if (!user) return { ok: false, message: "This account no longer exists." };
  if (user.id === admin.id) return { ok: false, message: "You cannot delete your own account here." };
  if (user.role === "ADMIN" && !(await otherAdminsExist(user.id))) {
    return { ok: false, message: "There must always be at least one admin." };
  }
  // Typing the email confirms the right account is being deleted
  if (String(formData.get("confirmEmail") ?? "").trim().toLowerCase() !== user.email) {
    return { ok: false, message: "Type the account's email exactly to confirm." };
  }

  // Their saved offers, searches and roadmaps go with them (onDelete: Cascade); import history keeps its rows
  await prisma.user.delete({ where: { id: user.id } });
  revalidatePath("/dashboard/admin", "layout");
  return { ok: true, message: `${user.name}'s account was deleted.` };
}

export async function runImport(): Promise<AdminActionState> {
  const admin = await requireAdmin();

  let records: unknown;
  try {
    records = JSON.parse(await fs.readFile(JOBS_FILE, "utf-8"));
  } catch {
    return { ok: false, message: "data/jobs.json is missing or is not valid JSON. Run the pipeline export first." };
  }

  try {
    const r = await importJobs(prisma, records, { fileName: "jobs.json", trigger: "web", userId: admin.id });
    revalidatePath("/", "layout"); // every page shows offers: refresh them all
    return {
      ok: true,
      message:
        `Imported ${r.processed.toLocaleString("en-US")} offers` +
        (r.skipped ? `, skipped ${r.skipped} invalid` : "") +
        `, marked ${r.deactivated.toLocaleString("en-US")} as no longer listed. ` +
        `${r.activeOffers.toLocaleString("en-US")} active offers now.` +
        (r.warning ? ` Warning: ${r.warning}` : ""),
    };
  } catch (e) {
    if (e instanceof ImportBusyError) return { ok: false, message: e.message };
    return { ok: false, message: `The import failed: ${(e as Error).message}` };
  }
}
