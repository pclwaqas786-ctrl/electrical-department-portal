/* E&I Department Portal — Naveena Steel Rolling Mill
   READ-ONLY. Reads public Google Sheets via the gviz JSONP endpoint only.
   gviz sends no Access-Control-Allow-Origin header, so fetch() is CORS-blocked;
   sheets are loaded as <script> tags (JSONP), the same pattern as the
   Master Spare List dashboard. Nothing here ever writes to a sheet.
   Snapshot-first: snapshots.json (2 Dec 2026) renders instantly; live gviz
   data upgrades each page in the background. */
'use strict';

/* ================= utils ================= */
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function num(v) {
  if (v == null) return 0;
  var n = parseFloat(String(v).replace(/,/g, '').replace(/[^\d.\-]/g, ''));
  return isNaN(n) ? 0 : n;
}
function fmtNum(n, dec) {
  if (n == null || isNaN(n)) return '—';
  return Number(n).toLocaleString('en-US', { maximumFractionDigits: (dec == null ? 2 : dec) });
}
var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function parseDate(v) {
  if (v == null) return null;
  var s = String(v).trim();
  if (!s) return null;
  var m;
  if (m = s.match(/^Date\((\d+),\s*(\d+),\s*(\d+)/)) return new Date(+m[1], +m[2], +m[3]);
  var d = new Date(s);
  if (!isNaN(d)) return d;
  if (m = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{2,4})$/)) {
    var y = +m[3]; if (y < 100) y += 2000;
    return new Date(y, +m[2] - 1, +m[1]);
  }
  if (m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2})$/)) {
    var mi = MONTHS_SHORT.findIndex(function (x) { return x.toLowerCase() === m[2].toLowerCase(); });
    if (mi >= 0) return new Date(2000 + +m[3], mi, +m[1]);
  }
  if (m = s.match(/^(\d{1,2})-([A-Za-z]+)-(\d{4})$/)) {
    var mi2 = MONTHS_FULL.findIndex(function (x) { return x.toLowerCase() === m[2].toLowerCase(); });
    if (mi2 >= 0) return new Date(+m[3], mi2, +m[1]);
  }
  return null;
}
function dateKey(v) { // "YYYY-MM" or "" for grouping
  var d = parseDate(v);
  if (!d) return '';
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
function isDateLike(s) {
  s = String(s || '').trim();
  if (!s) return false;
  if (/^Date\(/.test(s)) return true;
  if (/^\d{4}-\d{1,2}-\d{1,2}/.test(s)) return true;
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(s)) return true;
  if (/^\d{1,2}-[A-Za-z]{3,}-\d{2,4}$/.test(s)) return true;
  if (/^\d{1,2}-[A-Za-z]{3,}-\d{2}$/.test(s)) return true;
  return false;
}

/* ================= gviz JSONP ================= */
var reqSeq = 0, pending = {};
function ensureGVizHook() {
  window.google = window.google || {};
  window.google.visualization = window.google.visualization || {};
  window.google.visualization.Query = window.google.visualization.Query || {};
  window.google.visualization.Query.setResponse = function (resp) {
    var id = resp && resp.reqId, p = pending[id];
    if (!p) return;
    delete pending[id];
    if (p.script.parentNode) p.script.parentNode.removeChild(p.script);
    clearTimeout(p.timer);
    if (resp.status === 'ok') p.resolve(resp.table);
    else p.reject(new Error((resp.errors && resp.errors[0] && resp.errors[0].detailed_message) || 'gviz error'));
  };
}
function gviz(sheetId, sheet, tq) {
  ensureGVizHook();
  return new Promise(function (resolve, reject) {
    var id = String(++reqSeq);
    /* NOTE: reqId must travel INSIDE tqx as `out:json;reqId:N` (semicolon
       form). As a separate `&reqId=N` query param Google ignores it and
       always replies reqId "0", so the response would never match a pending
       request and live loading would hang until timeout. Verified 2 Dec 2026. */
    var url = 'https://docs.google.com/spreadsheets/d/' + sheetId +
      '/gviz/tq?tqx=' + encodeURIComponent('out:json;reqId:' + id) +
      '&sheet=' + encodeURIComponent(sheet) + '&headers=0' +
      (tq ? '&tq=' + encodeURIComponent(tq) : '');
    var s = document.createElement('script');
    var timer = setTimeout(function () {
      delete pending[id];
      if (s.parentNode) s.parentNode.removeChild(s);
      reject(new Error('gviz timeout: ' + sheet));
    }, 60000);
    pending[id] = { resolve: resolve, reject: reject, script: s, timer: timer };
    s.onerror = function () {
      delete pending[id]; clearTimeout(timer);
      reject(new Error('gviz load failed: ' + sheet));
    };
    s.src = url;
    document.head.appendChild(s);
  });
}
function cellVal(row, i) {
  var c = row.c && row.c[i];
  if (!c) return '';
  if (c.f != null && c.f !== '') return c.f;
  if (typeof c.v === 'string' && /^Date\(/.test(c.v)) {
    var m = c.v.match(/^Date\((\d+),\s*(\d+),\s*(\d+)/);
    if (m) return m[1] + '-' + String(+m[2] + 1).padStart(2, '0') + '-' + String(+m[3]).padStart(2, '0');
  }
  return c.v == null ? '' : c.v;
}
function tableToGrid(table) {
  var ncols = (table.cols || []).length, rows = [];
  (table.rows || []).forEach(function (r) {
    var vals = [];
    for (var i = 0; i < ncols; i++) vals.push(cellVal(r, i));
    rows.push(vals);
  });
  return rows;
}

/* ---- raw-grid -> {cols, rows}: find the header row, trim empty tail cols ---- */
function nonEmptyCount(row) {
  var n = 0;
  (row || []).forEach(function (c) { if (String(c == null ? '' : c).trim() !== '') n++; });
  return n;
}
function detectHeaderRow(grid) {
  if (!grid.length) return 0;
  var r0 = grid[0] || [], r1 = grid[1] || [];
  // If the first row starts with a known header label, it IS the header
  // (e.g. the Downtime Monthly tab: row 1 is "Month | Total DT..." and the
  // first data row is "October | 137" — without this, "October" looks like
  // a title row and gets swallowed as the header).
  var first0 = String(r0[0] == null ? '' : r0[0]).trim().toLowerCase();
  if (['month', 'date', 'id', 'description', 'item code', 's.no', 's. no', 'sno'].indexOf(first0) !== -1) return 0;
  var n0 = nonEmptyCount(r0), n1 = nonEmptyCount(r1);
  var first1 = String(r1[0] == null ? '' : r1[0]).trim();
  var looksData = isDateLike(first1) || /^\d+$/.test(first1) || /^[0-9a-f]{8}-[0-9a-f-]{4,}/i.test(first1);
  if (n0 <= 2 && n1 > n0 + 1 && !looksData) return 1;
  return 0;
}
function processGrid(grid, opts) {
  opts = opts || {};
  if (!grid || !grid.length) return { cols: [], rows: [] };
  var hr = (opts.headerRow != null) ? opts.headerRow : detectHeaderRow(grid);
  var header = grid[hr] || [];
  var data = grid.slice(hr + 1);
  // trim trailing columns that are empty in header AND in every data row
  var last = -1;
  var width = Math.max.apply(null, grid.map(function (r) { return r.length; }));
  for (var c = 0; c < width; c++) {
    var any = String(header[c] == null ? '' : header[c]).trim() !== '';
    if (!any) for (var i = 0; i < data.length; i++) {
      if (String(data[i][c] == null ? '' : data[i][c]).trim() !== '') { any = true; break; }
    }
    if (any) last = c;
  }
  if (last < 0) return { cols: [], rows: [] };
  var cols = [];
  for (var j = 0; j <= last; j++) cols.push(String(header[j] == null ? '' : header[j]).trim());
  if (opts.relabel) opts.relabel(cols);
  var rows = data.map(function (r) {
    var out = [];
    for (var k = 0; k <= last; k++) out.push(r[k] == null ? '' : r[k]);
    return out;
  });
  // drop fully-empty rows
  rows = rows.filter(function (r) { return nonEmptyCount(r) > 0; });
  // drop spacer columns: blank in the header AND blank in every data row.
  // They only add width and a "Column N" header. Relabel runs first, so a
  // column the page names is always kept. (3 Dec 2026 — portal-wide fix.)
  var keep = [];
  for (var j = 0; j < cols.length; j++) {
    var any = cols[j] !== '';
    if (!any) for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][j] == null ? '' : rows[i][j]).trim() !== '') { any = true; break; }
    }
    if (any) keep.push(j);
  }
  if (keep.length < cols.length) {
    cols = keep.map(function (j) { return cols[j]; });
    rows = rows.map(function (r) { return keep.map(function (j) { return r[j]; }); });
  }
  return { cols: cols, rows: rows };
}
function fetchGrid(sheetId, tab, opts) {
  return gviz(sheetId, tab).then(function (table) {
    return processGrid(tableToGrid(table), opts);
  });
}
/* ---- fill blank live column labels from a verified fallback list ----
   The sheet's header row leaves many cells blank (the portal then shows
   "Column N"). Where the live label is blank, use the fallback at the same
   index; a real sheet label always wins. (3 Dec 2026.) */
function mergeCols(live, fallback) {
  if (!fallback) return live;
  var out = [];
  for (var i = 0; i < live.length; i++) {
    var v = live[i];
    out.push(v && String(v).trim() !== '' ? v : (fallback[i] != null && String(fallback[i]).trim() !== '' ? fallback[i] : v));
  }
  return out;
}

/* ================= snapshots ================= */
var SNAP = null, snapPromise = null;
function loadSnapshots() {
  if (snapPromise) return snapPromise;
  snapPromise = fetch('snapshots.json').then(function (res) {
    if (!res.ok) throw new Error('snapshot missing');
    return res.json();
  }).then(function (j) { SNAP = j; return j; }).catch(function () { SNAP = { pages: {} }; return SNAP; });
  return snapPromise;
}
function snapPage(key) {
  if (!SNAP || !SNAP.pages) return null;
  var p = SNAP.pages[key];
  if (!p) return null;
  return { cols: p.cols || [], rows: p.rows || [], totalRows: p.totalRows || p.rows.length };
}

/* ================= sheet catalogue ================= */
var SHEETS = {
  energy:   { id: '1l3ASmLPEaqZSsp640wmgZveT81s0nvy39T-lXLu3yqU', url: 'https://docs.google.com/spreadsheets/d/1l3ASmLPEaqZSsp640wmgZveT81s0nvy39T-lXLu3yqU/edit' },
  roster:   { id: '1mXkWNyo8uvd4Wo2USN3G9h76-JW4WXSa03OtKaNPNNw', url: 'https://docs.google.com/spreadsheets/d/1mXkWNyo8uvd4Wo2USN3G9h76-JW4WXSa03OtKaNPNNw/edit' },
  log:      { id: '1vC0_F8NGeVV7mJC0sA4PZ_YvIHCKX5txWKIhAO5aS14', url: 'https://docs.google.com/spreadsheets/d/1vC0_F8NGeVV7mJC0sA4PZ_YvIHCKX5txWKIhAO5aS14/edit' },
  pump:     { id: '1Soxcqg4T9Nku7WRQNrRR_HqxsOKBuHc9iYrwI4hczZM', url: 'https://docs.google.com/spreadsheets/d/1Soxcqg4T9Nku7WRQNrRR_HqxsOKBuHc9iYrwI4hczZM/edit' },
  compressor:{ id: '1RTxa5_DYJQEoidYAMQsZKfmwTJOacqrYDNnhUQDVQ4g', url: 'https://docs.google.com/spreadsheets/d/1RTxa5_DYJQEoidYAMQsZKfmwTJOacqrYDNnhUQDVQ4g/edit' },
  cellar:   { id: '17l5zqd5XVH9TQlS6XWeM3dsBPOENAmH8mYgpZdRPiPo', url: 'https://docs.google.com/spreadsheets/d/17l5zqd5XVH9TQlS6XWeM3dsBPOENAmH8mYgpZdRPiPo/edit' },
  eot:      { id: '1sHqd6Gy5C6omUwfBAz91PFWwx86o-KxN3Gvg_v2mWe4', url: 'https://docs.google.com/spreadsheets/d/1sHqd6Gy5C6omUwfBAz91PFWwx86o-KxN3Gvg_v2mWe4/edit' },
  motorvib: { id: '144Eu8O9bpveh3Wu5AUvEBDvpAQCnnbrOMM8uOvVRMQs', url: 'https://docs.google.com/spreadsheets/d/144Eu8O9bpveh3Wu5AUvEBDvpAQCnnbrOMM8uOvVRMQs/edit' },
  juneutil: { id: '1SySiIfPnLk78eZSEQyi68tG_cLk5Tk09QFdFMYr0KB8', url: 'https://docs.google.com/spreadsheets/d/1SySiIfPnLk78eZSEQyi68tG_cLk5Tk09QFdFMYr0KB8/edit' },
  greasing: { id: '10v04qW9A4Aznl5A8f081xehbId_oHrnWlecORqFGpBA', url: 'https://docs.google.com/spreadsheets/d/10v04qW9A4Aznl5A8f081xehbId_oHrnWlecORqFGpBA/edit' },
  preventive:{ id: '1Tl_4DxEkm9eXSr6-1v0w2B_Yseh58n7mTnLOdlZnUnE', url: 'https://docs.google.com/spreadsheets/d/1Tl_4DxEkm9eXSr6-1v0w2B_Yseh58n7mTnLOdlZnUnE/edit' },
  downtime: { id: '1mQfaX6yfIuGd5baNopzMaUV3iDy63KJnXuTDDAnHOvM', url: 'https://docs.google.com/spreadsheets/d/1mQfaX6yfIuGd5baNopzMaUV3iDy63KJnXuTDDAnHOvM/edit' },
  rca:      { id: '13vzdrn0487PRS52FWeB2OGGdNN3OOyZX66kEs-rVktQ', url: 'https://docs.google.com/spreadsheets/d/13vzdrn0487PRS52FWeB2OGGdNN3OOyZX66kEs-rVktQ/edit' },
  pr:       { id: '19Xcr0iqNyz1tOVwbkHtqkj9vSB0FK_6JOpWWwilCZf4', url: 'https://docs.google.com/spreadsheets/d/19Xcr0iqNyz1tOVwbkHtqkj9vSB0FK_6JOpWWwilCZf4/edit' },
  moveorder:{ id: '1CTdRWtpuYTD5IA1-JjK7A8ZdeeqndLyMtGTwJcA0wDs', url: 'https://docs.google.com/spreadsheets/d/1CTdRWtpuYTD5IA1-JjK7A8ZdeeqndLyMtGTwJcA0wDs/edit' },
  spares:   { id: '1JeJnZPkDVePPoTe5A3aVmeb1mZMYFBFcdzAwMPOxFg4', url: 'https://docs.google.com/spreadsheets/d/1JeJnZPkDVePPoTe5A3aVmeb1mZMYFBFcdzAwMPOxFg4/edit' },
  histRM:   { id: '1OpulbX0OeIE-xi_o88DCKlT64vg0AClzc2Wpskic-3k', url: 'https://docs.google.com/spreadsheets/d/1OpulbX0OeIE-xi_o88DCKlT64vg0AClzc2Wpskic-3k/edit' },
  hist002:  { id: '1IJp5U_s2aD-aFEh53ML3H0hFch8eqcGWy3VHeRJvPAo', url: 'https://docs.google.com/spreadsheets/d/1IJp5U_s2aD-aFEh53ML3H0hFch8eqcGWy3VHeRJvPAo/edit' },
  demo:     { id: '1vJXjky7TQK-3YASS9XbhdHCCgz7zW5u1Er2SZpYXHbA', url: 'https://docs.google.com/spreadsheets/d/1vJXjky7TQK-3YASS9XbhdHCCgz7zW5u1Er2SZpYXHbA/edit' }
};
var ENERGY_COLS = ['DATE', 'INC READ', 'INC KWH', '5MVA 1 READ', '5MVA 1 KWH', '5MVA 2 READ', '5MVA 2 KWH', 'IH ET READ', 'IH ET KWH', 'IH ELIND READ', 'IH ELIND KWH', '2.5MVA1 READ', '2.5MVA1 KWH', '2.5MVA2 READ', '2.5MVA2 KWH', 'DIFFERENCE', 'ENTRY BY', 'SIZE(MM)', 'REMARKS'];
var LOG_COLS = ['ID', 'DATE', 'SHIFT', 'MAIN LOCATION', 'EQUIPMENT', 'SUB-EQUIPMENT', 'CATEGORY', 'FAULT TAG / ACTIVITY', 'ROOT CAUSE', 'REMEDIAL ACTION', 'MATERIAL USED', 'QUANTITY', 'ITEM NUMBER', 'MOVE ORDER NUMBER', 'DOWNTIME', 'REPAIRED BY', 'VERIFIED BY', 'REMARKS'];
/* PR tab columns (verified 3 Dec 2026 from the PR sheet: A=DESCRIPTION,
   B=ITEM CODE, C=PR QUANTITY, D=PR #, E=PO #, F=Status, G=Approved date,
   H=Received DATE, I=Location, J=On hand Qty). The sheet's own header row
   leaves C/D/E/G/H/I/J blank, so the portal fills them from here. */
