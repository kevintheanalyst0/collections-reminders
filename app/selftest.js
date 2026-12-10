// In-browser self-test: real file loading, column matching, aging numbers, filters, message drafts, Excel, privacy.
// Run with `npm run browser-test`.
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = document.getElementById("result");
const publish = (extra = {}) => { const body = JSON.stringify({ results, ...extra }); out.textContent = body; fetch("/__result", { method: "POST", body }).catch(() => {}); };
async function test(name, fn) {
  publish({ partial: true, running: name });
  try { const detail = await fn(); results.push({ name, ok: true, detail: detail ?? "" }); }
  catch (e) { results.push({ name, ok: false, detail: String((e && e.message) || e) }); }
  publish({ partial: true });
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const waitFor = async (fn, what, ms = 8000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(50); } throw new Error(`timeout: ${what}`); };

const frame = document.getElementById("app");
const win = frame.contentWindow;
await waitFor(() => frame.contentDocument.readyState === "complete" && win.__app, "app loaded", 15000);
const doc = frame.contentDocument;
const violations = [], errors = [];
win.addEventListener("securitypolicyviolation", (e) => violations.push(`${e.violatedDirective} ${e.blockedURI}`));
win.addEventListener("error", (e) => errors.push(e.message));

const q = (sel) => doc.querySelector(sel);
const qa = (sel) => [...doc.querySelectorAll(sel)];
const kpi = (label) => qa(".kit-kpi").find((k) => k.textContent.startsWith(label))?.querySelector(".kit-kpi-value")?.textContent;
const money = (v) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(v);
const onReport = () => q(".cb-top h1");
const csvFile = (name, text) => new File([text], name, { type: "text/csv" });
const click = (el) => el.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
const setValue = (el, v, ev = "change") => { el.value = v; el.dispatchEvent(new win.Event(ev, { bubbles: true })); };

