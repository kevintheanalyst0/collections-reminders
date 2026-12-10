# collections-reminders

A **sample** of what can be built for a business that chases unpaid invoices by hand, shown with invented data.

The user drops a receivables file (Excel or CSV) and sees who owes what and since when: every open invoice is placed
by days past due, each customer's balance is listed, and a reminder draft in Spanish is ready for each one, friendly
at first and firmer as the debt ages. Everything runs in the browser; files are never uploaded.

Brand shown in the header: **Cuadra** (one constant in `app/main.js`).

## Run it

```bash
npm test                # 11 logic tests (Node's built-in runner)
npm run serve           # http://127.0.0.1:4190/index.html  (add ?sample to load the sample data, &open to expand the first customer)
npm run browser-test    # 13 real-browser checks (numbers, filters, messages, Excel, odd files, duplicates, privacy)
npm run shots           # screenshots into demo/screenshots/
```

The kit lives in `kit/` (a copy made by `node ../web-kit/tools/sync-kit.mjs .`; do not edit it here). Browser tools launch the Windows Edge from WSL, see
the [web-kit README](https://github.com/kevintheanalyst0/web-kit).

## How it works

| Piece | Where |
|---|---|
| Recognize the file's columns by name (Cliente, Vencimiento, Importe, Pagado, Saldo, Factura, Fecha de factura, Correo, plus common aliases) | `src/columns.js` |
| Clean rows: parse Mexican dates and amounts, balance = Saldo or Importe minus Pagado, drop incomplete rows, find exact duplicates | `src/prepare.js` |
| Aging: buckets, balance per customer, totals. Integer cents internally so sums never drift | `src/aging.js` |
| Reminder drafts by tone and the `mailto:` link | `src/messages.js` |
| Excel download (Resumen, Clientes, Facturas) | `src/excel.js` |
| Screens: intake, column matching, summary, customers | `app/view.js`, `app/main.js` |
| Design system, file reading, charts | `kit/` (from [web-kit](https://github.com/kevintheanalyst0/web-kit)) |

Decisions worth knowing:

- Days late = "Cuentas al" date minus due date. Due today still counts as current. The date defaults to today; the sample
  file is a snapshot, so it opens at 2026-11-16.
- Customers are grouped by name (trimmed, accents and case ignored), because a real export usually has only names.
- Only Cliente and Vencimiento are required, plus Importe or Saldo. A credit balance (overpaid) is reported apart and
  never offsets what other customers owe.
- Tone follows the customer's oldest overdue invoice: amable (1-30), claro (31-60), firme (61-90), último aviso (90+).
  A customer with nothing overdue but an invoice due within 7 days gets a gentle heads-up; otherwise no message.
- The messages are drafts. The user edits the text, copies it or opens it in their mail app. Nothing is ever sent from
  the page; automatic sending is out of scope.
- A `mailto:` link is limited in length, so for customers with many invoices the link carries the first ones and says
  how many more; the copied text always keeps them all.

## Sample data

`data/cuentas-por-cobrar-ejemplo.csv` (2,894 invoices of the fictional distributor, 445 still open) is generated from
the single source of sample data in [common](https://github.com/kevintheanalyst0/common) by `npm run make-sample`. The sample emails use `example.com`.
In the sample, 150 customer ids share 108 names, so grouping by name gives 81 customers with an open balance; the logic
tests check the totals against an independent calculation made in Python from the raw sample.
