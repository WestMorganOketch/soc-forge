import { describe, expect, it } from "vitest";
import { validateLabQuery } from "./lab-query";

describe("validateLabQuery", () => {
  it("allows simple dataset reads and applies a bounded default limit", () => {
    expect(validateLabQuery("SELECT timestamp, status FROM events WHERE status = 'failure'"))
      .toBe("SELECT timestamp, status FROM events WHERE status = 'failure' LIMIT 100");
  });

  it("keeps a safe explicit result limit", () => {
    expect(validateLabQuery("SELECT * FROM events LIMIT 20"))
      .toBe("SELECT * FROM events LIMIT 20");
  });

  it.each([
    "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n) SELECT * FROM events",
    "SELECT * FROM profiles",
    "SELECT * FROM events; DROP TABLE events",
    "SELECT * FROM events LIMIT 101",
    `SELECT * FROM events WHERE message = '${"a".repeat(480)}'`,
  ])("rejects unsafe or unbounded query: %s", (query) => {
    expect(() => validateLabQuery(query)).toThrow();
  });
});
