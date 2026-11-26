"use client";

import { Terminal } from "@xterm/xterm";
import { useEffect, useRef, useState } from "react";
import type { DatasetRow } from "@/components/labs/types";

function printableRows(rows: DatasetRow[]) {
  return rows.map((row) => Object.entries(row)
    .map(([key, value]) => `${key}=${String(value ?? "")}`)
    .join(" ")).join("\n");
}

export function SimulatedTerminal({ datasetUrl }: { datasetUrl: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<DatasetRow[]>([]);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const controller = new AbortController();
    const terminal = new Terminal({
      allowProposedApi: false,
      convertEol: true,
      cursorBlink: true,
      fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace",
      fontSize: 13,
      rows: 11,
      theme: {
        background: "#080d13",
        foreground: "#e9f0f4",
        cursor: "#66e3b4",
        green: "#66e3b4",
      },
    });
    terminal.open(element);
    terminal.writeln("SevenWest simulated shell · no operating-system commands are executed.");
    terminal.writeln("Type help to see the available safe commands.");
    void fetch(datasetUrl, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Dataset download failed.");
      const payload: unknown = await response.json();
      if (!Array.isArray(payload) || !payload.every(
        (row) => row !== null && typeof row === "object" && !Array.isArray(row),
      )) {
        throw new Error("Dataset must contain a JSON array of records.");
      }
      rowsRef.current = payload as DatasetRow[];
      terminal.writeln(`${rowsRef.current.length} synthetic records loaded.`);
      terminal.write("\r\nanalyst@forge:~$ ");
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setLoadError(error instanceof Error ? error.message : "Dataset download failed.");
    });
    terminal.write("\r\nanalyst@forge:~$ ");

    let input = "";
    const dataListener = terminal.onData((data) => {
      if (data === "\r") {
        const command = input.trim();
        terminal.write("\r\n");
        if (command === "help") {
          terminal.writeln("help · ls · cat events.json · grep <text> · clear");
        } else if (command === "ls") {
          terminal.writeln("events.json  (synthetic lab evidence)");
        } else if (command === "cat events.json") {
          terminal.writeln(printableRows(rowsRef.current).slice(0, 3000) || "(empty dataset)");
        } else if (command.startsWith("grep ")) {
          const term = command.slice(5).toLowerCase();
          const matches = rowsRef.current.filter((row) =>
            Object.values(row).some((value) => String(value).toLowerCase().includes(term)),
          );
          terminal.writeln(matches.map((row) => JSON.stringify(row)).join("\r\n") || "No matches.");
        } else if (command === "clear") {
          terminal.clear();
        } else if (command) {
          terminal.writeln("Command not available in the simulated shell. Type help.");
        }
        input = "";
        terminal.write("\r\nanalyst@forge:~$ ");
      } else if (data === "\u007f") {
        if (input.length > 0) {
          input = input.slice(0, -1);
          terminal.write("\b \b");
        }
      } else if (/^[\x20-\x7e]$/.test(data) && input.length < 160) {
        input += data;
        terminal.write(data);
      }
    });

    return () => {
      controller.abort();
      dataListener.dispose();
      terminal.dispose();
    };
  }, [datasetUrl]);

  return (
    <section className="rounded-xl border border-forge-line bg-forge-base" aria-labelledby="terminal-title">
      <h2 id="terminal-title" className="border-b border-forge-line px-4 py-3 font-semibold">Simulated analyst terminal</h2>
      {loadError && <p className="px-4 pt-3 text-xs text-rose-300" role="status">{loadError}</p>}
      <div ref={containerRef} className="h-72 p-3" aria-label="Simulated shell. Only help, ls, cat, grep and clear commands are supported." />
    </section>
  );
}
