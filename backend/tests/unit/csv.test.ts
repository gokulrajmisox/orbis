import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { decode, validate, dateOK, filename, MAX_BYTES } from "../../src/modules/imports/csv.js";
const load = (name: string) => readFileSync("../tests/fixtures/" + name + ".csv", "utf8");
const invoice = load("valid-invoices"),
  bank = load("valid-bank-statement");
function check(s: string, statement = false, m?: Record<string, number>) {
  return validate(
    decode(Buffer.from(s)),
    statement ? { kind: "statement", from: "2027-01-01", to: "2027-01-31" } : { kind: "invoices" },
    [{ id: "v", code: "DEMO", name: "Synthetic vendor" }],
    "DEMO",
    m,
  );
}
it("maps aliases, BOM, CRLF, quoted commas, escaped quotes and paise", () => {
  const result = check("\uFEFF" + bank.replace(/\r?\n/g, "\r\n"), true);
  expect(result.total).toBe(0);
  expect(result.records[0]).toMatchObject({
    row_no: 2,
    description: 'NEFT, invoice "501"',
    amount: "125050",
    direction: "debit",
  });
  expect(result.records[1]?.direction).toBe("credit");
  expect(check(invoice).records[1]?.amount).toBe("9410575");
});
it("reports invalid records and ambiguous bank directions", () => {
  expect(check(load("invalid-invoices")).errors.map((e) => e.code)).toEqual(
    expect.arrayContaining(["INVALID_ID", "UNSUPPORTED_CURRENCY", "INVALID_DATE", "INVALID_AMOUNT"]),
  );
  expect(check(load("invalid-bank-statement"), true).errors[0]?.code).toBe("AMBIGUOUS_DIRECTION");
});
it("requires explicit mapping for ambiguous or missing columns", () => {
  expect(check(invoice.replace("Currency", "Amount")).errors.map((e) => e.code)).toContain("AMBIGUOUS");
  expect(check(invoice.replace("Total", "Other")).errors[0]?.code).toBe("MISSING_COLUMN");
  expect(() => check(invoice, false, { amount: 0, currency: 0 })).toThrow();
});
it("accepts only explicit signed amounts and real calendar dates", () => {
  const b = "Transaction ID,Date,Description,Signed Amount,Currency\n001,2027-01-01,Payment,-1.55,INR";
  expect(check(b, true).records[0]).toMatchObject({
    reference: "001",
    amount: "155",
    direction: "debit",
  });
  expect(dateOK("2024-02-29")).toBe(true);
  expect(dateOK("01/02/2024")).toBe(false);
});
it.each(["0", "-1", "1.000", "1e3", "1000000000000", "NaN", "1 200"])("rejects %s", (s) =>
  expect(check(invoice.replace("1250.50", s)).total).toBeGreaterThan(0),
);
it("blocks malformed, binary, oversized, wide and long files", () => {
  for (const b of [
    Buffer.from([255, 0]),
    Buffer.alloc(MAX_BYTES + 1),
    Buffer.from('a,b\n"oops,b'),
    Buffer.from("a,b\n" + "a".repeat(2049) + ",b"),
    Buffer.from("a,b\n" + "1,2\n".repeat(10001)),
    Buffer.from("a,".repeat(33) + "b\n1,2"),
  ])
    expect(() => decode(b)).toThrow();
  expect(decode(Buffer.from("a,b\n" + "1,2\n".repeat(10000))).table).toHaveLength(10000);
});
it.each(["../a.csv", "C:\\a.csv", "a.pdf", "x\n.csv", "=cmd.csv"])("rejects unsafe filename %s", (s) =>
  expect(() => filename(s)).toThrow(),
);
it("preserves duplicate invoice evidence", () => {
  const result = check(invoice.replace("502", "501"));
  expect(result.preview.warningCount).toBe(1);
  expect(result.records).toHaveLength(2);
});

it("rejects unknown vendors and validates the client template columns", () => {
  const header = "Invoice Number,Vendor Code,Issue Date,Due Date,Amount,Currency";
  const line = "INV-42,DEMO,2027-01-01,2027-01-02,12.34,INR";
  expect(check([header, line].join("\n")).total).toBe(0);
  expect(check([header, line.replace("DEMO", "UNKNOWN")].join("\n")).errors.map((e) => e.code)).toContain(
    "UNKNOWN_VENDOR",
  );
  const statement =
    "Reference,Date,Description,Debit,Credit,Currency,Invoice Reference,Vendor Code\nBANK-42,2027-01-01,Payment,12.34,,INR,INV-42,DEMO";
  expect(check(statement, true).records[0]).toMatchObject({
    amount: "1234",
    direction: "debit",
    invoice_reference: "INV-42",
    vendor_id: "v",
  });
});
