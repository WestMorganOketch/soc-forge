import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const source = join(root, "node_modules", "@duckdb", "duckdb-wasm", "dist");
const target = join(root, "public", "vendor");

await mkdir(target, { recursive: true });
for (const asset of ["duckdb-mvp.wasm", "duckdb-browser-mvp.worker.js"]) {
  await copyFile(join(source, asset), join(target, asset));
}
