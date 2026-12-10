// Builds data/cuentas-por-cobrar-ejemplo.csv: the fictional distributor's receivables as a realistic Spanish export,
// derived from the single source of sample data in ../common. Re-run only if that sample changes.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseBuffer, toRecords, toCsv, dayToISO, isoToDay } from "../kit/src/core/index.js";

const SRC = fileURLToPath(new URL("../../common/data/sample/", import.meta.url));
const OUT = fileURLToPath(new URL("../data/", import.meta.url));
const load = (f) => toRecords(parseBuffer(readFileSync(SRC + f), f).tables[0]);
const customers = new Map(load("customers.csv").map((c) => [c.customer_id, c]));

const ddmmyyyy = (iso) => { const d = dayToISO(isoToDay(iso)); return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`; };
const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "");
const rows = load("receivables.csv").map((r) => {
  const name = customers.get(r.customer_id).customer_name;
  return {
    Factura: r.invoice_id, Cliente: name, Correo: `cuentas@${slug(name)}.example.com`,
    "Fecha de factura": ddmmyyyy(r.issue_date), Vencimiento: ddmmyyyy(r.due_date),
    Importe: Number(r.amount), Pagado: Number(r.paid_amount || 0),
  };
});
const columns = Object.keys(rows[0]).map((k) => ({ key: k, label: k }));
mkdirSync(OUT, { recursive: true });
writeFileSync(OUT + "cuentas-por-cobrar-ejemplo.csv", toCsv(columns, rows));
console.log(`cuentas-por-cobrar-ejemplo.csv: ${rows.length} invoices`);
