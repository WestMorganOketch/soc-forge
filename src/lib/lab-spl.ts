const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_QUERY_LENGTH = 500;
const MAX_ROWS = 100;

function quoteIdentifier(identifier: string) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function quoteString(value: string) {
  return `'${value.replaceAll("'", "''")}'`;
}

function findColumn(columns: string[], name: string) {
  if (!IDENTIFIER.test(name)) throw new Error(`Invalid field name: ${name}`);
  const column = columns.find((candidate) => candidate.toLowerCase() === name.toLowerCase());
  if (!column) throw new Error(`Unknown field: ${name}`);
  return column;
}

function parseLiteral(value: string): string | number {
  const trimmed = value.trim();
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    const number = Number(trimmed);
    if (!Number.isFinite(number)) throw new Error("Numeric filter values must be finite.");
    return number;
  }
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed) as string;
    } catch {
      throw new Error("Invalid quoted string in where clause.");
    }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replaceAll("''", "'");
  }
  throw new Error("Use a number or a single- or double-quoted value in where clauses.");
}

function sqlLiteral(value: string | number) {
  return typeof value === "number" ? String(value) : quoteString(value);
}

function hasCaptureGroup(pattern: string) {
  let inCharacterClass = false;
  let escaped = false;
  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index];
    if (escaped) {
      escaped = false;
    } else if (character === "\\") {
      escaped = true;
    } else if (character === "[") {
      inCharacterClass = true;
    } else if (character === "]") {
      inCharacterClass = false;
    } else if (character === "(" && !inCharacterClass && pattern[index + 1] !== "?") {
      return true;
    }
  }
  return false;
}

