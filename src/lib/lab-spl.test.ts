import { describe, expect, it } from "vitest";
import { compileSplQuery } from "./lab-spl";

const fields = ["timestamp", "host", "username", "message", "event_id"];

describe("compileSplQuery", () => {
  it("compiles bounded text search and quoted filters into DuckDB SQL", () => {
    expect(compileSplQuery('search failed | where host contains "WS-014" | head 12', fields))
      .toBe(
        `SELECT "timestamp", "host", "username", "message", "event_id" FROM events WHERE concat_ws(' ', coalesce(CAST("timestamp" AS VARCHAR), ''), coalesce(CAST("host" AS VARCHAR), ''), coalesce(CAST("username" AS VARCHAR), ''), coalesce(CAST("message" AS VARCHAR), ''), coalesce(CAST("event_id" AS VARCHAR), '')) ILIKE '%failed%' AND CAST("host" AS VARCHAR) ILIKE '%WS-014%' LIMIT 12`,
      );
  });

  it("supports aggregation, projection, sorting, extraction, and time buckets", () => {
    expect(compileSplQuery("search * | stats count by username | sort count desc | table username, count", fields))
      .toBe('SELECT "username", count(*) AS count FROM events GROUP BY "username" ORDER BY "count" DESC LIMIT 100');
    expect(compileSplQuery(
      'search * | rex-lite field=message pattern="user=([A-Za-z0-9_.-]+)" | table host, extracted',
      fields,
    )).toContain('regexp_extract(CAST("message" AS VARCHAR), \'user=([A-Za-z0-9_.-]+)\', 1) AS extracted');
    expect(compileSplQuery("search * | timechart-lite span=5m by host", fields))
      .toContain("time_bucket(INTERVAL '5 minutes', try_cast(\"timestamp\" AS TIMESTAMP)) AS bucket");
  });

  it.each([
    ["SELECT * FROM events", fields],
    ["search *; DROP TABLE events", fields],
    ["search * | where missing = 1", fields],
    ["search * | head 101", fields],
    ["search * | stats sum by username", fields],
    ["search * | table host | where username = 'analyst01'", fields],
    ["search * | rex-lite field=message pattern=\"(x)(?=y)\"", fields],
    ["search * | rex-lite field=message pattern=\"plain-text\"", fields],
    ["search * | timechart-lite span=5m", ["host", "message"]],
    ["search *", fields],
  ])("rejects unsupported or invalid query: %s", (query, columns) => {
    if (query === "search *") {
      expect(compileSplQuery(query, columns)).toContain("LIMIT 100");
      return;
    }
    expect(() => compileSplQuery(query, columns)).toThrow();
  });

  it("keeps head after filters, sorting, and aggregation so results match pipeline order", () => {
    expect(compileSplQuery("search * | where host = 'WS-014' | sort timestamp desc | head 5", fields))
      .toContain('ORDER BY "timestamp" DESC LIMIT 5');

    expect(() => compileSplQuery("search * | head 2 | where host = 'WS-014'", fields)).toThrow(/head must come after/);
    expect(() => compileSplQuery("search * | head 2 | stats count by username", fields)).toThrow(/head must come after/);
    expect(() => compileSplQuery("search * | head 2 | sort host desc", fields)).toThrow(/head must come after/);
    expect(() => compileSplQuery("search * | sort host | stats count by username", fields)).toThrow(/sort must come after/);
    expect(() => compileSplQuery("search * | sort host | timechart-lite span=5m", fields)).toThrow(/sort must come after/);
    expect(() => compileSplQuery("search * | sort host | where username = 'analyst01'", fields)).toThrow(/sort must come after/);
    expect(() => compileSplQuery("search * | sort host | rex-lite field=message pattern=\"(failed)\"", fields)).toThrow(/sort must come after/);
    expect(() => compileSplQuery("search * | sort host | sort timestamp desc", fields)).toThrow(/sort must come after/);
  });

  it("escapes user-supplied search and filter text rather than treating it as SQL", () => {
    expect(compileSplQuery(`search "O'Brien" | where username = 'a''b'`, fields))
      .toContain("ILIKE '%O''Brien%' AND \"username\" = 'a''b'");
  });
});
