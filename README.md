# E&I Department Portal — Naveena Steel Rolling Mill

Full replacement website for the E&I Department Portal (previously a Google Site).
Static HTML/CSS/JS only, hosted on GitHub Pages. **Read-only**: the site reads the
department's public Google Sheets through the gviz JSONP endpoint and never writes
to any sheet. The live Google Site and all Sheets keep working untouched.

Live site: https://pclwaqas786-ctrl.github.io/electrical-department-portal/

## Pages (20, hash-routed single-page app)

| Route | Page | Data source |
|---|---|---|
| `#/home` | Home — mission, notice ticker, downtime chart, energy summary | Downtime + Daily Energy Readings sheets |
| `#/roster` | Roster (monthly duty roster grid) | Roster sheet |
| `#/log-sheet` | Log Sheet (Complaint Form) | Log Sheet (Plant / AC) |
| `#/mv-readings` | MV Readings (daily energy, 2026) | Daily Energy Readings |
| `#/pump-room` | Pump Room Readings | Pump Room sheet |
| `#/compressor` | Compressor Readings | Compressor sheet |
| `#/cellar` | Cellar Area Readings | Cellar Area sheet |
| `#/checklists` | Checklists — EOT Cranes, Motor Vibration, Utility | 3 checklist sheets |
| `#/greasing` | Greasing Activity | Greasing sheet |
| `#/preventive` | Preventive Logs | Preventive Logs sheet |
| `#/reports` | Reports — index of all report/activity links | (links to this site's own pages) |
| `#/downtime` | Downtime Report | Downtime sheet |
| `#/rca` | RCA Report | RCA sheet |
| `#/pr-status` | PR Status | PR Status sheet |
| `#/move-order` | Move Order Status | Move Order sheet |
| `#/spares` | Spare Management | Master Spare List RM-Elec |
| `#/history-cards` | History Cards (RM + 002) | 2 history-card sheets |
| `#/sops` | SOPs | 15 SOPs (images from the old Google Site carousel, hosted in `sops/` with lazy thumbnails + search + lightbox) |
| `#/iso-improvement` | ISO Improvement — gap register, action plan, KPI targets, live record-freshness panel | Live activity sheets + 07 Dec 2026 ISO assessment (rating 2/5) |

The Spare Management page reuses the Master Spare List dashboard code
(repo `pclwaqas786-ctrl/master-spare-list`, which stays live and untouched):
same search/filters, PR logic (qty ≥ 5 = Stock OK, else PR-sheet lookup),
50 rows/page. **Corrected 2 Dec 2026 (user's call): the item list is the 26
equipment tabs of the Master Spare List — NOT the Chart of Inventory.**
The Chart is the store's mixed inventory (it also lists non-electrical stock
such as welding electrodes, aluminium bricks and ramming machines), so it is
never the item list here — only electrical spares appear. Quantity and locator
come from the equipment tab itself (VLOOKUP from the Chart behind it); PR
status is computed from quantity + the live PR sheet (the PR column inside the
tabs lags behind the PR sheet — 105 of 858 tab values were stale on 2 Dec
2026 — so the PR sheet wins). Rows whose item code still says “Item code need
to open” have no code yet and are not listed (391 such rows on 2 Dec 2026);
Sheet32 (Drawing Items) carries no item codes, so it contributes no items.
Total: **1,529 electrical items** across 25 areas (2 Dec 2026 snapshot).

## How data loading works

- Google's gviz endpoint sends no `Access-Control-Allow-Origin` header, so
  `fetch()` is CORS-blocked. Sheets are loaded as `<script>` tags (JSONP),
  the same pattern as the Master Spare List dashboard (`app.js`: `gviz()`).
- **Snapshot-first:** `snapshots.json` (cached 2 Dec 2026, a few dozen rows per
  page) renders instantly so no page is ever blank; live gviz data upgrades it
  in the background. The pill at the top shows **Live** or **Cached snapshot**.
- Tables are paginated (50 rows/page) and each section loads its data lazily,
  only when opened.
- If a sheet/tab is not publicly readable, that page shows a clear empty state
  (“This sheet is not publicly shared — ask the owner to share it (Anyone with
  the link — Viewer)”) and the rest of the site keeps working.
- The four “Add Data” Apps Script web apps from the old portal are out of
  scope; the reading pages carry a note saying data entry is via the portal's
  Add Data form, not included in this site.
- The three dead `enidepartmentportal.ml` links (shift-log-report, checklists,
  assigned-tasks) do not appear anywhere in this site; navigation links to this
  site's own pages only.

## Files

- `index.html` — app shell (sidebar nav, top bar, `#view`)
- `styles.css` — Naveena navy `#2D3949` + gold, same language as the spares dashboard
- `app.js` — router, JSONP loader, table engine, all 20 pages, spares module
- `snapshots.json` — cached snapshot per page (2 Dec 2026)
- `spares-snapshot.json` — spares snapshot (2 Dec 2026), built from the 26
  equipment tabs of the Master Spare List (1,529 items). The old Chart-derived
  `chart-snapshot.json` / `tab-membership.json` were deleted with this change.

## Connecting a `.dev` domain later

No domain is bought and no DNS is changed for this deploy. When a `.dev`
domain is ready, point it at this site with:

1. In the domain registrar's DNS, add a `CNAME` record for the domain (or
   subdomain) pointing to `pclwaqas786-ctrl.github.io`.
2. Add a file named `CNAME` in this repo containing just the domain name
   (e.g. `eidepartmentportal.dev`), then GitHub Pages serves the site on it
   with HTTPS enforced.

Do not add the CNAME file before the DNS record exists.

## ISO Improvement programme (started 07 Dec 2026)

The `#/iso-improvement` page carries the 07 Dec 2026 maintenance assessment
(ISO 9001 / 55001 / 45001 / 50001, overall rating 2/5): a live record-freshness
panel (last entry date per activity sheet, with a negative-KWH alert on MV
Readings), the 14-item gap register, the 18-item action plan and KPI targets
vs current position. Action status can be set on the page for the weekly
review; it is saved in that browser only (`localStorage`) and never writes to
any sheet. The signed management report
(`Maintenance-ISO-Gap-Report-Action-Plan-07Dec2026`) remains the official record.
