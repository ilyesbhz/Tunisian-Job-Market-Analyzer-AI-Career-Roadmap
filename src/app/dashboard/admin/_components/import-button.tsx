"use client";

import { useActionState } from "react";

import { CheckCircle2, DatabaseZap, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";

import { runImport } from "../actions";

export function ImportButton({ disabled }: { disabled: boolean }) {
  const [state, action, pending] = useActionState(runImport, undefined);

  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={disabled || pending}>
          {pending ? <Loader2 className="animate-spin" /> : <DatabaseZap />}
          {pending ? "Importing…" : "Import data/jobs.json now"}
        </Button>
        {pending && (
          <span className="text-muted-foreground text-sm" aria-live="polite">
            Updating every offer. This takes about a minute; keep this page open.
          </span>
        )}
      </div>
      {state &&
        (state.ok ? (
          <p role="status" className="flex items-start gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> {state.message}
          </p>
        ) : (
          <FieldError>{state.message}</FieldError>
        ))}
    </form>
  );
}
