import type { ReactNode } from "react";

import { ShieldCheck } from "lucide-react";

import { requireAdmin } from "@/lib/dal";

import { AdminTabs } from "./_components/admin-tabs";

// Non-admins are sent back to the dashboard. Each page and action also checks on its own,
// because a layout is not re-checked on every navigation.
export default async function AdminLayout({ children }: Readonly<{ children: ReactNode }>) {
  await requireAdmin();
  return (
    <div className="@container/main flex flex-col gap-4 md:gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <ShieldCheck className="size-6" /> Administration
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">Manage accounts and keep the job data up to date.</p>
        </div>
        <AdminTabs />
      </div>
      {children}
    </div>
  );
}
