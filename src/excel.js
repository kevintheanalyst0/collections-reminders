// Optional Excel download: balances per customer and every open invoice. `XLSX` is the vendored SheetJS object.
import { dayToISO } from "../kit/src/core/index.js";
import { BUCKETS } from "./aging.js";

export function workbookBytes({ XLSX, collections, title = "Cobranza" }) {
  const wb = XLSX.utils.book_new();
  const add = (name, aoa, widths) => {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = widths.map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  const t = collections.totals;
  add("Resumen", [
    [title], [`Al ${dayToISO(collections.asOf)}`], [],
    ["Por cobrar", t.total], ["Vencido", t.overdue], ["Vencido a más de 60 días", t.over60], ["Clientes con saldo vencido", t.customersOverdue], [],
    ["Tramo", "Facturas", "Saldo", "Parte del total"],
    ...collections.buckets.map((b) => [b.label, b.count, b.amount, Math.round(b.share * 10000) / 10000]),
  ], [30, 14, 16, 16]);
  add("Clientes", [
    ["Cliente", "Saldo total", "Vencido", "Días del atraso mayor", "Facturas abiertas", ...BUCKETS.map((b) => b.label)],
    ...collections.customers.map((c) => [c.name, c.total, c.overdue, c.maxDaysLate, c.count, ...BUCKETS.map((b) => c.byBucket[b.key])]),
  ], [34, 14, 14, 20, 16, 14, 14, 14, 14, 16]);
  add("Facturas", [
    ["Cliente", "Factura", "Vencimiento", "Días de atraso", "Tramo", "Saldo"],
    ...collections.invoices.slice().sort((a, b) => b.daysLate - a.daysLate).map((i) => [i.customer, i.invoice, dayToISO(i.due), Math.max(i.daysLate, 0), BUCKETS.find((b) => b.key === i.bucket).label, i.balanceC / 100]),
  ], [34, 14, 14, 14, 16, 14]);
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}
