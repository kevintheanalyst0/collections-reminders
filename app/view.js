// Screens for the collections app. Built from the kit's components; the numbers come from ../src.
import { h, clear, Button, Card, Banner, Dropzone } from "../kit/src/ui/index.js";
import { fmt, dayToISO } from "../kit/src/core/index.js";
import { BUCKETS, messageFor, mailtoFor, TONES } from "../src/index.js";

const money = (v) => fmt.money(v);
const money2 = (v) => fmt.money(v, true);
const plural = (n, one, many) => (n === 1 ? one : many);
export const BUCKET_COLORS = { current: "#1f9d55", d1_30: "#e0a100", d31_60: "#e07b1a", d61_90: "#d9442e", d90p: "#a31d12" };
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const PAGE = 30;

function pill(bucketKey) {
  const b = BUCKETS.find((x) => x.key === bucketKey);
  const c = BUCKET_COLORS[bucketKey];
  return h("span", { class: "cb-pill", style: `background:${c}1f;color:${c}` }, b.short);
}

function agingChart(host, collections, ui, onBucket) {
  const chart = window.echarts.init(host, null, { renderer: "canvas" });
  const paint = () => chart.setOption({
    animationDuration: 260,
    textStyle: { fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif' },
    grid: { left: 8, right: 12, top: 28, bottom: 6, containLabel: true },
    tooltip: { trigger: "axis", confine: true, backgroundColor: "rgba(255,255,255,0.97)", borderColor: "#e5e5ea", padding: [8, 12], textStyle: { color: "#1d1d1f", fontSize: 13 }, axisPointer: { type: "shadow", shadowStyle: { color: "rgba(0,0,0,0.04)" } },
      formatter: (p) => { const b = collections.buckets[p[0].dataIndex]; return `<b>${b.label}</b><br>${money(b.amount)} · ${b.count} ${plural(b.count, "factura", "facturas")}`; } },
    xAxis: { type: "category", data: BUCKETS.map((b) => b.short), axisTick: { show: false }, axisLine: { lineStyle: { color: "#d2d2d7" } }, axisLabel: { color: "#6e6e73", fontSize: 12 } },
    yAxis: { type: "value", axisLabel: { color: "#8e8e93", fontSize: 11, formatter: (v) => fmt.moneyCompact(v) }, splitLine: { lineStyle: { color: "#eeeef0" } } },
    series: [{ type: "bar", barMaxWidth: 44, cursor: "pointer", data: collections.buckets.map((b) => ({ value: b.amount, itemStyle: { color: BUCKET_COLORS[b.key], borderRadius: [6, 6, 0, 0], opacity: !ui.bucket || ui.bucket === b.key ? 1 : 0.3 } })),
      label: { show: true, position: "top", color: "#6e6e73", fontSize: 11, formatter: (p) => fmt.moneyCompact(p.value) } }],
  });
  paint();
  chart.on("click", (p) => onBucket(BUCKETS[p.dataIndex].key));
  const ro = new ResizeObserver(() => chart.resize());
  ro.observe(host);
  return { repaint: paint, dispose() { ro.disconnect(); chart.dispose(); } };
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
  return Promise.resolve(legacyCopy(text));
}
function legacyCopy(text) {
  const ta = h("textarea", { style: "position:fixed;opacity:0" }); ta.value = text; document.body.append(ta); ta.select();
  try { document.execCommand("copy"); } finally { ta.remove(); }
}

function detailRow(customer, ctx, colSpan) {
  const signature = ctx.ui.signature;
  const msg = messageFor(customer, { signature });
  const invoices = h("div", { class: "cb-inv" }, h("table", {},
    h("thead", {}, h("tr", {}, h("th", {}, "Factura"), h("th", {}, "Vence"), h("th", { class: "num" }, "Atraso"), h("th", { class: "num" }, "Saldo"))),
    h("tbody", {}, customer.invoices.map((i) => h("tr", {},
      h("td", {}, i.invoice || "—"), h("td", {}, fmt.date(i.due)),
      h("td", { class: "num" }, i.daysLate > 0 ? `${i.daysLate} d` : "—"), h("td", { class: "num" }, money2(i.balanceC / 100)))))));

  let message;
  if (!msg) {
    message = h("div", {}, h("p", { class: "kit-hint" }, "Este cliente no tiene saldo vencido ni facturas por vencer en los próximos 7 días, así que no necesita recordatorio."));
  } else {
    const area = h("textarea", { class: "cb-text", "aria-label": `Mensaje para ${customer.name}`, spellcheck: "true" });
    area.value = msg.body;
    const mail = h("a", { class: "kit-btn", href: "#", rel: "noopener" }, "Abrir en correo");
    const fresh = () => mailtoFor(customer, { signature });
    const setMail = () => {
      const edited = area.value !== msg.body;
      const to = encodeURIComponent(customer.email || "");
      const url = edited ? `mailto:${to}?subject=${encodeURIComponent(msg.subject)}&body=${encodeURIComponent(area.value)}` : fresh();
      mail.setAttribute("href", url && url.length <= 1900 ? url : fresh());
    };
    area.addEventListener("input", setMail);
    setMail();
    const copyBtn = Button({ label: "Copiar mensaje", kind: "primary", onClick: async () => {
      await copyText(area.value);
      copyBtn.textContent = "¡Copiado!";
      setTimeout(() => { copyBtn.textContent = "Copiar mensaje"; }, 1600);
    } });
    message = h("div", {},
      h("div", { class: "cb-msg-head" }, h("span", { class: "cb-pill", style: `background:${BUCKET_COLORS[customer.bucket]}1f;color:${BUCKET_COLORS[customer.bucket]}` }, msg.toneLabel),
        h("span", {}, customer.email ? `Para: ${customer.email}` : "Tu archivo no trae correo de este cliente: copia el mensaje y mándalo por donde prefieras.")),
      area,
      h("div", { class: "cb-msg-actions" }, copyBtn, mail),
      h("p", { class: "kit-hint" }, "Es un borrador: léelo, ajústalo si quieres y envíalo tú. La app no manda nada por su cuenta."));
  }
  return h("tr", { class: "cb-detail" }, h("td", { colspan: String(colSpan) }, h("div", { class: "cb-detail-body" }, h("div", {}, invoices), message)));
}

/** Header + report screen. `ctx` carries callbacks, data and the persistent view state (ctx.ui). */
export function renderReport(root, ctx) {
  const { collections, notes, brand, ui } = ctx;
  clear(root);
  const T = collections.totals;
  const dispose = [];

  const header = h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" },
    h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, "Cobranza"), h("span", { class: "kit-spacer" }),
    Button({ label: "Cambiar archivo", small: true, onClick: ctx.onReset })));

  const dateInput = h("input", { class: "cb-input", type: "date", id: "cb-asof", value: dayToISO(collections.asOf), onchange: (e) => e.target.value && ctx.onAsOf(e.target.value) });
  const sigInput = h("input", { class: "cb-input", type: "text", id: "cb-sig", placeholder: "Ej. Distribuidora Pérez", value: ui.signature, maxlength: "80", onchange: (e) => { ctx.onSignature(e.target.value); renderTable(); } });
  const addInput = h("input", { type: "file", multiple: true, accept: ".xlsx,.xls,.csv,.txt", class: "kit-sr", "aria-label": "Agregar archivos", onchange: (e) => { ctx.onAddFiles([...e.target.files]); e.target.value = ""; } });
  const top = h("div", { class: "cb-top" }, h("h1", {}, "Quién te debe"),
    h("label", { class: "cb-field", for: "cb-asof" }, "Cuentas al", dateInput),
    h("label", { class: "cb-field", for: "cb-sig" }, "Tu nombre o empresa (firma de los mensajes)", sigInput),
    h("div", { class: "cb-actions" },
      Button({ label: "Agregar archivos", small: true, onClick: () => addInput.click() }),
      Button({ label: "Descargar Excel", small: true, onClick: ctx.onExcel })));

  const notesBox = h("div", { class: "cb-notes" }, notes.map((n) => h("div", { class: `kit-banner ${n.kind}` }, h("span", {}, n.text), n.action ? Button({ label: n.action.label, small: true, onClick: n.action.run }) : null)));

  const tile = (label, value, sub, cls = "") => h("section", { class: "kit-card kit-kpi span-3" }, h("div", { class: "kit-kpi-label" }, label), h("div", { class: `kit-kpi-value ${cls}` }, value), h("div", { class: "cb-sub" }, sub));
  const grid = h("div", { class: "kit-grid" },
    tile("Por cobrar", money(T.total), `${fmt.int(T.invoiceCount)} ${plural(T.invoiceCount, "factura abierta", "facturas abiertas")}`),
    tile("Vencido", money(T.overdue), `${fmt.percent(T.overdueShare)} de lo que te deben`, T.overdue > 0 ? "cb-bad" : ""),
    tile("Vencido a más de 60 días", money(T.over60), "Lo que más urge", T.over60 > 0 ? "cb-bad" : ""),
    tile("Clientes con saldo vencido", `${fmt.int(T.customersOverdue)}`, `de ${fmt.int(T.customerCount)} con saldo`));

  // aging: chart + table that also filters
  const chartHost = h("div", { class: "kit-chart" });
  let chart;
  const bucketRows = collections.buckets.map((b) => h("tr", { class: "pick", tabindex: "0", dataset: { bucket: b.key }, onclick: () => ctx.onBucket(b.key), onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ctx.onBucket(b.key); } } },
    h("td", {}, h("span", { class: "cb-dot", style: `background:${BUCKET_COLORS[b.key]}` }), b.label),
    h("td", { class: "num" }, fmt.int(b.count)), h("td", { class: "num" }, money(b.amount)), h("td", { class: "num" }, fmt.percent(b.share))));
  const bucketTable = h("table", { class: "cb-bucket-table" }, h("thead", {}, h("tr", {}, h("th", {}, "Tramo"), h("th", { class: "num" }, "Facturas"), h("th", { class: "num" }, "Saldo"), h("th", { class: "num" }, "Parte"))), h("tbody", {}, bucketRows));
  grid.append(
    Card({ title: "Antigüedad de lo que te deben", sub: "Toca una barra para filtrar la lista", className: "span-7", children: [chartHost] }),
    Card({ title: "Por tramo", sub: "días de atraso", className: "span-5", children: [h("div", { class: "cb-aging" }, bucketTable)] }));

  // customers table (re-rendered on filter / sort / expand without touching the rest)
  const tableCard = h("section", { class: "kit-card span-12", id: "cb-customers" });
  grid.append(tableCard);
  const COLS = [
    { key: "name", label: "Cliente", cmp: (a, b) => a.name.localeCompare(b.name, "es") },
    { key: "total", label: "Saldo", num: true, hide: true, cmp: (a, b) => a.total - b.total },
    { key: "overdue", label: "Vencido", num: true, cmp: (a, b) => (ui.bucket ? a.byBucket[ui.bucket] - b.byBucket[ui.bucket] : a.overdue - b.overdue) },
    { key: "maxDaysLate", label: "Atraso mayor", num: true, cmp: (a, b) => a.maxDaysLate - b.maxDaysLate },
    { key: "count", label: "Facturas", num: true, hide: true, cmp: (a, b) => a.count - b.count },
    { key: "bucket", label: "Estado", hide: true, cmp: (a, b) => BUCKETS.findIndex((x) => x.key === a.bucket) - BUCKETS.findIndex((x) => x.key === b.bucket) },
  ];

  function renderTable() {
    const q = norm(ui.search.trim());
    let list = collections.customers.filter((c) => (!q || norm(c.name).includes(q)) && (!ui.bucket || c.byBucket[ui.bucket] > 0));
    const col = COLS.find((c) => c.key === ui.sort.key) || COLS[2];
    list = list.slice().sort((a, b) => (col.cmp(a, b) || a.name.localeCompare(b.name, "es")) * (ui.sort.desc ? -1 : 1));
    const shown = list.slice(0, ui.shown);

    const chips = [{ key: null, label: "Todos" }, ...BUCKETS].map((b) => h("button", { type: "button", class: "kit-tab", "aria-selected": String(ui.bucket === b.key), onclick: () => ctx.onBucket(b.key) }, b.key ? b.label : b.label));
    const search = h("input", { class: "cb-input", type: "search", placeholder: "Buscar cliente…", "aria-label": "Buscar cliente", value: ui.search, oninput: (e) => { ui.search = e.target.value; ui.shown = PAGE; const pos = e.target.selectionStart; renderTable(); const el = tableCard.querySelector("input[type=search]"); el.focus(); el.setSelectionRange(pos, pos); } });
    const tools = h("div", { class: "cb-tools" }, search, h("span", { class: "cb-count" }, `${fmt.int(list.length)} ${plural(list.length, "cliente", "clientes")}`));
    const head = h("tr", {}, COLS.map((c) => {
      const label = c.key === "overdue" && ui.bucket ? "En este tramo" : c.label;
      const arrow = ui.sort.key === c.key ? (ui.sort.desc ? " ▼" : " ▲") : "";
      return h("th", { class: `${c.num ? "num" : ""} ${c.hide ? "cb-hide-sm" : ""}`.trim(), "aria-sort": ui.sort.key === c.key ? (ui.sort.desc ? "descending" : "ascending") : "none" },
        h("button", { type: "button", onclick: () => { ui.sort = { key: c.key, desc: ui.sort.key === c.key ? !ui.sort.desc : c.key !== "name" }; renderTable(); } }, label + arrow));
    }));
    const body = [];
    for (const c of shown) {
      const open = ui.expanded === c.id;
      const toggle = () => { ui.expanded = open ? null : c.id; renderTable(); };
      body.push(h("tr", { class: `row ${open ? "open" : ""}`.trim(), tabindex: "0", "aria-expanded": String(open), dataset: { customer: c.id }, onclick: toggle, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } } },
        h("td", { class: "name", title: c.name }, c.name),
        h("td", { class: "num cb-hide-sm" }, money(c.total)),
        h("td", { class: `num ${c.overdue > 0 ? "cb-bad" : ""}` }, money(ui.bucket ? c.byBucket[ui.bucket] : c.overdue)),
        h("td", { class: "num" }, c.maxDaysLate > 0 ? `${c.maxDaysLate} d` : "—"),
        h("td", { class: "num cb-hide-sm" }, fmt.int(c.count)),
        h("td", { class: "cb-hide-sm" }, pill(c.bucket))));
      if (open) body.push(detailRow(c, ctx, COLS.length));
    }
    const more = list.length > shown.length ? h("div", { class: "cb-more" }, Button({ label: `Mostrar ${Math.min(PAGE, list.length - shown.length)} más`, onClick: () => { ui.shown += PAGE; renderTable(); } })) : null;
    const empty = list.length === 0 ? h("p", { class: "kit-hint", style: "padding:14px 4px" }, "Ningún cliente coincide con ese filtro.") : null;
    tableCard.replaceChildren(
      h("div", { class: "kit-card-head" }, h("span", { class: "kit-card-title" }, "Clientes"), h("span", { class: "kit-card-sub" }, "toca un cliente para ver sus facturas y su mensaje")),
      h("div", { class: "kit-tabs", role: "group", "aria-label": "Filtrar por tramo" }, chips), tools,
      h("div", { class: "cb-scroll" }, h("table", { class: "cb-table" }, h("thead", {}, head), h("tbody", {}, body))), empty, more);
    bucketRows.forEach((r) => r.classList.toggle("on", r.dataset.bucket === ui.bucket));
    chart?.repaint();
  }

  const foot = h("div", { class: "cb-foot" }, `${fmt.int(ctx.rowCount)} ${plural(ctx.rowCount, "renglón leído", "renglones leídos")} de ${ctx.fileNames.join(", ")}. Los archivos se procesan en tu navegador y no se suben a ningún servidor.`);
  root.append(header, h("main", { class: "kit-main" }, top, notesBox, grid, foot, addInput));
  chart = agingChart(chartHost, collections, ui, ctx.onBucket);
  dispose.push(chart);
  renderTable();
  return { refresh: renderTable, dispose() { dispose.forEach((d) => d.dispose && d.dispose()); } };
}

