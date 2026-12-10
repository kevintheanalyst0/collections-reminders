// Which columns the app understands in a receivables export, and how to recognize them by header name.
import { matchColumns } from "../kit/src/core/index.js";

export const FIELDS = [
  { key: "customer", label: "Cliente", required: true, aliases: ["nombre del cliente", "razon social", "nombre cliente", "deudor", "customer", "customer_name", "cliente nombre", "empresa"] },
  { key: "due", label: "Vencimiento", required: true, aliases: ["fecha de vencimiento", "fecha vencimiento", "vence", "fecha limite", "fecha de pago", "due date", "due_date", "vencimiento factura"] },
  { key: "amount", label: "Importe", aliases: ["monto", "total", "total factura", "importe factura", "importe total", "amount", "cargo", "valor"] },
  { key: "paid", label: "Pagado", aliases: ["abonos", "abono", "cobrado", "pagos", "pagado a la fecha", "paid", "paid_amount", "monto pagado"] },
  { key: "balance", label: "Saldo", aliases: ["saldo pendiente", "por cobrar", "pendiente", "adeudo", "balance", "saldo actual"] },
  { key: "invoice", label: "Factura", aliases: ["folio", "no factura", "numero de factura", "documento", "invoice", "invoice_id", "folio factura", "referencia"] },
  { key: "issue", label: "Fecha de factura", aliases: ["fecha", "fecha emision", "fecha de emision", "emitida", "issue date", "issue_date", "fecha documento"] },
  { key: "email", label: "Correo", aliases: ["email", "e-mail", "correo electronico", "mail", "correo del cliente"] },
];

/** Match headers to fields. Returns {mapping, missingRequired, missingOptional}. */
export function autoMap(headers) {
  const { mapping } = matchColumns(headers, FIELDS);
  const missing = (required) => FIELDS.filter((f) => !!f.required === required && !mapping[f.key]).map((f) => f.label);
  const missingRequired = missing(true);
  if (!mapping.amount && !mapping.balance) missingRequired.push("Importe o Saldo"); // one of the two is enough
  const missingOptional = missing(false).filter((l) => !(l === "Importe") && !(l === "Saldo" && mapping.amount) );
  return { mapping, missingRequired, missingOptional };
}

/**
 * Valid when customer, due date and (amount or balance) are chosen and no header is used twice.
 * A file that only has a "Saldo" column is fine: the amount is then taken from it.
 */
export function mappingIsValid(mapping) {
  const used = Object.values(mapping).filter(Boolean);
  const amountOk = !!(mapping.amount || mapping.balance);
  return !!(mapping.customer && mapping.due && amountOk) && new Set(used).size === used.length;
}
