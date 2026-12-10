// Cobranza: drop the receivables file, see who owes what and since when, get reminder drafts. All in the browser.
import { clear, Loading, parseFile, loadScript, download } from "../kit/src/ui/index.js";
import { parseBuffer, toRecords, IntakeError, isoToDay, dayToISO } from "../kit/src/core/index.js";
import { FIELDS, autoMap, mappingIsValid, prepareRows, countDuplicates, removeDuplicates, buildCollections, workbookBytes } from "../src/index.js";
import { renderIntake, renderReport, renderMapping, renderEmpty } from "./view.js";

const BRAND = "Cuadra"; // commercial brand (site and demos only), one line to change
const VENDOR = "kit/vendor/";
const SAMPLE_ASOF = "2026-11-16"; // the sample file is a snapshot; real files default to today
const app = document.getElementById("app");

const todayISO = () => { const d = new Date(); return dayToISO(Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000)); };
const store = {
  get: (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: keep going */ } },
};
const freshUi = () => ({ bucket: null, search: "", sort: { key: "overdue", desc: true }, expanded: null, shown: 30, signature: store.get("cb-signature") });
const state = { headers: [], records: [], fileNames: [], mapping: null, dedupe: false, asOf: todayISO(), flash: null, view: null, last: null, ui: freshUi() };

// ---------- loading files ----------
const bestTable = (tables) => [...tables].sort((a, b) => autoMap(a.headers).missingRequired.length - autoMap(b.headers).missingRequired.length || b.rows.length - a.rows.length)[0];

function resetState() {
  state.view?.dispose?.();
  Object.assign(state, { headers: [], records: [], fileNames: [], mapping: null, dedupe: false, asOf: todayISO(), flash: null, view: null, last: null, ui: freshUi() });
}

function showIntake(message) {
  state.view?.dispose?.();
  state.view = null;
  renderIntake(app, { brand: BRAND, message, onFile: (f) => loadFiles([f]), onSample: loadSample });
}

async function loadFiles(files, { append = false } = {}) {
  clear(app);
  app.append(Loading("Leyendo tu archivo…"));
  try {
    const parsed = [];
    for (const f of files) parsed.push({ name: f.name, table: bestTable((await parseFile(f, { vendorBase: VENDOR })).tables) });
    ingest(parsed, { append });
  } catch (err) {
    const text = err instanceof IntakeError ? err.message : "No pudimos leer el archivo. Inténtalo con otro.";
    if (append && state.records.length) { state.flash = { kind: "error", text }; showAfterLoad(); } else showIntake({ kind: "error", text });
  }
}

function ingest(parsed, { append, asOf }) {
  if (!append) resetState();
  if (asOf) state.asOf = asOf;
  for (const { name, table } of parsed) {
    if (state.headers.length && table.headers.join("|") !== state.headers.join("|")) {
      state.flash = { kind: "error", text: `El archivo ${name} tiene columnas distintas a las del primero y no se agregó.` };
      continue;
    }
    if (!state.headers.length) state.headers = table.headers;
    state.records.push(...toRecords(table));
    state.fileNames.push(name);
  }
  if (!append || !state.mapping) state.mapping = autoMap(state.headers).mapping;
  showAfterLoad();
}

async function loadSample() {
  clear(app);
  app.append(Loading("Cargando datos de ejemplo…"));
  try {
    const bytes = new Uint8Array(await (await fetch("data/cuentas-por-cobrar-ejemplo.csv")).arrayBuffer());
    ingest([{ name: "datos de ejemplo", table: parseBuffer(bytes, "cuentas-por-cobrar-ejemplo.csv").tables[0] }], { append: false, asOf: SAMPLE_ASOF });
  } catch {
    showIntake({ kind: "error", text: "No se pudieron cargar los datos de ejemplo." });
  }
}

// ---------- screens ----------
function showAfterLoad() {
  if (!mappingIsValid(state.mapping) || new URLSearchParams(location.search).has("mapping")) { showMapping(); return; } // ?mapping: review the column screen
  showReport();
}

