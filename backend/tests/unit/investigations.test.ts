import { describe, it, expect } from "vitest";
import { nextState } from "../../src/modules/financial/investigations.js";
import { csvText, inr, reportCsv, reportProjection, type Summary } from "../../src/modules/financial/reports.js";
describe("investigation decisions and downloads", () => {
  it("requires review before closure and a meaningful explanation", () => {
    expect(() => nextState("open", "resolved", "Checked source documents")).toThrow();
    expect(() => nextState("under_review", "resolved", "ok")).toThrow();
    expect(nextState("under_review", "resolved", "Checked source documents")).toBe("resolved");
    expect(nextState("resolved", "reopened", "New evidence")).toBe("reopened");
    expect(nextState("open", "note", "Check date")).toBe("open");
  });
  it("renders exact signed amounts without float conversion", () => {
    expect(inr("-1")).toBe("-0.01");
    expect(inr("9007199254740993123")).toBe("90071992547409931.23");
    expect(inr(null)).toBe("");
  });
  it("rejects oversized downloads instead of returning a partial file", () => {
    const result = { run: { id: "synthetic" }, total: 2001 } as Summary;
    expect(() => reportCsv(result, {}, "Synthetic")).toThrow("NARROW_REPORT");
    const download = reportProjection({ runId: result.run!.id }, 5, 20, true);
    expect(download.sql).toContain("LIMIT 2001");
    expect(download.args[9]).toBe(0);
  });
  it("quotes, escapes and neutralizes spreadsheet expressions", () => {
    for (const v of ["=1+2", "\t+3", "  -2", "\r\n@SUM(A1)", "\uFEFF＝1"]) {
      expect(csvText(v).startsWith("\"'")).toBe(true);
    }
    expect(csvText('A,"B"')).toBe('"A,""B"""');
  });
});
