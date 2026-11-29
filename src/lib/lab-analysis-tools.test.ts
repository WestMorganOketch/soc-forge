import { describe, expect, it } from "vitest";
import {
  calculateCvss31,
  extractPrintableStrings,
  parseEmailHeaders,
  type CvssVector,
} from "./lab-analysis-tools";

describe("offline analyst tools", () => {
  it("calculates known CVSS 3.1 base scores and emits the chosen vector", () => {
    const unchangedScope: CvssVector = {
      attackVector: "N",
      attackComplexity: "L",
      privilegesRequired: "N",
      userInteraction: "N",
      scope: "U",
      confidentiality: "H",
      integrity: "H",
      availability: "H",
    };
    expect(calculateCvss31(unchangedScope)).toEqual({
      baseScore: 9.8,
      severity: "Critical",
      vectorString: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H",
    });
    expect(calculateCvss31({ ...unchangedScope, scope: "C" }).baseScore).toBe(10);
    expect(calculateCvss31({
      ...unchangedScope,
      attackVector: "P",
      attackComplexity: "H",
      privilegesRequired: "H",
      userInteraction: "R",
      confidentiality: "N",
      integrity: "N",
      availability: "N",
    })).toMatchObject({ baseScore: 0, severity: "None" });
  });

  it("parses folded email headers without treating message bodies as headers", () => {
    expect(parseEmailHeaders([
      "From: alerts@example.test",
      "Reply-To: reply@example.test",
      "Subject: Synthetic alert",
      "Authentication-Results: mx.example.test;",
      " spf=pass dkim=pass",
      "Received: by mx1.example.test",
      "Received: from sender.example.test",
      "",
      "From: body text is ignored",
    ].join("\r\n"))).toEqual({
      from: "alerts@example.test",
      replyTo: "reply@example.test",
      returnPath: "",
      subject: "Synthetic alert",
      authenticationResults: ["mx.example.test; spf=pass dkim=pass"],
      received: ["by mx1.example.test", "from sender.example.test"],
    });
    expect(() => parseEmailHeaders("x".repeat(12001))).toThrow("12 KB limit");
  });

  it("extracts bounded unique printable strings from supplied synthetic text", () => {
    expect(extractPrintableStrings("MZ\u0000synthetic-agent.exe\u0000MZ\u0000short"))
      .toEqual(["synthetic-agent.exe", "short"]);
    expect(extractPrintableStrings("".padEnd(1, "x"))).toEqual([]);
    expect(extractPrintableStrings(Array.from({ length: 105 }, (_, index) => `sample-${index}`).join("\u0000")))
      .toHaveLength(100);
    expect(() => extractPrintableStrings("x".repeat(50001))).toThrow("50 KB limit");
  });
});
