export type CvssVector = {
  attackVector: "N" | "A" | "L" | "P";
  attackComplexity: "L" | "H";
  privilegesRequired: "N" | "L" | "H";
  userInteraction: "N" | "R";
  scope: "U" | "C";
  confidentiality: "N" | "L" | "H";
  integrity: "N" | "L" | "H";
  availability: "N" | "L" | "H";
};

const cvssValues = {
  attackVector: { N: 0.85, A: 0.62, L: 0.55, P: 0.2 },
  attackComplexity: { L: 0.77, H: 0.44 },
  privilegesRequired: {
    U: { N: 0.85, L: 0.62, H: 0.27 },
    C: { N: 0.85, L: 0.68, H: 0.5 },
  },
  userInteraction: { N: 0.85, R: 0.62 },
  impact: { N: 0, L: 0.22, H: 0.56 },
} as const;

function roundup(value: number) {
  return Math.ceil(value * 10 - 1e-10) / 10;
}

export function calculateCvss31(vector: CvssVector) {
  const impactSubScore = 1 - (
    (1 - cvssValues.impact[vector.confidentiality])
    * (1 - cvssValues.impact[vector.integrity])
    * (1 - cvssValues.impact[vector.availability])
  );
  const impact = vector.scope === "U"
    ? 6.42 * impactSubScore
    : 7.52 * (impactSubScore - 0.029) - 3.25 * Math.pow(impactSubScore - 0.02, 15);
  const exploitability = 8.22
    * cvssValues.attackVector[vector.attackVector]
    * cvssValues.attackComplexity[vector.attackComplexity]
    * cvssValues.privilegesRequired[vector.scope][vector.privilegesRequired]
    * cvssValues.userInteraction[vector.userInteraction];
  const baseScore = impact <= 0
    ? 0
    : roundup(Math.min((vector.scope === "U" ? 1 : 1.08) * (impact + exploitability), 10));
  const severity = baseScore === 0 ? "None"
    : baseScore < 4 ? "Low"
      : baseScore < 7 ? "Medium"
        : baseScore < 9 ? "High"
          : "Critical";
  const vectorString = `CVSS:3.1/AV:${vector.attackVector}/AC:${vector.attackComplexity}/PR:${vector.privilegesRequired}/UI:${vector.userInteraction}/S:${vector.scope}/C:${vector.confidentiality}/I:${vector.integrity}/A:${vector.availability}`;
  return { baseScore, severity, vectorString };
}

export function parseEmailHeaders(input: string) {
  if (input.length > 12000) throw new Error("Email headers exceed the 12 KB limit.");
  const headersText = input.split(/\r?\n\r?\n/, 1)[0] ?? "";
  const headers = new Map<string, string[]>();
  for (const line of headersText.split(/\r?\n/)) {
    if (/^[ \t]/.test(line)) {
      const lastKey = [...headers.keys()].at(-1);
      if (lastKey) {
        const values = headers.get(lastKey);
        if (values?.length) values[values.length - 1] = `${values.at(-1)} ${line.trim()}`;
      }
      continue;
    }
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    if (!/^[a-z0-9-]+$/.test(key)) continue;
    const value = line.slice(separator + 1).trim();
    headers.set(key, [...(headers.get(key) ?? []), value]);
  }
  const first = (name: string) => headers.get(name)?.[0] ?? "";
  return {
    from: first("from"),
    replyTo: first("reply-to"),
    returnPath: first("return-path"),
    subject: first("subject"),
    authenticationResults: headers.get("authentication-results") ?? [],
    received: headers.get("received") ?? [],
  };
}

export function extractPrintableStrings(sample: string) {
  if (sample.length > 50000) throw new Error("Synthetic sample text exceeds the 50 KB limit.");
  return [...new Set(
    (sample.match(/[^\u0000-\u001f\u007f-\u009f]{4,}/g) ?? [])
      .map((value) => value.trim())
      .filter(Boolean),
  )].slice(0, 100);
}
