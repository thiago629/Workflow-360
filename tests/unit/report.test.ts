import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { csvCell, toCsv } = await import("@/features/time/report");

describe("CSV", () => {
  it("neutraliza fórmulas y escapa separadores", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("+34 600")).toBe("'+34 600");
    expect(csvCell("Pérez; Juan")).toBe('"Pérez; Juan"');
    expect(csvCell(7)).toBe("7");
  });
  it("añade BOM y usa ; y CRLF", () => {
    expect(toCsv([["a", "b"], ["c", "d"]])).toBe("\uFEFFa;b\r\nc;d\r\n");
  });
});
