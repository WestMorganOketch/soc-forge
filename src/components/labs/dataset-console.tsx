"use client";

import initSqlJs, { type Database, type SqlJsStatic } from "sql.js";
import { useEffect, useRef, useState } from "react";
import { validateLabQuery } from "@/lib/lab-query";

type DatasetRow = Record<string, unknown>;
type QueryResult = { columns: string[]; values: unknown[][] };

function quoteIdentifier(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

function safeRows(value: unknown): DatasetRow[] {
  if (!Array.isArray(value) || !value.every(
    (row) => row !== null && typeof row === "object" && !Array.isArray(row),
  )) {
    throw new Error("Dataset must be a JSON array of records.");
  }
  if (value.length > 5000) throw new Error("Dataset exceeds the 5,000-record browser limit.");
  return value as DatasetRow[];
}

export function DatasetConsole({ datasetUrl }: { datasetUrl: string }) {
  const database = useRef<Database | null>(null);
  const [query, setQuery] = useState("SELECT * FROM events LIMIT 20");
  const [results, setResults] = useState<QueryResult[]>([]);
  const [rowCount, setRowCount] = useState(0);
  const [message, setMessage] = useState("Loading synthetic dataset…");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let sqlRuntime: SqlJsStatic | undefined;

    async function loadDataset() {
      try {
        const [response, runtime] = await Promise.all([
          fetch(datasetUrl, { signal: controller.signal }),
          initSqlJs({ locateFile: () => "/vendor/sql-wasm.wasm" }),
        ]);
        if (!response.ok) throw new Error("Could not load the lab dataset.");
        const payload: unknown = await response.json();
        const rows = safeRows(payload);
        sqlRuntime = runtime;
        const db = new runtime.Database();
        database.current = db;

        if (rows.length > 0) {
          const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
          if (columns.length === 0) throw new Error("Dataset records have no fields.");
          db.run(`CREATE TABLE events (${columns.map((column) => `${quoteIdentifier(column)} TEXT`).join(", ")})`);
          const placeholders = columns.map(() => "?").join(", ");
          const insert = db.prepare(
            `INSERT INTO events (${columns.map(quoteIdentifier).join(", ")}) VALUES (${placeholders})`,
          );
          try {
            for (const row of rows) {
              insert.run(columns.map((column) => {
                const value = row[column];
                return value === null || value === undefined
                  ? ""
                  : typeof value === "string" ? value : JSON.stringify(value);
              }));
            }
          } finally {
            insert.free();
          }
        } else {
          db.run("CREATE TABLE events (message TEXT)");
        }

        if (!active) {
          db.close();
          database.current = null;
          return;
        }
        setRowCount(rows.length);
        setReady(true);
        setMessage(`${rows.length} synthetic records loaded into an in-browser SQLite database.`);
        executeQuery(db, "SELECT * FROM events LIMIT 20");
      } catch (error) {
        if (controller.signal.aborted) return;
        if (active) setMessage(error instanceof Error ? error.message : "Could not load dataset.");
      }
    }

    function executeQuery(db: Database, sql: string) {
      try {
        const data = db.exec(validateLabQuery(sql));
        if (!active) return;
        setResults(data.map((result) => ({ columns: result.columns, values: result.values })));
        setMessage(`Query complete · ${data.reduce((count, result) => count + result.values.length, 0)} result row(s).`);
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "Query failed.");
      }
    }

    void loadDataset();
    return () => {
      active = false;
      controller.abort();
      database.current?.close();
      database.current = null;
      void sqlRuntime;
    };
  }, [datasetUrl]);

  function runQuery() {
    if (database.current) {
      try {
        const data = database.current.exec(validateLabQuery(query));
        setResults(data.map((result) => ({ columns: result.columns, values: result.values })));
        setMessage(`Query complete · ${data.reduce((count, result) => count + result.values.length, 0)} result row(s).`);
      } catch (error) {
        setResults([]);
        setMessage(error instanceof Error ? error.message : "Query failed.");
      }
    }
  }

  return (
    <section className="rounded-xl border border-forge-line bg-forge-panel" aria-labelledby="query-title">
      <header className="border-b border-forge-line px-4 py-3">
        <h2 id="query-title" className="font-semibold">Log query console</h2>
        <p className="mt-1 text-xs text-forge-muted">{message}</p>
      </header>
      <div className="p-4">
        <label htmlFor="lab-sql-query" className="sr-only">SQLite query</label>
        <textarea
          id="lab-sql-query"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          maxLength={500}
          rows={3}
          spellCheck={false}
          className="w-full resize-y rounded-lg border border-forge-line bg-forge-base p-3 font-mono text-sm leading-6 text-forge-mint"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-forge-muted">{rowCount} records · SQLite runs locally in this browser.</p>
          <button type="button" onClick={runQuery} disabled={!ready} className="min-h-10 rounded-lg bg-forge-mint px-4 text-sm font-medium text-forge-base disabled:opacity-50">
            Run query
          </button>
        </div>
        <div className="mt-4 max-h-80 overflow-auto rounded-lg border border-forge-line">
          {results.map((result, index) => (
            <table key={index} className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-forge-base">
                <tr>{result.columns.map((column) => <th key={column} className="border-b border-forge-line px-3 py-2 font-semibold text-forge-mint">{column}</th>)}</tr>
              </thead>
              <tbody>
                {result.values.map((row, rowIndex) => (
                  <tr key={rowIndex} className="border-b border-forge-line/60 last:border-0">
                    {row.map((value, valueIndex) => <td key={valueIndex} className="max-w-64 px-3 py-2 align-top text-slate-200">{String(value ?? "")}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
          {ready && results.length === 0 && <p className="p-4 text-xs text-forge-muted">No rows returned.</p>}
        </div>
      </div>
    </section>
  );
}
