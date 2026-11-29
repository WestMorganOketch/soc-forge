import { describe, expect, it } from "vitest";
import {
  filterWorkbenchRecords,
  groupHostArtifacts,
  parseWorkbenchDataset,
  summarizeIndicators,
} from "./lab-workbench";

const records = parseWorkbenchDataset([
  {
    timestamp: "2026-03-15T09:00:00Z",
    host: "WS-014",
    username: "analyst01",
    source_ip: "203.0.113.77",
    event_family: "Windows Security",
    action: "Repeated network logon failures",
  },
  {
    timestamp: "2026-03-15T09:02:00Z",
    host: "WS-014",
    username: "analyst01",
    source_ip: "203.0.113.77",
    event_family: "Windows Security",
    action: "Successful network logon",
  },
]);

describe("synthetic lab workbench", () => {
  it("accepts bounded flat JSON records and rejects nested or oversized payloads", () => {
    expect(() => parseWorkbenchDataset({ event: "not-an-array" })).toThrow("JSON array");
    expect(() => parseWorkbenchDataset([{ event: { nested: true } }])).toThrow("unsupported record shape");
    expect(() => parseWorkbenchDataset(Array.from({ length: 5001 }, () => ({ event: "x" }))))
      .toThrow("5,000-record browser limit");
    expect(records).toHaveLength(2);
  });

  it("filters local evidence case-insensitively and reports only observed indicator matches", () => {
    expect(filterWorkbenchRecords(records, "SUCCESS")).toHaveLength(1);
    expect(filterWorkbenchRecords(records, "missing")).toEqual([]);
    const report = summarizeIndicators(records, "203.0.113.77");
    expect(report).toMatchObject({
      matchCount: 2,
      isDocumentationAddress: true,
      sourceFields: ["action", "event_family", "host", "source_ip", "timestamp", "username"],
    });
    expect(summarizeIndicators(records, "198.51.100.9").matchCount).toBe(0);
  });

  it("groups host and user evidence without inventing fields", () => {
    expect(groupHostArtifacts(records)).toEqual([{
      host: "WS-014",
      eventFamilies: ["Windows Security"],
      users: ["analyst01"],
      recordCount: 2,
    }]);
    expect(groupHostArtifacts([{ action: "record without host" }])).toEqual([]);
  });
});
