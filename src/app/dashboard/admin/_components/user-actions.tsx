"use client";

import { useActionState, useState } from "react";

import { EllipsisVertical, ShieldCheck, ShieldOff, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { type AdminActionState, deleteUser, setUserRole } from "../actions";

type Target = { id: number; name: string; email: string; role: "USER" | "ADMIN" };

const notify = (r: AdminActionState) => {
  if (r) (r.ok ? toast.success : toast.error)(r.message);
  return r;
};

export function UserActions({ user, isSelf }: { user: Target; isSelf: boolean }) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [, roleAction, rolePending] = useActionState(
    async (prev: AdminActionState, fd: FormData) => notify(await setUserRole(prev, fd)),
    undefined,
  );
  const [deleteState, deleteAction, deletePending] = useActionState(async (prev: AdminActionState, fd: FormData) => {
    const r = await deleteUser(prev, fd);
    if (r?.ok) {
      toast.success(r.message);
      setDeleteOpen(false);
    }
    return r;
  }, undefined);

  if (isSelf) return <span className="text-muted-foreground text-xs">You</span>;

  const newRole = user.role === "ADMIN" ? "USER" : "ADMIN";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${user.name}`} disabled={rolePending}>
            <EllipsisVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <form action={roleAction}>
            <input type="hidden" name="userId" value={user.id} />
            <input type="hidden" name="role" value={newRole} />
            <DropdownMenuItem asChild>
              <button type="submit" className="w-full">
                {newRole === "ADMIN" ? <ShieldCheck /> : <ShieldOff />}
                {newRole === "ADMIN" ? "Make admin" : "Remove admin rights"}
              </button>
            </DropdownMenuItem>
          </form>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
            <Trash2 /> Delete account
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <form action={deleteAction} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Delete {user.name}&apos;s account?</DialogTitle>
              <DialogDescription>
                This permanently deletes the account with its saved offers, saved searches and roadmaps. It cannot be
                undone.
              </DialogDescription>
            </DialogHeader>
            <input type="hidden" name="userId" value={user.id} />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`confirm-${user.id}`}>
                Type <span className="font-mono">{user.email}</span> to confirm
              </Label>
              <Input id={`confirm-${user.id}`} name="confirmEmail" autoComplete="off" spellCheck={false} />
            </div>
            {deleteState && !deleteState.ok && <FieldError>{deleteState.message}</FieldError>}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" variant="destructive" disabled={deletePending}>
                {deletePending ? "Deleting…" : "Delete account"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
