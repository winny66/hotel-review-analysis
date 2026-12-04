// STAGE 1 - Parsing del CSV, controlli di qualità, limitatore e campioni (discovery / validazione)
const cfg = $('Config').first().json;
const buf = await this.helpers.getBinaryDataBuffer(0, 'data');
let raw = buf.toString('utf8');
if (raw.charCodeAt(0) === 0xFEFF) raw = raw.slice(1);

// ---------- utilità ----------
function detectDelimiter(text) {
  const head = text.slice(0, 5000).split(/\r?\n/)[0] || '';
  const c = { ',': 0, ';': 0, '\t': 0 };
  let q = false;
  for (const ch of head) { if (ch === '"') q = !q; else if (!q && c[ch] !== undefined) c[ch]++; }
  return Object.entries(c).sort((a, b) => b[1] - a[1])[0][0];
}
function parseCSV(text, d) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === d) { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(f); f = ''; rows.push(row); row = [];
    } else f += ch;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}
function fmix(h) { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; }
function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return fmix(h); }
const strip = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const MONTHS = { jan:1,gen:1,ene:1,feb:2,fev:2,mar:3,apr:4,abr:4,avr:4,may:5,mag:5,mai:5,mei:5,jun:6,giu:6,jul:7,lug:7,aug:8,ago:8,aou:8,sep:9,set:9,oct:10,out:10,ott:10,nov:11,dec:12,dic:12,dez:12 };
function monthFromWord(w) {
  w = strip(w).toLowerCase();
  if (w.startsWith('juil')) return 7; if (w.startsWith('juin')) return 6;
  return MONTHS[w.slice(0, 3)] || null;
}
const NULLISH = /^(nan|null|none|n\/a|na|-|undefined)$/i;
function validYM(y, m) { return y >= 1990 && y <= 2100 && (m === null || (m >= 1 && m <= 12)); }
function parseYM(s) {
  if (s === null || s === undefined) return null;
  s = String(s).trim(); if (!s || NULLISH.test(s)) return null;
  let m, y, mo = null;
  if ((m = s.match(/(?<!\d)((?:19|20)\d{2})[-\/.](\d{1,2})(?!\d)/))) { y = +m[1]; mo = +m[2]; }
  else if ((m = s.match(/(?<!\d)(\d{1,2})[-\/.]((?:19|20)\d{2})(?!\d)/))) { mo = +m[1]; y = +m[2]; }
  else {
    const words = s.match(/[A-Za-zÀ-ÿ]{3,}/g) || [];
    for (const w of words) { const x = monthFromWord(w); if (x) { mo = x; break; } }
    const ym = s.match(/(?<!\d)((?:19|20)\d{2})(?!\d)/);
    if (ym) y = +ym[1];
    else { const y2 = s.match(/[A-Za-zÀ-ÿ]{3,}[-\s'’]*(\d{2})\s*$/); if (y2 && mo) y = 2000 + +y2[1]; }
  }
  if (!y || !validYM(y, mo)) return null;
  return { year: y, month: mo };
}
function parsePublished(s) {
  if (s === null || s === undefined) return null;
  s = String(s).trim(); if (!s || NULLISH.test(s)) return null;
  let m = s.match(/(?<!\d)((?:19|20)\d{2})-(\d{2})-(\d{2})/);
  if (m) return { year: +m[1], month: +m[2], day: +m[3] };
  m = s.match(/^(\d{1,2})[\/.](\d{1,2})[\/.]((?:19|20)\d{2})/);
  if (m) { const a = +m[1], b = +m[2]; if (a > 12) return { year: +m[3], month: b, day: a }; if (b > 12) return { year: +m[3], month: a, day: b }; return null; } // ambiguo -> non interpretato
  const d = new Date(s);
  if (!isNaN(d)) return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  const p = parseYM(s); if (p && p.month) return { year: p.year, month: p.month, day: null };
  return null;
}
const pct = (a, b) => b ? Math.round(1000 * a / b) / 10 : 0;
function quantile(arr, q) { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y); const p = (a.length - 1) * q; const lo = Math.floor(p), hi = Math.ceil(p); return a[lo] + (a[hi] - a[lo]) * (p - lo); }

// ---------- parsing ----------
const delim = detectDelimiter(raw);
const table = parseCSV(raw, delim);
if (table.length < 2) throw new Error('CSV vuoto o non leggibile: ' + cfg.csvPath);
const header = table[0].map(h => String(h).replace(/^﻿/, '').trim());
const EXPECTED = ['review_id', 'title', 'rating', 'travelDate', 'publishedDate', 'text'];
const idx = {};
for (const e of EXPECTED) { const i = header.findIndex(h => h.toLowerCase() === e.toLowerCase()); if (i >= 0) idx[e] = i; }
const missingCols = EXPECTED.filter(e => idx[e] === undefined);
if (missingCols.length) throw new Error('Colonne mancanti nel CSV: ' + missingCols.join(', ') + '. Intestazione trovata: ' + header.join(' | '));

const excluded = []; const seen = new Set(); const valid = [];
let badRating = 0, travelMissing = 0, travelUnparsable = 0, pubMissing = 0, pubUnparsable = 0, textMissing = 0, shortText = 0, noisy = 0, ctrl = 0;
const dataRows = table.slice(1);
for (let r = 0; r < dataRows.length; r++) {
  const row = dataRows[r];
  const get = k => (row[idx[k]] === undefined ? '' : String(row[idx[k]]));
  const id = get('review_id').trim();
  if (!id) { excluded.push({ row: r + 2, review_id: null, reason: 'review_id mancante' }); continue; }
  if (seen.has(id)) { excluded.push({ row: r + 2, review_id: id, reason: 'review_id duplicato (mantenuta la prima occorrenza)' }); continue; }
  const cleaner = s => { const c = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ''); if (c !== s) ctrl++; return c.replace(/\s+/g, ' ').trim(); };
  const title = cleaner(get('title')); const text = cleaner(get('text'));
  if (!title && !text) { excluded.push({ row: r + 2, review_id: id, reason: 'titolo e testo vuoti: nulla da classificare' }); seen.add(id); continue; }
  seen.add(id);
  if (!text) textMissing++;
  if (text && text.length < 30) shortText++;
  if (/<\/?[a-z][^>]*>|https?:\/\//i.test(text)) noisy++;
  let rating = parseFloat(get('rating').replace(',', '.'));
  if (!(rating >= 1 && rating <= 5)) { rating = null; badRating++; }
  const tRaw = get('travelDate').trim(), pRaw = get('publishedDate').trim();
  const t = parseYM(tRaw), p = parsePublished(pRaw);
  if (!tRaw || NULLISH.test(tRaw)) travelMissing++; else if (!t) travelUnparsable++;
  if (!pRaw || NULLISH.test(pRaw)) pubMissing++; else if (!p) pubUnparsable++;
  let lag = null;
  if (t && t.month && p) lag = (p.year * 12 + p.month) - (t.year * 12 + t.month);
  valid.push({
    review_id: id, title, text, rating,
    travel_raw: tRaw || null, travel_year: t ? t.year : null, travel_month: t ? t.month : null,
    published_raw: pRaw || null, published_year: p ? p.year : null, published_month: p ? p.month : null,
    lag_months: lag
  });
}

// ---------- limitatore + campioni (deterministici, indipendenti dall'ordine del file) ----------
const seed = String(cfg.seed);
const maxN = Number(cfg.maxRecords) || 0;
const byHash = [...valid].sort((a, b) => hash(seed + ':' + a.review_id) - hash(seed + ':' + b.review_id) || (a.review_id < b.review_id ? -1 : 1));
let selectedIds;
if (maxN > 0 && maxN < valid.length) selectedIds = new Set(byHash.slice(0, maxN).map(r => r.review_id));
else selectedIds = new Set(valid.map(r => r.review_id));
const reviews = valid.filter(r => selectedIds.has(r.review_id));      // ordine originale del file
const order = byHash.filter(r => selectedIds.has(r.review_id));        // ordine pseudo-casuale riproducibile
const n = reviews.length;
const discN = Math.min(Number(cfg.discoverySampleSize), Math.floor(n * 0.5));
const valN = Math.min(Number(cfg.validationSampleSize), Math.floor(n * 0.25));
const discoveryIds = order.slice(0, discN).map(r => r.review_id);
const validationIds = order.slice(discN, discN + valN).map(r => r.review_id);
const runLabel = (maxN > 0 && maxN < valid.length) ? 'test_' + maxN : 'full';

const lens = reviews.map(r => r.text.length);
const qc = {
  csv_path: cfg.csvPath, delimiter_detected: delim === '\t' ? 'TAB' : delim, columns_found: header,
  rows_in_file: dataRows.length, rows_excluded: excluded.length, excluded_rows: excluded,
  rows_valid: valid.length, rows_selected_after_limiter: n, limiter_maxRecords: maxN, run_label: runLabel,
  rating_invalid_or_missing: badRating,
  travelDate: { missing: travelMissing, unparsable: travelUnparsable, usable: valid.length - travelMissing - travelUnparsable, usable_pct: pct(valid.length - travelMissing - travelUnparsable, valid.length) },
  publishedDate: { missing: pubMissing, unparsable: pubUnparsable, usable: valid.length - pubMissing - pubUnparsable, usable_pct: pct(valid.length - pubMissing - pubUnparsable, valid.length) },
  text: { empty_text_with_title: textMissing, shorter_than_30_chars: shortText, with_html_or_urls: noisy, with_control_chars_removed: ctrl,
          length_chars: { min: Math.min(...lens), p50: quantile(lens, .5), p90: quantile(lens, .9), max: Math.max(...lens) },
          longer_than_textMaxChars: lens.filter(l => l > cfg.textMaxChars).length },
  warnings: []
};
if (dataRows.length !== 1927) qc.warnings.push(`Righe nel file: ${dataRows.length} (atteso 1927 per il dataset di riferimento).`);
if (excluded.length) qc.warnings.push(`${excluded.length} righe escluse (vedi excluded_rows).`);
if (qc.travelDate.unparsable) qc.warnings.push(`${qc.travelDate.unparsable} valori travelDate non interpretabili: verificare il formato.`);
if (qc.publishedDate.unparsable) qc.warnings.push(`${qc.publishedDate.unparsable} valori publishedDate non interpretabili (date ambigue gg/mm non interpretate).`);
qc.sampling = { seed, discovery_sample_size: discoveryIds.length, validation_sample_size: validationIds.length, rule: 'ordinamento per hash(seed:review_id); discovery = primi N; validazione = successivi M; insiemi disgiunti' };

return [{ json: { config: { ...cfg, runLabel }, qc, reviews, discoveryIds, validationIds } }];
