"use client";

import type { FormEvent } from "react";

export function FlagInput({
  value,
  onChange,
  onSubmit,
  accepted = false,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  accepted?: boolean;
  disabled?: boolean;
}) {
  return (
    <form className={`flag-input${accepted ? " is-accepted" : ""}`} onSubmit={onSubmit}>
      <label htmlFor="mission-flag">Submit finding</label>
      <div>
        <input
          id="mission-flag"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled || accepted}
          placeholder="FLAG{your_finding}"
        />
        <button
          type="submit"
          disabled={disabled || accepted || !value.trim()}
          aria-describedby="mission-flag-status"
        >
          {accepted ? "Accepted" : "Submit"}
        </button>
      </div>
      <p id="mission-flag-status" aria-live="polite">
        {accepted
          ? "Finding accepted."
          : disabled
            ? "Checking is temporarily unavailable."
            : value.trim()
              ? "Answers are checked securely by the server."
              : "Enter a finding before submission."}
      </p>
    </form>
  );
}
