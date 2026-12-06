// STAGE 1 - Lettura del CSV PULITO prodotto dall'EDA (eda/review_eda.py), salvaguardie minime, limitatore e campioni.
// Pulizia, normalizzazione delle date e statistica descrittiva sono responsabilita' dell'EDA: qui NON si ripetono.
const cfg = $('Config').first().json;
const buf = await this.helpers.getBinaryDataBuffer(0, 'data');
let raw = buf.toString('utf8');
if (raw.charCodeAt(0) === 0xFEFF) raw = raw.slice(1);

// ---------- utilita' ----------
function parseCSV(text) {            // CSV standard (RFC 4180), separatore virgola come scritto dall'EDA
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; rows.push(row); row = []; }
    else f += ch;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}
function fmix(h) { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; }
function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return fmix(h); }

// ---------- lettura + controlli minimi ----------
const table = parseCSV(raw);
if (table.length < 2) throw new Error('CSV vuoto o non leggibile: ' + cfg.csvPath);
const header = table[0].map(h => String(h).replace(/^﻿/, '').trim());
const EXPECTED = ['review_id', 'title', 'rating', 'travelDate', 'publishedDate', 'text'];
const idx = {};
for (const e of EXPECTED) { const i = header.indexOf(e); if (i >= 0) idx[e] = i; }
const missingCols = EXPECTED.filter(e => idx[e] === undefined);
if (missingCols.length) throw new Error('Colonne mancanti: ' + missingCols.join(', ') + '. Il file deve essere il CSV pulito prodotto da eda/review_eda.py. Intestazione trovata: ' + header.join(' | '));

const excluded = []; const seen = new Set(); const valid = [];
let travelMissing = 0, pubMissing = 0, ratingMissing = 0;
const dataRows = table.slice(1);
for (let r = 0; r < dataRows.length; r++) {
  const row = dataRows[r];
  const get = k => (row[idx[k]] === undefined ? '' : String(row[idx[k]]).trim());
  const id = get('review_id');
  if (!id) { excluded.push({ row: r + 2, review_id: null, reason: 'review_id mancante' }); continue; }
  if (seen.has(id)) { excluded.push({ row: r + 2, review_id: id, reason: 'review_id duplicato (mantenuta la prima occorrenza)' }); continue; }
  seen.add(id);
  const title = get('title'), text = get('text');
  if (!title && !text) { excluded.push({ row: r + 2, review_id: id, reason: 'titolo e testo vuoti: nulla da classificare' }); continue; }
  const rating = /^[1-5]$/.test(get('rating')) ? Number(get('rating')) : null;   // solo informativo: mai usato per il sentiment
  if (rating === null) ratingMissing++;
  const tRaw = get('travelDate'), pRaw = get('publishedDate');
  const t = tRaw.match(/^(\d{4})-(\d{2})$/), p = pRaw.match(/^(\d{4})-(\d{2})-(\d{2})$/);   // formati fissati dall'EDA
  if (!t) travelMissing++;
  if (!p) pubMissing++;
  const ty = t ? +t[1] : null, tm = t ? +t[2] : null, py = p ? +p[1] : null, pm = p ? +p[2] : null;
  valid.push({
    review_id: id, title, text, rating,
    travel_raw: tRaw || null, travel_year: ty, travel_month: tm,
    published_raw: pRaw || null, published_year: py, published_month: pm,
    lag_months: (t && p) ? (py * 12 + pm) - (ty * 12 + tm) : null
  });
}

// ---------- limitatore + campioni (deterministici, indipendenti dall'ordine del file) ----------
const seed = String(cfg.seed);
const maxN = Number(cfg.maxRecords) || 0;
const byHash = [...valid].sort((a, b) => hash(seed + ':' + a.review_id) - hash(seed + ':' + b.review_id) || (a.review_id < b.review_id ? -1 : 1));
const limited = maxN > 0 && maxN < valid.length;
const selectedIds = new Set((limited ? byHash.slice(0, maxN) : valid).map(r => r.review_id));
const reviews = valid.filter(r => selectedIds.has(r.review_id));      // ordine originale del file
const order = byHash.filter(r => selectedIds.has(r.review_id));        // ordine pseudo-casuale riproducibile
const n = reviews.length;
const discN = Math.min(Number(cfg.discoverySampleSize), Math.floor(n * 0.5));
const valN = Math.min(Number(cfg.validationSampleSize), Math.floor(n * 0.25));
const discoveryIds = order.slice(0, discN).map(r => r.review_id);
const validationIds = order.slice(discN, discN + valN).map(r => r.review_id);
const runLabel = limited ? 'test_' + maxN : 'full';

const qc = {
  note: 'Controlli minimi sul CSV pulito dall\'EDA. Analisi di qualita\' e statistica descrittiva: vedi data/output/eda/eda_report.json.',
  csv_path: cfg.csvPath, columns_found: header,
  rows_in_file: dataRows.length, rows_excluded: excluded.length, excluded_rows: excluded,
  rows_valid: valid.length, rows_selected_after_limiter: n, limiter_maxRecords: maxN, run_label: runLabel,
  travelDate_missing: travelMissing, publishedDate_missing: pubMissing, rating_missing: ratingMissing,
  text: { longer_than_textMaxChars: reviews.filter(r => r.text.length > cfg.textMaxChars).length },
  warnings: []
};
if (excluded.length) qc.warnings.push(`${excluded.length} righe escluse (vedi excluded_rows).`);
if (travelMissing) qc.warnings.push(`${travelMissing} recensioni senza travelDate: escluse dall'analisi temporale e contate a parte.`);
qc.sampling = { seed, discovery_sample_size: discoveryIds.length, validation_sample_size: validationIds.length, rule: 'ordinamento per hash(seed:review_id); discovery = primi N; validazione = successivi M; insiemi disgiunti' };

return [{ json: { config: { ...cfg, runLabel }, qc, reviews, discoveryIds, validationIds } }];
