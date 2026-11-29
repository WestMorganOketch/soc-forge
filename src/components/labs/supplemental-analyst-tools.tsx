"use client";

import { useMemo, useState } from "react";
import {
  calculateCvss31,
  extractPrintableStrings,
  parseEmailHeaders,
  type CvssVector,
} from "@/lib/lab-analysis-tools";

const initialVector: CvssVector = {
  attackVector: "N",
  attackComplexity: "L",
  privilegesRequired: "N",
  userInteraction: "N",
  scope: "U",
  confidentiality: "H",
  integrity: "H",
  availability: "H",
};

const metrics: {
  key: keyof CvssVector;
  label: string;
  options: { value: string; label: string }[];
}[] = [
  { key: "attackVector", label: "Attack vector", options: [{ value: "N", label: "Network" }, { value: "A", label: "Adjacent" }, { value: "L", label: "Local" }, { value: "P", label: "Physical" }] },
  { key: "attackComplexity", label: "Attack complexity", options: [{ value: "L", label: "Low" }, { value: "H", label: "High" }] },
  { key: "privilegesRequired", label: "Privileges required", options: [{ value: "N", label: "None" }, { value: "L", label: "Low" }, { value: "H", label: "High" }] },
  { key: "userInteraction", label: "User interaction", options: [{ value: "N", label: "None" }, { value: "R", label: "Required" }] },
  { key: "scope", label: "Scope", options: [{ value: "U", label: "Unchanged" }, { value: "C", label: "Changed" }] },
  { key: "confidentiality", label: "Confidentiality", options: [{ value: "N", label: "None" }, { value: "L", label: "Low" }, { value: "H", label: "High" }] },
  { key: "integrity", label: "Integrity", options: [{ value: "N", label: "None" }, { value: "L", label: "Low" }, { value: "H", label: "High" }] },
  { key: "availability", label: "Availability", options: [{ value: "N", label: "None" }, { value: "L", label: "Low" }, { value: "H", label: "High" }] },
];

function isOneOf<const T extends readonly string[]>(value: string, options: T): value is T[number] {
  return options.some((option) => option === value);
}

