"use client";

import { useActionState } from "react";
import { initialHintState, unlockLabHint } from "@/app/actions/labs";

export function HintCard({
  hintId,
  pointCost,
  index,
}: {
  hintId: string;
  pointCost: number;
  index: number;
}) {
  const [state, action, pending] = useActionState(unlockLabHint, initialHintState);

  return (
    <article className="rounded-lg border border-forge-line bg-forge-base/70 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">Hint {index + 1}</h3>
        <form action={action}>
          <input type="hidden" name="hintId" value={hintId} />
          <button disabled={pending} className="min-h-9 rounded-md border border-forge-line px-3 text-xs text-forge-mint hover:border-forge-mint/50 disabled:opacity-50">
            {pending ? "Unlocking…" : pointCost === 0 ? "Reveal hint" : `Unlock · ${pointCost} pts`}
          </button>
        </form>
      </div>
      {state.status === "unlocked" && <p className="mt-3 text-sm leading-6 text-slate-200">{state.text}</p>}
      {state.status === "error" && <p className="mt-3 text-sm text-amber-200" aria-live="polite">{state.message}</p>}
    </article>
  );
}
