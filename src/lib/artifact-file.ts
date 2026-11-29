const FILE_TYPES = {
  ".txt": { mediaType: "text/plain", signature: "text" },
  ".md": { mediaType: "text/markdown", signature: "text" },
  ".pdf": { mediaType: "application/pdf", signature: "pdf" },
  ".png": { mediaType: "image/png", signature: "png" },
  ".jpg": { mediaType: "image/jpeg", signature: "jpeg" },
  ".jpeg": { mediaType: "image/jpeg", signature: "jpeg" },
} as const;

export async function validateArtifactFile(file: Pick<File, "name" | "type" | "size" | "arrayBuffer">) {
  if (file.size < 1 || file.size > 10 * 1024 * 1024) {
    throw new Error("Choose a non-empty artifact no larger than 10 MB.");
  }
  const extension = file.name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? "";
  const fileType = FILE_TYPES[extension as keyof typeof FILE_TYPES];
  if (!fileType) throw new Error("Use a .txt, .md, .pdf, .png, .jpg, or .jpeg artifact.");
  if (file.type && file.type !== fileType.mediaType && !(fileType.signature === "text" && file.type === "text/plain")) {
    throw new Error("The artifact file type does not match its extension.");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const signatureMatches = fileType.signature === "text"
    ? (() => {
        try {
          const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          return !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text);
        } catch {
          return false;
        }
      })()
    : fileType.signature === "pdf"
      ? new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-"
      : fileType.signature === "png"
        ? [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte)
        : bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!signatureMatches) throw new Error("The artifact content does not match its file type.");
  return { bytes, mediaType: fileType.mediaType, extension };
}
