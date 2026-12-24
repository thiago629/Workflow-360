export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;

export const DOCUMENT_CATEGORIES = {
  payroll: "Nómina",
  contract: "Contrato",
  policy: "Normativa interna",
  certificate: "Certificado",
  other: "Otro",
} as const;
export type DocumentCategory = keyof typeof DOCUMENT_CATEGORIES;

export const ALLOWED_TYPES: Record<string, { ext: string; label: string }> = {
  "application/pdf": { ext: "pdf", label: "PDF" },
  "image/png": { ext: "png", label: "PNG" },
  "image/jpeg": { ext: "jpg", label: "JPG" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { ext: "docx", label: "Word" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { ext: "xlsx", label: "Excel" },
};

/** Comprueba la firma real del archivo (no basta con la extensión). */
export function matchesSignature(type: string, bytes: Uint8Array): boolean {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  switch (type) {
    case "application/pdf":
      return starts(0x25, 0x50, 0x44, 0x46); // %PDF
    case "image/png":
      return starts(0x89, 0x50, 0x4e, 0x47);
    case "image/jpeg":
      return starts(0xff, 0xd8, 0xff);
    default:
      return starts(0x50, 0x4b, 0x03, 0x04); // ZIP (docx/xlsx)
  }
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}
