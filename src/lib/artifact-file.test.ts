import { describe, expect, it } from "vitest";
import { validateArtifactFile } from "./artifact-file";

function artifact(name: string, type: string, content: string) {
  const bytes = new TextEncoder().encode(content);
  return {
    name,
    type,
    size: bytes.length,
    arrayBuffer: async () => bytes.buffer,
  };
}

describe("artifact file validation", () => {
  it("accepts bounded UTF-8 reports and rejects mismatched or active binary content", async () => {
    await expect(validateArtifactFile(artifact("report.md", "text/markdown", "Synthetic report\n")))
      .resolves.toMatchObject({ mediaType: "text/markdown", extension: ".md" });
    await expect(validateArtifactFile(artifact("report.pdf", "application/pdf", "not a pdf")))
      .rejects.toThrow("does not match its file type");
    await expect(validateArtifactFile(artifact("report.html", "text/html", "<script>")))
      .rejects.toThrow("Use a .txt");
    await expect(validateArtifactFile(artifact("report.txt", "text/plain", "bad\u0000content")))
      .rejects.toThrow("does not match its file type");
  });
});
