"use client";

import { useEffect, useMemo, useState } from "react";
import {
  filterWorkbenchRecords,
  groupHostArtifacts,
  parseWorkbenchDataset,
  summarizeIndicators,
  type WorkbenchRecord,
} from "@/lib/lab-workbench";

type ToolTab = "events" | "flows" | "indicators" | "hosts";

const tabs: { id: ToolTab; label: string }[] = [
  { id: "events", label: "Event viewer" },
  { id: "flows", label: "Network flows" },
  { id: "indicators", label: "Offline CTI" },
  { id: "hosts", label: "Host artifacts" },
];

function valueFor(record: WorkbenchRecord, keys: string[]) {
  for (const key of keys) {
    const match = Object.entries(record).find(([field]) => field.toLowerCase() === key);
    if (match && match[1] !== null && match[1] !== "") return String(match[1]);
  }
  return "—";
}

function DataTable({
  records,
  emptyMessage,
}: {
  records: WorkbenchRecord[];
  emptyMessage: string;
}) {
  const columns = [...new Set(records.flatMap((record) => Object.keys(record)))].slice(0, 10);
  if (!records.length) return <p className="p-5 text-sm text-forge-muted">{emptyMessage}</p>;
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full border-collapse text-left text-xs">
        <thead className="sticky top-0 bg-forge-base">
          <tr>{columns.map((column) => <th key={column} className="border-b border-forge-line px-3 py-2 font-semibold text-forge-mint">{column}</th>)}</tr>
        </thead>
        <tbody>
          {records.slice(0, 100).map((record, rowIndex) => (
            <tr key={rowIndex} className="border-b border-forge-line/60 last:border-0">
              {columns.map((column) => (
                <td key={column} className="max-w-64 px-3 py-2 align-top text-slate-200">
                  {String(record[column] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LabWorkbench({ datasetUrl }: { datasetUrl: string }) {
  const [records, setRecords] = useState<WorkbenchRecord[]>([]);
  const [activeTab, setActiveTab] = useState<ToolTab>("events");
  const [search, setSearch] = useState("");
  const [indicator, setIndicator] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    async function load() {
      try {
        const response = await fetch(datasetUrl, { signal: controller.signal });
        if (!response.ok) throw new Error("Could not load the synthetic dataset.");
        const payload: unknown = await response.json();
        const parsed = parseWorkbenchDataset(payload);
        if (active) {
          setRecords(parsed);
          setIndicator(parsed.map((record) => record.source_ip)
            .find((value): value is string => typeof value === "string") ?? "");
          setLoading(false);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (active) {
          setLoadError(error instanceof Error ? error.message : "Could not load the synthetic dataset.");
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [datasetUrl]);

  const filteredRecords = useMemo(
    () => filterWorkbenchRecords(records, search),
    [records, search],
  );
  const indicatorSummary = useMemo(
    () => summarizeIndicators(records, indicator),
    [records, indicator],
  );
  const hostArtifacts = useMemo(() => groupHostArtifacts(filteredRecords), [filteredRecords]);

  return (
    <section className="overflow-hidden rounded-xl border border-forge-line bg-forge-panel" aria-labelledby="workbench-title">
      <header className="border-b border-forge-line px-4 py-3">
        <p className="text-[0.65rem] font-semibold tracking-widest text-forge-cyan">LOCAL ANALYST TOOLS</p>
        <h2 id="workbench-title" className="mt-1 font-semibold">Investigation workbench</h2>
        <p className="mt-1 text-xs text-forge-muted">Tools operate only on this lab’s synthetic dataset. No external enrichment calls are made.</p>
      </header>
      <div role="tablist" aria-label="Investigation tools" className="flex flex-wrap gap-1 border-b border-forge-line px-3 py-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            id={`tool-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`tool-panel-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-9 rounded-md px-3 text-xs ${activeTab === tab.id ? "bg-forge-cyan/10 text-forge-cyan" : "text-forge-muted hover:text-slate-100"}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="p-4">
        {loadError && <p role="alert" className="text-sm text-rose-300">{loadError}</p>}
        {loading && <p role="status" className="text-sm text-forge-muted">Loading synthetic evidence…</p>}
        {!loading && !loadError && (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-xs text-forge-muted">
              <span>{records.length} local records · results capped at 100 rows</span>
              <label className="flex items-center gap-2">
                <span>Filter evidence</span>
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="host, account, event…"
                  className="min-h-9 w-48 rounded border border-forge-line bg-forge-base px-2 text-slate-100"
                />
              </label>
            </div>
            {tabs.map((tab) => (
              <div
                key={tab.id}
                id={`tool-panel-${tab.id}`}
                role="tabpanel"
                aria-labelledby={`tool-tab-${tab.id}`}
                hidden={activeTab !== tab.id}
              >
                {tab.id === "events" && (
                  <DataTable records={filteredRecords} emptyMessage="No synthetic events match this filter." />
                )}
                {tab.id === "flows" && (
                  <div className="max-h-80 overflow-auto">
                    {!filteredRecords.length ? (
                      <p className="p-5 text-sm text-forge-muted">No network evidence matches this filter.</p>
                    ) : (
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 bg-forge-base">
                          <tr>{["timestamp", "source", "source port", "destination", "destination port", "protocol", "host", "evidence"].map((name) => <th key={name} className="border-b border-forge-line px-3 py-2 font-semibold text-forge-cyan">{name}</th>)}</tr>
                        </thead>
                        <tbody>
                          {filteredRecords.slice(0, 100).map((record, index) => (
                            <tr key={index} className="border-b border-forge-line/60">
                              <td className="px-3 py-2">{valueFor(record, ["timestamp", "time"] )}</td>
                              <td className="px-3 py-2">{valueFor(record, ["source_ip", "src_ip", "source"] )}</td>
                              <td className="px-3 py-2">{valueFor(record, ["source_port", "src_port"] )}</td>
                              <td className="px-3 py-2">{valueFor(record, ["destination_ip", "dest_ip", "destination"] )}</td>
                              <td className="px-3 py-2">{valueFor(record, ["destination_port", "dest_port"] )}</td>
                              <td className="px-3 py-2">{valueFor(record, ["protocol", "transport"] )}</td>
                              <td className="px-3 py-2">{valueFor(record, ["host", "hostname"] )}</td>
                              <td className="max-w-64 px-3 py-2">{valueFor(record, ["action", "message", "classification"] )}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
                {tab.id === "indicators" && (
                  <div className="space-y-4">
                    <label className="block text-xs text-forge-muted">
                      Investigate an indicator from this dataset
                      <input
                        value={indicator}
                        onChange={(event) => setIndicator(event.target.value)}
                        maxLength={253}
                        className="mt-2 min-h-10 w-full rounded border border-forge-line bg-forge-base px-3 font-mono text-sm text-slate-100"
                      />
                    </label>
                    <div className="rounded-lg border border-forge-line bg-forge-base p-4">
                      <h3 className="text-sm font-semibold text-forge-cyan">Offline enrichment report</h3>
                      <p className="mt-2 text-sm text-slate-200">
                        {indicatorSummary.isDocumentationAddress
                          ? "Reserved documentation-range address; not a reputation verdict."
                          : "Synthetic classroom indicator; no reputation service or external network was queried."}
                      </p>
                      <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                        <div><dt className="text-forge-muted">Matching local records</dt><dd className="mt-1">{indicatorSummary.matchCount}</dd></div>
                        <div><dt className="text-forge-muted">Source fields observed</dt><dd className="mt-1">{indicatorSummary.sourceFields.join(", ") || "none"}</dd></div>
                      </dl>
                    </div>
                    <DataTable records={filterWorkbenchRecords(indicatorSummary.matches, search)} emptyMessage="The indicator is not present in the local dataset." />
                  </div>
                )}
                {tab.id === "hosts" && (
                  hostArtifacts.length ? (
                    <ul className="grid gap-3 sm:grid-cols-2">
                      {hostArtifacts.map((host) => (
                        <li key={host.host} className="rounded-lg border border-forge-line bg-forge-base p-4">
                          <h3 className="font-mono text-sm text-forge-cyan">{host.host}</h3>
                          <p className="mt-2 text-xs text-forge-muted">{host.recordCount} records · users: {host.users.join(", ") || "not recorded"}</p>
                          <p className="mt-1 text-xs text-forge-muted">Sources: {host.eventFamilies.join(", ") || "not recorded"}</p>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="p-5 text-sm text-forge-muted">This dataset has no host artifact fields for the selected filter.</p>
                )}
              </div>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