export function renderEmpty(root, { brand, collections, onReset }) {
  clear(root);
  root.append(
    h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" }, h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, "Cobranza"), h("span", { class: "kit-spacer" }), Button({ label: "Cambiar archivo", small: true, onClick: onReset }))),
    h("main", { class: "kit-main cb-narrow" }, h("div", { class: "cb-hero" }, h("h1", {}, "Nada pendiente de cobro"), h("p", {}, `Con este archivo todas las facturas están saldadas (${fmt.int(collections.totals.settled)}). Si esperabas ver saldos, revisa que el archivo sea el de cuentas por cobrar y que las columnas de importe y pagado estén bien elegidas.`))));
}

export function renderIntake(root, { brand, message, onFile, onSample }) {
  clear(root);
  root.append(
    h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" }, h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, "Cobranza"))),
    h("main", { class: "kit-main cb-narrow" },
      h("div", { class: "cb-hero" }, h("h1", {}, "Quién te debe, desde cuándo y qué decirle"), h("p", {}, "Suelta tu archivo de cuentas por cobrar y ve cada factura ordenada por atraso, el saldo de cada cliente y el mensaje de cobro listo para revisar y enviar.")),
      message ? Banner({ kind: message.kind, text: message.text }) : null,
      Dropzone({ title: "Arrastra tu archivo de cuentas por cobrar", hint: "Excel (.xlsx) o CSV, con una fila por factura: cliente, vencimiento e importe", onFile, onSample })));
}

