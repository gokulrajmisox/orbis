import { parse } from "csv-parse/sync";
import { createHash } from "node:crypto";
import { parseRupees } from "../../shared/money.js";
import { Fault } from "../auth/service.js";

export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 10000;
export const parser = "csv-v1";
export type Meta = {
  kind: "statement" | "invoices";
  account?: string;
  from?: string;
  to?: string;
};
export type Vendor = { id: string; code: string; name: string };
type Mapping = Record<string, number>;
export type Issue = {
  row: number;
  field: string;
  code: string;
  message: string;
};
const invoice = {
  invoice_number: ["invoice no", "invoice id", "invoice #"],
  vendor_name: ["supplier", "vendor", "supplier name"],
  vendor_code: ["vendor reference", "supplier code"],
  issue_date: ["invoice date", "date"],
  due_date: ["due"],
  amount: ["invoice amount", "total"],
  currency: ["ccy"],
  po_number: ["po no"],
  terms: ["payment terms"],
  category: [],
  disputed: [],
};
const bank = {
  reference: ["transaction reference", "transaction id", "ref"],
  date: ["transaction date", "posted", "posting date"],
  description: ["narration", "details"],
  direction: ["type"],
  amount: ["transaction amount"],
  signed_amount: ["net amount"],
  debit: ["withdrawal", "debit amount"],
  credit: ["deposit", "credit amount"],
  currency: ["ccy"],
  invoice_reference: ["invoice no", "invoice number"],
  vendor_code: ["vendor reference"],
  counterparty: ["payee"],
  account: ["account code", "bank account", "account number"],
};
export function dateOK(s: string) {
  return (
    /^[1-9]\d{3}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  );
}
export function checkMeta(m: Meta) {
  if (m.kind === "statement") {
    if (
      !m.account ||
      !m.from ||
      !m.to ||
      !dateOK(m.from) ||
      !dateOK(m.to) ||
      m.from > m.to
    )
      throw new Fault(400, "SELECT_ACCOUNT_AND_COVERAGE");
  } else if (m.kind !== "invoices" || m.account || m.from || m.to)
    throw new Fault(400, "INVALID_IMPORT_DETAILS");
}
export function filename(s: string) {
  if (
    !/^[\p{L}\p{N}_][\p{L}\p{N}_ ().-]{0,118}\.csv$/iu.test(s) ||
    s.includes("..")
  )
    throw new Fault(400, "USE_SIMPLE_CSV_FILENAME");
  return s;
}
export function decode(bytes: Buffer) {
  if (!bytes.length || bytes.length > MAX_BYTES)
    throw new Fault(413, "EMPTY_OR_OVERSIZED_CSV");
  const start = performance.now();
  let count = 0;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    // Bound delimiter-only inputs before the parser can allocate a huge row.
    let quoted = false,
      columns = 1;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      if (
        (ch < 32 && ch !== 9 && ch !== 10 && ch !== 13) ||
        (ch >= 127 && ch <= 159)
      )
        throw Error();
      if (ch === 34) quoted = !quoted;
      else if (!quoted && ch === 10) columns = 1;
      else if (!quoted && ch === 44 && ++columns > 32)
        throw new Fault(413, "LIMIT_32_COLUMNS");
    }
    const table: string[][] = parse(text, {
      record_delimiter: ["\r\n", "\n"],
      max_record_size: 16384,
      on_record(row: string[]) {
        if (++count > MAX_ROWS + 1) throw new Fault(413, "LIMIT_10000_ROWS");
        if (performance.now() - start > 6000)
          throw new Fault(422, "SPLIT_LARGE_CSV");
        if (row.length > 32 || row.some((v) => v.length > 2048))
          throw new Fault(413, "LIMIT_32_COLUMNS_2048_CHARACTERS");
        return row;
      },
    });
    const headers = table.shift();
    if (
      !headers ||
      !table.length ||
      headers.length < 2 ||
      headers.some((x) => !x.trim() || x.length > 128)
    )
      throw new Fault(422, "CHECK_HEADERS_AND_DATA_ROWS");
    return { headers, table };
  } catch (e) {
    if (e instanceof Fault) throw e;
    throw new Fault(422, "CHECK_UTF8_CSV_QUOTES_AND_COLUMN_COUNTS");
  }
}
const key = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[\s._#/-]+/g, "");
export function validate(
  data: ReturnType<typeof decode>,
  meta: Meta,
  vendors: Vendor[],
  accountCode: string,
  manual?: Mapping,
) {
  const { headers, table } = data;
  const isBank = meta.kind === "statement";
  const aliases: Record<string, string[]> = isBank ? bank : invoice;
  const fields = Object.keys(aliases);
  const mapping: Mapping = {};
  const errors: Issue[] = [],
    warnings: Issue[] = [];
  let total = 0,
    warningCount = 0;
  function issue(
    row: number,
    field: string,
    code: string,
    message: string,
    warn = false,
  ) {
    if (warn) warningCount++;
    else total++;
    const list = warn ? warnings : errors;
    if (list.length < (warn ? 50 : 1000))
      list.push({ row, field, code, message });
  }
  if (manual) {
    if (typeof manual !== "object" || Array.isArray(manual))
      throw new Fault(400, "INVALID_MAPPING");
    for (const [field, index] of Object.entries(manual)) {
      if (
        !fields.includes(field) ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= headers.length ||
        Object.values(mapping).includes(index)
      )
        throw new Fault(400, "INVALID_MAPPING");
      mapping[field] = index;
    }
  } else
    for (const field of fields) {
      const names = [field, ...aliases[field]!].map(key);
      const indexes = headers.flatMap((h, i) =>
        names.includes(key(h)) ? [i] : [],
      );
      if (indexes.length === 1) mapping[field] = indexes[0]!;
      if (indexes.length > 1)
        issue(1, field, "AMBIGUOUS", "Choose the correct source column.");
    }
  const has = (f: string) => Object.hasOwn(mapping, f);
  const required = isBank
    ? ["reference", "date", "description", "currency"]
    : ["invoice_number", "issue_date", "due_date", "amount", "currency"];
  for (const f of required)
    if (!has(f)) issue(1, f, "MISSING_COLUMN", "Map a required column.");
  if (!isBank && !has("vendor_code") && !has("vendor_name"))
    issue(1, "vendor_name", "VENDOR_REQUIRED", "Map vendor name or code.");
  const split = has("debit") || has("credit");
  if (
    isBank &&
    Number(split) +
      Number(has("signed_amount")) +
      Number(has("amount") || has("direction")) !==
      1
  )
    issue(1, "amount", "AMOUNT_MODE", "Map only one amount format.");
  if (
    isBank &&
    !split &&
    !has("signed_amount") &&
    (!has("amount") || !has("direction"))
  )
    issue(
      1,
      "direction",
      "MISSING_DIRECTION",
      "Map amount with direction, debit/credit, or signed amount.",
    );
  const codes = new Map(vendors.map((v) => [v.code, v]));
  const names = new Map<string, Vendor | null>();
  for (const v of vendors) names.set(v.name, names.has(v.name) ? null : v);
  const records: Record<string, string | number | boolean | null>[] = [];
  const seen = new Set<string>();
  const start = performance.now();
  if (!total)
    for (const [i, row] of table.entries()) {
      if (performance.now() - start > 4000)
        throw new Fault(422, "SPLIT_LARGE_CSV");
      const n = i + 2;
      const get = (f: string) => (has(f) ? row[mapping[f]!]!.trim() : "");
      const bad = (field: string, code: string, msg: string) =>
        issue(n, field, code, msg);
      const identifier = isBank ? "reference" : "invoice_number",
        ref = get(identifier);
      if (!ref || ref.length > 128 || /^[=+@-]|[\r\n\t]/.test(ref))
        bad(
          identifier,
          "INVALID_ID",
          "Enter a plain identifier of 1–128 characters.",
        );
      if (get("currency") !== "INR")
        bad("currency", "UNSUPPORTED_CURRENCY", "Use INR only.");
      for (const f of isBank ? ["date"] : ["issue_date", "due_date"])
        if (!dateOK(get(f)))
          bad(f, "INVALID_DATE", "Use a real YYYY-MM-DD date.");
      const code = get("vendor_code"),
        name = get("vendor_name");
      const vendor = code ? codes.get(code) : names.get(name);
      if ((!isBank || code) && (!vendor || (name && vendor.name !== name)))
        bad(
          code ? "vendor_code" : "vendor_name",
          "UNKNOWN_VENDOR",
          "Use an exact directory name or a unique vendor code matching the name.",
        );
      let amount = get("amount"),
        direction = get("direction").toLowerCase();
      if (isBank) {
        if (get("account") && get("account") !== accountCode)
          bad("account", "ACCOUNT_MISMATCH", "Use the selected account code.");
        if (!get("description"))
          bad("description", "REQUIRED", "Add a transaction description.");
        if (get("date") < meta.from! || get("date") > meta.to!)
          bad(
            "date",
            "OUTSIDE_COVERAGE",
            "Check the declared statement period.",
          );
        if (split) {
          const d = get("debit"),
            c = get("credit");
          if (!!d === !!c)
            bad(
              "debit",
              "AMBIGUOUS_DIRECTION",
              "Fill exactly one debit or credit cell.",
            );
          direction = d ? "debit" : "credit";
          amount = d || c;
        } else if (has("signed_amount")) {
          const s = get("signed_amount");
          direction = s.startsWith("-") ? "debit" : "credit";
          amount = s.replace(/^[+-]/, "");
        }
        if (!["credit", "debit"].includes(direction))
          bad("direction", "INVALID_DIRECTION", "Use debit or credit.");
      } else {
        if (get("due_date") < get("issue_date"))
          bad(
            "due_date",
            "DATE_ORDER",
            "Due date must follow or equal issue date.",
          );
        if (!["", "true", "false"].includes(get("disputed")))
          bad("disputed", "BOOLEAN", "Use true or false.");
      }
      let paise = "";
      try {
        paise = parseRupees(amount).toString();
      } catch {
        bad(
          split ? direction : has("signed_amount") ? "signed_amount" : "amount",
          "INVALID_AMOUNT",
          "Use a positive INR amount with up to 12 whole digits and two decimals.",
        );
      }
      const norm = ref.toUpperCase().replace(/\s+/g, " ");
      const id = JSON.stringify([isBank ? null : vendor?.id, norm]);
      if (seen.has(id))
        issue(
          n,
          identifier,
          "DUPLICATE",
          isBank
            ? "Repeated bank reference. Investigate before importing."
            : "Possible duplicate invoice. Both rows will be preserved.",
          !isBank,
        );
      seen.add(id);
      const common = {
        row_no: n,
        vendor_id: vendor?.id ?? null,
        amount: paise,
      };
      records.push(
        isBank
          ? {
              ...common,
              reference: ref,
              posted: get("date"),
              description: get("description"),
              direction,
              invoice_reference: get("invoice_reference") || null,
              counterparty: get("counterparty") || null,
            }
          : {
              ...common,
              number: ref,
              normalized_number: norm,
              issue_date: get("issue_date"),
              due_date: get("due_date"),
              po_number: get("po_number") || null,
              terms: get("terms") || null,
              category: get("category") || null,
              disputed: get("disputed") === "true",
            },
      );
    }
  const signature = createHash("sha256")
    .update(JSON.stringify(records))
    .digest("hex");
  const preview = {
    headers,
    fields,
    mapping,
    values: table.slice(0, 50),
    normalized: records.slice(0, 50),
    warnings,
    warningCount,
    signature,
  };
  return { preview, records, errors, total, rows: table.length };
}
