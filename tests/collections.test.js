import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseBuffer, toRecords, isoToDay, dayToISO } from "../kit/src/core/index.js";
import { autoMap, mappingIsValid, prepareRows, countDuplicates, removeDuplicates, buildCollections, bucketOf, messageFor, mailtoFor, toneFor } from "../src/index.js";

const day = (iso) => isoToDay(iso);
const load = (file) => toRecords(parseBuffer(readFileSync(new URL(`../data/${file}`, import.meta.url)), file).tables[0]);
const records = (headers, rows) => rows.map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i]])));

// ---------- buckets ----------
test("bucket edges: due today is current, 1 day late starts the first bucket, 30/31, 60/61, 90/91", () => {
  const cases = [[-5, "current"], [0, "current"], [1, "d1_30"], [30, "d1_30"], [31, "d31_60"], [60, "d31_60"], [61, "d61_90"], [90, "d61_90"], [91, "d90p"], [400, "d90p"]];
  for (const [d, k] of cases) assert.equal(bucketOf(d), k, `${d} days late`);
});

// ---------- small hand-made file ----------
const H = ["Cliente", "Factura", "Vencimiento", "Importe", "Pagado"];
const asOf = day("2026-11-16");
const r2 = (n) => Math.round(n * 100) / 100; // money compared at cent precision
const small = [
  ["Ana SA", "A1", "2026-11-20", 1000, 0],      // current (due in 4 days)
  ["Ana SA", "A2", "2026-11-06", 2000, 500],    // 10 days late, balance 1500
  ["ana  sa", "A3", "2026-08-01", 300.1, 0],    // 107 days late, same customer spelled differently
  ["Beto", "B1", "2026-10-01", 800, 800],       // fully paid: ignored
  ["Beto", "B2", "2026-09-10", 1200.55, 0],     // 67 days late
  ["Cleo", "C1", "2026-11-16", 90, 0],          // due today: current
  ["Cleo", "C2", "2026-11-01", 100, 150],       // overpaid: credit, never offsets debts
];

test("prepare + aging on a small file: balances, buckets, customers merged by name", () => {
  const { rows, dropped } = prepareRows(records(H, small), autoMap(H).mapping);
  assert.equal(dropped, 0);
  const c = buildCollections(rows, { asOf });
  assert.equal(r2(c.totals.total), 4090.65);
  assert.equal(r2(c.totals.overdue), 3000.65);
  assert.equal(r2(c.totals.over60), 1500.65);
  assert.equal(c.totals.settled, 1);
  assert.deepEqual(c.totals.credits, { count: 1, amount: -50 });
  const by = Object.fromEntries(c.buckets.map((b) => [b.key, b]));
  assert.equal(by.current.amount, 1090); assert.equal(by.current.count, 2);
  assert.equal(by.d1_30.amount, 1500); assert.equal(by.d31_60.amount, 0);
  assert.equal(by.d61_90.amount, 1200.55); assert.equal(by.d90p.amount, 300.1);
  assert.equal(c.customers.length, 3);
  assert.equal(r2(c.customers.reduce((s, x) => s + x.total, 0)), 4090.65);
  const ana = c.customers.find((x) => x.name === "Ana SA");
  assert.equal(ana.count, 3); assert.equal(ana.maxDaysLate, 107); assert.equal(ana.bucket, "d90p");
  assert.equal(ana.invoices[0].invoice, "A3", "oldest invoice first");
  assert.equal(c.customers[0].name, "Ana SA", "sorted by overdue amount");
  assert.equal(c.customers.find((x) => x.name === "Cleo").overdue, 0);
});

test("cents never drift: ten invoices of 0.10 add up to exactly 1", () => {
  const rows = Array.from({ length: 10 }, (_, i) => ["X", `F${i}`, "2026-10-01", 0.1, 0]);
  const c = buildCollections(prepareRows(records(H, rows), autoMap(H).mapping).rows, { asOf });
  assert.equal(c.totals.total, 1);
});

test("a file with only a Saldo column works; Importe minus Pagado is used otherwise", () => {
  const h2 = ["Cliente", "Vence", "Saldo"];
  assert.ok(mappingIsValid(autoMap(h2).mapping));
  const { rows } = prepareRows(records(h2, [["Z", "01/10/2026", "$1,234.50"], ["Z", "bad date", 5], ["", "01/10/2026", 5]]), autoMap(h2).mapping);
  assert.equal(rows.length, 1); assert.equal(rows[0].balanceC, 123450);
});

test("rows without customer, due date or amount are dropped and counted", () => {
  const { rows, dropped } = prepareRows(records(H, [["", "A", "2026-10-01", 10, 0], ["Q", "B", "no", 10, 0], ["Q", "C", "2026-10-01", "n/a", 0], ["Q", "D", "2026-10-01", 10, 0]]), autoMap(H).mapping);
  assert.equal(rows.length, 1); assert.equal(dropped, 3);
});

