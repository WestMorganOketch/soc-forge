"use client";

import { useActionState } from "react";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  initialArtifactSubmissionState,
  reviewLabArtifact,
  type ArtifactSubmissionState,
} from "@/app/actions/artifact-submissions";

export function ArtifactReviewForm({ submissionId }: { submissionId: string }) {
  const [state, action, pending] = useActionState<ArtifactSubmissionState, FormData>(
    reviewLabArtifact,
    initialArtifactSubmissionState,
  );
  const router = useRouter();

  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [router, state]);

  return (
    <form action={action} className="mt-4 grid gap-3 border-t border-forge-line pt-4 sm:grid-cols-[8rem_1fr_auto]">
      <input type="hidden" name="submissionId" value={submissionId} />
      <label className="text-xs text-forge-muted">
        Score / 100
        <input name="score" type="number" min={0} max={100} required className="mt-1 min-h-10 w-full rounded border border-forge-line bg-forge-base px-2 text-sm text-slate-100" />
      </label>
      <label className="text-xs text-forge-muted">
        Feedback
        <textarea name="feedback" rows={2} maxLength={2000} required className="mt-1 w-full rounded border border-forge-line bg-forge-base px-3 py-2 text-sm text-slate-100" />
      </label>
      <div className="flex flex-col justify-end gap-2">
        <label className="text-xs text-forge-muted">
          Outcome
          <select name="status" className="mt-1 min-h-10 w-full rounded border border-forge-line bg-forge-base px-2 text-slate-100">
            <option value="reviewed">Reviewed</option>
            <option value="revision_requested">Request revision</option>
          </select>
        </label>
        <button disabled={pending} className="min-h-10 rounded bg-forge-cyan px-3 text-xs font-semibold text-forge-base disabled:opacity-50">
          {pending ? "Saving…" : "Return review"}
        </button>
      </div>
      <p aria-live="polite" className={`text-sm sm:col-span-3 ${state.status === "error" ? "text-rose-300" : "text-forge-mint"}`}>{state.message}</p>
    </form>
  );
}
