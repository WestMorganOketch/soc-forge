"use client";

import { useEffect, useRef, useState } from "react";
import { compileSplQuery } from "@/lib/lab-spl";

type DatasetRow = Record<string, unknown>;
type QueryResult = { columns: string[]; values: unknown[][] };

function isDatasetRow(row: unknown): row is DatasetRow {
  return row !== null && typeof row === "object" && !Array.isArray(row);
}

function safeRows(value: unknown): DatasetRow[] {
  if (!Array.isArray(value) || !value.every(isDatasetRow)) {
    throw new Error("Dataset must be a JSON array of records.");
  }
  if (value.length > 5000) throw new Error("Dataset exceeds the 5,000-record browser limit.");
  return value;
}

export function DatasetConsole({ datasetUrl }: { datasetUrl: string }) {
  const connection = useRef<import("@duckdb/duckdb-wasm").AsyncDuckDBConnection | null>(null);
  const [query, setQuery] = useState("search * | head 20");
  const [results, setResults] = useState<QueryResult | null>(null);
  const [rowCount, setRowCount] = useState(0);
  const [message, setMessage] = useState("Loading synthetic dataset…");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let database: import("@duckdb/duckdb-wasm").AsyncDuckDB | null = null;
    let worker: Worker | null = null;
    let databaseConnection: import("@duckdb/duckdb-wasm").AsyncDuckDBConnection | null = null;

    async function loadDataset() {
      try {
        const [response, duckdb] = await Promise.all([
          fetch(datasetUrl, { signal: controller.signal }),
          import("@duckdb/duckdb-wasm/dist/duckdb-browser"),
        ]);
        if (!active) return;
        if (!response.ok) throw new Error("Could not load the lab dataset.");
        const rows = safeRows(await response.json());

        worker = new Worker("/vendor/duckdb-browser-mvp.worker.js");
        database = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(), worker);
        await database.instantiate("/vendor/duckdb-mvp.wasm");
        await database.open({ path: ":memory:" });
        databaseConnection = await database.connect();

        if (rows.length) {
          await database.registerFileText("synthetic-events.json", JSON.stringify(rows));
          await databaseConnection.query(
            "CREATE TABLE events AS SELECT * FROM read_json_auto('synthetic-events.json')",
          );
        } else {
          await databaseConnection.query("CREATE TABLE events (message VARCHAR)");
        }

        if (!active) return;
        connection.current = databaseConnection;
        setRowCount(rows.length);
        setReady(true);
        setMessage(`${rows.length} synthetic records loaded into local DuckDB-WASM.`);
        await executeQuery(databaseConnection, "search * | head 20");
      } catch (error) {
        if (controller.signal.aborted) return;
        if (active) setMessage(error instanceof Error ? error.message : "Could not load dataset.");
        if (databaseConnection) await databaseConnection.close();
        if (database) await database.terminate();
        else worker?.terminate();
      }
    }

    async function executeQuery(db: import("@duckdb/duckdb-wasm").AsyncDuckDBConnection, input: string) {
      try {
        const schema = await db.query("DESCRIBE events");
        const columns = schema.toArray().map((row) => String(row.toJSON().column_name));
        if (!columns.length) throw new Error("The dataset has no searchable fields.");
        const result = await db.query(compileSplQuery(input, columns));
        if (!active) return;
        const values = result.toArray().map((row) => {
          const record = row.toJSON();
          return result.schema.fields.map((field) => record[field.name]);
        });
        setResults({
          columns: result.schema.fields.map((field) => field.name),
          values,
        });
        setMessage(`Query complete · ${values.length} result row(s).`);
      } catch (error) {
        if (active) {
          setResults(null);
          setMessage(error instanceof Error ? error.message : "Query failed.");
        }
      }
    }

    void loadDataset();
    return () => {
      active = false;
      controller.abort();
      connection.current = null;
      if (databaseConnection) void databaseConnection.close();
      if (database) void database.terminate();
      else worker?.terminate();
    };
  }, [datasetUrl]);

  async function runQuery() {
    if (!connection.current) return;
    try {
      const schema = await connection.current.query("DESCRIBE events");
      const columns = schema.toArray().map((row) => String(row.toJSON().column_name));
      const result = await connection.current.query(compileSplQuery(query, columns));
      const values = result.toArray().map((row) => {
        const record = row.toJSON();
        return result.schema.fields.map((field) => record[field.name]);
      });
      setResults({
        columns: result.schema.fields.map((field) => field.name),
        values,
      });
      setMessage(`Query complete · ${values.length} result row(s).`);
    } catch (error) {
      setResults(null);
      setMessage(error instanceof Error ? error.message : "Query failed.");
    }
  }

  return (
    <section className="rounded-xl border border-forge-line bg-forge-panel" aria-labelledby="query-title">
      <header className="border-b border-forge-line px-4 py-3">
        <h2 id="query-title" className="font-semibold">SIEM search console</h2>
        <p role="status" className="mt-1 text-xs text-forge-muted">{message}</p>
      </header>
      <div className="p-4">
        <label htmlFor="lab-spl-query" className="sr-only">SPL-style search pipeline</label>
        <textarea
          id="lab-spl-query"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          maxLength={500}
          rows={4}
          spellCheck={false}
          className="w-full resize-y rounded-lg border border-forge-line bg-forge-base p-3 font-mono text-sm leading-6 text-forge-mint"
          aria-describedby="lab-spl-help"
        />
        <p id="lab-spl-help" className="mt-2 text-xs leading-5 text-forge-muted">
          Supported: search, where, stats count by, sort, head, table, timechart-lite, and rex-lite. Queries run locally against synthetic data.
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p id="lab-query-status" className="text-xs text-forge-muted">
            {!ready ? message : `${rowCount} records · DuckDB-WASM runs in this browser.`}
          </p>
          <button
            type="button"
            onClick={() => void runQuery()}
            disabled={!ready}
            aria-describedby="lab-query-status"
            className="min-h-10 rounded-lg bg-forge-mint px-4 text-sm font-medium text-forge-base disabled:opacity-50"
          >
            Run search
          </button>
        </div>
        <div className="mt-4 max-h-80 overflow-auto rounded-lg border border-forge-line">
          {results && (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-forge-base">
                <tr>{results.columns.map((column) => <th key={column} className="border-b border-forge-line px-3 py-2 font-semibold text-forge-mint">{column}</th>)}</tr>
              </thead>
              <tbody>
                {results.values.map((row, rowIndex) => (
                  <tr key={rowIndex} className="border-b border-forge-line/60 last:border-0">
                    {row.map((value, valueIndex) => <td key={valueIndex} className="max-w-64 px-3 py-2 align-top text-slate-200">{String(value ?? "")}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {ready && results?.values.length === 0 && <p className="p-4 text-xs text-forge-muted">No rows returned.</p>}
        </div>
      </div>
    </section>
  );
}
