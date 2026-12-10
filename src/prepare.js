// From raw records (keyed by the client's headers) to clean receivable rows, plus data-quality counts.
import { parseDate, parseNumber } from "../kit/src/core/index.js";

const text = (v) => (v === null || v === undefined ? "" : String(v).trim());
const cents = (n) => Math.round(n * 100);

/**
 * records: objects keyed by the client's headers. mapping: {fieldKey: header}.
 * Each row gets: customer, due (day number), amountC, paidC, balanceC (integer cents), invoice, issue, email.
 * Balance = the Saldo column when present and numeric, otherwise Importe minus Pagado.
 * Rows without a customer, a due date or an amount are dropped and counted.
 */
export function prepareRows(records, mapping) {
  const rows = [];
  let dropped = 0;
  for (const rec of records) {
    const customer = text(rec[mapping.customer]);
    const due = parseDate(rec[mapping.due]);
    const amount = mapping.amount ? parseNumber(rec[mapping.amount]) : null;
    const paid = mapping.paid ? parseNumber(rec[mapping.paid]) : null;
    const balance = mapping.balance ? parseNumber(rec[mapping.balance]) : null;
    let balanceC;
    if (balance !== null) balanceC = cents(balance);
    else if (amount !== null) balanceC = cents(amount) - cents(paid ?? 0);
    else balanceC = null;
    if (!customer || due === null || balanceC === null) { dropped++; continue; }
    const amountC = amount !== null ? cents(amount) : balanceC;
    rows.push({
      customer, due, amountC, paidC: cents(paid ?? 0), balanceC,
      invoice: mapping.invoice ? text(rec[mapping.invoice]) : "",
      issue: mapping.issue ? parseDate(rec[mapping.issue]) : null,
      email: mapping.email ? text(rec[mapping.email]) : "",
    });
  }
  return { rows, dropped };
}

const dupKey = (r) => [r.invoice, r.customer.toLowerCase(), r.due, r.amountC, r.paidC, r.balanceC].join("|");

/** Number of rows that exactly repeat an earlier row. */
export function countDuplicates(rows) {
  const seen = new Set();
  let dupes = 0;
  for (const r of rows) { const k = dupKey(r); if (seen.has(k)) dupes++; else seen.add(k); }
  return dupes;
}

export function removeDuplicates(rows) {
  const seen = new Set();
  return rows.filter((r) => { const k = dupKey(r); if (seen.has(k)) return false; seen.add(k); return true; });
}
