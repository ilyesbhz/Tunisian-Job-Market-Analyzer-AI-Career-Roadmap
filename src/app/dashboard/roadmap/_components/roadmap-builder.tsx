"use client";

import { useActionState, useState } from "react";

import { CheckCircle2, FileText, Loader2, ShieldCheck, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import { importResume, type ResumeImportState } from "../actions";
import { type RoadmapDefaults, RoadmapForm } from "./roadmap-form";

type Mode = "manual" | "resume";

export function RoadmapBuilder({
  countries,
  defaults,
  aiIsLocal,
}: {
  countries: string[];
  defaults: RoadmapDefaults;
  aiIsLocal: boolean; // where the CV text goes: our own machine, or a hosted AI service
}) {
  const [mode, setMode] = useState<Mode>("manual");
  const [formDefaults, setFormDefaults] = useState(defaults);
  const [formKey, setFormKey] = useState(0); // remounts the form so it shows the imported values
  const [fileName, setFileName] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);

  const [state, action, pending] = useActionState(async (prev: ResumeImportState, formData: FormData) => {
    let result: ResumeImportState;
    try {
      result = await importResume(prev, formData);
    } catch {
      // The request itself failed: took too long, connection dropped, or the file was refused by the host
      return {
        ok: false as const,
        message:
          "The import did not finish (the connection dropped or it took too long). Try again, or try a smaller PDF.",
      };
    }
    if (result?.ok) {
      const p = result.profile;
      setFormDefaults((d) => ({
        status: p.status ?? d.status,
        targetRole: p.targetRole ?? d.targetRole,
        country: p.country ?? d.country,
        skills: p.skills.length ? p.skills : d.skills,
      }));
      setSuggestions(p.suggestions);
      setFormKey((k) => k + 1);
      setMode("manual"); // back to the form, now filled in, for the user to review
    }
    return result;
  }, undefined);

  return (
    <div className="flex flex-col gap-5">
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        spacing={0}
        value={mode}
        onValueChange={(v) => v && setMode(v as Mode)}
        className="w-fit"
      >
        <ToggleGroupItem value="manual">Fill in by hand</ToggleGroupItem>
        <ToggleGroupItem value="resume">
          <FileText /> Import my CV
        </ToggleGroupItem>
      </ToggleGroup>

      {mode === "resume" ? (
        <form action={action} className="flex flex-col gap-4">
          <label
            htmlFor="resume"
            className="hover:bg-muted/40 has-focus-visible:ring-ring/50 flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-8 text-center has-focus-visible:ring-3"
          >
            <Upload className="text-muted-foreground size-6" />
            <span className="text-sm font-medium">{fileName ?? "Choose your CV"}</span>
            <span className="text-muted-foreground text-xs">PDF, Word (.docx) or text file, up to 4 MB</span>
            <input
              id="resume"
              name="resume"
              type="file"
              accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
              required
              className="sr-only"
              onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
            />
          </label>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="saveToProfile" defaultChecked className="accent-primary size-4" />
            Also save what we find to my profile
          </label>

          {state && !state.ok && <FieldError>{state.message}</FieldError>}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending || !fileName}>
              {pending ? <Loader2 className="animate-spin" /> : <FileText />}
              {pending ? "Reading your CV…" : "Import my CV"}
            </Button>
            {pending && (
              <span className="text-muted-foreground text-sm" aria-live="polite">
                The AI model is reading your CV. This can take up to a minute.
              </span>
            )}
          </div>

          <p className="text-muted-foreground flex items-start gap-2 text-xs">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" />
            {aiIsLocal ? (
              <>
                Your skills are read directly from your CV&apos;s skills section; a local AI model only works out your
                situation, target role and country. The file and its text are not stored, and nothing is sent to an
                outside service.
              </>
            ) : (
              <>
                Your skills are read directly from your CV&apos;s skills section. To work out your situation, target
                role and country, the CV&apos;s text is sent to our AI service provider. The file and its text are not
                stored by this site.
              </>
            )}
          </p>
        </form>
      ) : (
        <>
          {state?.ok && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-emerald-600/20 bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:border-emerald-400/25 dark:text-emerald-300"
            >
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              <span>
                Filled in from your CV: {state.filled.join(", ")}
                {state.profile.skillsSource === "section"
                  ? " (skills taken from your skills section)"
                  : state.profile.skillsSource === "tools"
                    ? " (no skills section found: these are the tools your CV names)"
                    : ""}
                . Check everything below, change what is wrong, then generate your roadmap.
                {state.savedToProfile && " This was also saved to your profile."}
              </span>
            </div>
          )}
          <RoadmapForm key={formKey} countries={countries} defaults={formDefaults} suggestions={suggestions} />
        </>
      )}
    </div>
  );
}
