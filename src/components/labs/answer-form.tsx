"use client";

import { useActionState } from "react";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { initialAnswerState, submitLabAnswer } from "@/app/actions/labs";

export function AnswerForm({
  labId,
  questionId,
  solved,
}: {
  labId: string;
  questionId: string;
  solved: boolean;
}) {
  const [state, action, pending] = useActionState(submitLabAnswer, initialAnswerState);
  const router = useRouter();

  useEffect(() => {
    if (state.status === "correct" && state.solved) router.refresh();
  }, [router, state]);

  return (
    <form action={action} className="mt-4 flex flex-wrap gap-2">
      <input type="hidden" name="labId" value={labId} />
      <input type="hidden" name="questionId" value={questionId} />
      <label className="sr-only" htmlFor={`answer-${questionId}`}>Your answer</label>
      <input
        id={`answer-${questionId}`}
        name="answer"
        required
        maxLength={500}
        autoComplete="off"
        disabled={solved || pending}
        className="min-h-10 min-w-0 flex-1 rounded-lg border border-forge-line bg-forge-base px-3 font-mono text-sm"
        placeholder="Enter your finding"
      />
      <button disabled={solved || pending} className="min-h-10 rounded-lg bg-forge-mint px-4 text-sm font-medium text-forge-base disabled:opacity-50">
        {pending ? "Checking…" : solved ? "Solved" : "Submit"}
      </button>
      <div className="w-full" aria-live="polite">
        {state.status === "incorrect" && <p className="mt-2 text-sm text-amber-200">Not quite. {state.attemptsRemaining} attempt(s) left this minute.</p>}
        {state.status === "error" && <p className="mt-2 text-sm text-rose-300">{state.message}</p>}
        {state.status === "correct" && (
          <p className="mt-2 text-sm text-forge-mint">
            Correct. {state.solved ? `Lab solved — ${state.pointsAwarded} points awarded${state.firstBlood ? " · first blood!" : ""}.` : "Keep going on the remaining questions."}
          </p>
        )}
      </div>
    </form>
  );
}
