import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-next";

describe("safeNextPath", () => {
  it("keeps local paths and query strings", () => {
    expect(safeNextPath("/dashboard?tab=progress", "https://forge.example"))
      .toBe("/dashboard?tab=progress");
  });

  it.each(["https://elsewhere.example", "//elsewhere.example", "/\\elsewhere.example"])(
    "rejects external redirect input %s",
    (value) => {
      expect(safeNextPath(value, "https://forge.example")).toBe("/dashboard");
    },
  );
});
