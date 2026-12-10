// Reminder drafts in Spanish, from friendly to firm, chosen by how late the customer's oldest invoice is.
// They are drafts: the user reads, edits and sends them. Nothing is ever sent from here.
import { fmt } from "../kit/src/core/index.js";

export const TONES = {
  preventivo: { label: "Aviso previo", hint: "Todavía no vence: recordatorio amable" },
  amable: { label: "Recordatorio amable", hint: "1 a 30 días de atraso" },
  cordial: { label: "Recordatorio claro", hint: "31 a 60 días de atraso" },
  firme: { label: "Aviso firme", hint: "61 a 90 días de atraso" },
  ultimo: { label: "Último aviso", hint: "Más de 90 días de atraso" },
};

const SOON_DAYS = 7; // invoices due within this many days get a heads-up when nothing is overdue

export function toneFor(customer) {
  if (customer.overdueCount === 0) {
    const soon = customer.invoices.some((i) => i.daysLate <= 0 && i.daysLate >= -SOON_DAYS);
    return soon ? "preventivo" : null;
  }
  return { d1_30: "amable", d31_60: "cordial", d61_90: "firme", d90p: "ultimo" }[customer.bucket];
}

const plural = (n, one, many) => (n === 1 ? one : many);

function invoiceLine(i, tone) {
  const ref = i.invoice ? `Factura ${i.invoice}` : "Cuenta pendiente";
  const when = i.daysLate > 0
    ? `venció el ${fmt.date(i.due)} (${i.daysLate} ${plural(i.daysLate, "día", "días")} de atraso)`
    : i.daysLate === 0 ? "vence hoy" : `vence el ${fmt.date(i.due)}`;
  return `- ${ref}: ${when}, saldo ${fmt.money(i.balanceC / 100, true)}`;
}

const BODIES = {
  preventivo: ({ list, n, total }) => `Hola, buen día.\n\nSolo les recordamos que ${plural(n, "la siguiente factura está", "las siguientes facturas están")} por vencer, para que la tengan presente:\n\n${list}\n\nTotal por vencer: ${total}.\n\nCualquier duda con la factura, con gusto la resolvemos.`,
  amable: ({ list, n, total }) => `Hola, buen día.\n\nEsperamos que todo marche muy bien. Les escribimos para recordarles que ${plural(n, "la siguiente factura sigue", "las siguientes facturas siguen")} pendiente${n === 1 ? "" : "s"} de pago:\n\n${list}\n\nTotal vencido: ${total}.\n\nSi ya realizaron el pago, por favor ignoren este mensaje y, si gustan, compártannos el comprobante para aplicarlo. Si algo les impide pagar, con gusto lo platicamos.\n\nMuchas gracias de antemano.`,
  cordial: ({ list, n, total }) => `Hola, buen día.\n\nLes escribimos de nuevo porque ${plural(n, "la siguiente factura lleva", "las siguientes facturas llevan")} más de 30 días vencida${n === 1 ? "" : "s"}:\n\n${list}\n\nTotal vencido: ${total}.\n\nLes pedimos programar el pago esta semana y avisarnos la fecha en que lo harán. Si hay alguna aclaración o diferencia con ${plural(n, "la factura", "las facturas")}, díganos para resolverla cuanto antes.\n\nGracias por su atención.`,
  firme: ({ list, n, total }) => `Buen día.\n\nSu saldo vencido ya supera los 60 días y no hemos recibido el pago de ${plural(n, "la siguiente factura", "las siguientes facturas")}:\n\n${list}\n\nTotal vencido: ${total}.\n\nNecesitamos que nos confirmen por escrito la fecha de pago en los próximos 3 días hábiles. De no recibir respuesta, tendremos que revisar las condiciones de crédito para sus próximos pedidos.\n\nQuedamos atentos.`,
  ultimo: ({ list, n, total }) => `Buen día.\n\nEste es un aviso importante: ${plural(n, "la siguiente factura lleva", "las siguientes facturas llevan")} más de 90 días de atraso:\n\n${list}\n\nTotal vencido: ${total}.\n\nLes pedimos liquidar el saldo o acordar por escrito un plan de pagos en un plazo máximo de 5 días hábiles. De no recibir respuesta, suspenderemos el crédito y daremos seguimiento formal al caso.\n\nEsperamos poder resolverlo con ustedes.`,
};

const SUBJECTS = {
  preventivo: "Recordatorio: facturas por vencer",
  amable: "Recordatorio de pago pendiente",
  cordial: "Seguimiento a su pago pendiente",
  firme: "Aviso: saldo vencido",
  ultimo: "Último aviso de saldo vencido",
};

/**
 * Draft for one customer from collections.customers. signature: the sender's name or business ("" is fine).
 * maxLines caps the invoice list (used for mailto links, which browsers limit in length).
 * Returns null when there is nothing to collect or warn about.
 */
export function messageFor(customer, { signature = "", maxLines = Infinity } = {}) {
  const tone = toneFor(customer);
  if (!tone) return null;
  const relevant = customer.invoices.filter((i) => (tone === "preventivo" ? i.daysLate <= 0 && i.daysLate >= -SOON_DAYS : i.daysLate > 0));
  const shown = relevant.slice(0, maxLines);
  const lines = shown.map((i) => invoiceLine(i, tone));
  if (relevant.length > shown.length) lines.push(`- Y ${relevant.length - shown.length} ${plural(relevant.length - shown.length, "factura más", "facturas más")}.`);
  const totalC = relevant.reduce((s, i) => s + i.balanceC, 0);
  const body = BODIES[tone]({ list: lines.join("\n"), n: relevant.length, total: fmt.money(totalC / 100, true) });
  const sign = signature.trim() ? `\n\nSaludos,\n${signature.trim()}` : "\n\nSaludos.";
  return { tone, toneLabel: TONES[tone].label, subject: SUBJECTS[tone], body: body + sign };
}

/** mailto: link with the draft; shortens the invoice list until the link stays under a safe length. */
export function mailtoFor(customer, { signature = "", limit = 1800 } = {}) {
  let max = Infinity;
  for (let tries = 0; tries < 60; tries++) {
    const m = messageFor(customer, { signature, maxLines: max });
    if (!m) return null;
    const url = `mailto:${encodeURIComponent(customer.email || "")}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;
    if (url.length <= limit || max <= 1) return url;
    max = max === Infinity ? Math.min(customer.invoices.length, 15) : max - 1;
  }
  return null;
}