export function compileSplQuery(input: string, columns: string[]) {
  const query = input.trim();
  if (!query || query.length > MAX_QUERY_LENGTH) {
    throw new Error("Enter a query of at most 500 characters.");
  }
  const stages = query.split("|").map((stage) => stage.trim()).filter(Boolean);
  if (!stages.length || !/^search(?:\s|$)/i.test(stages[0] ?? "")) {
    throw new Error("Start with search, for example: search failed");
  }

  const filters: string[] = [];
  let aggregation: { field: string; kind: "count" | "timechart"; interval?: string } | null = null;
  let extraction: { field: string; pattern: string } | null = null;
  let projection: string[] | null = null;
  let orderBy: string | null = null;
  let limit = MAX_ROWS;
  let headSeen = false;

  for (const [index, rawStage] of stages.entries()) {
    const stage = rawStage.trim();
    if (headSeen && !/^table(?:\s|$)|^head(?:\s|$)/i.test(stage)) {
      throw new Error("head must come after filters, sorting, and aggregations.");
    }
    if (orderBy && !/^table(?:\s|$)|^head(?:\s|$)/i.test(stage)) {
      throw new Error("sort must come after filters and transformations and appear only once.");
    }
    if (projection && !/^sort(?:\s|$)|^head(?:\s|$)/i.test(stage)) {
      throw new Error("table must come after filters and transformations.");
    }
    if (index === 0 || /^search(?:\s|$)/i.test(stage)) {
      const term = stage.replace(/^search(?:\s+|$)/i, "").trim();
      if (!term || term === "*") continue;
      if (aggregation) throw new Error("search must appear before stats or timechart-lite.");
      const safeTerm = term.replace(/^["']|["']$/g, "");
      if (!safeTerm || safeTerm.length > 100 || /[;\r\n]/.test(safeTerm)) {
        throw new Error("Search terms must be 1–100 characters and contain no statement separators.");
      }
      filters.push(`concat_ws(' ', ${columns.map((column) =>
        `coalesce(CAST(${quoteIdentifier(column)} AS VARCHAR), '')`,
      ).join(", ")}) ILIKE ${quoteString(`%${safeTerm}%`)}`);
      continue;
    }

    const where = stage.match(/^where\s+([A-Za-z_][A-Za-z0-9_]*)\s+(contains|!=|>=|<=|=|>|<)\s+(.+)$/i);
    if (where) {
      if (aggregation) throw new Error("where filters must appear before stats or timechart-lite.");
      const column = findColumn(columns, where[1] ?? "");
      const operator = (where[2] ?? "").toLowerCase();
      const value = parseLiteral(where[3] ?? "");
      if (operator === "contains") {
        if (typeof value !== "string") throw new Error("contains requires a quoted string.");
        filters.push(`CAST(${quoteIdentifier(column)} AS VARCHAR) ILIKE ${quoteString(`%${value}%`)}`);
      } else {
        filters.push(`${quoteIdentifier(column)} ${operator === "!=" ? "<>" : operator} ${sqlLiteral(value)}`);
      }
      continue;
    }

    const stats = stage.match(/^stats\s+count\s+by\s+([A-Za-z_][A-Za-z0-9_]*)$/i);
    if (stats) {
      if (orderBy) throw new Error("sort must come after stats or timechart-lite.");
      if (aggregation || extraction) throw new Error("Use one stats or timechart-lite operation; it cannot be combined with rex-lite.");
      aggregation = { kind: "count", field: findColumn(columns, stats[1] ?? "") };
      continue;
    }

    const sort = stage.match(/^sort\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s+(asc|desc))?$/i);
    if (sort) {
      const field = sort[1] ?? "";
      const allowed = aggregation?.kind === "count"
        ? [aggregation.field, "count"]
        : aggregation?.kind === "timechart"
          ? ["bucket", "count", ...(aggregation.field ? [aggregation.field] : [])]
          : [...columns, ...(extraction ? ["extracted"] : [])];
      const resolved = allowed.find((candidate) => candidate.toLowerCase() === field.toLowerCase());
      if (!resolved) throw new Error(`Unknown sort field: ${field}`);
      orderBy = `${quoteIdentifier(resolved)} ${(sort[2] ?? "asc").toUpperCase()}`;
      continue;
    }

    const head = stage.match(/^head\s+(\d+)$/i);
    if (head) {
      const requested = Number(head[1]);
      if (requested < 1 || requested > MAX_ROWS) throw new Error("head must be between 1 and 100.");
      limit = Math.min(limit, requested);
      headSeen = true;
      continue;
    }

    const table = stage.match(/^table\s+([A-Za-z_][A-Za-z0-9_]*(?:\s*,\s*[A-Za-z_][A-Za-z0-9_]*)*)$/i);
    if (table) {
      const fields = (table[1] ?? "").split(",").map((field) => field.trim());
      const allowed = aggregation?.kind === "count"
        ? [aggregation.field, "count"]
        : aggregation?.kind === "timechart"
          ? ["bucket", "count", ...(aggregation.field ? [aggregation.field] : [])]
          : [...columns, ...(extraction ? ["extracted"] : [])];
      projection = fields.map((field) => {
        const resolved = allowed.find((candidate) => candidate.toLowerCase() === field.toLowerCase());
        if (!resolved) throw new Error(`Unknown table field: ${field}`);
        return resolved;
      });
      continue;
    }

    const rex = stage.match(/^rex-lite\s+field=([A-Za-z_][A-Za-z0-9_]*)\s+pattern=(["'])([\s\S]*)\2$/i);
    if (rex) {
      if (aggregation || extraction) throw new Error("rex-lite must appear once before stats or timechart-lite.");
      const field = findColumn(columns, rex[1] ?? "");
      const pattern = rex[3] ?? "";
      if (!pattern || pattern.length > 128 || /\(\?[=!<]|\\[1-9]/.test(pattern)) {
        throw new Error("rex-lite patterns must be valid, bounded RE2-compatible expressions without lookarounds or backreferences.");
      }
      if (!hasCaptureGroup(pattern)) throw new Error("rex-lite patterns need a capture group.");
      try {
        new RegExp(pattern);
      } catch {
        throw new Error("Invalid rex-lite regular expression.");
      }
      extraction = { field, pattern };
      continue;
    }

    const chart = stage.match(/^timechart-lite\s+span=(1m|5m|15m|1h|1d)(?:\s+by\s+([A-Za-z_][A-Za-z0-9_]*))?$/i);
    if (chart) {
      if (orderBy) throw new Error("sort must come after stats or timechart-lite.");
      if (aggregation || extraction) throw new Error("Use one timechart-lite or stats operation after the filters.");
      const timestampColumn = columns.find((column) => /^(timestamp|time|datetime)$/i.test(column));
      if (!timestampColumn) throw new Error("timechart-lite needs a timestamp, time, or datetime field.");
      const span = {
        "1m": "1 minute",
        "5m": "5 minutes",
        "15m": "15 minutes",
        "1h": "1 hour",
        "1d": "1 day",
      }[chart[1] as "1m" | "5m" | "15m" | "1h" | "1d"];
      aggregation = {
        kind: "timechart",
        field: chart[2] ? findColumn(columns, chart[2]) : "",
        interval: span,
      };
      continue;
    }

    throw new Error(`Unsupported pipeline stage: ${stage}`);
  }

  let select: string;
  let groupBy = "";
  if (aggregation?.kind === "count") {
    const field = quoteIdentifier(aggregation.field);
    select = projection?.map((column) => column === "count" ? "count(*) AS count" : quoteIdentifier(column)).join(", ")
      ?? `${field}, count(*) AS count`;
    groupBy = ` GROUP BY ${field}`;
  } else if (aggregation?.kind === "timechart") {
    const bucket = `time_bucket(INTERVAL '${aggregation.interval}', try_cast(${quoteIdentifier(columns.find((column) => /^(timestamp|time|datetime)$/i.test(column)) ?? "")} AS TIMESTAMP))`;
    const groups = [bucket, ...(aggregation.field ? [quoteIdentifier(aggregation.field)] : [])];
    select = projection?.map((column) => column === "count" ? "count(*) AS count" : column === "bucket" ? `${bucket} AS bucket` : quoteIdentifier(column)).join(", ")
      ?? `${bucket} AS bucket${aggregation.field ? `, ${quoteIdentifier(aggregation.field)}` : ""}, count(*) AS count`;
    groupBy = ` GROUP BY ${groups.join(", ")}`;
  } else {
    const available = projection ?? [...columns, ...(extraction ? ["extracted"] : [])];
    select = available.map((column) => column === "extracted" && extraction
      ? `regexp_extract(CAST(${quoteIdentifier(extraction.field)} AS VARCHAR), ${quoteString(extraction.pattern)}, 1) AS extracted`
      : quoteIdentifier(column)).join(", ");
  }

  const whereSql = filters.length ? ` WHERE ${filters.join(" AND ")}` : "";
  const orderSql = orderBy ? ` ORDER BY ${orderBy}` : "";
  return `SELECT ${select} FROM events${whereSql}${groupBy}${orderSql} LIMIT ${limit}`;
}
