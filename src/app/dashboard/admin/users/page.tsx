import Link from "next/link";

import type { Prisma } from "@prisma/client";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/dal";
import { prisma } from "@/lib/db";
import { CAREER_STATUSES } from "@/lib/roadmap/schema";

import { UserActions } from "../_components/user-actions";

const PAGE_SIZE = 25;
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const q = one(sp.q).trim().slice(0, 100);
  const role = one(sp.role) === "ADMIN" || one(sp.role) === "USER" ? (one(sp.role) as "ADMIN" | "USER") : undefined;
  const page = Math.max(1, Number.parseInt(one(sp.page), 10) || 1);

  const where: Prisma.UserWhereInput = {
    ...(role && { role }),
    ...(q && {
      OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }],
    }),
  };
  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true, name: true, email: true, role: true, createdAt: true, careerStatus: true, targetRole: true,
        _count: { select: { favorites: true, savedSearches: true, roadmaps: true } },
      },
    }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = (p: number) => `/dashboard/admin/users?${new URLSearchParams({ ...(q && { q }), ...(role && { role }), page: String(p) })}`;

  return (
    <>
      <form className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
          <Input name="q" defaultValue={q} placeholder="Name or email" className="pl-8" aria-label="Search accounts" />
        </div>
        <NativeSelect name="role" defaultValue={role ?? ""} aria-label="Role">
          <NativeSelectOption value="">All roles</NativeSelectOption>
          <NativeSelectOption value="ADMIN">Admins</NativeSelectOption>
          <NativeSelectOption value="USER">Users</NativeSelectOption>
        </NativeSelect>
        <Button type="submit">Search</Button>
        <span className="text-muted-foreground text-sm">{total.toLocaleString("en-US")} accounts</span>
      </form>

      <Card className="py-0 shadow-xs">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="px-4">Account</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Career profile</TableHead>
              <TableHead className="text-right">Saved offers</TableHead>
              <TableHead className="text-right">Searches</TableHead>
              <TableHead className="text-right">Roadmaps</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead className="w-12 px-4">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="px-4">
                  <div className="font-medium">{u.name}</div>
                  <div className="text-muted-foreground text-xs">{u.email}</div>
                </TableCell>
                <TableCell>{u.role === "ADMIN" ? <Badge>Admin</Badge> : <Badge variant="outline">User</Badge>}</TableCell>
                <TableCell className="text-muted-foreground max-w-56 truncate text-xs">
                  {[u.careerStatus && CAREER_STATUSES[u.careerStatus].label, u.targetRole].filter(Boolean).join(" · ") || "-"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{u._count.favorites}</TableCell>
                <TableCell className="text-right tabular-nums">{u._count.savedSearches}</TableCell>
                <TableCell className="text-right tabular-nums">{u._count.roadmaps}</TableCell>
                <TableCell className="text-muted-foreground whitespace-nowrap">{dateFmt.format(u.createdAt)}</TableCell>
                <TableCell className="px-4">
                  <UserActions user={{ id: u.id, name: u.name, email: u.email, role: u.role }} isSelf={u.id === admin.id} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {users.length === 0 && <p className="text-muted-foreground px-5 pb-8 text-center text-sm">No account matches.</p>}
      </Card>

      {pages > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground text-sm">
            Page {page} of {pages}
          </span>
          <div className="flex gap-2">
            <Button asChild={page > 1} variant="outline" size="sm" disabled={page <= 1}>
              {page > 1 ? <Link href={link(page - 1)}><ChevronLeft /> Previous</Link> : <span><ChevronLeft /> Previous</span>}
            </Button>
            <Button asChild={page < pages} variant="outline" size="sm" disabled={page >= pages}>
              {page < pages ? <Link href={link(page + 1)}>Next <ChevronRight /></Link> : <span>Next <ChevronRight /></span>}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
