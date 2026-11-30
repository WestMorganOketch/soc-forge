"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  initialArtifactSubmissionState,
  submitLabArtifact,
  type ArtifactSubmissionState,
} from "@/app/actions/artifact-submissions";

type CohortOption = { id: string; title: string };
type PreviousSubmission = {
  id: string;
  status: string;
  score: number | null;
  feedback: string | null;
  file_name: string | null;
  content_text: string | null;
  submitted_at: string;
};

export function ArtifactSubmissionForm({
  labId,
  cohorts,
  submissions,
}: {
  labId: string;
  cohorts: CohortOption[];
  submissions: PreviousSubmission[];
}) {
  const [state, action, pending] = useActionState<ArtifactSubmissionState, FormData>(
    submitLabArtifact,
    initialArtifactSubmissionState,
  );
  const router = useRouter();

  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [router, state]);

  const openSubmission = submissions.some((submission) => submission.status === "submitted");

  return (
    <section className="rounded-xl border border-forge-cyan/30 bg-forge-panel p-5" aria-labelledby="artifact-submission-title">
      <p className="text-xs font-semibold tracking-widest text-forge-cyan">COHORT DELIVERABLE</p>
      <h2 id="artifact-submission-title" className="mt-2 text-lg font-semibold">Submit your artifact</h2>
      <p className="mt-2 text-sm leading-6 text-forge-muted">
        Submit a written report or one private text, Markdown, PDF, PNG, or JPEG file (10 MB max). Only you, your cohort facilitator, and admins can access it.
      </p>

      {submissions.length > 0 && (
        <ul className="mt-4 space-y-3">
          {submissions.map((submission) => (
            <li key={submission.id} className="rounded-lg border border-forge-line bg-forge-base p-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-medium capitalize">{submission.status.replaceAll("_", " ")}</span>
                <time className="text-xs text-forge-muted">{new Date(submission.submitted_at).toLocaleString()}</time>
              </div>
              {submission.file_name && (
                <a className="mt-2 inline-block text-forge-cyan underline" href={`/api/artifact-submissions/${submission.id}/download`}>
                  Download your submitted file: {submission.file_name}
                </a>
              )}
              {submission.content_text && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-forge-cyan">View submitted report</summary>
                  <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs text-slate-200">{submission.content_text}</pre>
                </details>
              )}
              {submission.score !== null && <p className="mt-2 text-forge-mint">Score: {submission.score}/100</p>}
              {submission.feedback && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-200">{submission.feedback}</p>}
            </li>
          ))}
        </ul>
      )}

      {openSubmission ? (
        <p className="mt-4 text-sm text-forge-muted">Your latest submission is waiting for review. You can submit another version after feedback is returned.</p>
      ) : (
        <form action={action} className="mt-5 space-y-4">
          <input type="hidden" name="labId" value={labId} />
          <label className="block text-sm">
            Assigned cohort
            <select name="cohortId" required className="mt-2 min-h-10 w-full rounded-lg border border-forge-line bg-forge-base px-3">
              {cohorts.map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.title}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            Written report
            <textarea name="contentText" maxLength={20000} rows={6} className="mt-2 w-full rounded-lg border border-forge-line bg-forge-base px-3 py-2 text-sm" placeholder="Summarize your evidence, analysis, and recommended next steps. Leave blank to attach a file." />
          </label>
          <label className="block text-sm">
            Or attach a file
            <input name="artifact" type="file" accept=".txt,.md,.pdf,.png,.jpg,.jpeg,text/plain,text/markdown,application/pdf,image/png,image/jpeg" className="mt-2 block w-full text-xs text-forge-muted" />
          </label>
          <button
            disabled={pending || cohorts.length === 0}
            aria-describedby="artifact-submission-status"
            className="min-h-10 rounded-lg bg-forge-cyan px-4 text-sm font-semibold text-forge-base disabled:opacity-50"
          >
            {pending ? "Submitting…" : "Submit for review"}
          </button>
          <p id="artifact-submission-status" aria-live="polite" className={`text-sm ${state.status === "error" ? "text-rose-300" : "text-forge-mint"}`}>
            {cohorts.length === 0
              ? "Join or be assigned to a cohort before submitting."
              : pending
                ? "Uploading and validating your submission."
                : state.message}
          </p>
        </form>
      )}
    </section>
  );
}