test("column recognition: odd Spanish headers, and required fields reported", () => {
  const m = autoMap(["Razón social", "Folio", "Fecha de vencimiento", "Monto", "Abonos", "Correo electrónico"]);
  assert.deepEqual(m.mapping, { customer: "Razón social", invoice: "Folio", due: "Fecha de vencimiento", amount: "Monto", paid: "Abonos", email: "Correo electrónico" });
  assert.deepEqual(autoMap(["a", "b"]).missingRequired, ["Cliente", "Vencimiento", "Importe o Saldo"]);
  assert.ok(!mappingIsValid({ customer: "x", due: "x", amount: "y" }), "a header used twice is invalid");
});

test("duplicates: exact repeats are counted and removable", () => {
  const { rows } = prepareRows(records(H, [...small, ...small]), autoMap(H).mapping);
  assert.equal(countDuplicates(rows), small.length);
  assert.equal(removeDuplicates(rows).length, small.length);
});

// ---------- the sample receivables (golden numbers computed independently in Python from the raw common CSV) ----------
test("sample receivables as of 2026-11-16 match the independent calculation", () => {
  const recs = load("cuentas-por-cobrar-ejemplo.csv");
  const { rows, dropped } = prepareRows(recs, autoMap(Object.keys(recs[0])).mapping);
  assert.equal(dropped, 0); assert.equal(rows.length, 2894);
  const c = buildCollections(rows, { asOf: day("2026-11-16") });
  const by = Object.fromEntries(c.buckets.map((b) => [b.key, [b.count, Math.round(b.amount * 100)]]));
  assert.deepEqual(by, { current: [149, 45855966], d1_30: [77, 22081264], d31_60: [23, 5338890], d61_90: [19, 3754189], d90p: [177, 38487729] });
  assert.equal(c.totals.total, 1155180.38);
  assert.equal(c.totals.customerCount, 81); // 150 sample customer ids share 108 names; a real export only has names
  assert.equal(c.totals.customersOverdue, 80);
  assert.equal(r2(c.customers[0].overdue), 27327.18); // the largest overdue balance
  const sum = c.customers.reduce((s, x) => s + Math.round(x.total * 100), 0);
  assert.equal(sum, 115518038, "customers add up to the grand total");
});

// ---------- messages ----------
test("tone follows the oldest overdue invoice and the draft names every overdue invoice with its amount", () => {
  const { rows } = prepareRows(records(H, small), autoMap(H).mapping);
  const c = buildCollections(rows, { asOf });
  const ana = c.customers.find((x) => x.name === "Ana SA");
  assert.equal(toneFor(ana), "ultimo");
  const m = messageFor(ana, { signature: "Distribuidora Demo" });
  assert.equal(m.tone, "ultimo");
  assert.match(m.body, /Factura A3: venció el 1 ago 2026 \(107 días de atraso\), saldo \$300\.10/);
  assert.match(m.body, /Factura A2: venció el 6 nov 2026 \(10 días de atraso\), saldo \$1,500\.00/);
  assert.ok(!/A1/.test(m.body), "current invoices are not listed in an overdue message");
  assert.match(m.body, /Total vencido: \$1,800\.10/);
  assert.match(m.body, /Saludos,\nDistribuidora Demo$/);
});

test("each bucket gets its own tone and a customer with nothing due soon gets no message", () => {
  const mk = (days, extra = {}) => {
    const due = dayToISO(asOf - days);
    const { rows } = prepareRows(records(H, [["K", "F1", due, 100, 0]]), autoMap(H).mapping);
    return buildCollections(rows, { asOf, ...extra }).customers[0];
  };
  assert.equal(messageFor(mk(5)).tone, "amable");
  assert.equal(messageFor(mk(45)).tone, "cordial");
  assert.equal(messageFor(mk(75)).tone, "firme");
  assert.equal(messageFor(mk(120)).tone, "ultimo");
  assert.equal(messageFor(mk(-3)).tone, "preventivo");
  assert.equal(messageFor(mk(-30)), null, "due in 30 days: nothing to say yet");
  assert.match(messageFor(mk(5)).body, /Saludos\.$/, "no signature typed");
});

test("mailto link stays short for customers with many invoices and keeps the first ones", () => {
  const many = Array.from({ length: 60 }, (_, i) => ["Muchas SA", `F${100 + i}`, "2026-09-01", 100 + i, 0]);
  const c = buildCollections(prepareRows(records(H, many), autoMap(H).mapping).rows, { asOf });
  const url = mailtoFor(c.customers[0], { signature: "Demo" });
  assert.ok(url.length <= 1800, `length ${url.length}`);
  assert.ok(url.startsWith("mailto:?subject="));
  assert.match(decodeURIComponent(url), /Y \d+ facturas más/);
  assert.equal(messageFor(c.customers[0]).body.split("\n").filter((l) => l.startsWith("- Factura")).length, 60, "the copied text keeps all 60");
});
