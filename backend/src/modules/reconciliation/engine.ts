export type Invoice = {
  id: string;
  vendorId: string | null;
  number: string;
  normalizedNumber: string;
  amount: bigint;
  currency: string;
  due: string;
};
export type Transaction = {
  id: string;
  reference: string;
  invoiceReference: string | null;
  description: string;
  vendorId: string | null;
  amount: bigint;
  currency: string;
  direction: string;
  posted: string;
};
export type Outcome =
  | "matched"
  | "amount_mismatch"
  | "duplicate"
  | "missing_payment"
  | "pending"
  | "unmatched"
  | "manual_review";
export type Result = {
  invoiceId: string | null;
  transactionId: string | null;
  originalId: string | null;
  status: Outcome;
  delta: bigint | null;
  dateDelta: number | null;
  evidence: Record<string, unknown>;
};
const norm = (s: string) =>
  s
    .normalize("NFKC")
    .trim()
    .toUpperCase()
    .replace(/[\s._/#-]+/g, "");
const isoDays = (a: string, b: string) =>
  Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
function refs(t: Transaction) {
  const explicit = t.invoiceReference?.trim();
  if (explicit) return [norm(explicit)];
  const tokens =
    t.description.match(
      /\b(?:INV|INVOICE)\s*[-:#]?\s*[A-Z0-9][A-Z0-9-]{0,63}\b/gi,
    ) ?? [];
  return tokens.map((x) => norm(x.replace(/^INVOICE/i, "INV")));
}
export function reconcile(input: {
  invoices: Invoice[];
  transactions: Transaction[];
  coverageComplete: boolean;
  coverageFrom?: string;
  cutoff: string;
  windowDays: number;
}): Result[] {
  const { invoices, transactions, coverageComplete, coverageFrom, cutoff, windowDays } =
    input;
  const results: Result[] = [],
    used = new Set<string>();
  const byRef = new Map<string, Invoice[]>();
  const byInvoiceNumber = new Map<string, Invoice[]>();
  const paymentCandidates = new Map<string, number>();
  const amountCandidates = new Set<string>();
  const transactionReferences = new Set<string>();
  const duplicateIds = new Set<string>();
  for (const inv of invoices) {
    const k = inv.vendorId + "|" + norm(inv.normalizedNumber || inv.number),
      list = byRef.get(k) ?? [];
    if (list.length) {
      duplicateIds.add(inv.id);
      for (const old of list) duplicateIds.add(old.id);
    }
    list.push(inv);
    byRef.set(k, list);
  }
  const seenInvoice = new Set<string>();
  const byTransactionRef = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    const k = norm(tx.reference),
      list = byTransactionRef.get(k) ?? [];
    list.push(tx);
    byTransactionRef.set(k, list);
    for (const ref of new Set(refs(tx))) {
      transactionReferences.add(ref);
      if (tx.direction === "debit")
        paymentCandidates.set(ref, (paymentCandidates.get(ref) ?? 0) + 1);
    }
    if (tx.direction === "debit") amountCandidates.add(`${tx.currency}|${tx.amount}`);
  }
  for (const inv of invoices) {
    const k=norm(inv.number), xs=byInvoiceNumber.get(k)??[];
    xs.push(inv);byInvoiceNumber.set(k,xs);
  }
  for (const tx of transactions) {
    if (tx.direction !== "debit") continue;
    const candidates = [
      ...new Map(
        refs(tx).flatMap((r) =>
          (byInvoiceNumber.get(r) ?? [])
            .map((i) => [i.id, i] as const),
        ),
      ).values(),
    ];
    if (candidates.length > 1) {
      results.push({
        invoiceId: null,
        transactionId: tx.id,
        originalId: null,
        status: "manual_review",
        delta: null,
        dateDelta: null,
        evidence: {
          rule: "exact-v1.1",
          reason: "AMBIGUOUS_REFERENCE",
          candidateInvoiceIds: candidates.map((i) => i.id),
        },
      });
      continue;
    }
    const invoice = candidates[0];
    if (!invoice) {
      continue;
    }
    if (
      (byRef.get(
        invoice.vendorId +
          "|" +
          norm(invoice.normalizedNumber || invoice.number),
      )?.length ?? 0) > 1
    ) {
      results.push({
        invoiceId: invoice.id,
        transactionId: tx.id,
        originalId: null,
        status: "duplicate",
        delta: null,
        dateDelta: null,
        evidence: { rule: "exact-v1.1", reason: "DUPLICATE_INVOICE_IDENTITY" },
      });
      seenInvoice.add(invoice.id);
      continue;
    }
    if (
      (paymentCandidates.get(norm(invoice.number)) ?? 0) > 1
    ) {
      results.push({
        invoiceId: invoice.id,
        transactionId: tx.id,
        originalId: null,
        status: "manual_review",
        delta: tx.amount - invoice.amount,
        dateDelta: isoDays(tx.posted, invoice.due),
        evidence: { rule: "exact-v1.1", reason: "COMPETING_PAYMENT" },
      });
      seenInvoice.add(invoice.id);
      continue;
    }
    const reason = invoice.currency !== tx.currency
      ? "CURRENCY_MISMATCH"
      : invoice.vendorId !== tx.vendorId
        ? invoice.vendorId && tx.vendorId ? "VENDOR_CONFLICT" : "VENDOR_UNVERIFIED"
        : null;
    if (reason) {
      results.push({
        invoiceId: invoice.id,
        transactionId: tx.id,
        originalId: null,
        status: "manual_review",
        delta: tx.amount - invoice.amount,
        dateDelta: isoDays(tx.posted, invoice.due),
        evidence: { rule: "exact-v1.1", reason },
      });
      continue;
    }
    if (duplicateIds.has(invoice.id)) {
      results.push({
        invoiceId: invoice.id,
        transactionId: tx.id,
        originalId: null,
        status: "duplicate",
        delta: null,
        dateDelta: null,
        evidence: {
          rule: "exact-v1.1",
          reason: "DUPLICATE_INVOICE_IDENTITY",
          candidateInvoiceIds: byRef
            .get(
              invoice.vendorId +
                "|" +
                norm(invoice.normalizedNumber || invoice.number),
            )
            ?.map((i) => i.id),
        },
      });
      seenInvoice.add(invoice.id);
      continue;
    }
    const concurrent = byTransactionRef.get(norm(tx.reference))?.length !== 1;
    if (concurrent || used.has(tx.id) || seenInvoice.has(invoice.id)) {
      results.push({
        invoiceId: invoice.id,
        transactionId: tx.id,
        originalId: null,
        status: "manual_review",
        delta: tx.amount - invoice.amount,
        dateDelta: isoDays(tx.posted, invoice.due),
        evidence: { rule: "exact-v1.1", reason: "COMPETING_PAYMENT" },
      });
      continue;
    }
    const days = isoDays(tx.posted, invoice.due),
      delta = tx.amount - invoice.amount;
    const compatible = days >= -windowDays && days <= windowDays;
    const status: Outcome = delta !== 0n
      ? "amount_mismatch"
      : compatible ? "matched" : "manual_review";
    results.push({
      invoiceId: invoice.id,
      transactionId: tx.id,
      originalId: null,
      status,
      delta,
      dateDelta: days,
      evidence: {
        rule: "exact-v1.1",
        reason: status === "matched"
          ? "UNIQUE_REFERENCE_EXACT_AMOUNT_DATE"
          : delta === 0n
            ? "DATE_OUTSIDE_MATCH_WINDOW"
            : "REFERENCE_AMOUNT_MISMATCH",
        reference: tx.invoiceReference ?? null,
        vendorVerified: invoice.vendorId !== null && invoice.vendorId === tx.vendorId,
        currency: invoice.currency,
        invoicePaise: invoice.amount.toString(),
        paymentPaise: tx.amount.toString(),
        differencePaise: delta.toString(),
      },
    });
    if (status === "matched") {
      used.add(tx.id);
      seenInvoice.add(invoice.id);
    }
  }
  const resultInvoiceIds = new Set(
    results.map((r) => r.invoiceId).filter((id): id is string => id !== null),
  );
  for (const inv of invoices) {
    if (seenInvoice.has(inv.id) || resultInvoiceIds.has(inv.id))
      continue;
    const related = transactionReferences.has(norm(inv.number));
    const amountOnly = amountCandidates.has(`${inv.currency}|${inv.amount}`);
    let status: Outcome = "pending",
      reason = "NO_UNIQUE_REFERENCE";
    if (duplicateIds.has(inv.id)) {
      status = "duplicate";
      reason = "DUPLICATE_INVOICE_IDENTITY";
    } else if (related) {
      status = "manual_review";
      reason = "REFERENCE_CANDIDATE_REQUIRES_REVIEW";
    } else if (amountOnly) {
      status = "manual_review";
      reason = "AMOUNT_ONLY_NOT_MATCH_EVIDENCE";
    } else if (inv.due < cutoff && coverageComplete && (!coverageFrom || coverageFrom <= inv.due)) {
      status = "missing_payment";
      reason = "OVERDUE_NO_PAYMENT_IN_COMPLETE_COVERAGE";
    } else if (inv.due < cutoff) {
      status = "pending";
      reason = "INCOMPLETE_STATEMENT_COVERAGE";
    }
    results.push({
      invoiceId: inv.id,
      transactionId: null,
      originalId: null,
      status,
      delta: null,
      dateDelta: null,
      evidence: {
        rule: "exact-v1.1",
        reason,
        dueDate: inv.due,
        cutoff,
        coverageComplete,
      },
    });
    resultInvoiceIds.add(inv.id);
  }
  const associated = new Set(
    results.map((r) => r.transactionId).filter(Boolean),
  );
  for (const tx of transactions)
    if (!associated.has(tx.id)) {
      const status: Outcome =
        tx.direction !== "debit" ? "manual_review" : "unmatched";
      results.push({
        invoiceId: null,
        transactionId: tx.id,
        originalId: null,
        status,
        delta: null,
        dateDelta: null,
        evidence: {
          rule: "exact-v1.1",
          reason:
            tx.direction !== "debit"
              ? "NON_AP_PAYMENT_DIRECTION"
              : "NO_INVOICE_REFERENCE",
        },
      });
    }
  return results;
}
export function summarize(
  results: Result[],
  invoiceCount: number,
  transactionCount: number,
) {
  const count = (s: Outcome) =>
    results.filter((r) => r.status === s && r.invoiceId !== null).length;
  const matched = results.filter((r) => r.status === "matched");
  return {
    invoiceCount,
    transactionCount,
    matchedInvoices: count("matched"),
    amountMismatches: count("amount_mismatch"),
    duplicateCandidates: count("duplicate"),
    missingPayments: count("missing_payment"),
    pending: count("pending"),
    manualReview: count("manual_review"),
    unmatchedTransactions: results.filter(
      (r) => r.status === "unmatched" && r.transactionId,
    ).length,
    matchedPaymentPaise: matched
      .reduce((n, r) => n + BigInt(String(r.evidence.paymentPaise)), 0n)
      .toString(),
    absoluteDiscrepancyPaise: results
      .filter((r) => r.status === "amount_mismatch")
      .reduce(
        (n, r) =>
          n + ((r.delta ?? 0n) < 0n ? -(r.delta ?? 0n) : (r.delta ?? 0n)),
        0n,
      )
      .toString(),
  };
}