export function renderMapping(root, { brand, headers, mapping, fields, previewRows, onConfirm, onCancel, message }) {
  clear(root);
  const selects = new Map();
  const confirm = Button({ label: "Continuar", kind: "primary", onClick: () => onConfirm(Object.fromEntries([...selects].map(([k, el]) => [k, el.value || null]).filter(([, v]) => v))) });
  const hint = h("p", { class: "kit-hint", role: "status" });
  const validate = () => {
    const v = (k) => selects.get(k).value;
    const used = [...selects.values()].map((el) => el.value).filter(Boolean);
    const okRequired = v("customer") && v("due") && (v("amount") || v("balance"));
    const unique = new Set(used).size === used.length;
    confirm.disabled = !(okRequired && unique);
    hint.textContent = !okRequired ? "Elige el cliente, el vencimiento y, al menos, el importe o el saldo." : !unique ? "Cada columna solo puede usarse una vez." : "";
  };
  const REQUIRED = new Set(["customer", "due"]);
  const rows = fields.map((f) => {
    const select = h("select", { class: "cb-select", id: `map-${f.key}`, onchange: validate },
      h("option", { value: "" }, REQUIRED.has(f.key) ? "— elige una columna —" : "— no tengo esta columna —"),
      headers.map((hd) => h("option", { value: hd, selected: mapping[f.key] === hd }, hd)));
    selects.set(f.key, select);
    return h("div", { class: "cb-map-row" }, h("label", { for: `map-${f.key}` }, f.label, REQUIRED.has(f.key) ? h("span", { class: "req" }, "*") : null), select);
  });
  const preview = h("div", { class: "cb-preview kit-card" }, h("div", { class: "kit-card-title", style: "margin-bottom:8px" }, "Así se ve tu archivo"),
    h("div", { class: "cb-scroll-plain" }, h("table", {}, h("thead", {}, h("tr", {}, headers.map((x) => h("th", {}, x)))), h("tbody", {}, previewRows.map((r) => h("tr", {}, r.map((v) => h("td", {}, v === null || v === undefined ? "" : String(v)))))))));
  root.append(
    h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" }, h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, "Cobranza"))),
    h("main", { class: "kit-main cb-narrow" },
      h("div", { class: "cb-hero" }, h("h1", {}, "Revisemos tus columnas"), h("p", {}, "No reconocimos todas las columnas por su nombre. Dinos cuál es cuál. Indispensables: cliente, vencimiento y el importe (o el saldo). Si tu archivo trae el saldo, no necesitas el pagado.")),
      message ? Banner({ kind: message.kind, text: message.text }) : null,
      h("div", { class: "cb-map" }, rows), hint,
      h("div", { style: "display:flex;gap:10px;flex-wrap:wrap" }, confirm, Button({ label: "Elegir otro archivo", onClick: onCancel })), preview));
  validate();
}
