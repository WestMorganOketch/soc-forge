"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function MarkdownEditor({ name, label, defaultValue = "" }: { name: string; label: string; defaultValue?: string }) {
  const [value, setValue] = useState(defaultValue);
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <label className="block text-sm">
        <span className="mb-2 block text-forge-muted">{label}</span>
        <textarea
          name={name}
          required
          rows={10}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="w-full rounded-lg border border-forge-line bg-forge-base p-3 font-mono text-sm"
        />
      </label>
      <div className="rounded-lg border border-forge-line bg-forge-base p-3">
        <p className="mb-2 text-xs font-semibold tracking-wider text-forge-muted">LIVE PREVIEW</p>
        <div className="prose prose-invert prose-sm max-w-none">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{value || "_Markdown preview appears here._"}</ReactMarkdown>
        </div>
      </div>
    </div>
  );
}
