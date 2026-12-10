// Aging of receivables: every open invoice goes into a bucket by days past its due date.
// All sums run on integer cents so totals never drift; the output is in pesos.

export const BUCKETS = [
  { key: "current", label: "Al corriente", short: "Al corriente" },
  { key: "d1_30", label: "1 a 30 días", short: "1-30" },
  { key: "d31_60", label: "31 a 60 días", short: "31-60" },
  { key: "d61_90", label: "61 a 90 días", short: "61-90" },
  { key: "d90p", label: "Más de 90 días", short: "90+" },
];

/** Days late = as-of day minus due day. Due today (0) still counts as current. */
export function bucketOf(daysLate) {
  if (daysLate <= 0) return "current";
  if (daysLate <= 30) return "d1_30";
  if (daysLate <= 60) return "d31_60";
  if (daysLate <= 90) return "d61_90";
  return "d90p";
}

const pesos = (c) => c / 100;
const nameKey = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/**
 * rows: from prepareRows. asOf: day number (see kit parseDate / isoToDay).
 * Returns totals, per-bucket sums, customers (sorted by overdue amount) and the open invoices.
 * Invoices with a zero balance are ignored; negative balances (credits) are reported apart and never offset debts.
 */
export function buildCollections(rows, { asOf }) {
  const open = [];
  let credits = { count: 0, cents: 0 }, settled = 0;
  for (const r of rows) {
    if (r.balanceC === 0) { settled++; continue; }
    if (r.balanceC < 0) { credits.count++; credits.cents += r.balanceC; continue; }
    const daysLate = asOf - r.due;
    open.push({ ...r, daysLate, bucket: bucketOf(daysLate) });
  }

  const bucketSums = new Map(BUCKETS.map((b) => [b.key, { count: 0, cents: 0 }]));
  const byCustomer = new Map();
  for (const inv of open) {
    const b = bucketSums.get(inv.bucket); b.count++; b.cents += inv.balanceC;
    const k = nameKey(inv.customer);
    let c = byCustomer.get(k);
    if (!c) { c = { id: k, name: inv.customer, email: "", invoices: [], totalC: 0, overdueC: 0, byBucketC: Object.fromEntries(BUCKETS.map((x) => [x.key, 0])) }; byCustomer.set(k, c); }
    if (!c.email && inv.email) c.email = inv.email;
    c.invoices.push(inv);
    c.totalC += inv.balanceC;
    c.byBucketC[inv.bucket] += inv.balanceC;
    if (inv.daysLate > 0) c.overdueC += inv.balanceC;
  }

  const customers = [...byCustomer.values()].map((c) => {
    c.invoices.sort((a, b) => b.daysLate - a.daysLate || a.invoice.localeCompare(b.invoice));
    const oldest = c.invoices[0].daysLate;
    return {
      id: c.id, name: c.name, email: c.email, invoices: c.invoices,
      total: pesos(c.totalC), overdue: pesos(c.overdueC),
      maxDaysLate: oldest > 0 ? oldest : 0, bucket: bucketOf(oldest),
      byBucket: Object.fromEntries(BUCKETS.map((b) => [b.key, pesos(c.byBucketC[b.key])])),
      count: c.invoices.length,
      overdueCount: c.invoices.filter((i) => i.daysLate > 0).length,
    };
  }).sort((a, b) => b.overdue - a.overdue || b.total - a.total || a.name.localeCompare(b.name));

  const buckets = BUCKETS.map((b) => ({ ...b, count: bucketSums.get(b.key).count, amount: pesos(bucketSums.get(b.key).cents) }));
  const totalC = open.reduce((s, i) => s + i.balanceC, 0);
  const sumC = (...keys) => keys.reduce((s, k) => s + bucketSums.get(k).cents, 0);
  const overdueC = sumC("d1_30", "d31_60", "d61_90", "d90p");
  const over60C = sumC("d61_90", "d90p");
  buckets.forEach((b) => { b.share = totalC > 0 ? bucketSums.get(b.key).cents / totalC : 0; });

  return {
    asOf, customers, invoices: open, buckets,
    totals: {
      total: pesos(totalC), overdue: pesos(overdueC), over60: pesos(over60C),
      overdueShare: totalC > 0 ? overdueC / totalC : 0,
      invoiceCount: open.length, customerCount: customers.length,
      customersOverdue: customers.filter((c) => c.overdueCount > 0).length,
      settled, credits: { count: credits.count, amount: pesos(credits.cents) },
    },
  };
}