var PR_COLS = ['Description', 'Item Code', 'PR Quantity', 'PR #', 'PO #', 'Status', 'Approved Date', 'Received Date', 'Location', 'On Hand Qty', 'Remarks'];
var DT_DETAIL_COLS = ['Date', 'Month', 'Downtime Mints', 'Reasons', 'Equipment', 'Fault', 'Action', 'Accumulative DT (mins)', 'Accumulative DT (hrs)'];
var HIST_RM_COLS = ['DATE', 'SHIFT', 'MAIN LOCATION', 'EQUIPMENT', 'SUB-EQUIPMENT', 'CATEGORY', 'FAULT TAG / ACTIVITY', 'ROOT CAUSE', 'REMEDIAL ACTION', 'MATERIAL USED', 'QUANTITY', 'REPAIRED BY', 'VERIFIED BY', 'REMARKS', 'MO #'];
var HIST_002_COLS = ['ID', 'DATE', 'SHIFT', 'MAIN LOCATION', 'EQUIPMENT', 'SUB-EQUIPMENT', 'CATEGORY', 'FAULT TAG / ACTIVITY', 'ROOT CAUSE', 'REMEDIAL ACTION', 'MATERIAL USED', 'QUANTITY', 'ITEM NUMBER', 'MOVE ORDER NUMBER', 'DOWNTIME', 'REPAIRED BY', 'VERIFIED BY', 'REMARKS'];
var DOWNTIME_MONTHLY = [ // verified 2 Dec 2026 from the Downtime sheet, Monthly tab
  ['October', 137], ['November', 437], ['December', 42], ['January', 118],
  ['February', 112], ['March', 115], ['April', 156], ['May', 662],
  ['June', 133], ['July', 100], ['August', 244], ['September', 153]
];

