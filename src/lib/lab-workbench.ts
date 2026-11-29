export type WorkbenchRecord = Record<string, string | number | boolean | null>;

const DOCUMENTATION_NETWORKS = ["192.0.2.", "198.51.100.", "203.0.113."] as const;

export function parseWorkbenchDataset(value: unknown): WorkbenchRecord[] {
  if (!Array.isArray(value) || !value.every(
    (record) => record !== null && typeof record === "object" && !Array.isArray(record),
  )) {
    throw new Error("Dataset must be a JSON array of records.");
  }
  if (value.length > 5000) throw new Error("Dataset exceeds the 5,000-record browser limit.");
  return value.map((record) => {
    const entries = Object.entries(record);
    if (entries.length > 100 || entries.some(([, item]) =>
      item !== null && !["string", "number", "boolean"].includes(typeof item),
    )) {
      throw new Error("Dataset contains an unsupported record shape.");
    }
    return Object.fromEntries(entries) as WorkbenchRecord;
  });
}

export function filterWorkbenchRecords(records: WorkbenchRecord[], query: string) {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return records;
  return records.filter((record) => Object.values(record)
    .some((value) => String(value ?? "").toLocaleLowerCase().includes(normalized)));
}

export function summarizeIndicators(records: WorkbenchRecord[], indicator: string) {
  const normalized = indicator.trim().toLocaleLowerCase();
  const matches = normalized
    ? records.filter((record) => Object.values(record)
      .some((value) => String(value ?? "").toLocaleLowerCase() === normalized))
    : [];
  const isDocumentationAddress = DOCUMENTATION_NETWORKS.some((prefix) =>
    normalized.startsWith(prefix),
  );
  return {
    matchCount: matches.length,
    matches,
    isDocumentationAddress,
    sourceFields: [...new Set(matches.flatMap((record) => Object.keys(record)))].sort(),
  };
}

export function groupHostArtifacts(records: WorkbenchRecord[]) {
  const groups = new Map<string, { host: string; eventFamilies: Set<string>; users: Set<string>; count: number }>();
  for (const record of records) {
    const hostValue = record.host;
    if (typeof hostValue !== "string" || !hostValue) continue;
    const group = groups.get(hostValue) ?? {
      host: hostValue,
      eventFamilies: new Set<string>(),
      users: new Set<string>(),
      count: 0,
    };
    if (typeof record.event_family === "string" && record.event_family) {
      group.eventFamilies.add(record.event_family);
    }
    if (typeof record.username === "string" && record.username) group.users.add(record.username);
    group.count += 1;
    groups.set(hostValue, group);
  }
  return [...groups.values()].map((group) => ({
    host: group.host,
    eventFamilies: [...group.eventFamilies].sort(),
    users: [...group.users].sort(),
    recordCount: group.count,
  })).sort((a, b) => a.host.localeCompare(b.host));
}