// independent expectation straight from the CSV text, as of 2026-11-16 (plain arithmetic: parse, subtract, bucket)
const csvText = await (await fetch("../data/cuentas-por-cobrar-ejemplo.csv")).text();
const lines = csvText.replace(/^﻿/, "").trim().split("\n").slice(1).map((l) => l.split(","));
const toDay = (s) => { const [d, m, y] = s.split("/").map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
const asOfDay = Math.round(Date.UTC(2026, 10, 16) / 86400000);
let total = 0, overdue = 0;
for (const r of lines) { const bal = Math.round(Number(r[5]) * 100) - Math.round(Number(r[6]) * 100); if (bal <= 0) continue; total += bal; if (asOfDay - toDay(r[4]) > 0) overdue += bal; }

await test("first screen offers the sample and the privacy promise", async () => {
  assert(q(".kit-drop"), "dropzone present");
  assert(/no se sube a ningún servidor/.test(doc.body.textContent), "privacy line present");
  return "dropzone + privacy line";
});

await test("sample data shows the right totals, chart and bucket table", async () => {
  qa(".kit-drop .kit-btn").find((b) => b.textContent.includes("ejemplo")).click();
  await waitFor(onReport, "report shown");
  await waitFor(() => doc.querySelectorAll("canvas").length >= 1, "chart");
  assert(kpi("Por cobrar") === money(total / 100), `Por cobrar ${kpi("Por cobrar")} vs ${money(total / 100)}`);
  assert(kpi("Vencido") === money(overdue / 100), `Vencido ${kpi("Vencido")} vs ${money(overdue / 100)}`);
  assert(qa(".cb-bucket-table tbody tr").length === 5, "five buckets");
  return `${kpi("Por cobrar")} por cobrar, ${kpi("Vencido")} vencido`;
});

await test("clicking a bucket filters the customer list and clicking again clears it", async () => {
  const before = q(".cb-count").textContent;
  click(q('.cb-bucket-table tr[data-bucket="d61_90"]'));
  await waitFor(() => q(".cb-count").textContent !== before, "list filtered");
  const filtered = q(".cb-count").textContent;
  assert(qa(".cb-table th").some((t) => /En este tramo/.test(t.textContent)), "column switches to the bucket amount");
  click(q('.cb-bucket-table tr[data-bucket="d61_90"]'));
  await waitFor(() => q(".cb-count").textContent === before, "filter cleared");
  return `${before} -> ${filtered} -> ${before}`;
});

await test("search finds a customer and opening it shows invoices and a draft message", async () => {
  const search = q('input[type="search"]');
  setValue(search, "ramírez", "input");
  await waitFor(() => qa("tr.row").length > 0 && qa("tr.row").every((r) => /ramírez/i.test(r.textContent)), "search results");
  click(q("tr.row"));
  const area = await waitFor(() => q("textarea.cb-text"), "message area");
  assert(/Factura F\d+/.test(area.value), "message lists invoices");
  assert(/Total (vencido|por vencer): \$/.test(area.value), "message has a total");
  assert(q(".cb-inv tbody tr"), "invoice table shown");
  assert(/@.*\.example\.com/.test(q(".cb-msg-head").textContent), "customer email shown");
  return area.value.split("\n")[0] + " … " + q(".cb-msg-head .cb-pill").textContent;
});

await test("signature goes into the message; Abrir en correo carries the draft; edits reach the link", async () => {
  setValue(q("#cb-sig"), "Distribuidora Demo");
  const area = await waitFor(() => { const a = q("textarea.cb-text"); return a && /Distribuidora Demo/.test(a.value) ? a : null; }, "signature in message");
  const mail = q(".cb-msg-actions a.kit-btn");
  assert(mail.getAttribute("href").startsWith("mailto:cuentas%40"), `mailto: ${mail.getAttribute("href").slice(0, 40)}`);
  area.value = area.value + "\nPD: gracias."; area.dispatchEvent(new win.Event("input", { bubbles: true }));
  assert(decodeURIComponent(mail.getAttribute("href")).includes("PD: gracias."), "edited text is in the link");
  const copy = [...doc.querySelectorAll(".cb-msg-actions .kit-btn")].find((b) => b.textContent === "Copiar mensaje");
  click(copy);
  await waitFor(() => copy.textContent === "¡Copiado!", "copy feedback");
  return "signature, mailto and copy feedback work";
});

await test("changing the 'Cuentas al' date recalculates the aging", async () => {
  const before = kpi("Vencido");
  setValue(q("#cb-asof"), "2026-12-31");
  await waitFor(() => kpi("Vencido") !== before, "vencido changed");
  const later = kpi("Vencido");
  assert(parseFloat(later.replace(/[^\d]/g, "")) > parseFloat(before.replace(/[^\d]/g, "")), "later date means more overdue");
  return `${before} -> ${later}`;
});

await test("Excel download has the three sheets", async () => {
  const bytes = await win.__app.buildBytes();
  const wb = window.XLSX.read(bytes, { type: "array" });
  assert(wb.SheetNames.join() === "Resumen,Clientes,Facturas", `sheets: ${wb.SheetNames.join()}`);
  return `${wb.SheetNames.length} sheets, ${bytes.length} bytes`;
});

await test("a small export with other column names works", async () => {
  const text = "Razón social,Folio,Fecha de vencimiento,Saldo\nUno SA,A1,01/10/2026,\"$1,200.50\"\nUno SA,A2,10/11/2026,300\nDos SA,B1,01/06/2026,500\n";
  await win.__app.loadFile(csvFile("raro.csv", text));
  await waitFor(onReport, "report from odd headers");
  setValue(q("#cb-asof"), "2026-11-16");
  await waitFor(() => kpi("Por cobrar") === money(2000.5), `Por cobrar ${kpi("Por cobrar")}`);
  assert(kpi("Clientes con saldo vencido") === "2", "two customers overdue");
  return `${kpi("Por cobrar")} from "Razón social, Folio, Fecha de vencimiento, Saldo"`;
});

await test("unknown columns open the column screen and the user can finish", async () => {
  await win.__app.loadFile(csvFile("sin-nombres.csv", "colA,colB,colC\nAna,01/10/2026,100\nBeto,01/10/2026,250\n"));
  await waitFor(() => q("#map-customer"), "column screen");
  const go = () => qa(".kit-btn").find((b) => b.textContent === "Continuar");
  assert(go().disabled, "Continuar starts disabled");
  setValue(q("#map-customer"), "colA"); setValue(q("#map-due"), "colB"); setValue(q("#map-amount"), "colC");
  assert(!go().disabled, "Continuar enabled once the three are chosen");
  go().click();
  await waitFor(onReport, "report after mapping");
  setValue(q("#cb-asof"), "2026-11-16");
  await waitFor(() => kpi("Por cobrar") === money(350), `Por cobrar ${kpi("Por cobrar")}`);
  return "mapped colA/colB/colC by hand -> $350";
});

await test("the same file loaded twice is flagged and can be cleaned", async () => {
  await win.__app.loadFile(csvFile("cuentas.csv", csvText));
  await waitFor(onReport, "report");
  setValue(q("#cb-asof"), "2026-11-16");
  await waitFor(() => kpi("Por cobrar") === money(total / 100), "same total");
  await win.__app.addFiles([csvFile("cuentas-otra-vez.csv", csvText)]);
  await waitFor(() => /filas repetidas/.test(doc.body.textContent), "duplicates note");
  assert(kpi("Por cobrar") !== money(total / 100), "totals doubled");
  qa(".cb-notes .kit-btn").find((b) => b.textContent === "Quitar repetidas").click();
  await waitFor(() => kpi("Por cobrar") === money(total / 100), "totals restored");
  return "doubled, then restored";
});

await test("an unsupported file shows a clear message", async () => {
  await win.__app.loadFile(new File([new Uint8Array([1, 2, 3])], "foto.png"));
  await waitFor(() => /no es compatible/.test(doc.body.textContent), "error banner");
  assert(q(".kit-banner.error"), "error banner styled");
  return q(".kit-banner.error").textContent;
});

await test("nothing leaves the browser", async () => {
  const external = win.performance.getEntriesByType("resource").map((e) => new URL(e.name).origin).filter((o) => o !== win.location.origin);
  assert(external.length === 0, `third-party requests made by the app: ${external.join(", ")}`);
  let fetchBlocked = false, imgBlocked = false;
  try { await win.fetch("https://example.com/leak?data=1"); } catch { fetchBlocked = true; }
  await new Promise((resolve) => { const i = new win.Image(); i.onerror = () => { imgBlocked = true; resolve(); }; i.onload = resolve; i.src = "https://example.com/beacon.png"; setTimeout(resolve, 2000); });
  assert(fetchBlocked && imgBlocked, "probes to a third-party site were not blocked");
  assert(violations.length >= 2, `CSP reports: ${violations.length}`);
  return `blocked: ${violations.slice(0, 2).join(" | ")}`;
});

await test("no script errors happened during the whole run", async () => {
  assert(errors.length === 0, errors.join(" | "));
  return "clean";
});

publish({ partial: false });
document.title = "DONE";