/* ================= nav / router ================= */
var NAV = [
  { group: 'Overview' },
  { r: 'home', label: 'Home', ico: 'H' },
  { r: 'roster', label: 'Roster', ico: 'R' },
  { group: 'Daily Work' },
  { r: 'log-sheet', label: 'Log Sheet', ico: 'L' },
  { r: 'mv-readings', label: 'MV Readings', ico: 'M' },
  { r: 'pump-room', label: 'Pump Room Readings', ico: 'P' },
  { r: 'compressor', label: 'Compressor Readings', ico: 'C' },
  { r: 'cellar', label: 'Cellar Area Readings', ico: 'A' },
  { r: 'checklists', label: 'Checklists', ico: 'K' },
  { r: 'greasing', label: 'Greasing Activity', ico: 'G' },
  { r: 'preventive', label: 'Preventive Logs', ico: 'V' },
  { group: 'Reports & Analysis' },
  { r: 'reports', label: 'Reports', ico: 'R' },
  { r: 'downtime', label: 'Downtime Report', ico: 'D' },
  { r: 'rca', label: 'RCA Report', ico: 'R' },
  { r: 'pr-status', label: 'PR Status', ico: 'P' },
  { r: 'move-order', label: 'Move Order Status', ico: 'O' },
  { group: 'Records' },
  { r: 'spares', label: 'Spare Management', ico: 'S' },
  { r: 'history-cards', label: 'History Cards', ico: 'H' },
  { r: 'sops', label: 'SOPs', ico: 'S' },
  { group: 'Improvement' },
  { r: 'iso-improvement', label: 'ISO Improvement', ico: 'I' },
  { group: 'Demo' },
  { r: 'demo', label: 'Demo — Test Sheet', ico: 'D' }
];
var ROUTES = {
  'home': renderHome, 'roster': renderRoster, 'log-sheet': renderLogSheet,
  'mv-readings': renderMV, 'pump-room': renderPump, 'compressor': renderCompressor,
  'cellar': renderCellar, 'checklists': renderChecklists, 'greasing': renderGreasing,
  'preventive': renderPreventive, 'reports': renderReports, 'downtime': renderDowntime,
  'rca': renderRCA, 'pr-status': renderPR, 'move-order': renderMoveOrder,
  'spares': renderSpares, 'history-cards': renderHistory, 'sops': renderSOPs,
  'demo': renderDemo, 'iso-improvement': renderISO
};
function buildNav() {
  var html = '';
  NAV.forEach(function (n) {
    if (n.group) html += '<div class="side-group">' + esc(n.group) + '</div>';
    else html += '<a href="#/' + n.r + '" data-route="' + n.r + '"><span class="nav-ico">' + n.ico + '</span>' + esc(n.label) + '</a>';
  });
  document.getElementById('sideNav').innerHTML = html;
}
function currentRoute() {
  var h = (location.hash || '#/home').replace(/^#\/?/, '');
  return ROUTES[h] ? h : 'home';
}
function setActiveNav(route) {
  document.querySelectorAll('#sideNav a').forEach(function (a) {
    a.classList.toggle('active', a.getAttribute('data-route') === route);
  });
  document.getElementById('sidebar').classList.remove('open');
}
function setTopPill(mode, text) {
  var pill = document.getElementById('livePill');
  pill.className = 'live-pill' + (mode ? ' ' + mode : '');
  document.getElementById('liveText').textContent = text;
  var upd = document.getElementById('updatedAt');
  if (upd) upd.textContent = mode === 'live' ? 'Last updated: just now (live)' : mode === 'cached' ? 'Showing cached snapshot · 2 Dec 2026' : '';
}
function router() {
  var route = currentRoute();
  setActiveNav(route);
  setTopPill('', 'Loading…');
  loadSnapshots().then(function () { ROUTES[route](); });
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', router);
document.getElementById('menuBtn').addEventListener('click', function () {
  document.getElementById('sidebar').classList.toggle('open');
});

/* ================= page shell ================= */
function pageHead(title, sub, sheetUrl, sheetLabel) {
  return '<div class="page-head"><h1>' + esc(title) + '</h1>' +
    (sub ? '<p class="sub">' + sub + '</p>' : '') +
    '<div class="pill-row"><span class="status-pill" id="pgPill"><span class="dot"></span><span id="pgPillText">Loading…</span></span></div>' +
    (sheetUrl ? '<div class="src">Source: <a href="' + sheetUrl + '" target="_blank" rel="noopener">' + esc(sheetLabel || 'Google Sheet') + '</a></div>' : '') +
    '</div>';
}
function setPagePill(mode, text) {
  var pill = document.getElementById('pgPill');
  if (!pill) return;
  pill.className = 'status-pill' + (mode ? ' ' + mode : '');
  document.getElementById('pgPillText').textContent = text;
  setTopPill(mode, mode === 'live' ? 'Live · Google Sheet' : mode === 'cached' ? 'Cached snapshot · 2 Dec 2026' : mode === 'error' ? 'Sheet not shared' : text);
}
function notSharedHTML(sheetName) {
  return '<div class="empty-state"><strong>This sheet is not publicly shared.</strong>' +
    'The tab' + (sheetName ? ' “' + esc(sheetName) + '”' : '') + ' could not be read. Ask the owner to share the sheet as <strong>Anyone with the link — Viewer</strong>, then refresh this page. The rest of the portal keeps working.</div>';
}
function loadingHTML(msg) {
  return '<div class="table-card"><div class="table-wrap"><table><tbody><tr class="loading-row"><td>' + esc(msg || 'Loading…') + '</td></tr></tbody></table></div></div>';
}

/* ================= generic paged table ================= */
function TableView(mount, opts) {
  this.mount = mount;
  this.opts = opts || {};
  this.cols = this.opts.cols || [];
  this.rows = this.opts.rows || [];
  this.page = 1;
  this.q = '';
  this.filters = {};
  this.extraFilter = null; // function(row)->bool, set by page code
  this.pageSize = this.opts.pageSize || 50;
  this.dateCol = (this.opts.dateCol == null ? -1 : this.opts.dateCol);
  this.renderChrome();
  this.refresh();
}
TableView.prototype.renderChrome = function () {
  var o = this.opts, html = '';
  var hasControls = o.search || (o.filters && o.filters.length) || o.extraControls;
  if (hasControls) {
    html += '<div class="filters">';
    if (o.search) {
      html += '<div class="search-box"><input type="search" data-tv="q" placeholder="' + esc(o.searchPlaceholder || 'Search…') + '" autocomplete="off" aria-label="Search"></div>';
    }
    if (o.extraControls) html += o.extraControls;
    if (o.filters) o.filters.forEach(function (f, i) {
      html += '<label class="fld">' + esc(f.label) + '<select data-tv="f' + i + '"><option value="">All</option></select></label>';
    });
    html += '<span class="result-count" data-tv="count"></span></div>';
  }
  html += '<div class="table-card"><div class="table-wrap"><table' + (o.compact ? ' class="compact"' : '') + '>' +
    '<thead><tr data-tv="thead"></tr></thead><tbody data-tv="tbody"></tbody></table></div>' +
    '<div class="pager" data-tv="pager"></div></div>';
  this.mount.innerHTML = html;
  var self = this;
  var q = this.mount.querySelector('[data-tv="q"]');
  if (q) {
    var deb;
    q.addEventListener('input', function () {
      clearTimeout(deb);
      deb = setTimeout(function () { self.q = q.value; self.page = 1; self.refresh(); }, 180);
    });
  }
  (o.filters || []).forEach(function (f, i) {
    var sel = self.mount.querySelector('[data-tv="f' + i + '"]');
    sel.addEventListener('change', function () { self.filters[i] = sel.value; self.page = 1; self.refresh(); });
  });
};
TableView.prototype.setData = function (cols, rows) {
  this.cols = cols || [];
  this.rows = rows || [];
  this.page = 1;
  // rebuild filter options from fresh data
  var self = this;
  (this.opts.filters || []).forEach(function (f, i) {
    var sel = self.mount.querySelector('[data-tv="f' + i + '"]');
    if (!sel) return;
    var cur = sel.value;
    var vals = {};
    self.rows.forEach(function (r) {
      var v = String(r[f.col] == null ? '' : r[f.col]).trim();
      if (v) vals[v] = 1;
    });
    var list = Object.keys(vals).sort();
    if (list.length > 80) list = list.slice(0, 80);
    sel.innerHTML = '<option value="">All</option>' + list.map(function (v) { return '<option>' + esc(v) + '</option>'; }).join('');
    if (list.indexOf(cur) !== -1) sel.value = cur; else self.filters[i] = '';
  });
  this.refresh();
};
TableView.prototype.filtered = function () {
  var self = this, q = this.q.trim().toLowerCase();
  var out = this.rows.filter(function (r) {
    if (self.extraFilter && !self.extraFilter(r)) return false;
    if (q) {
      var hit = false;
      for (var i = 0; i < r.length; i++) {
        if (String(r[i] == null ? '' : r[i]).toLowerCase().indexOf(q) !== -1) { hit = true; break; }
      }
      if (!hit) return false;
    }
    for (var k in self.filters) {
      var fv = self.filters[k];
      if (fv && String(r[self.opts.filters[k].col] == null ? '' : r[self.opts.filters[k].col]).trim() !== fv) return false;
    }
    return true;
  });
  if (this.dateCol >= 0) {
    out = out.slice().sort(function (a, b) {
      var da = parseDate(a[self.dateCol]), db = parseDate(b[self.dateCol]);
      if (da && db) return db - da;
      if (da) return -1; if (db) return 1; return 0;
    });
  }
  return out;
};
TableView.prototype.refresh = function () {
  var thead = this.mount.querySelector('[data-tv="thead"]');
  var tbody = this.mount.querySelector('[data-tv="tbody"]');
  var pager = this.mount.querySelector('[data-tv="pager"]');
  var count = this.mount.querySelector('[data-tv="count"]');
  if (!thead) return;
  var self = this;
  thead.innerHTML = this.cols.map(function (c, i) {
    return '<th' + (self.opts.numCols && self.opts.numCols.indexOf(i) !== -1 ? ' class="num"' : '') + '>' + esc(c || ('Column ' + (i + 1))) + '</th>';
  }).join('');
  var list = this.filtered();
  var pages = Math.max(1, Math.ceil(list.length / this.pageSize));
  if (this.page > pages) this.page = pages;
  var start = (this.page - 1) * this.pageSize;
  var slice = list.slice(start, start + this.pageSize);
  if (!slice.length) {
    tbody.innerHTML = '<tr class="empty-row"><td colspan="' + Math.max(1, this.cols.length) + '">' + esc(this.opts.emptyMsg || 'No rows found. Try clearing the search or a filter.') + '</td></tr>';
  } else {
    tbody.innerHTML = slice.map(function (r) {
      return '<tr>' + r.map(function (c, i) {
        var v = c == null ? '' : String(c);
        var cell = esc(v);
        if (v === 'TRUE' || v === 'FALSE') cell = '<span class="cell-' + v.toLowerCase() + '">' + (v === 'TRUE' ? '✓ Done' : '—') + '</span>';
        else if (self.opts.monoCols && self.opts.monoCols.indexOf(i) !== -1) cell = '<span class="mono">' + cell + '</span>';
        return '<td' + (self.opts.numCols && self.opts.numCols.indexOf(i) !== -1 ? ' class="num"' : '') + '>' + cell + '</td>';
      }).join('') + '</tr>';
    }).join('');
  }
  if (count) count.textContent = list.length.toLocaleString('en-US') + ' row' + (list.length === 1 ? '' : 's') +
    (list.length ? ' · showing ' + (start + 1).toLocaleString('en-US') + '–' + Math.min(start + this.pageSize, list.length).toLocaleString('en-US') : '');
  var html = '<button type="button" data-pg="prev"' + (this.page <= 1 ? ' disabled' : '') + '>← Prev</button>' +
    '<span class="pg-info">Page ' + this.page + ' of ' + pages.toLocaleString('en-US') + '</span>';
  var from = Math.max(1, this.page - 2), to = Math.min(pages, this.page + 2), win = [];
  if (from > 1) { win.push(1); if (from > 2) win.push('…'); }
  for (var p = from; p <= to; p++) win.push(p);
  if (to < pages) { if (to < pages - 1) win.push('…'); win.push(pages); }
  win.forEach(function (p) {
    if (p === '…') html += '<span class="pg-info">…</span>';
    else html += '<button type="button" data-pg="' + p + '"' + (p === self.page ? ' class="cur"' : '') + '>' + p + '</button>';
  });
  html += '<button type="button" data-pg="next"' + (this.page >= pages ? ' disabled' : '') + '>Next →</button>';
  pager.innerHTML = html;
  pager.querySelectorAll('[data-pg]').forEach(function (b) {
    b.addEventListener('click', function () {
      var v = b.getAttribute('data-pg');
      if (v === 'prev' && self.page > 1) self.page--;
      else if (v === 'next' && self.page < pages) self.page++;
      else if (v !== 'prev' && v !== 'next') self.page = parseInt(v, 10);
      self.refresh();
    });
  });
};

/* ---- native bar chart ---- */
function barChartHTML(items, opts) {
  opts = opts || {};
  var max = 0;
  items.forEach(function (it) { if (it.value > max) max = it.value; });
  if (max <= 0) max = 1;
  var bars = items.map(function (it) {
    var h = Math.max(2, Math.round((it.value / max) * 100));
    return '<div class="bar-col' + (it.value === max ? ' max' : '') + '">' +
      '<div class="bar-val">' + esc(fmtNum(it.value, 0)) + '</div>' +
      '<div class="bar" style="height:' + h + '%" title="' + esc(it.label) + ': ' + esc(fmtNum(it.value, 0)) + '"></div>' +
      '<div class="bar-lab">' + esc(it.label) + '</div></div>';
  }).join('');
  return '<div class="chart-card"><h2>' + esc(opts.title || 'Chart') + '</h2>' +
    (opts.sub ? '<p class="chart-sub">' + esc(opts.sub) + '</p>' : '') +
    '<div class="bars-wrap"><div class="bars">' + bars + '</div></div></div>';
}
function subTabsHTML(tabs, activeIdx, group) {
  return '<div class="subtabs" data-subtabs="' + esc(group) + '">' + tabs.map(function (t, i) {
    return '<button type="button" data-tab="' + i + '"' + (i === activeIdx ? ' class="active"' : '') + '>' + esc(t) + '</button>';
  }).join('') + '</div>';
}
function bindSubTabs(container, onSelect) {
  container.querySelectorAll('[data-subtabs] button').forEach(function (b) {
    b.addEventListener('click', function () {
      container.querySelectorAll('[data-subtabs] button').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      onSelect(parseInt(b.getAttribute('data-tab'), 10));
    });
  });
}

/* ================= HOME ================= */
function energyMonthly(rows) {
  // rows: energy grid (DATE col 0, IH ET KWH col 8, IH ELIND KWH col 10)
  var byMonth = {};
  rows.forEach(function (r) {
    var k = dateKey(r[0]);
    if (!k) return;
    if (!byMonth[k]) byMonth[k] = { et: 0, elind: 0, n: 0 };
    byMonth[k].et += num(r[8]);
    byMonth[k].elind += num(r[10]);
    byMonth[k].n++;
  });
  var keys = Object.keys(byMonth).sort();
  return keys.map(function (k) {
    var parts = k.split('-');
    return { key: k, label: MONTHS_SHORT[+parts[1] - 1] + ' ’' + parts[0].slice(2), et: byMonth[k].et, elind: byMonth[k].elind, n: byMonth[k].n };
  });
}
function renderHome() {
  var view = document.getElementById('view');
  var snap = snapPage('home_energy');
  var snapRows = snap ? snap.rows : [];
  var monthly = energyMonthly(snapRows);
  var latest = monthly.length ? monthly[monthly.length - 1] : null;
  var dtItems = DOWNTIME_MONTHLY.map(function (m) { return { label: m[0].slice(0, 3), value: m[1] }; });
  var totalDT = DOWNTIME_MONTHLY.reduce(function (a, m) { return a + m[1]; }, 0);
  var quickLinks = NAV.filter(function (n) { return n.r && n.r !== 'home'; }).map(function (n) {
    return '<a class="link-card" href="#/' + n.r + '"><h3><span>›</span> ' + esc(n.label) + '</h3><p>Open the ' + esc(n.label.toLowerCase()) + ' section.</p></a>';
  }).join('');

  function energyBlock(rows) {
    var m = energyMonthly(rows);
    // Headline = latest month with a full set of entries (>= 15 days).
    // The current month is only a few days old and can contain a faulty
    // entry (e.g. 2 Dec 2026: every KWH column is the negative of its READ),
    // so its summed totals would be nonsense as a headline.
    var full = m.filter(function (x) { return x.n >= 15; });
    var last = full.length ? full[full.length - 1] : (m.length ? m[m.length - 1] : null);
    var trend = m.filter(function (x) { return x.elind > 0; }).slice(-6).map(function (x) { return { label: x.label, value: Math.round(x.elind) }; });
    return '<div class="kv">' +
      '<div class="card"><span class="card-label">IH ELIND — ' + (last ? esc(last.label) : 'latest month') + '</span><span class="card-num info">' + (last ? fmtNum(last.elind, 0) : '—') + ' kWh</span><span class="card-hint">Sum of IH ELIND KWH for the latest full month in the sheet</span></div>' +
      '<div class="card"><span class="card-label">IH ET — ' + (last ? esc(last.label) : 'latest month') + '</span><span class="card-num info">' + (last ? fmtNum(last.et, 0) : '—') + ' kWh</span><span class="card-hint">Sum of IH ET KWH for the latest full month in the sheet</span></div>' +
      '</div>' +
      (trend.length ? barChartHTML(trend, { title: 'IH ELIND energy — monthly trend (kWh)', sub: 'Last ' + trend.length + ' months with readings, from the Daily Energy Readings sheet (2026 tab).' }) : '');
  }

  view.innerHTML =
    '<div class="page-head"><h1>E&amp;I Department Portal</h1>' +
    '<p class="sub">Naveena Steel Rolling Mill — Electrical &amp; Instrumentation Department. Roster, log sheet, readings, checklists, downtime, RCA, PR status, move orders, spares and history cards — all in one place.</p>' +
    '<div class="pill-row"><span class="status-pill" id="pgPill"><span class="dot"></span><span id="pgPillText">Cached snapshot · 2 Dec 2026</span></span></div></div>' +
    '<div class="ticker"><div class="ticker-in"><span class="ticker-label">NOTICE</span><div class="ticker-view"><span class="ticker-text">INCHARGES! Complete RCAs and History Cards &nbsp;•&nbsp; INCHARGES! Complete RCAs and History Cards &nbsp;•&nbsp; INCHARGES! Complete RCAs and History Cards</span></div></div></div>' +
    '<div class="mission"><p>“To be the best maintenance department in the company, with exemplary professionalism and ownership..”</p><small>Department mission — E&amp;I, Naveena Steel Rolling Mill</small></div>' +
    barChartHTML(dtItems, { title: 'Total DT (mins) vs. Month', sub: 'Electrical downtime minutes per month, from the Downtime sheet (Monthly tab). Total across the year: ' + totalDT.toLocaleString('en-US') + ' mins. Peak: May (662 mins).' }) +
    '<h2 class="section-title">Energy — Daily Energy Readings (2026)</h2>' +
    '<div id="homeEnergy">' + energyBlock(snapRows) + '</div>' +
    '<h2 class="section-title">Sections</h2><div class="link-grid">' + quickLinks + '</div>';

  setPagePill('cached', 'Cached snapshot · 2 Dec 2026');
  // live upgrade: energy rows + downtime monthly
  Promise.all([
    fetchGrid(SHEETS.energy.id, '2026').then(function (g) { return g.rows; }).catch(function () { return null; }),
    fetchGrid(SHEETS.downtime.id, 'Monthly', { headerRow: 0 }).then(function (g) { return g.rows; }).catch(function () { return null; })
  ]).then(function (res) {
    // The user may have navigated away while the live sheets were loading;
    // the home elements are gone then, so do nothing instead of crashing.
    if (!document.getElementById('homeEnergy')) return;
    var eRows = res[0], dtRows = res[1];
    if (eRows && eRows.length) {
      document.getElementById('homeEnergy').innerHTML = energyBlock(eRows);
      setPagePill('live', 'Live · Google Sheet');
    }
    if (dtRows && dtRows.length) {
      var items = [];
      dtRows.forEach(function (r) {
        var m = String(r[0] || '').trim(), v = num(r[1]);
        if (m && v > 0 && MONTHS_FULL.indexOf(m) !== -1) items.push({ label: m.slice(0, 3), value: v });
      });
      if (items.length >= 6) {
        var chartEl = view.querySelector('.chart-card');
        if (chartEl) {
          var tot = items.reduce(function (a, x) { return a + x.value; }, 0);
          chartEl.outerHTML = barChartHTML(items, { title: 'Total DT (mins) vs. Month', sub: 'Electrical downtime minutes per month, from the Downtime sheet (Monthly tab). Total across the year: ' + tot.toLocaleString('en-US') + ' mins.' });
        }
        setPagePill('live', 'Live · Google Sheet');
      }
    }
  });
}

/* ================= ROSTER ================= */
var ROSTER_TABS = ['Roaser September', 'Roaster August', 'Roaster July', 'Roaster June', 'Roaster May', 'Roster April'];
function renderRoster() {
  var view = document.getElementById('view');
  var snap = snapPage('roster');
  var cur = 0;
  view.innerHTML = pageHead('Roster', 'Monthly duty roster. Row 1 is the weekday, row 2 is the date — scroll sideways to see the whole month. Default month: September 2026.', SHEETS.roster.url, 'Roster sheet') +
    subTabsHTML(ROSTER_TABS.map(function (t) { return t.replace(/^Roaser |^Roaster |^Roster /, ''); }), 0, 'roster') +
    '<div id="rosterBody"></div>';
  var body = document.getElementById('rosterBody');

  function renderGrid(grid) {
    if (!grid || grid.length < 3) { body.innerHTML = '<div class="empty-state"><strong>No roster data in this tab.</strong></div>'; return; }
    var weekdays = grid[0] || [], dates = grid[1] || [];
    var width = Math.max.apply(null, grid.map(function (r) { return r.length; }));
    var last = -1;
    for (var c = 0; c < width; c++) {
      var any = false;
      for (var i = 1; i < grid.length; i++) if (String(grid[i][c] == null ? '' : grid[i][c]).trim() !== '') { any = true; break; }
      if (any) last = c;
    }
    if (last < 2) last = 2;
    var head1 = '', head2 = '';
    for (var j = 0; j <= last; j++) {
      var h1 = j === 0 ? 'S. No' : j === 1 ? 'Name' : j === 2 ? 'Emp No.' : String(weekdays[j] || '');
      var h2 = j === 0 ? '' : j === 1 ? '' : j === 2 ? '' : String(dates[j] || '');
      if (j > 2 && !h2) h2 = 'Total';
      head1 += '<th>' + esc(h1) + '</th>';
      head2 += '<th>' + esc(h2) + '</th>';
    }
    var rows = grid.slice(2).filter(function (r) { return nonEmptyCount(r) > 0; }).map(function (r) {
      var tds = '';
      for (var k = 0; k <= last; k++) tds += '<td' + (k === 1 ? ' class="desc"' : k === 2 ? ' class="mono"' : '') + '>' + esc(r[k] == null ? '' : r[k]) + '</td>';
      return '<tr>' + tds + '</tr>';
    }).join('');
    body.innerHTML = '<div class="table-card"><div class="table-wrap"><table><thead><tr>' + head1 + '</tr><tr>' + head2 + '</tr></thead><tbody>' + rows + '</tbody></table></div></div>' +
      '<p class="result-count">' + grid.slice(2).length + ' staff on the roster.</p>';
  }
  function loadTab(idx, useSnap) {
    cur = idx;
    var tab = ROSTER_TABS[idx];
    if (useSnap && idx === 0 && snap) { renderGrid(snap.rows); setPagePill('cached', 'Cached snapshot · 2 Dec 2026'); }
    else body.innerHTML = loadingHTML('Loading the ' + tab + ' roster…');
    gviz(SHEETS.roster.id, tab).then(function (table) {
      renderGrid(tableToGrid(table));
      setPagePill('live', 'Live · Google Sheet');
    }).catch(function () {
      if (!(useSnap && idx === 0 && snap)) body.innerHTML = notSharedHTML(tab);
    });
  }
  bindSubTabs(view, function (i) { loadTab(i, false); });
  loadTab(0, true);
}

/* ================= LOG SHEET ================= */
function renderLogSheet() {
  var view = document.getElementById('view');
  var snap = snapPage('log_sheet');
  var tabs = ['Plant', 'AC'], cur = 0;
  view.innerHTML = pageHead('Log Sheet', 'Complaint Form — every fault, activity and repair logged by the E&I team. Newest first. Search by equipment, fault or location; filter by category and shift.', SHEETS.log.url, 'Log Sheet') +
    subTabsHTML(tabs, 0, 'log') + '<div id="logBody"></div>';
  var body = document.getElementById('logBody');
  var tv = null;
  function showData(cols, rows, live) {
    body.innerHTML = '<div id="logTable"></div>';
    tv = new TableView(document.getElementById('logTable'), {
      cols: cols, rows: rows, dateCol: 1, search: true,
      searchPlaceholder: 'Search equipment, fault, location…',
      filters: [{ label: 'Category', col: 6 }, { label: 'Shift', col: 2 }, { label: 'Main location', col: 3 }]
    });
    setPagePill(live ? 'live' : 'cached', live ? 'Live · Google Sheet' : 'Cached snapshot · 2 Dec 2026');
  }
  function loadTab(idx, useSnap) {
    cur = idx;
    var tab = tabs[idx];
    if (useSnap && idx === 0 && snap) showData(LOG_COLS, snap.rows.slice().reverse(), false);
    else body.innerHTML = loadingHTML('Loading the ' + tab + ' log…');
    fetchGrid(SHEETS.log.id, tab).then(function (g) {
      showData(mergeCols(g.cols, LOG_COLS), g.rows, true);
    }).catch(function () {
      if (!(useSnap && idx === 0 && snap)) body.innerHTML = notSharedHTML(tab);
    });
  }
  bindSubTabs(view, function (i) { loadTab(i, false); });
  loadTab(0, true);
}

/* ================= MV READINGS (energy) ================= */
function renderMV() {
  var view = document.getElementById('view');
  var snap = snapPage('mv_readings');
  view.innerHTML = pageHead('MV Readings', 'Daily energy readings for 2026 — incomer, 5 MVA and 2.5 MVA transformers, IH ET and IH ELIND. Newest first; filter by month.', SHEETS.energy.url, 'Daily Energy Readings') +
    '<div id="mvBody"></div>';
  var body = document.getElementById('mvBody');
  var tv = null, monthFilter = '';
  function showData(rows, live) {
    body.innerHTML = '<div id="mvTable"></div>';
    // month filter as a dropdown: an empty <input type="month"> renders as
    // "---------- ----" in Chrome, which looks broken. (3 Dec 2026.)
    var months = {};
    rows.forEach(function (r) { var k = dateKey(r[0]); if (k) months[k] = 1; });
    var mlist = Object.keys(months).sort().reverse();
    var monthOpts = '<option value="">All months</option>' + mlist.map(function (k) {
      var p = k.split('-');
      return '<option value="' + k + '"' + (monthFilter === k ? ' selected' : '') + '>' + MONTHS_FULL[+p[1] - 1] + ' ' + p[0] + '</option>';
    }).join('');
    tv = new TableView(document.getElementById('mvTable'), {
      cols: ENERGY_COLS, rows: rows, dateCol: 0, search: true,
      searchPlaceholder: 'Search readings…',
      extraControls: '<label class="fld">Month<select id="mvMonth">' + monthOpts + '</select></label>',
      numCols: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]
    });
    tv.extraFilter = function (r) {
      if (!monthFilter) return true;
      return dateKey(r[0]) === monthFilter;
    };
    var mi = body.querySelector('#mvMonth');
    if (mi) mi.addEventListener('change', function () { monthFilter = mi.value; tv.page = 1; tv.refresh(); });
    setPagePill(live ? 'live' : 'cached', live ? 'Live · Google Sheet' : 'Cached snapshot · 2 Dec 2026');
  }
  if (snap) showData(snap.rows.slice().reverse(), false);
  else body.innerHTML = loadingHTML('Loading MV readings…');
  fetchGrid(SHEETS.energy.id, '2026').then(function (g) {
    showData(g.rows, true);
  }).catch(function () {
    if (!snap) body.innerHTML = notSharedHTML('2026');
  });
}

/* ---- generic wide reading page (pump / compressor / cellar) ---- */
function renderReadingPage(opts) {
  // opts: {title, sub, sheetKey, tab, snapKey, snapCols}
  var view = document.getElementById('view');
  var snap = snapPage(opts.snapKey);
  view.innerHTML = pageHead(opts.title, opts.sub, SHEETS[opts.sheetKey].url, opts.title + ' sheet') +
    '<div id="rdBody"></div>';
  var body = document.getElementById('rdBody');
  function showData(cols, rows, live) {
    body.innerHTML = '<div id="rdTable"></div>';
    new TableView(document.getElementById('rdTable'), {
      cols: cols, rows: rows, dateCol: 0, search: true,
      searchPlaceholder: 'Search readings…'
    });
    setPagePill(live ? 'live' : 'cached', live ? 'Live · Google Sheet' : 'Cached snapshot · 2 Dec 2026');
  }
  if (snap) {
    var cols = opts.snapCols;
    showData(cols, snap.rows.slice().reverse(), false);
  } else body.innerHTML = loadingHTML('Loading ' + opts.title.toLowerCase() + '…');
  fetchGrid(SHEETS[opts.sheetKey].id, opts.tab).then(function (g) {
    showData(mergeCols(g.cols, opts.snapCols), g.rows, true);
  }).catch(function () {
    if (!snap) body.innerHTML = notSharedHTML(opts.tab);
  });
}
function renderPump() {
  renderReadingPage({ title: 'Pump Room Readings', sub: 'Daily ICW / DCW / TMT pump loads and temperatures, cooling towers, scale pit, drinking water and chiller pumps. Newest first — scroll sideways for all 60+ columns.', sheetKey: 'pump', tab: 'Sheet1', snapKey: 'pump_room', snapCols: PUMP_COLS });
}
function renderCompressor() {
  renderReadingPage({ title: 'Compressor Readings', sub: 'Daily compressor main and fan motor loads and temperatures, plus dryer motors. Newest first.', sheetKey: 'compressor', tab: 'Compressors', snapKey: 'compressor', snapCols: COMPRESSOR_COLS });
}
function renderCellar() {
  renderReadingPage({ title: 'Cellar Area Readings', sub: 'Cellar Area Daily Inspection — hydraulic units, lubrication units, air-oil unit, PQS and DM pumps. Newest first.', sheetKey: 'cellar', tab: 'Sheet1', snapKey: 'cellar', snapCols: CELLAR_COLS });
}
function renderDemo() {
  renderReadingPage({ title: 'Demo — Test Sheet', sub: 'This page reads live from the "Portal Demo — Test Sheet" Google Sheet. Edit a cell in the sheet and refresh this page — the change appears here by itself, no code change needed.', sheetKey: 'demo', tab: 'Demo Log', snapKey: 'demo', snapCols: ['Date', 'Equipment', 'Fault / Activity', 'Shift', 'Status'] });
}

/* ---- wide reading-sheet column labels (verified 2 Dec 2026, headers=1) ---- */
var PUMP_COLS = ['Date', 'ICW Pump Rated Load (A)', 'ICW Pump 1 Load (A)', 'ICW Pump 1 Temp (C)', 'ICW Pump 2 Load (A)', 'ICW Pump 2 Temp (C)', 'ICW Pump 3 Load (A)', 'ICW Pump 3 Temp (C)', 'DCW Pump Rated Load (A)', 'DCW Pump 1 Load (A)', 'DCW Pump 1 Temp (C)', 'DCW Pump 2 Load (A)', 'DCW Pump 2 Temp (C)', 'DCW Pump 3 Load (A)', 'DCW Pump 3 Temp (C)', 'TMT Pump Rated Load (A)', 'TMT Pump 1 Load (A)', 'TMT Pump 1 Temp (C)', 'TMT Pump 2 Load (A)', 'TMT Pump 2 Temp (C)', 'ICW Cooling Tower Rated Load (A)', 'ICW CT 1 Load (A)', 'ICW CT 1 Temp (C)', 'ICW CT 2 Load (A)', 'ICW CT 2 Temp (C)', 'DCW Cooling Tower Rated Load (A)', 'DCW CT 1 Load (A)', 'DCW CT 1 Temp (C)', 'DCW CT 2 Load (A)', 'DCW CT 2 Temp (C)', 'Scale Pit Pump Rated Load (A)', 'Scale Pit Pump 1 Load (A)', 'Scale Pit Pump 1 Temp (C)', 'Scale Pit Pump 2 Load (A)', 'Scale Pit Pump 2 Temp (C)', 'Scale Pit Pump 3 Load (A)', 'Scale Pit Pump 3 Temp (C)', 'Drinking Water Pump Rated Load (A)', 'Drinking Water Pump 1 Load (A)', 'Drinking Water Pump 1 Temp (C)', 'Drinking Water Pump 2 Load (A)', 'Drinking Water Pump 2 Temp (C)', 'Chiller CT Fan Rated Load (A)', 'Chiller CT Fan Load (A)', 'Chiller CT Fan Temp (C)', 'Chiller cooling water Pump Rated Load (A)', 'Chiller cooling water Pump 1 Load (A)', 'Chiller cooling water Pump 1 Temp (C)', 'Chiller cooling water Pump 2 Load (A)', 'Chiller cooling water Pump 2 Temp (C)', 'Chiller cooling water Pump 3 Load (A)', 'Chiller cooling water Pump 3 Temp (C)', 'Chilled Water Pump 11kW Rated Load (A)', 'Chilled Water Pump 11kW 1 Load (A)', 'Chilled Water Pump 11kW 1 Temp (C)', 'Chilled Water Pump 11kW 2 Load (A)', 'Chilled Water Pump 11kW 2 Temp (C)', 'Chilled Water Pump 7.5kW Rated Load (A)', 'Chilled Water Pump 7.5kW 1 Load (A)', 'Chilled Water Pump 7.5kW 1 Temp (C)', 'Chilled Water Pump 7.5kW 2 Load (A)', 'Chilled Water Pump 7.5kW 2 Temp (C)', 'Entry BY', 'Review'];
var COMPRESSOR_COLS = ['Date', 'Compressor Main Motor Power (kW)', 'Compressor Main Motor Rated Load (A)', 'Compressor 1 Main Motor Running Load (A)', 'Compressor 1 Main Motor Temperature (C)', 'Compressor Fan motor Power (kW)', 'Compressor Fan motor Rated Load (A)', 'Compressor 1 Fan motor 1 Running Load (A)', 'Compressor 1 Fan motor 1 Temperature (C)', 'Compressor 1 Fan motor 2 Running Load (A)', 'Compressor 1 Fan motor 2 Temperature (C)', 'Compressor 2 Main Motor Running Load (A)', 'Compressor 2 Main Motor Temperature (C)', 'Compressor 2 Fan motor 1 Running Load (A)', 'Compressor 2 Fan motor 1 Temperature (C)', 'Compressor 2 Fan motor 2 Running Load (A)', 'Compressor 2 Fan motor 2 Temperature (C)', 'Compressor 3 Main Motor Running Load (A)', 'Compressor 3 Main Motor Temperature (C)', 'Compressor 3 Fan motor 1 Running Load (A)', 'Compressor 3 Fan motor 1 Temperature (C)', 'Compressor 3 Fan motor 2 Running Load (A)', 'Compressor 3 Fan motor 2 Temperature (C)', 'Dryer Motor Power (kW)', 'Dryer Motor Rated Ampere (A)', 'Dryer Motor 1 Ampere (A)', 'Dryer Motor 1 Temperature (C)', 'Dryer Motor 2 Ampere (A)', 'Dryer Motor 2 Temperature (C)', 'Dryer Motor 3 Ampere (A)', 'Dryer Motor 3 Temperature (C)', 'Entry BY', 'Review', 'Email'];
var CELLAR_COLS = ['Date', 'Hydraulic Unit 1 Rated Load (A)', 'Hydraulic Unit 1 Pump 1 Load (A)', 'Hydraulic Unit 1 Pump 1 Temp (C)', 'Hydraulic Unit 1 Pump 2 Load (A)', 'Hydraulic Unit 1 Pump 2 Temp (C)', 'Hydraulic Unit 1 Recycle Pump Load (A)', 'Hydraulic Unit 1 Recycle Pump Temp (C)', 'Hydraulic Unit 2 Rated Load (A)', 'Hydraulic Unit 2 Pump 1 Load (A)', 'Hydraulic Unit 2 Pump 1 Temp (C)', 'Hydraulic Unit 2 Pump 2 Load (A)', 'Hydraulic Unit 2 Pump 2 Temp (C)', 'Hydraulic Unit 2 Pump 3 Load (A)', 'Hydraulic Unit 2 Pump 3 Temp (C)', 'Hydraulic Unit 2 Recycle Pump Load (A)', 'Hydraulic Unit 2 Recycle Pump Temp (C)', 'Lubrication Unit 1 Rated Load (A)', 'Lubrication Unit 1 Pump 1 Load (A)', 'Lubrication Unit 1 Pump 1 Temp (C)', 'Lubrication Unit 1 Pump 2 Load (A)', 'Lubrication Unit 1 Pump 2 Temp (C)', 'Lubrication Unit 1 Pump 3 Load (A)', 'Lubrication Unit 1 Pump 3 Temp (C)', 'Lubrication Unit 2 Rated Load (A)', 'Lubrication Unit 2 Pump 1 Load (A)', 'Lubrication Unit 2 Pump 1 Temp (C)', 'Lubrication Unit 2 Pump 2 Load (A)', 'Lubrication Unit 2 Pump 2 Temp (C)', 'Lubrication Unit 2 Pump 3 Load (A)', 'Lubrication Unit 2 Pump 3 Temp (C)', 'Air-Oil Unit Rated Load (A)', 'Air-Oil Unit Pump 1 Load (A)', 'Air-Oil Unit Pump 1 Temp (C)', 'Air-Oil Unit Pump 2 Load (A)', 'Air-Oil Unit Pump 2 Temp (C)', 'PQS Rated Load (A)', 'PQS Pump 1 Load (A)', 'PQS Pump 1 Temp (C)', 'PQS Pump 2 Load (A)', 'PQS Pump 2 Temp (C)', 'PQS Pump 3 Load (A)', 'PQS Pump 3 Temp (C)', 'ET Coil DM Pump Rated Load (A)', 'ET Coil DM Pump 1 Load (A)', 'ET Coil DM Pump 1 Temp (C)', 'ET Coil DM Pump 2 Load (A)', 'ET Coil DM Pump 2 Temp (C)', 'ET PSU DM Pump Rated Load (A)', 'ET PSU DM Pump 1 Load (A)', 'ET PSU DM Pump 1 Temp (C)', 'ET PSU DM Pump 2 Load (A)', 'ET PSU DM Pump 2 Temp (C)', 'Elind PSU DM Pump Rated Load (A)', 'Elind PSU DM Pump 1 Load (A)', 'Elind PSU DM Pump 1 Temp (C)', 'Entry BY', 'Review'];

/* ================= CHECKLISTS ================= */
function dayTabs(prefix, extra) {
  var t = (extra || []).slice();
  for (var d = 1; d <= 31; d++) t.push(String(d));
  return t;
}
function renderChecklists() {
  var view = document.getElementById('view');
  var sources = [
    { name: 'EOT Cranes', key: 'eot', tabs: ['DEC 26', 'Cranes maintanance record '], snapKey: 'checklists_eot', snapTab: 0, relabel: function (cols) { cols[0] = 'S.No'; cols[1] = 'Description'; for (var i = 4; i < cols.length && i < 35; i++) cols[i] = String(i - 3); } },
    { name: 'Motor Vibration', key: 'motorvib', tabs: dayTabs('', ['Stand Motors Vibration', 'RHF Checklist 008']), snapKey: 'checklists_motorvib', snapTab: 0 },
    { name: 'Utility (June)', key: 'juneutil', tabs: ['Utility Area Vibration and Temp', '19-Sept-26'].concat(dayTabs('', []).slice(1)), snapKey: 'checklists_juneutil', snapTab: 0 }
  ];
  var curSource = 0, curTab = 0;
  view.innerHTML = pageHead('Checklists', 'Daily inspection checklists. These sheets are form-style — title rows, DATE / SHIFT fields and day columns — so they are shown as they are in the sheet, in a scrollable grid.', null, null) +
    '<div id="ckSources"></div><div id="ckTabs"></div><div id="ckBody"></div>';
  var srcEl = document.getElementById('ckSources');
  var tabEl = document.getElementById('ckTabs');
  var body = document.getElementById('ckBody');

  function showData(cols, rows, live) {
    body.innerHTML = '<div id="ckTable"></div>';
    new TableView(document.getElementById('ckTable'), { cols: cols, rows: rows, search: true, searchPlaceholder: 'Search checklist…' });
    setPagePill(live ? 'live' : 'cached', live ? 'Live · Google Sheet' : 'Cached snapshot · 2 Dec 2026');
  }
  function loadTab() {
    var src = sources[curSource], tab = src.tabs[curTab];
    tabEl.innerHTML = subTabsHTML(src.tabs, curTab, 'cktab');
    bindSubTabs(tabEl, function (i) { curTab = i; loadTab(); });
    var isSnap = src.snapKey && curTab === src.snapTab;
    var snap = isSnap ? snapPage(src.snapKey) : null;
    if (snap) {
      // snapshot rows already include the header row as first row
      var proc = processGrid(snap.rows, { headerRow: 0, relabel: src.relabel });
      showData(proc.cols, proc.rows, false);
    } else body.innerHTML = loadingHTML('Loading ' + tab + '…');
    fetchGrid(SHEETS[src.key].id, tab, { relabel: src.relabel }).then(function (g) {
      if (!g.cols.length && !g.rows.length) {
        body.innerHTML = '<div class="empty-state"><strong>No tabular data in this tab.</strong>The tab “' + esc(tab) + '” returned no rows — it may be a chart or an empty form.</div>';
        setPagePill('live', 'Live · Google Sheet');
        return;
      }
      showData(g.cols, g.rows, true);
    }).catch(function () {
      if (!snap) body.innerHTML = notSharedHTML(tab);
    });
  }
  srcEl.innerHTML = subTabsHTML(sources.map(function (s) { return s.name; }), 0, 'cksrc');
  bindSubTabs(srcEl, function (i) { curSource = i; curTab = 0; loadTab(); });
  loadTab();
}

/* ================= GREASING ================= */
function renderGreasing() {
  var view = document.getElementById('view');
  var tabs = ['Greasing list', 'Bearing list ', 'Bearing Changing Activity'];
  var tabNames = ['Greasing list', 'Bearing list', 'Bearing Changing Activity'];
  view.innerHTML = pageHead('Greasing Activity', 'Greasing for motors (2026) — areas, motor groups, bearing numbers, grease type and greasing dates — plus the bearing list and bearing-changing activity.', SHEETS.greasing.url, 'Greasing Activity sheet') +
    subTabsHTML(tabNames, 0, 'grease') + '<div id="grBody"></div>';
  var body = document.getElementById('grBody');
  var snap = snapPage('greasing');
  /* Greasing list tab: the sheet's header row leaves several cells blank.
     Names below are the portal's best read of the sheet (3 Dec 2026):
     A=S.No, D=Qty, I/J=grease qty DE/NDE, K=interval, L/M=last-used qty,
     N=First Greasing Date (O/P are Second/Third Greasing Date). */
  function greasingRelabel(cols) {
    if (!cols[0]) cols[0] = 'S.No';
    if (!cols[3]) cols[3] = 'Qty';
    if (!cols[8]) cols[8] = 'Grease Qty DE (g)';
    if (!cols[9]) cols[9] = 'Grease Qty NDE (g)';
    if (!cols[10]) cols[10] = 'Interval (hrs)';
    if (!cols[11]) cols[11] = 'Used DE (g)';
    if (!cols[12]) cols[12] = 'Used NDE (g)';
    if (!cols[13]) cols[13] = 'First Greasing Date';
  }
  function showData(cols, rows, live) {
    body.innerHTML = '<div id="grTable"></div>';
    new TableView(document.getElementById('grTable'), { cols: cols, rows: rows, search: true, searchPlaceholder: 'Search area, motor, bearing…' });
    setPagePill(live ? 'live' : 'cached', live ? 'Live · Google Sheet' : 'Cached snapshot · 2 Dec 2026');
  }
  function loadTab(idx) {
    var tab = tabs[idx];
    var relabel = idx === 0 ? greasingRelabel : null;
    if (idx === 0 && snap) {
      var proc = processGrid(snap.rows, { headerRow: 0, relabel: relabel });
      showData(proc.cols, proc.rows, false);
    } else body.innerHTML = loadingHTML('Loading ' + tabNames[idx] + '…');
    fetchGrid(SHEETS.greasing.id, tab, { relabel: relabel }).then(function (g) {
      showData(g.cols, g.rows, true);
    }).catch(function () {
      if (!(idx === 0 && snap)) body.innerHTML = notSharedHTML(tab);
    });
  }
  bindSubTabs(view, function (i) { loadTab(i); });
  loadTab(0);
}

/* ================= PREVENTIVE LOGS ================= */
function renderPreventive() {
  var view = document.getElementById('view');
  var snap = snapPage('preventive');
  view.innerHTML = pageHead('Preventive Logs', 'Maintenance Activity Data — preventive work logged by location and machine. (The portal’s banner on this page reads “Log Sheet”; this section is the preventive-maintenance log.)', SHEETS.preventive.url, 'Preventive Logs sheet') +
    '<div id="pvBody"></div>';
  var body = document.getElementById('pvBody');
  function showData(cols, rows, live) {
    body.innerHTML = '<div id="pvTable"></div>';
    new TableView(document.getElementById('pvTable'), {
      cols: cols, rows: rows, dateCol: 0, search: true, searchPlaceholder: 'Search location, machine, description…',
      filters: [{ label: 'Location', col: 1 }]
    });
    setPagePill(live ? 'live' : 'cached', live ? 'Live · Google Sheet' : 'Cached snapshot · 2 Dec 2026');
  }
  if (snap) {
    var proc = processGrid(snap.rows, { headerRow: 0, relabel: function (cols) { if (!cols[0]) cols[0] = 'Date'; } });
    showData(proc.cols, proc.rows, false);
  } else body.innerHTML = loadingHTML('Loading preventive logs…');
  fetchGrid(SHEETS.preventive.id, 'Sheet1', { relabel: function (cols) { if (!cols[0]) cols[0] = 'Date'; } }).then(function (g) {
    showData(g.cols, g.rows, true);
  }).catch(function () {
    if (!snap) body.innerHTML = notSharedHTML('Sheet1');
  });
}

/* ================= REPORTS (index) ================= */
function renderReports() {
  var view = document.getElementById('view');
  view.innerHTML = pageHead('Reports', 'All reports and activity links in one place — the same index the portal’s Reports and Activities pages provide.', null, null) +
    '<h2 class="section-title">Reports</h2><div class="link-grid">' +
    '<a class="link-card" href="#/log-sheet"><h3><span>›</span> Log Sheet</h3><p>Complaint Form — faults, activities and repairs.</p></a>' +
    '<a class="link-card" href="#/checklists"><h3><span>›</span> Checklists</h3><p>EOT cranes, motor vibration and utility checklists.</p></a>' +
    '<a class="link-card" href="#/downtime"><h3><span>›</span> Downtime Report</h3><p>Monthly downtime totals and the detail log.</p></a>' +
    '<a class="link-card" href="#/rca"><h3><span>›</span> RCA Report</h3><p>Root Cause Analysis records.</p></a>' +
    '<a class="link-card" href="#/pr-status"><h3><span>›</span> PR Status</h3><p>Purchase requests — approved, pending, received.</p></a>' +
    '<a class="link-card" href="#/move-order"><h3><span>›</span> Move Order Status</h3><p>Move order issuance, need-to-PR and item codes.</p></a>' +
    '</div>' +
    '<h2 class="section-title">Activities</h2><div class="link-grid">' +
    '<a class="link-card" href="#/log-sheet"><h3><span>›</span> Log Sheet</h3><p>Daily log of faults and activities.</p></a>' +
    '<a class="link-card" href="#/checklists"><h3><span>›</span> Checklists</h3><p>Daily inspection checklists.</p></a>' +
    '<a class="link-card" href="#/log-sheet"><h3><span>›</span> Tasks</h3><p>Tasks are tracked in the Log Sheet — there is no separate Tasks page on the portal.</p></a>' +
    '</div>';
  setPagePill('live', 'Live · Google Sheet');
  setTopPill('live', 'Live · Google Sheet');
}

/* ================= DOWNTIME ================= */
function renderDowntime() {
  var view = document.getElementById('view');
  var snapM = snapPage('downtime_monthly'), snapD = snapPage('downtime_detail');
  view.innerHTML = pageHead('Downtime Report', 'Electrical downtime — monthly totals and the day-by-day detail log. Newest first; search by equipment or reason.', SHEETS.downtime.url, 'Downtime sheet') +
    '<div id="dtChart">' + barChartHTML(DOWNTIME_MONTHLY.map(function (m) { return { label: m[0].slice(0, 3), value: m[1] }; }), { title: 'Total DT (mins) vs. Month', sub: 'From the Monthly tab. Total: ' + DOWNTIME_MONTHLY.reduce(function (a, m) { return a + m[1]; }, 0).toLocaleString('en-US') + ' mins.' }) + '</div>' +
    '<div id="dtBody"></div>';
  var body = document.getElementById('dtBody');
  function showData(rows, live) {
    body.innerHTML = '<div id="dtTable"></div>';
    new TableView(document.getElementById('dtTable'), {
      cols: DT_DETAIL_COLS, rows: rows, dateCol: 0, search: true,
      searchPlaceholder: 'Search equipment, reason, fault…',
      filters: [{ label: 'Month', col: 1 }, { label: 'Equipment', col: 4 }]
    });
    setPagePill(live ? 'live' : 'cached', live ? 'Live · Google Sheet' : 'Cached snapshot · 2 Dec 2026');
  }
  if (snapD) showData(snapD.rows.slice().reverse(), false);
  else body.innerHTML = loadingHTML('Loading downtime detail…');
  fetchGrid(SHEETS.downtime.id, 'Downtime detail').then(function (g) {
    showData(g.rows, true);
  }).catch(function () {
    if (!snapD) body.innerHTML = notSharedHTML('Downtime detail');
  });
  fetchGrid(SHEETS.downtime.id, 'Monthly', { headerRow: 0 }).then(function (g) {
    var items = [];
    g.rows.forEach(function (r) {
      var m = String(r[0] || '').trim(), v = num(r[1]);
      if (m && v > 0 && MONTHS_FULL.indexOf(m) !== -1) items.push({ label: m.slice(0, 3), value: v });
    });
    if (items.length >= 6) {
      var tot = items.reduce(function (a, x) { return a + x.value; }, 0);
      // The user may have navigated away while the sheet was loading.
      var dc = document.getElementById('dtChart');
      if (dc) dc.innerHTML = barChartHTML(items, { title: 'Total DT (mins) vs. Month', sub: 'From the Monthly tab. Total: ' + tot.toLocaleString('en-US') + ' mins.' });
    }
  }).catch(function () { /* keep snapshot chart */ });
}

/* ================= RCA ================= */
function renderRCA() {
  var view = document.getElementById('view');
  var snap = snapPage('rca');
  view.innerHTML = pageHead('RCA Report', 'Root Cause Analysis — date, shift, timings, downtime and the cause behind each breakdown. Search by equipment or date.', SHEETS.rca.url, 'RCA sheet') +
    '<div id="rcaBody"></div>';
  var body = document.getElementById('rcaBody');
  function showData(cols, rows, live) {
    body.innerHTML = '<div id="rcaTable"></div>';
    new TableView(document.getElementById('rcaTable'), {
      cols: cols, rows: rows, dateCol: 0, search: true, searchPlaceholder: 'Search equipment, date…',
      filters: [{ label: 'Shift', col: 1 }]
    });
    setPagePill(live ? 'live' : 'cached', live ? 'Live · Google Sheet' : 'Cached snapshot · 2 Dec 2026');
  }
  if (snap) {
    var proc = processGrid(snap.rows, { headerRow: 1, relabel: function (cols) { if (!cols[8]) cols[8] = 'Sr No'; } });
    showData(proc.cols, proc.rows, false);
  } else body.innerHTML = loadingHTML('Loading RCA records…');
  fetchGrid(SHEETS.rca.id, 'ORIGINAL', { relabel: function (cols) { if (!cols[8]) cols[8] = 'Sr No'; } }).then(function (g) {
    showData(g.cols, g.rows, true);
  }).catch(function () {
    if (!snap) body.innerHTML = notSharedHTML('ORIGINAL');
  });
}

/* ================= PR STATUS ================= */
function renderPR() {
  var view = document.getElementById('view');
  var tabs = ['PR', 'Service PR', 'Gate Pass'];
  var snap = snapPage('pr_status');
  view.innerHTML = pageHead('PR Status', 'Purchase requests — what is approved & received, approved & pending, or rejected. Summary counts update live from the PR sheet.', SHEETS.pr.url, 'PR Status sheet') +
    subTabsHTML(tabs, 0, 'pr') + '<div id="prCards"></div><div id="prBody"></div>';
  var body = document.getElementById('prBody');
  var cardsEl = document.getElementById('prCards');
  function countsHTML(counts, total) {
    function c(k) { return counts[k] || 0; }
    return '<div class="cards" style="grid-template-columns:repeat(5,1fr)">' +
      '<div class="card"><span class="card-label">Total PRs</span><span class="card-num">' + total.toLocaleString('en-US') + '</span><span class="card-hint">Rows in the PR tab</span></div>' +
      '<div class="card"><span class="card-label">Approved &amp; Received</span><span class="card-num ok">' + c('Approved & Received').toLocaleString('en-US') + '</span><span class="card-hint">PR done</span></div>' +
      '<div class="card"><span class="card-label">Approved &amp; Recieved*</span><span class="card-num ok">' + c('Approved & Recieved').toLocaleString('en-US') + '</span><span class="card-hint">*as spelled in the sheet — also PR done</span></div>' +
      '<div class="card"><span class="card-label">Approved &amp; Pending</span><span class="card-num warn">' + c('Approved & Pending').toLocaleString('en-US') + '</span><span class="card-hint">Awaiting receipt</span></div>' +
      '<div class="card"><span class="card-label">Approved &amp; Rejected</span><span class="card-num bad">' + c('Approved & Rejected').toLocaleString('en-US') + '</span><span class="card-hint">Rejected</span></div>' +
      '</div>';
  }
  function countStatus(rows, colIdx) {
    var counts = {};
    rows.forEach(function (r) {
      var s = String(r[colIdx] == null ? '' : r[colIdx]).trim();
      if (s) counts[s] = (counts[s] || 0) + 1;
    });
    return counts;
  }
  function showData(cols, rows, live, tabIdx) {
    body.innerHTML = '<div id="prTable"></div>';
    var stCol = -1;
    cols.forEach(function (c, i) { if (/status/i.test(c)) stCol = i; });
    var tvOpts = { cols: cols, rows: rows, search: true, searchPlaceholder: 'Search description, item code, PR #…' };
    if (stCol >= 0) tvOpts.filters = [{ label: 'Status', col: stCol }];
    var tv = new TableView(document.getElementById('prTable'), tvOpts);
    if (tabIdx === 0) cardsEl.innerHTML = countsHTML(countStatus(rows, stCol >= 0 ? stCol : 5), rows.length);
    else cardsEl.innerHTML = '';
    // status badges: post-process badges in the status column
    setPagePill(live ? 'live' : 'cached', live ? 'Live · Google Sheet' : 'Cached snapshot · 2 Dec 2026');
  }
  function loadTab(idx) {
    var tab = tabs[idx];
    if (idx === 0 && snap) {
      var proc = processGrid(snap.rows, { headerRow: 0 });
      showData(mergeCols(proc.cols, PR_COLS), proc.rows, false, 0);
    } else body.innerHTML = loadingHTML('Loading ' + tab + '…');
    fetchGrid(SHEETS.pr.id, tab).then(function (g) {
      showData(idx === 0 ? mergeCols(g.cols, PR_COLS) : g.cols, g.rows, true, idx);
    }).catch(function () {
      if (!(idx === 0 && snap)) body.innerHTML = notSharedHTML(tab);
    });
  }
  bindSubTabs(view, function (i) { loadTab(i); });
  loadTab(0);
}

/* ================= MOVE ORDER ================= */
function renderMoveOrder() {
  var view = document.getElementById('view');
  var tabs = ['ELEC-6', 'ELEC-7', 'Need to PR', 'Item Code Open', 'Sheet1'];
  var snap = snapPage('move_order');
  view.innerHTML = pageHead('Move Order Status', 'Move order issuance sheets (ELEC-6, ELEC-7), plus the two tracking tabs — “Need to PR” (what still needs a purchase request) and “Item Code Open” (which item codes still need opening).', SHEETS.moveorder.url, 'Move Order sheet') +
    subTabsHTML(tabs, 0, 'mo') + '<div id="moBody"></div>';
  var body = document.getElementById('moBody');
  function showData(cols, rows, live) {
    body.innerHTML = '<div id="moTable"></div>';
    new TableView(document.getElementById('moTable'), {
      cols: cols, rows: rows, dateCol: 0, search: true, searchPlaceholder: 'Search item code, description…',
      monoCols: [2]
    });
    setPagePill(live ? 'live' : 'cached', live ? 'Live · Google Sheet' : 'Cached snapshot · 2 Dec 2026');
  }
  function loadTab(idx) {
    var tab = tabs[idx];
    if (idx === 0 && snap) {
      var proc = processGrid(snap.rows, { headerRow: 0, relabel: function (cols) { if (!cols[0]) cols[0] = 'Date'; if (!cols[1]) cols[1] = 'Move Order #'; if (!cols[4]) cols[4] = 'Qty'; if (!cols[5]) cols[5] = 'Amount'; if (!cols[6]) cols[6] = 'Rate'; if (!cols[7]) cols[7] = 'PR Status'; } });
      showData(proc.cols, proc.rows, false);
    } else body.innerHTML = loadingHTML('Loading ' + tab + '…');
    fetchGrid(SHEETS.moveorder.id, tab, { relabel: function (cols) { if (tab === 'ELEC-6' || tab === 'ELEC-7') { if (!cols[0]) cols[0] = 'Date'; if (!cols[1]) cols[1] = 'Move Order #'; if (!cols[4]) cols[4] = 'Qty'; if (!cols[5]) cols[5] = 'Amount'; if (!cols[6]) cols[6] = 'Rate'; if (!cols[7]) cols[7] = 'PR Status'; } } }).then(function (g) {
      showData(g.cols, g.rows, true);
    }).catch(function () {
      if (!(idx === 0 && snap)) body.innerHTML = notSharedHTML(tab);
    });
  }
  bindSubTabs(view, function (i) { loadTab(i); });
  loadTab(0);
}

/* ================= SPARE MANAGEMENT ================= */
/* Reuses the Master Spare List dashboard logic (repo pclwaqas786-ctrl/master-spare-list):
   search (description + item code), Equipment-area/PR/Stock filters, summary
   cards, PR logic qty>=5 Stock OK else PR-sheet lookup, 50 rows/page.
   The standalone spares site is untouched; this is the same code running inside the portal.
   CORRECTED 2 Dec 2026 (user's call): the item list is the 26 EQUIPMENT TABS
   of the Master Spare List sheet — NOT the Chart of Inventory. The Chart is
   the store's MIXED inventory (it lists non-electrical stock such as welding
   electrodes, aluminium bricks and ramming machines), so it must never be the
   item list. Every equipment tab is an electrical spares list for one area;
   quantity and locator come from the tab itself (VLOOKUP from the Chart) and
   PR status is computed from quantity + the PR sheet. The Chart stays the
   backing store for qty/locator only, never the item list. Rows whose Item
   Code cell holds placeholder text ('Item code need to open', 'NF', 'Need To
   Be Open') or a truncated code are not items yet — they have no code, qty 0
   and no locator — so they are left out (391 such rows on 2 Dec 2026; they
   belong to the 'Item Code Open' workflow). Sheet32 (Drawing Items) carries
   no item codes at all, so it contributes no items. */
/* [sheet tab, display name, desc col, qty col, code col, loc col, header rows]
   Column positions verified live 2 Dec 2026; Sheet30 has no header row. */
var SP_TABS = [
  ['Sheet30', 'General Electrical', 0, 4, 1, 2, 0],
  ['PT MOTORS UPDATED', 'PT Motors', 0, 2, 3, 4, 1],
  ['PT DRIVES UPDATED', 'PT Drives', 0, 1, 2, 3, 1],
  ['PT INSTRUMENTS', 'PT Instruments', 0, 1, 2, 3, 1],
  ['ELIND IH', 'ELIND IH', 0, 1, 2, 3, 1],
  ['ET IH UPDATED', 'ET IH', 1, 2, 3, 5, 1],
  ['RHF KATHURIYA DRIVES', 'RHF Kathuriya Drives', 0, 1, 2, 3, 1],
  ['RHF INSTRUMENTS', 'RHF Instruments', 0, 2, 3, 5, 1],
  ['RHF PLC CARDS', 'RHF PLC Cards', 0, 1, 2, 3, 1],
  ['RHF MCC', 'RHF MCC', 0, 1, 2, 3, 1],
  ['CRANES SPARES', 'Crane Spares', 0, 1, 2, 3, 1],
  ['Sheet31', 'Crane Spares (Working)', 0, 1, 2, 3, 1],
  ['CRANES MAGNET PANEL', 'Crane Magnet Panel', 0, 1, 2, 3, 1],
  ['CRANE NEWSHED MAGNET', 'Crane Newshed Magnet', 0, 1, 2, 4, 1],
  ['COMPRESSOR SPARES', 'Compressor Spares', 0, 1, 2, 3, 1],
  ['Chiller Area', 'Chiller Area', 0, 1, 2, 3, 1],
  ['BM SUN BISTRA', 'BM Sun Bistra', 0, 1, 2, 3, 1],
  ['BM BOLONG', 'BM Bolong', 0, 1, 2, 3, 1],
  ['CNC/LATHE', 'CNC / Lathe', 0, 1, 2, 3, 1],
  ['Water Complex', 'Water Complex', 0, 1, 2, 3, 1],
  ['WTP', 'WTP', 0, 1, 2, 3, 1],
  ['Scale Pit Panel', 'Scale Pit Panel', 0, 1, 2, 3, 1],
  ['AC Items List', 'AC Items', 0, 1, 2, 4, 1],
  ['GENERAL SPARES', 'General Spares', 0, 1, 2, 3, 1],
  ['Sheet32', 'Drawing Items (IT-UK)', 1, 5, 6, 8, 1],
  ['Store physical Quantity sheet', 'Store Physical Qty', 0, 1, 2, 5, 1]
];
/* Store item-code shape: 10400-0000027987-20-0000-0000. Anything else in the
   code column (placeholder text, truncated codes) is not an item code. */
var SP_CODE_RE = /^\d{5}-\d{10}-\d{2}-\d{4}-\d{4}$/;
var spState = {
  items: [], source: 'loading', updatedAt: null,
  q: '', tab: 'all', status: 'all', stock: 'all', sort: 'desc-asc', page: 1
};
function spCellVal(row, i) { var c = row.c && row.c[i]; return c ? c.v : null; }
function spPrStatusFor(qty, code, prMap) {
  if (qty >= 5) return 'Stock OK';
  var s = prMap.get((code || '').trim());
  if (s === 'Approved & Received' || s === 'Approved & Recieved') return 'PR Done';
  if (s === 'Approved & Pending') return 'PR Pending';
  return 'PR Needed';
}
function spBuildItemsFromTabs(tabGrids, prMap) {
  // One item per code across all 26 tabs. Tabs are processed in SP_TABS order
  // so the first description/quantity wins (a code's tab quantities agree in
  // ~99% of cases — they are the same VLOOKUP); locators are unioned and every
  // area that lists the code is kept.
  var byCode = new Map();
  tabGrids.forEach(function (tg) {
    var t = tg.spec; // [sheetTab, display, descCol, qtyCol, codeCol, locCol, headerRows]
    var rows = tg.rows;
    for (var i = t[6]; i < rows.length; i++) {
      var r = rows[i];
      var code = String(spCellVal(r, t[4]) == null ? '' : spCellVal(r, t[4])).trim();
      if (!SP_CODE_RE.test(code)) continue;
      var desc = String(spCellVal(r, t[2]) == null ? '' : spCellVal(r, t[2])).trim();
      var qty = num(spCellVal(r, t[3]));
      var loc = String(spCellVal(r, t[5]) == null ? '' : spCellVal(r, t[5])).trim();
      var it = byCode.get(code);
      if (!it) { it = { code: code, desc: desc, qty: qty, locs: [], areas: [] }; byCode.set(code, it); }
      if (!it.desc && desc) it.desc = desc;
      if (loc && loc !== 'None' && it.locs.indexOf(loc) === -1) it.locs.push(loc);
      if (it.areas.indexOf(t[1]) === -1) it.areas.push(t[1]);
    }
  });
  var items = [];
  byCode.forEach(function (it) {
    it.loc = it.locs.join('; ');
    // PR status is computed from quantity + the live PR sheet. The PR column
    // inside the equipment tabs is a copy of this rule and lags behind it
    // (105 of 858 tab values were stale on 2 Dec 2026), so the PR sheet wins.
    it.status = spPrStatusFor(it.qty, it.code, prMap);
    items.push(it);
  });
  return items;
}
function spLoadPRMap() {
  return gviz(SHEETS.pr.id, 'PR').then(function (table) {
    var m = new Map();
    (table.rows || []).forEach(function (r) {
      var code = (spCellVal(r, 1) || '').toString().trim();
      var st = (spCellVal(r, 5) || '').toString().trim();
      if (code && st && !m.has(code)) m.set(code, st);
    });
    return m;
  }).catch(function () { return new Map(); });
}
function spLoadSnapshot() {
  return fetch('spares-snapshot.json').then(function (res) {
    if (!res.ok) throw new Error('snapshot missing');
    return res.json();
  }).then(function (snap) {
    spState.items = (snap.rows || []).map(function (r) {
      var qty = num(r[2]);
      return { code: String(r[0]), desc: String(r[1] || ''), qty: qty,
        loc: String(r[3] || ''), areas: String(r[4] || '').split('; ').filter(Boolean),
        status: r[5] || spPrStatusFor(qty, String(r[0]), new Map()) };
    });
    spState.source = 'cached';
    spState.updatedAt = snap.generated ? new Date(snap.generated + 'T00:00:00+05:00') : null;
    return true;
  });
}
function spLoadLive() {
  var CONC = 6, idx = 0;
  var grids = new Array(SP_TABS.length);
  function next() {
    if (idx >= SP_TABS.length) return Promise.resolve();
    var i = idx++;
    var t = SP_TABS[i];
    return gviz(SHEETS.spares.id, t[0]).then(function (table) {
      grids[i] = { spec: t, rows: table.rows || [] };
    }).catch(function () { /* tab unreadable: skip silently */ })
      .then(next);
  }
  var workers = [];
  for (var i = 0; i < CONC; i++) workers.push(next());
  return Promise.all(workers.concat([spLoadPRMap()])).then(function (res) {
    var prMap = res[res.length - 1];
    spState.items = spBuildItemsFromTabs(grids.filter(Boolean), prMap);
    spState.source = 'live';
    spState.updatedAt = new Date();
    return true;
  });
}
function spAreaOptions() {
  var sel = document.getElementById('spfTab');
  if (!sel) return;
  var counts = {};
  spState.items.forEach(function (it) {
    it.areas.forEach(function (a) { counts[a] = (counts[a] || 0) + 1; });
  });
  var cur = sel.value;
  var names = Object.keys(counts).sort();
  sel.innerHTML = '<option value="all">All areas</option>' + names.map(function (n) {
    return '<option value="' + esc(n) + '">' + esc(n) + ' (' + counts[n] + ')</option>';
  }).join('');
  if (names.indexOf(cur) !== -1) sel.value = cur;
  else { sel.value = 'all'; spState.tab = 'all'; }
}
function spStockLevel(it) {
  if (it.qty >= 5) return 'in';
  if (it.qty > 0) return 'low';
  return 'out';
}
function spFiltered() {
  var q = spState.q.trim().toLowerCase();
  var out = spState.items.filter(function (it) {
    if (spState.tab !== 'all' && it.areas.indexOf(spState.tab) === -1) return false;
    if (spState.status !== 'all' && it.status !== spState.status) return false;
    if (spState.stock !== 'all' && spStockLevel(it) !== spState.stock) return false;
    if (q && it.desc.toLowerCase().indexOf(q) === -1 && it.code.toLowerCase().indexOf(q) === -1) return false;
    return true;
  });
  var s = spState.sort;
  out.sort(function (a, b) {
    if (s === 'qty-desc') return b.qty - a.qty;
    if (s === 'qty-asc') return a.qty - b.qty;
    if (s === 'status') return a.status.localeCompare(b.status) || a.desc.localeCompare(b.desc);
    if (s === 'code') return a.code.localeCompare(b.code);
    return a.desc.localeCompare(b.desc);
  });
  return out;
}
function spBadgeClass(st) {
  return st === 'Stock OK' ? 'ok' : st === 'PR Done' ? 'done' : st === 'PR Pending' ? 'pending' : 'needed';
}
function spRender() {
  var el = function (id) { return document.getElementById(id); };
  if (!el('spTbody')) return;
  var tot = spState.items.length, inn = 0, low = 0, out = 0, pn = 0, pd = 0, pp = 0;
  spState.items.forEach(function (it) {
    if (it.qty >= 5) inn++; else if (it.qty > 0) low++; else out++;
    if (it.status === 'PR Needed') pn++;
    else if (it.status === 'PR Done') pd++;
    else if (it.status === 'PR Pending') pp++;
  });
  el('spTotal').textContent = tot.toLocaleString('en-US');
  el('spIn').textContent = inn.toLocaleString('en-US');
  el('spLow').textContent = low.toLocaleString('en-US');
  el('spOut').textContent = out.toLocaleString('en-US');
  el('spPrNeeded').textContent = pn.toLocaleString('en-US');
  el('spPrDone').textContent = pd.toLocaleString('en-US');
  el('spPrPending').textContent = pp.toLocaleString('en-US');
  var list = spFiltered();
  var pages = Math.max(1, Math.ceil(list.length / 50));
  if (spState.page > pages) spState.page = pages;
  var start = (spState.page - 1) * 50;
  var slice = list.slice(start, start + 50);
  var maxQty = 0;
  spState.items.forEach(function (it) { if (it.qty > maxQty) maxQty = it.qty; });
  if (maxQty <= 0) maxQty = 1;
  var tb = el('spTbody');
  if (!slice.length) {
    tb.innerHTML = '<tr class="empty-row"><td colspan="6">No items match these filters. Try clearing the search or a filter.</td></tr>';
  } else {
    tb.innerHTML = slice.map(function (it) {
      var pct = Math.min(100, (it.qty / Math.max(5, Math.min(maxQty, 50))) * 100);
      var barCls = it.qty >= 5 ? 'ok' : it.qty > 0 ? 'low' : 'out';
      var areas = it.areas.length ? it.areas.slice(0, 2).join(', ') + (it.areas.length > 2 ? ' +' + (it.areas.length - 2) : '') : '—';
      return '<tr><td class="desc">' + esc(it.desc) + '</td>' +
        '<td class="code" data-code="' + esc(it.code) + '" title="Click to copy item code">' + esc(it.code) + '</td>' +
        '<td class="num"><span class="qty-cell"><span class="qty-num">' + (Number.isInteger(it.qty) ? it.qty.toLocaleString('en-US') : it.qty.toLocaleString('en-US', { maximumFractionDigits: 2 })) + '</span>' +
        '<span class="qty-bar"><i class="' + barCls + '" style="width:' + pct + '%"></i></span></span></td>' +
        '<td class="loc">' + esc(it.loc || '—') + '</td>' +
        '<td class="area">' + esc(areas) + '</td>' +
        '<td><span class="badge ' + spBadgeClass(it.status) + '">' + esc(it.status) + '</span></td></tr>';
    }).join('');
  }
  el('spResultCount').textContent = list.length.toLocaleString('en-US') + ' item' + (list.length === 1 ? '' : 's') +
    (list.length ? ' · showing ' + (start + 1).toLocaleString('en-US') + '–' + Math.min(start + 50, list.length).toLocaleString('en-US') : '');
  var pg = el('spPager');
  var html = '<button type="button" id="spPgPrev"' + (spState.page <= 1 ? ' disabled' : '') + '>← Prev</button>' +
    '<span class="pg-info">Page ' + spState.page + ' of ' + pages.toLocaleString('en-US') + '</span>';
  var win = [], from = Math.max(1, spState.page - 2), to = Math.min(pages, spState.page + 2);
  if (from > 1) { win.push(1); if (from > 2) win.push('…'); }
  for (var p = from; p <= to; p++) win.push(p);
  if (to < pages) { if (to < pages - 1) win.push('…'); win.push(pages); }
  win.forEach(function (p) {
    if (p === '…') html += '<span class="pg-info">…</span>';
    else html += '<button type="button" data-page="' + p + '"' + (p === spState.page ? ' class="cur"' : '') + '>' + p + '</button>';
  });
  html += '<button type="button" id="spPgNext"' + (spState.page >= pages ? ' disabled' : '') + '>Next →</button>';
  pg.innerHTML = html;
  var prev = document.getElementById('spPgPrev'), nxt = document.getElementById('spPgNext');
  if (prev) prev.onclick = function () { if (spState.page > 1) { spState.page--; spRender(); } };
  if (nxt) nxt.onclick = function () { if (spState.page < pages) { spState.page++; spRender(); } };
  pg.querySelectorAll('[data-page]').forEach(function (b) {
    b.onclick = function () { spState.page = parseInt(b.getAttribute('data-page'), 10); spRender(); };
  });
  document.querySelectorAll('#sparesCards .card').forEach(function (c) {
    var f = c.getAttribute('data-filter');
    var active = (f === 'all' && spState.status === 'all' && spState.stock === 'all') ||
      (f === 'in' && spState.stock === 'in') || (f === 'low' && spState.stock === 'low') ||
      (f === 'out' && spState.stock === 'out') ||
      (f === 'pr-needed' && spState.status === 'PR Needed') ||
      (f === 'pr-done' && spState.status === 'PR Done') ||
      (f === 'pr-pending' && spState.status === 'PR Pending');
    c.classList.toggle('active', !!active);
  });
}
function spBind() {
  var search = document.getElementById('spSearch');
  var clearBtn = document.getElementById('spClearSearch');
  var deb;
  search.addEventListener('input', function () {
    clearBtn.hidden = !search.value;
    clearTimeout(deb);
    deb = setTimeout(function () { spState.q = search.value; spState.page = 1; spRender(); }, 180);
  });
  clearBtn.addEventListener('click', function () {
    search.value = ''; spState.q = ''; clearBtn.hidden = true; spState.page = 1; spRender(); search.focus();
  });
  function sel(id, key) {
    document.getElementById(id).addEventListener('change', function (e) {
      spState[key] = e.target.value; spState.page = 1; spRender();
    });
  }
  sel('spfTab', 'tab'); sel('spfStatus', 'status'); sel('spfStock', 'stock');
  document.getElementById('spfSort').addEventListener('change', function (e) { spState.sort = e.target.value; spRender(); });
  document.querySelectorAll('#sparesCards .card').forEach(function (c) {
    c.addEventListener('click', function () {
      var f = c.getAttribute('data-filter');
      spState.status = 'all'; spState.stock = 'all';
      if (f === 'in') spState.stock = 'in';
      else if (f === 'low') spState.stock = 'low';
      else if (f === 'out') spState.stock = 'out';
      else if (f === 'pr-needed') spState.status = 'PR Needed';
      else if (f === 'pr-done') spState.status = 'PR Done';
      else if (f === 'pr-pending') spState.status = 'PR Pending';
      document.getElementById('spfStatus').value = spState.status;
      document.getElementById('spfStock').value = spState.stock;
      spState.page = 1; spRender();
    });
  });
  document.getElementById('spTbody').addEventListener('click', function (e) {
    var td = e.target.closest('td.code');
    if (!td) return;
    var code = td.getAttribute('data-code');
    function done() { td.classList.add('copied'); td.textContent = code + ' ✓ copied'; setTimeout(function () { td.classList.remove('copied'); td.textContent = code; }, 1200); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, function () { });
  });
  document.getElementById('spRefreshBtn').addEventListener('click', function () { spBoot(true); });
}
function spBoot(isRefresh) {
  function setPill() {
    if (spState.source === 'live') setPagePill('live', 'Live · Google Sheet');
    else setPagePill('cached', 'Cached snapshot · 2 Dec 2026');
    var upd = document.getElementById('spUpdatedAt');
    if (upd && spState.updatedAt) upd.textContent = 'Last updated: ' + spState.updatedAt.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  spLoadSnapshot().then(function () { setPill(); spAreaOptions(); spState.page = 1; spRender(); })
    .catch(function () { /* snapshot unavailable; live may still work */ });
  spLoadLive().then(function () { setPill(); spAreaOptions(); spState.page = 1; spRender(); })
    .catch(function () { /* live unavailable; keep the snapshot */ });
}
function renderSpares() {
  var view = document.getElementById('view');
  view.innerHTML = pageHead('Spare Management', 'Rolling Mill — Electrical Spares. The department’s 26 equipment lists in one place — one list per area — with stock, locator and PR status, live from the Google Sheet. (The portal spells this “Spare Management”; the sheet and the standalone site call it “Spare Managment”.)', SHEETS.spares.url, 'Master Spare List RM-Elec') +
    '<section class="hero"><div><p class="hero-sub">Search by description or item code. Every item comes from the 26 equipment tabs of the Master Spare List — PT Motors, PT Drives, RHF PLC Cards, Crane Spares, General Spares and the rest — with live quantity and locator from the store and PR status from the PR sheet. The Chart of Inventory is the store’s mixed inventory (it also lists non-electrical stock), so it is never the item list here — only electrical spares appear.</p></div>' +
    '<div class="hero-actions"><button class="btn btn-outline" id="spRefreshBtn" type="button">Refresh data</button></div></section>' +
    '<div class="filters"><div class="search-box"><input id="spSearch" type="search" placeholder="Search description or item code…" autocomplete="off" aria-label="Search spare parts"><button id="spClearSearch" class="clear-btn" title="Clear search" hidden>&times;</button></div></div>' +
    '<section class="cards seven" id="sparesCards" aria-label="Summary">' +
    '<button class="card" data-filter="all" type="button"><span class="card-label">Total items</span><span class="card-num" id="spTotal">—</span><span class="card-hint">Show all</span></button>' +
    '<button class="card" data-filter="in" type="button"><span class="card-label">In stock</span><span class="card-num ok" id="spIn">—</span><span class="card-hint">Qty 5 or more</span></button>' +
    '<button class="card" data-filter="low" type="button"><span class="card-label">Low stock</span><span class="card-num warn" id="spLow">—</span><span class="card-hint">Qty under 5</span></button>' +
    '<button class="card" data-filter="out" type="button"><span class="card-label">Out of stock</span><span class="card-num bad" id="spOut">—</span><span class="card-hint">Qty 0</span></button>' +
    '<button class="card" data-filter="pr-needed" type="button"><span class="card-label">PR needed</span><span class="card-num bad" id="spPrNeeded">—</span><span class="card-hint">Needs a purchase request</span></button>' +
    '<button class="card" data-filter="pr-done" type="button"><span class="card-label">PR done</span><span class="card-num info" id="spPrDone">—</span><span class="card-hint">Approved &amp; received</span></button>' +
    '<button class="card" data-filter="pr-pending" type="button"><span class="card-label">PR pending</span><span class="card-num warn" id="spPrPending">—</span><span class="card-hint">Approved, awaiting receipt</span></button>' +
    '</section>' +
    '<section class="filters" aria-label="Filters">' +
    '<label class="fld">Equipment area<select id="spfTab"><option value="all">All areas</option></select></label>' +
    '<label class="fld">PR status<select id="spfStatus"><option value="all">All statuses</option><option>Stock OK</option><option>PR Needed</option><option>PR Done</option><option>PR Pending</option></select></label>' +
    '<label class="fld">Stock level<select id="spfStock"><option value="all">Any quantity</option><option value="in">In stock (5+)</option><option value="low">Low stock (under 5)</option><option value="out">Out of stock (0)</option></select></label>' +
    '<label class="fld">Sort by<select id="spfSort"><option value="desc-asc">Description (A–Z)</option><option value="qty-desc">Quantity (high → low)</option><option value="qty-asc">Quantity (low → high)</option><option value="status">PR status</option></select></label>' +
    '<span class="result-count" id="spResultCount"></span></section>' +
    '<section class="table-card"><div class="table-wrap sp-table-wrap"><table id="spTbl"><thead><tr><th>Description</th><th>Item code</th><th class="num">On hand</th><th>Locator</th><th>Area</th><th>PR status</th></tr></thead>' +
    '<tbody id="spTbody"><tr class="loading-row"><td colspan="6">Loading the master list…</td></tr></tbody></table></div><div class="pager" id="spPager"></div></section>' +
    '<p class="src" style="font-size:12.5px;color:var(--faint)"><span id="spUpdatedAt"></span></p>';
  setPagePill('cached', 'Cached snapshot · 2 Dec 2026');
  spBind();
  if (spState.items.length) { spAreaOptions(); spRender(); spLoadLive().then(function () { spAreaOptions(); spRender(); setPagePill('live', 'Live · Google Sheet'); }).catch(function () {}); }
  else spBoot(false);
}

/* ================= HISTORY CARDS ================= */
var HIST_RM_TABS = ['AC', 'Work Order', 'Copper Plant', 'Store', 'Kathuria', 'RHF', 'IH', 'ELIND', 'Solar', 'Scrapyard', 'Mill', 'Cooling Bed', 'Handling Area', 'EOT cranes & Transfer Trolley', 'Compressor room', 'Water complex-RO-Scale Pit-WTP', 'Transformers', 'CNCRoll ShopLaithe'];
var HIST_002_TABS = ['Sheet1', 'RHF', 'Cranes', 'Utility', 'Compressor', 'Cellar', 'RM', 'IM', 'FM', 'CB', 'MS', 'HA', 'Bundle Transfer', 'Binding Machine', 'ET IH', 'Elind IH', 'Solar', 'Cu Plant', 'CNC', 'Workshop', 'DDMET', 'Transformers', 'Labour Colony', 'SMS AC', 'RM AC', 'Weightbridge AC', 'Main Office AC', 'Admin AC', 'CCTV AC', 'Grid AC', 'Solar AC'];
function renderHistory() {
  var view = document.getElementById('view');
  var sources = [
    { name: 'RM History Card', key: 'histRM', tabs: HIST_RM_TABS, defTab: 'Mill', defCols: HIST_RM_COLS, snapKey: 'history_rm_mill', snapTab: 'Mill', dateCol: 0, filters: [{ label: 'Category', col: 5 }, { label: 'Main location', col: 2 }] },
    { name: 'History card / 002', key: 'hist002', tabs: HIST_002_TABS, defTab: 'RHF', defCols: HIST_002_COLS, snapKey: 'history_002_rhf', snapTab: 'RHF', dateCol: 1, filters: [{ label: 'Category', col: 6 }, { label: 'Main location', col: 3 }] }
  ];
  var curSource = 0, curTab = sources[0].defTab;
  view.innerHTML = pageHead('History Cards', 'Equipment history cards — every fault and repair ever logged for an area, so the next breakdown starts from what was done last time. Pick a source, then an area. Newest first; search by equipment, fault or material.', null, null) +
    '<div id="hcSources"></div><div id="hcTabs"></div><div id="hcBody"></div>';
  var srcEl = document.getElementById('hcSources');
  var tabEl = document.getElementById('hcTabs');
  var body = document.getElementById('hcBody');
  function showData(cols, rows, live, dateCol) {
    body.innerHTML = '<div id="hcTable"></div>';
    new TableView(document.getElementById('hcTable'), {
      cols: cols, rows: rows, dateCol: dateCol, search: true,
      searchPlaceholder: 'Search equipment, fault, material…',
      filters: sources[curSource].filters
    });
    setPagePill(live ? 'live' : 'cached', live ? 'Live · Google Sheet' : 'Cached snapshot · 2 Dec 2026');
  }
  function loadTab() {
    var src = sources[curSource];
    tabEl.innerHTML = subTabsHTML(src.tabs, src.tabs.indexOf(curTab), 'hctab');
    bindSubTabs(tabEl, function (i) { curTab = src.tabs[i]; loadTab(); });
    var snap = (curTab === src.snapTab) ? snapPage(src.snapKey) : null;
    if (snap) showData(src.defCols, snap.rows.slice().reverse(), false, src.dateCol);
    else body.innerHTML = loadingHTML('Loading ' + curTab + ' history…');
    fetchGrid(SHEETS[src.key].id, curTab).then(function (g) {
      showData(mergeCols(g.cols, src.defCols), g.rows, true, src.dateCol);
    }).catch(function () {
      if (!snap) body.innerHTML = notSharedHTML(curTab);
    });
  }
  srcEl.innerHTML = subTabsHTML(sources.map(function (s) { return s.name; }), 0, 'hcsrc');
  bindSubTabs(srcEl, function (i) { curSource = i; curTab = sources[i].defTab; loadTab(); });
  loadTab();
}

/* ================= SOPs ================= */
var SOPS = [
  {t:'SOP FOR PREVENTING TORCH CUTTING / WELDING IN FRONT OF HMDs & LOOPSCANNERS', f:'01-torch-cutting-hmd.jpg'},
  {t:'SOP FOR STAND WITHDRAWL', f:'02-stand-withdrawl.jpg'},
  {t:'SOP FOR STAND INSERTION', f:'03-stand-insertion.jpg'},
  {t:'SOP BEFORE STARTING RHF', f:'04-before-starting-rhf.jpg'},
  {t:'SOP FOR PQS PUMPS', f:'05-pqs-pumps.jpg'},
  {t:'SOP FOR Heat Gap', f:'06-heat-gap.jpg'},
  {t:'SOP FOR ET IH', f:'07-et-ih.jpg'},
  {t:'SOP FOR Elind IH', f:'08-elind-ih.jpg'},
  {t:'SOP FOR BOLONG BINDING MACHINE WIRE FEEDING', f:'09-bolong-binding.jpg'},
  {t:'SOP FOR WELDING NEAR SENSTIVE ELECTRONIC EQUIPMENT', f:'10-welding-sensitive-equipment.jpg'},
  {t:'SOP FOR STAFF SAFETY', f:'11-staff-safety.jpg'},
  {t:'SOP FOR Resuming the Supply', f:'12-resuming-supply.jpg'},
  {t:'SOP FOR MILL PULPITS', f:'13-mill-pulpits.jpg'},
  {t:'SOP FOR CRANES MAINTANANCE', f:'14-cranes-maintenance.jpg'},
  {t:'SOP FOR Breakdown', f:'15-breakdown.jpg'}
];
function sopCard(s, i) {
  return '<button class="sop-card" onclick="openSop(' + i + ')">' +
    '<span class="sop-thumb"><img src="sops/thumbs/' + s.f + '" alt="' + esc(s.t) + '" loading="lazy"></span>' +
    '<span class="sop-title">' + esc(s.t) + '</span>' +
    '<span class="sop-hint">Tap to view full SOP</span></button>';
}
function renderSOPs() {
  var view = document.getElementById('view');
  view.innerHTML = pageHead('SOPs', 'Standard Operating Procedures for the E&I Department — Naveena Steel Rolling Mill. Tap any SOP to read it.', null, null) +
    '<div class="toolbar"><input id="sopSearch" type="search" placeholder="Search SOPs… (e.g. crane, RHF, safety)" oninput="filterSops(this.value)" autocomplete="off"></div>' +
    '<div class="sop-grid" id="sopGrid">' + SOPS.map(sopCard).join('') + '</div>' +
    '<div class="sop-empty" id="sopEmpty" style="display:none"><div class="empty-state"><strong>No SOP matches that search.</strong>Try a different word.</div></div>' +
    '<div class="sop-lightbox" id="sopBox" style="display:none" onclick="if(event.target===this)closeSop()">' +
      '<div class="sop-box-inner"><div class="sop-box-head"><span id="sopBoxTitle"></span>' +
      '<span><a id="sopBoxFull" href="#" target="_blank" rel="noopener">Open full size</a> &nbsp;·&nbsp; <button class="sop-close" onclick="closeSop()">Close ✕</button></span></div>' +
      '<img id="sopBoxImg" src="" alt=""></div></div>';
  setPagePill('', '15 SOPs · Naveena Steel Rolling Mill');
}
function filterSops(q) {
  q = (q || '').toLowerCase().trim();
  var grid = document.getElementById('sopGrid');
  var shown = 0;
  var html = '';
  SOPS.forEach(function(s, i) {
    if (!q || s.t.toLowerCase().indexOf(q) !== -1) { html += sopCard(s, i); shown++; }
  });
  grid.innerHTML = html;
  document.getElementById('sopEmpty').style.display = shown ? 'none' : 'block';
}
function openSop(i) {
  var s = SOPS[i];
  document.getElementById('sopBoxTitle').textContent = s.t;
  document.getElementById('sopBoxFull').href = 'sops/' + s.f;
  var img = document.getElementById('sopBoxImg');
  img.src = 'sops/' + s.f;
  img.alt = s.t;
  document.getElementById('sopBox').style.display = 'flex';
  document.body.style.overflow = 'hidden';
}
function closeSop() {
  document.getElementById('sopBox').style.display = 'none';
  document.getElementById('sopBoxImg').src = '';
  document.body.style.overflow = '';
}


/* ================= ISO IMPROVEMENT (7 Dec 2026 assessment) =================
   Maintenance excellence programme started 7 Dec 2026.
   Verdict: system exists, audit evidence is weak (2/5).
   Live freshness panel reads the same sheets as the activity pages;
   gap register / action plan / KPI targets are the 7 Dec 2026 assessment
   (full report: Maintenance-ISO-Gap-Report-Action-Plan-07Dec2026).
   Action status is saved in this browser only (localStorage) for the
   weekly review; it does not write to any sheet. */
var ISO_GAPS = [
  ['Daily readings discipline', 'Pump / Compressor / Cellar stopped 24 Nov 2026; December blank', 'ISO 9001 7.1.3, 9.1', 1],
  ['Data validation', '07 Dec MV row: all KWH negative (INC -97,510,000); blank IDs, year-0002 date in Log Sheet', 'ISO 9001 7.5, 9.1', 1],
  ['Temperature monitoring', 'Pump temperature "-" almost all year; Compressor temperature 0.0', 'ISO 9001 7.1.3; ISO 55001', 1],
  ['Checklists / document control', 'December EOT checklist blank; header still "MONTH: JUNE 2022"; vibration sheets blank templates', 'ISO 9001 7.5', 1],
  ['Preventive maintenance', 'Preventive Logs: 12 entries only (Aug-Sep); no due-date system, PM compliance not measurable', 'ISO 9001 7.1.3; ISO 55001', 1],
  ['Greasing / lubrication', 'Last greasing 27 Mar 2026; 2nd/3rd greasing dates empty; no next-due control', 'ISO 55001', 1],
  ['Downtime & root cause', 'Root Cause 51%, Verified By 71%, Downtime 0% in Log Sheet; downtime detail stopped after Sep', 'ISO 9001 10.2', 2],
  ['Asset register & criticality', 'Generic equipment names ("Instruments", "Equipments"); no tag IDs, no A/B/C class', 'ISO 55001', 2],
  ['Calibration', 'No calibration register on the portal (instrument / last / next due)', 'ISO 9001 7.1.5', 2],
  ['Abnormal action closure', '29 abnormal Pump Room readings on 27 dates, no recorded action closure', 'ISO 9001 10.2', 1],
  ['Safety records (PTW / LOTO)', 'No PTW / LOTO records visible on the portal', 'ISO 45001', 2],
  ['Energy performance', 'Only kWh recorded; no EnPI (kWh/ton) or baseline', 'ISO 50001', 2],
  ['Spares / PR control', '38 PRs pending; Location 6% filled; no min/max or PR ageing', 'ISO 9001 7.1.3', 3],
  ['Condition monitoring', 'Vibration checklist blank, no ISO 20816 limits; no thermography records', 'ISO 20816; ISO 55001', 2]
];
var ISO_ACTIONS = [
  ['Correct 07 Dec MV row (negative KWH); re-verify 03 + 07 Dec energy figures', 'Incharge', '08 Dec 2026', 'Urgent'],
  ['Restart daily entry: Pump / Compressor / Cellar, from today, no back-dating; record actual temperature', 'Incharge', '08 Dec 2026', 'Urgent'],
  ['Start December EOT checklist today; fix month header; sign daily; explain 01-07 Dec blank, no retrospective ticking', 'Incharge', '08 Dec 2026', 'Urgent'],
  ['Data validation: block negative KWH, dropdowns for Equipment/Category/Status, mandatory temperature + Entry By', 'Electrical team', '31 Dec 2026', 'High'],
  ['Weekly Abnormal Summary review: action, owner, closure date for every abnormal reading (29 flagged first)', 'Line Manager', 'Weekly from 14 Dec 2026', 'High'],
  ['Document control: doc number, revision, date, owner, approval on every sheet; remove JUNE 2022 header', 'Electrical team', '31 Dec 2026', 'High'],
  ['Calibration register: every meter/instrument, last calibration, next due, certificate reference', 'Incharge', '15 Jan 2027', 'High'],
  ['Weekly 30-min maintenance review: PM compliance, abnormal actions, PR ageing, top-5 downtime; minutes recorded', 'Line Manager', 'Weekly from 14 Dec 2026', 'High'],
  ['Asset register: tag ID, location, A/B/C criticality; Log Sheet uses tag IDs instead of generic names', 'Electrical team', '28 Feb 2027', 'Medium'],
  ['PM task list per critical asset with frequency + due-date system; PM compliance reported monthly', 'Incharge', '28 Feb 2027', 'High'],
  ['Revive greasing route: grease type/qty/interval, auto next-due date per bearing point', 'Incharge', '31 Jan 2027', 'Medium'],
  ['Vibration route with ISO 20816 limits; monthly thermography of electrical panels', 'Electrical team', '28 Feb 2027', 'Medium'],
  ['Downtime coding 100%: equipment + fault + action + minutes; Root Cause and Verified By mandatory', 'Incharge', '31 Jan 2027', 'High'],
  ['Spares control: min/max for critical spares, Location filled, monthly PR ageing report', 'Electrical team', '31 Jan 2027', 'Medium'],
  ['Portal work-order flow: complaint - work order - assign - complete - verify - close, time-stamped', 'Electrical team', '30 Jun 2027', 'Medium'],
  ['Condition monitoring on A-class pumps/compressors/IH: online vibration + temperature, alarms defined', 'Line Manager', '30 Jun 2027', 'Low'],
  ['Energy EnPI: kWh per ton of production, baseline, monthly comparison', 'Electrical team', '31 Mar 2027', 'Medium'],
  ['Internal audit of maintenance records + training/competence matrix', 'Line Manager', '30 Jun 2027', 'Medium']
];
var ISO_KPIS = [
  ['PM compliance', '90%+', 'Not measurable - no due-date system'],
  ['Planned work ratio', '80%+', 'Not measurable - no work-order system'],
  ['Reactive work ratio', 'Below 10%', 'Not measurable'],
  ['Schedule compliance', 'About 90%', 'Not measurable'],
  ['Daily reading compliance', '100%', '0% since 24 Nov 2026'],
  ['Checklist compliance', '100%', '0% in December (to 07 Dec)'],
  ['Abnormal action closure (7 days)', '90%+', '29 flagged, closure not recorded'],
  ['Downtime capture', '100%', '0%'],
  ['Root cause completion', '95%+', '51%'],
  ['MTBF / MTTR', 'Trend improving', 'Not measurable - downtime not recorded'],
  ['Calibration overdue', '0', 'Unknown - no register'],
  ['PR ageing >60 days', 'Reviewed 100%', '38 PRs pending, ageing not reported'],
  ['Energy EnPI (kWh/ton)', 'Trend improving', 'Not defined - only kWh recorded']
];
function isoStatusStore() {
  try { return JSON.parse(localStorage.getItem('isoActionStatus') || '{}'); }
  catch (e) { return {}; }
}
function isoSetStatus(i, v) {
  var s = isoStatusStore(); s[i] = v;
  try { localStorage.setItem('isoActionStatus', JSON.stringify(s)); } catch (e) {}
  var done = ISO_ACTIONS.filter(function (_, j) { return s[j] === 'Done'; }).length;
  var el = document.getElementById('isoProgress');
  if (el) el.textContent = done + ' of ' + ISO_ACTIONS.length + ' actions done (status saved in this browser)';
}
function isoTable(head, rowsHtml) {
  return '<div class="table-card"><div class="table-wrap iso-wrap"><table>' +
    '<thead><tr>' + head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead>' +
    '<tbody>' + rowsHtml + '</tbody></table></div></div>';
}
function renderISO() {
  var view = document.getElementById('view');
  var store = isoStatusStore();
  var doneCount = ISO_ACTIONS.filter(function (_, j) { return store[j] === 'Done'; }).length;

  var gapRows = ISO_GAPS.map(function (g) {
    var badge = g[3] <= 1 ? 'needed' : (g[3] === 2 ? 'pending' : 'grey');
    return '<tr><td class="desc">' + esc(g[0]) + '</td><td>' + esc(g[1]) + '</td>' +
      '<td class="mono">' + esc(g[2]) + '</td>' +
      '<td><span class="badge ' + badge + '">' + g[3] + ' / 5</span></td></tr>';
  }).join('');

  var actRows = ISO_ACTIONS.map(function (a, i) {
    var st = store[i] || 'Not started';
    var opts = ['Not started', 'In progress', 'Done'].map(function (o) {
      return '<option' + (o === st ? ' selected' : '') + '>' + o + '</option>';
    }).join('');
    var pb = a[3] === 'Urgent' ? 'needed' : (a[3] === 'High' ? 'pending' : 'grey');
    return '<tr><td class="mono">' + (i + 1) + '</td><td>' + esc(a[0]) + '</td>' +
      '<td>' + esc(a[1]) + '</td><td class="mono">' + esc(a[2]) + '</td>' +
      '<td><span class="badge ' + pb + '">' + esc(a[3]) + '</span></td>' +
      '<td><select class="iso-status" onchange="isoSetStatus(' + i + ', this.value)">' + opts + '</select></td></tr>';
  }).join('');

  var kpiRows = ISO_KPIS.map(function (k) {
    return '<tr><td class="desc">' + esc(k[0]) + '</td><td>' + esc(k[1]) + '</td><td>' + esc(k[2]) + '</td></tr>';
  }).join('');

  view.innerHTML = pageHead('ISO Improvement',
    'Maintenance excellence programme started 07 Dec 2026. Assessment against ISO 9001, ISO 55001, ISO 45001 and ISO 50001, using the portal\u2019s own records as evidence. Full report: Maintenance ISO Gap Report & Action Plan (07 Dec 2026).',
    null, null) +
    '<div class="cards">' +
      '<div class="card"><span class="card-label">Overall rating</span><span class="card-num warn">2 / 5</span><span class="card-hint">System exists - audit evidence is weak</span></div>' +
      '<div class="card"><span class="card-label">Gaps identified</span><span class="card-num bad">14</span><span class="card-hint">7 of them rated 1/5 (critical)</span></div>' +
      '<div class="card"><span class="card-label">Abnormal readings</span><span class="card-num bad">29</span><span class="card-hint">On 27 dates, closure not recorded</span></div>' +
      '<div class="card"><span class="card-label">Action plan</span><span class="card-num info">18</span><span class="card-hint" id="isoProgress">' + doneCount + ' of 18 actions done (status saved in this browser)</span></div>' +
    '</div>' +
    '<div class="note"><strong>Immediate risks:</strong> 07 Dec MV row has negative KWH values; December EOT crane checklist is blank; Pump / Compressor / Cellar readings stopped 24 Nov 2026. First step at no cost: PM compliance measurement + abnormal-action closure.</div>' +
    '<h2 class="section-title">Live record freshness (from the sheets, today)</h2>' +
    '<div id="isoFresh"><div class="table-card"><div class="table-wrap iso-wrap"><table><tbody><tr class="loading-row"><td>Checking the live sheets\u2026</td></tr></tbody></table></div></div></div>' +
    '<h2 class="section-title">Gap register (07 Dec 2026 assessment)</h2>' +
    isoTable(['Area', 'Evidence from current records', 'ISO reference', 'Rating'], gapRows) +
    '<h2 class="section-title">Action plan (owners/dates proposed - to be confirmed by Line Manager)</h2>' +
    isoTable(['#', 'Action', 'Owner (proposed)', 'Target', 'Priority', 'Status'], actRows) +
    '<h2 class="section-title">KPI dashboard - targets vs current (07 Dec 2026)</h2>' +
    isoTable(['KPI', 'Target (benchmark)', 'Current'], kpiRows) +
    '<div class="note blue"><strong>Note:</strong> Records marked "reported to Incharge" become valid only when the abnormality has actually been communicated and the action is closed. Action status on this page is saved in this browser for the weekly review; the signed report remains the official record.</div>';
  setPagePill('', 'ISO programme · started 07 Dec 2026');

  /* live freshness: last entry date per activity sheet */
  var sources = [
    { label: 'Log Sheet (Plant)', key: 'log', tab: 'Plant', dateCol: 1 },
    { label: 'MV Readings', key: 'energy', tab: '2026', dateCol: 0, negCheck: true },
    { label: 'Pump Room Readings', key: 'pump', tab: 'Sheet1', dateCol: 0 },
    { label: 'Compressor Readings', key: 'compressor', tab: 'Compressors', dateCol: 0 },
    { label: 'Cellar Area Readings', key: 'cellar', tab: 'Sheet1', dateCol: 0 },
    { label: 'Preventive Logs', key: 'preventive', tab: 'Sheet1', dateCol: 0 }
  ];
  Promise.all(sources.map(function (s) {
    return fetchGrid(SHEETS[s.key].id, s.tab).then(function (g) {
      var last = null, lastRow = null;
      g.rows.forEach(function (r) {
        var d = parseDate(r[s.dateCol]);
        if (d && d.getFullYear() >= 2026 && (!last || d > last)) { last = d; lastRow = r; }
      });
      var alert = '';
      if (s.negCheck && lastRow) {
        var neg = [2, 4, 6, 8, 10, 12, 14].some(function (c) { return num(lastRow[c]) < 0; });
        if (neg) alert = 'Latest row has NEGATIVE KWH - correct before reporting';
      }
      return { label: s.label, last: last, alert: alert };
    }).catch(function () { return { label: s.label, last: null, alert: 'Could not read sheet' }; });
  })).then(function (res) {
    var el = document.getElementById('isoFresh');
    if (!el) return;
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var rows = res.map(function (r) {
      if (!r.last) return '<tr><td class="desc">' + esc(r.label) + '</td><td colspan="3">' + esc(r.alert || 'No dated entries') + '</td></tr>';
      var days = Math.round((today - r.last) / 86400000);
      var badge = days <= 1 ? 'ok' : (days <= 7 ? 'pending' : 'needed');
      var status = days <= 0 ? 'Current' : (days === 1 ? '1 day old' : days + ' days stale');
      return '<tr><td class="desc">' + esc(r.label) + '</td>' +
        '<td class="mono">' + r.last.getDate() + ' ' + MONTHS_SHORT[r.last.getMonth()] + ' ' + r.last.getFullYear() + '</td>' +
        '<td><span class="badge ' + badge + '">' + status + '</span></td>' +
        '<td>' + esc(r.alert) + '</td></tr>';
    }).join('');
    el.innerHTML = isoTable(['Record', 'Last entry', 'Freshness', 'Alert'], rows);
    setPagePill('live', 'Live · Google Sheets');
  });
}

/* ================= boot ================= */
buildNav();
router();