export function SupplementalAnalystTools() {
  const [emailHeaders, setEmailHeaders] = useState("");
  const [sampleText, setSampleText] = useState("");
  const [hash, setHash] = useState("");
  const [hashError, setHashError] = useState("");
  const [vector, setVector] = useState(initialVector);
  const parsedHeaders = useMemo(() => parseEmailHeaders(emailHeaders), [emailHeaders]);
  const printableStrings = useMemo(() => extractPrintableStrings(sampleText), [sampleText]);
  const cvss = useMemo(() => calculateCvss31(vector), [vector]);

  async function calculateSampleHash() {
    setHash("");
    setHashError("");
    if (!sampleText) {
      setHashError("Enter synthetic sample text before calculating its digest.");
      return;
    }
    try {
      const digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(sampleText));
      setHash([...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join(""));
    } catch {
      setHashError("The browser could not calculate a local SHA-256 digest.");
    }
  }

  function updateMetric(key: keyof CvssVector, value: string) {
    if (key === "attackVector" && isOneOf(value, ["N", "A", "L", "P"])) {
      setVector((current) => ({ ...current, attackVector: value }));
    } else if (key === "attackComplexity" && isOneOf(value, ["L", "H"])) {
      setVector((current) => ({ ...current, attackComplexity: value }));
    } else if (key === "privilegesRequired" && isOneOf(value, ["N", "L", "H"])) {
      setVector((current) => ({ ...current, privilegesRequired: value }));
    } else if (key === "userInteraction" && isOneOf(value, ["N", "R"])) {
      setVector((current) => ({ ...current, userInteraction: value }));
    } else if (key === "scope" && isOneOf(value, ["U", "C"])) {
      setVector((current) => ({ ...current, scope: value }));
    } else if (key === "confidentiality" && isOneOf(value, ["N", "L", "H"])) {
      setVector((current) => ({ ...current, confidentiality: value }));
    } else if (key === "integrity" && isOneOf(value, ["N", "L", "H"])) {
      setVector((current) => ({ ...current, integrity: value }));
    } else if (key === "availability" && isOneOf(value, ["N", "L", "H"])) {
      setVector((current) => ({ ...current, availability: value }));
    }
  }

  return (
    <section className="space-y-5" aria-labelledby="supplemental-tools-title">
      <header>
        <p className="text-[0.65rem] font-semibold tracking-widest text-forge-cyan">ADDITIONAL LOCAL TOOLS</p>
        <h2 id="supplemental-tools-title" className="mt-1 text-lg font-semibold">Message, sample, and vulnerability analysis</h2>
        <p className="mt-1 text-xs text-forge-muted">Parsing and scoring run in this browser only. Do not paste real personal data or production artifacts.</p>
      </header>

      <div className="grid gap-5 xl:grid-cols-3">
        <article className="rounded-xl border border-forge-line bg-forge-panel p-4">
          <h3 className="font-semibold text-forge-cyan">Email header analyzer</h3>
          <p className="mt-1 text-xs text-forge-muted">Paste synthetic RFC-style headers. The message body is ignored.</p>
          <label className="mt-3 block text-xs text-forge-muted">
            Raw headers
            <textarea
              value={emailHeaders}
              onChange={(event) => setEmailHeaders(event.target.value)}
              maxLength={12000}
              rows={7}
              className="mt-1 w-full rounded border border-forge-line bg-forge-base p-2 font-mono text-xs text-slate-100"
              placeholder={"From: alerts@example.test\nReply-To: analyst@example.test\nAuthentication-Results: mx.example.test; spf=pass"}
            />
          </label>
          <dl className="mt-3 space-y-2 break-words text-xs">
            <div><dt className="text-forge-muted">From</dt><dd>{parsedHeaders.from || "Not provided"}</dd></div>
            <div><dt className="text-forge-muted">Reply-To / Return-Path</dt><dd>{[parsedHeaders.replyTo, parsedHeaders.returnPath].filter(Boolean).join(" / ") || "Not provided"}</dd></div>
            <div><dt className="text-forge-muted">Subject</dt><dd>{parsedHeaders.subject || "Not provided"}</dd></div>
            <div><dt className="text-forge-muted">Authentication results</dt><dd>{parsedHeaders.authenticationResults.join(" · ") || "Not provided"}</dd></div>
            <div><dt className="text-forge-muted">Received hops (newest first)</dt><dd>{parsedHeaders.received.join(" ← ") || "Not provided"}</dd></div>
          </dl>
          <p className="mt-3 text-[0.7rem] text-amber-200">Header claims are evidence to assess, not proof of sender identity.</p>
        </article>

        <article className="rounded-xl border border-forge-line bg-forge-panel p-4">
          <h3 className="font-semibold text-forge-cyan">Static strings and hash</h3>
          <p className="mt-1 text-xs text-forge-muted">Inspect pasted synthetic text only; this tool does not accept or execute binaries.</p>
          <label className="mt-3 block text-xs text-forge-muted">
            Synthetic sample text (50 KB max)
            <textarea
              value={sampleText}
              onChange={(event) => {
                setSampleText(event.target.value);
                setHash("");
                setHashError("");
              }}
              maxLength={50000}
              rows={7}
              className="mt-1 w-full rounded border border-forge-line bg-forge-base p-2 font-mono text-xs text-slate-100"
              placeholder="Paste an instructor-provided synthetic strings dump"
            />
          </label>
          <button type="button" onClick={calculateSampleHash} className="mt-2 min-h-9 rounded border border-forge-line px-3 text-xs text-forge-mint">Calculate local SHA-256</button>
          {hash && <p className="mt-2 break-all font-mono text-[0.65rem] text-forge-mint">UTF-8 text digest: {hash}</p>}
          {hashError && <p role="alert" className="mt-2 text-xs text-rose-300">{hashError}</p>}
          <h4 className="mt-4 text-xs font-semibold">Printable strings</h4>
          <ul className="mt-2 max-h-32 space-y-1 overflow-auto font-mono text-[0.65rem] text-slate-200">
            {printableStrings.map((value, index) => <li key={`${index}-${value}`} className="break-all">{value}</li>)}
            {!printableStrings.length && <li className="text-forge-muted">No strings of four or more printable characters.</li>}
          </ul>
        </article>

        <article className="rounded-xl border border-forge-line bg-forge-panel p-4">
          <h3 className="font-semibold text-forge-cyan">CVSS v3.1 calculator</h3>
          <p className="mt-1 text-xs text-forge-muted">Offline base-score estimate. It is not a complete risk or remediation decision.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {metrics.map((metric) => (
              <label key={metric.key} className="text-[0.65rem] text-forge-muted">
                {metric.label}
                <select
                  value={vector[metric.key]}
                  onChange={(event) => updateMetric(metric.key, event.target.value)}
                  className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2 text-xs text-slate-100"
                >
                  {metric.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="mt-4 rounded-lg border border-forge-line bg-forge-base p-3">
            <p className="text-xs text-forge-muted">Base score</p>
            <p className="mt-1 text-3xl font-semibold text-forge-mint">{cvss.baseScore.toFixed(1)} <span className="text-sm">{cvss.severity}</span></p>
            <p className="mt-2 break-all font-mono text-[0.6rem] text-forge-muted">{cvss.vectorString}</p>
          </div>
        </article>
      </div>
    </section>
  );
}
