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
        <button type="submit" disabled={disabled || accepted || !value.trim()}>
          {accepted ? "Accepted" : "Submit"}
        </button>
      </div>
      <p aria-live="polite">{accepted ? "Finding accepted." : "Answers are checked securely by the server."}</p>
    </form>
  );
}