function showMapping(message) {
  state.view?.dispose?.();
  state.view = null;
  renderMapping(app, {
    brand: BRAND, headers: state.headers, mapping: state.mapping || {}, fields: FIELDS, message,
    previewRows: state.records.slice(0, 4).map((r) => state.headers.map((hd) => r[hd])),
    onConfirm: (mapping) => { state.mapping = mapping; showReport(); },
    onCancel: () => { resetState(); showIntake(); },
  });
}

function showReport() {
  state.view?.dispose?.();
  const { rows, dropped } = prepareRows(state.records, state.mapping);
  if (rows.length === 0) {
    showMapping({ kind: "error", text: "No encontramos filas con cliente, fecha de vencimiento e importe válidos. Revisa que elegiste bien las columnas." });
    return;
  }
  const dupes = countDuplicates(rows);
  const use = state.dedupe ? removeDuplicates(rows) : rows;
  const collections = buildCollections(use, { asOf: isoToDay(state.asOf) });
  const T = collections.totals;

  const notes = [];
  if (state.flash) { notes.push(state.flash); state.flash = null; }
  if (dropped > 0) notes.push({ kind: "info", text: `${dropped.toLocaleString("es-MX")} filas se omitieron porque les faltaba el cliente, la fecha de vencimiento o el importe.` });
  if (dupes > 0 && !state.dedupe) notes.push({ kind: "info", text: `Hay ${dupes.toLocaleString("es-MX")} filas repetidas. Si cargaste dos veces el mismo archivo, los saldos saldrían duplicados.`, action: { label: "Quitar repetidas", run: () => { state.dedupe = true; showReport(); } } });
  if (state.dedupe && dupes > 0) notes.push({ kind: "ok", text: `Se quitaron ${dupes.toLocaleString("es-MX")} filas repetidas.`, action: { label: "Volver a incluirlas", run: () => { state.dedupe = false; showReport(); } } });
  if (T.credits.count > 0) notes.push({ kind: "info", text: `${T.credits.count.toLocaleString("es-MX")} ${T.credits.count === 1 ? "factura tiene" : "facturas tienen"} saldo a favor del cliente (pagaron de más). No se restan de lo que otros te deben.` });
  if (!state.mapping.email) notes.push({ kind: "info", text: "Tu archivo no trae el correo de los clientes. Los mensajes se pueden copiar; el botón de correo los abre sin destinatario.", action: { label: "Revisar columnas", run: () => showMapping() } });

  if (collections.invoices.length === 0) { renderEmpty(app, { brand: BRAND, collections, onReset: () => { resetState(); showIntake(); } }); return; }

  // ?open expands the first customer (used by the screenshot tool)
  if (state.ui.expanded === null && new URLSearchParams(location.search).has("open") && !state.openedOnce) { state.ui.expanded = collections.customers[0].id; state.openedOnce = true; setTimeout(() => document.getElementById("cb-customers")?.scrollIntoView(), 700); }

  const ctx = {
    collections, notes, brand: BRAND, rowCount: use.length, fileNames: state.fileNames, ui: state.ui,
    onAsOf: (iso) => { state.asOf = iso; showReport(); },
    onSignature: (v) => { state.ui.signature = v.trim(); store.set("cb-signature", state.ui.signature); },
    onBucket: (key) => { state.ui.bucket = state.ui.bucket === key ? null : key; state.ui.shown = 30; state.ui.expanded = null; state.view.refresh(); },
    onReset: () => { resetState(); showIntake(); },
    onAddFiles: (files) => loadFiles(files, { append: true }),
    onExcel: () => exportExcel(),
  };
  state.last = ctx;
  state.view = renderReport(app, ctx);
}

async function exportExcel() {
  await loadScript(`${VENDOR}sheetjs/xlsx.full.min.js`);
  const { collections } = state.last;
  const bytes = workbookBytes({ XLSX: window.XLSX, collections, title: `Cobranza · ${BRAND}` });
  download(`cobranza-${dayToISO(collections.asOf)}.xlsx`, bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  return bytes;
}

// hooks for the browser self-test
window.__app = { state, loadFile: (f) => loadFiles([f]), addFiles: (fs) => loadFiles(fs, { append: true }), buildBytes: async () => { await loadScript(`${VENDOR}sheetjs/xlsx.full.min.js`); return workbookBytes({ XLSX: window.XLSX, collections: state.last.collections }); } };

showIntake();
if (new URLSearchParams(location.search).has("sample")) loadSample();
