import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const source = join(root, "node_modules", "sql.js", "dist", "sql-wasm.wasm");
const target = join(root, "public", "vendor", "sql-wasm.wasm");

await mkdir(dirname(target), { recursive: true });
await copyFile(source, target);
