import { it, expect } from "vitest";
import {
  reconcile,
  summarize,
  type Invoice,
  type Transaction,
} from "../../src/modules/reconciliation/engine.js";
const inv = (
  id: string,
  number: string,
  amount = 2500000n,
  due = "2027-01-10",
): Invoice => ({
  id,
  vendorId: "v1",
  number,
  normalizedNumber: number,
  amount,
  currency: "INR",
  due,
});
const tx = (
  id: string,
  ref: string,
  amount = 2500000n,
  extra: Partial<Transaction> = {},
): Transaction => ({
  id,
  reference: "bank-" + id,
  invoiceReference: ref,
  description: "",
  vendorId: "v1",
  amount,
  currency: "INR",
  direction: "debit",
  posted: "2027-01-10",
  ...extra,
});
const run = (
  invoices: Invoice[],
  transactions: Transaction[] = [],
  coverageComplete = true,
) =>
  reconcile({
    invoices,
    transactions,
    coverageComplete,
    cutoff: "2027-01-31",
    windowDays: 5,
  });
it("matches only unique exact reference, vendor, currency, direction, amount and date evidence", () => {
  expect(run([inv("i", "INV-1")], [tx("t", " inv 1 ")])[0]).toMatchObject({
    status: "matched",
    delta: 0n,
    evidence: { rule: "exact-v1.1" },
  });
  expect(
    run(
      [inv("i", "INV-1")],
      [tx("t", "INV-1", 2500000n, { currency: "USD" })],
    )[0]!.status,
  ).toBe("manual_review");
  expect(
    run(
      [inv("i", "INV-1")],
      [tx("t", "INV-1", 2500000n, { vendorId: "v2" })],
    )[0]!.status,
  ).toBe("manual_review");
  expect(
    run(
      [inv("i", "INV-1")],
      [tx("t", "INV-1", 2500000n, { vendorId: null })],
    )[0],
  ).toMatchObject({status:"manual_review",evidence:{reason:"VENDOR_UNVERIFIED"}});
  expect(
    run(
      [inv("i", "INV-1")],
      [tx("t", "INV-1", 2500000n, { direction: "credit" })],
    )[0]!.status,
  ).toBe("manual_review");
});
it("calculates signed underpayment and overpayment with bigint", () => {
  expect(
    run([inv("i", "INV-1")], [tx("t", "INV-1", 2300000n)])[0],
  ).toMatchObject({ status: "amount_mismatch", delta: -200000n });
  expect(run([inv("i", "INV-1")], [tx("t", "INV-1", 2700000n)])[0]!.delta).toBe(
    200000n,
  );
});
it("keeps amount-only, duplicate and competing candidates in review", () => {
  expect(run([inv("i", "INV-1")], [tx("t", "", 2500000n)])[0]!.status).toBe(
    "manual_review",
  );
  expect(
    run([inv("a", "INV-1"), inv("b", "INV-1")], [tx("t", "INV-1")]).filter(
      (x) => x.status === "duplicate",
    ),
  ).toHaveLength(2);
  expect(
    run([inv("i", "INV-1")], [tx("a", "INV-1"), tx("b", "INV-1")]).every(
      (x) => x.status === "manual_review",
    ),
  ).toBe(true);
  expect(
    run(
      [inv("i", "INV-1")],
      [tx("t", "INV-1", 2500000n, { posted: "2027-02-01" })],
    )[0]!.status,
  ).toBe("amount_mismatch");
});
it("requires stated coverage and overdue invoices for missing payment", () => {
  expect(run([inv("i", "INV-1")], [], false)[0]).toMatchObject({
    status: "pending",
    delta: null,
    evidence: { reason: "INCOMPLETE_STATEMENT_COVERAGE" },
  });
  expect(run([inv("i", "INV-1")], [], true)[0]!.status).toBe("missing_payment");
  expect(reconcile({invoices:[inv("i","INV-1")],transactions:[],coverageComplete:true,coverageFrom:"2027-01-15",cutoff:"2027-01-31",windowDays:5})[0]!.status).toBe("pending");
  expect(run([inv("i", "INV-1", 1n, "2027-02-10")], [], true)[0]!.status).toBe(
    "pending",
  );
});
it("uses bounded reproducible description reference extraction and separates credits", () => {
  expect(
    run(
      [inv("i", "INV-1")],
      [
        tx("t", "", 2500000n, {
          invoiceReference: null,
          description: "Payment for INV-1",
        }),
      ],
    )[0]!.status,
  ).toBe("matched");
  expect(
    run([], [tx("t", "", 100n, { direction: "credit" })])[0],
  ).toMatchObject({
    status: "manual_review",
    evidence: { reason: "NON_AP_PAYMENT_DIRECTION" },
  });
});
it("reports reconciled invoice and transaction denominators and exact totals", () => {
  const results = run(
    [inv("a", "A"), inv("b", "B")],
    [tx("1", "A"), tx("2", "X")],
  );
  expect(summarize(results, 2, 2)).toMatchObject({
    invoiceCount: 2,
    transactionCount: 2,
    matchedInvoices: 1,
    unmatchedTransactions: 1,
    matchedPaymentPaise: "2500000",
    absoluteDiscrepancyPaise: "0",
  });
});
