"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";

const TABS = [
  { href: "/dashboard/admin", label: "Overview" },
  { href: "/dashboard/admin/users", label: "Users" },
  { href: "/dashboard/admin/import", label: "Data import" },
];

export function AdminTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Administration" className="flex gap-2">
      {TABS.map((t) => {
        const active = path === t.href;
        return (
          <Button key={t.href} asChild size="sm" variant={active ? "default" : "outline"}>
            <Link href={t.href} aria-current={active ? "page" : undefined}>
              {t.label}
            </Link>
          </Button>
        );
      })}
    </nav>
  );
}
