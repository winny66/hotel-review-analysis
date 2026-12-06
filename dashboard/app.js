'use strict';
/* Review Analytics dashboard – vanilla JS, nessuna dipendenza esterna. */
const Q = new URLSearchParams(location.search), DEMO = Q.has('demo');
const OUT = '../data/output/', EDA = OUT + 'eda/';
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r1 = x => Math.round(x * 10) / 10, pc = (a, b) => b ? r1(100 * a / b) : 0, fmt = n => n == null ? '—' : Number(n).toLocaleString('it-IT');
const SENT = { positive: 'Positivo', negative: 'Negativo', mixed: 'Misto', neutral: 'Neutro' };
const CAT = { urgency: 'Urgenza', safety: 'Sicurezza', guest_recovery: 'Recupero ospite' };
const S = { files: {}, reviews: [], tab: 'overview', page: 0, handled: {} };
try { S.handled = JSON.parse(localStorage.getItem('ra_handled') || '{}'); } catch (e) {}

/* ---------- parsing ---------- */
function parseCSV(t) {
  t = t.replace(/^﻿/, ''); const rows = []; let f = '', row = [], q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c; }
  if (f || row.length) { row.push(f); rows.push(row); }
  const h = rows.shift(); return rows.filter(r => r.length > 1).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]])));
}
async function get(url, type = 'json') { try { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) return null; return type === 'json' ? await r.json() : await r.text(); } catch (e) { return null; } }

/* ---------- caricamento ---------- */
async function boot() {
  buildTabs();
  if (location.protocol === 'file:') { setBanner('warn', 'Aperta da file: il browser non può leggere i dati automaticamente. <b>Trascina qui i file</b> (CSV pulito, *_results.json, *_taxonomy.json, *_attention_reviews.json, *_digest.md…) oppure avvia <code>python3 dashboard/serve.py</code>.'); enableDrop(); render(); return; }
  enableDrop();
  let runs = DEMO ? ['demo'] : (await get('runs.json')) || ['full', 'test_120'];
  const sel = $('#runSel'); sel.innerHTML = runs.map(r => `<option>${esc(r)}</option>`).join('') + '<option value="">solo dati EDA</option>';
  sel.onchange = () => loadRun(sel.value);
  S.files.csv = await loadReviewsCSV();
  await loadRun(DEMO ? 'demo' : runs.find(Boolean) || '', runs);
}
async function loadReviewsCSV() {
  const t = (await get(EDA + 'ritz_carlton_reviews_clean.csv', 'text')) || (await get('../data/input/ritz_carlton_reviews.csv', 'text'));
  return t ? parseCSV(t) : null;
}
async function loadRun(run) {
  const f = S.files, p = DEMO ? 'demo/demo_' : OUT + run + '_';
  f.results = f.taxonomy = f.attention = f.digest = f.aggs = f.dq = f.qa = null;
  if (run) {
    [f.results, f.taxonomy, f.attention, f.aggs, f.dq, f.qa] = await Promise.all(['results', 'taxonomy', 'attention_reviews', 'aggregations', 'data_quality', 'classification_qa'].map(n => get(p + n + '.json')));
    f.digest = DEMO ? null : await get(p + 'digest.md', 'text');
  }
  if (!f.eda) f.eda = await get(EDA + 'eda_report.json');
  if (!f.csv) f.csv = await loadReviewsCSV();
  ingest();
}
function enableDrop() {
  const dz = $('#dropzone'); dz.textContent = 'Rilascia qui i file dei risultati';
  addEventListener('dragover', e => { e.preventDefault(); dz.hidden = false; });
  addEventListener('dragleave', e => { if (!e.relatedTarget) dz.hidden = true; });
  addEventListener('drop', async e => { e.preventDefault(); dz.hidden = true; const f = S.files;
    for (const file of e.dataTransfer.files) { const n = file.name, t = await file.text();
      if (n.endsWith('results.json')) f.results = JSON.parse(t); else if (n.endsWith('taxonomy.json')) f.taxonomy = JSON.parse(t);
      else if (n.endsWith('attention_reviews.json')) f.attention = JSON.parse(t); else if (n.endsWith('aggregations.json')) f.aggs = JSON.parse(t);
      else if (n.endsWith('data_quality.json')) f.dq = JSON.parse(t); else if (n.endsWith('classification_qa.json')) f.qa = JSON.parse(t);
      else if (n.endsWith('eda_report.json')) f.eda = JSON.parse(t); else if (n.endsWith('digest.md')) f.digest = t; else if (n.endsWith('.csv')) f.csv = parseCSV(t); }
    ingest(); });
}

/* ---------- modello dati ---------- */
const ym = s => { const m = /^(\d{4})-(\d{2})/.exec(s || ''); return m ? [+m[1], +m[2]] : [null, null]; };
function ingest() {
  const f = S.files, rm = new Map((f.results || []).map(r => [String(r.review_id), r]));
  const am = new Map((f.attention || []).map(a => [String(a.review_id), a]));
  S.hasResults = rm.size > 0;
  S.taxLabel = Object.fromEntries(((f.taxonomy && f.taxonomy.aspects) || []).map(a => [a.name, a.label_it || a.name]));
  const base = f.csv || (f.results || []).map(r => ({ review_id: r.review_id }));
  S.reviews = base.map((c, i) => {
    const id = String(c.review_id || i + 1), [ty, tm] = ym(c.travelDate), [py, pm] = ym(c.publishedDate), r = rm.get(id) || null, a = am.get(id);
    const lag = ty && py ? (py - ty) * 12 + (pm - tm) : null;
    return { id, title: c.title || '', rating: c.rating ? +c.rating : null, travel: ty ? c.travelDate.slice(0, 7) : null, ty, tm, pub: c.publishedDate, py, lag, lagD: c.lag_days_travel_to_published !== undefined && c.lag_days_travel_to_published !== '' ? +c.lag_days_travel_to_published : (ty && c.publishedDate ? Math.round((Date.parse(c.publishedDate) - Date.UTC(ty, tm - 1, 1)) / 864e5) : null), text: c.text || '', lang: (r && r.language) || c.language || '?',
      res: r, overall: r ? r.overall_sentiment : null, aspects: r ? r.aspects : [], attn: !!(r && r.needs_attention), reason: r && r.attention_reason, cat: a ? a.category : null };
  });
  S.hasText = !!f.csv;
  const langs = [...new Set(S.reviews.map(r => r.lang))].sort(), years = [...new Set(S.reviews.filter(r => r.ty).map(r => r.ty))].sort();
  const keep = [$('#fLang').value, $('#fFrom').value, $('#fTo').value];
  $('#fLang').innerHTML = '<option value="">Tutte</option>' + langs.map(l => `<option>${l}</option>`).join('');
  $('#fFrom').innerHTML = years.map(y => `<option>${y}</option>`).join(''); $('#fTo').innerHTML = years.map(y => `<option>${y}</option>`).join('');
  $('#fFrom').value = keep[1] && years.includes(+keep[1]) ? keep[1] : years[0]; $('#fTo').value = keep[2] && years.includes(+keep[2]) ? keep[2] : years[years.length - 1]; $('#fLang').value = langs.includes(keep[0]) ? keep[0] : '';
  ['fLang', 'fFrom', 'fTo'].forEach(id => $('#' + id).onchange = () => { S.page = 0; render(); });
  S.page = 0; banner(); buildTabs(); render();
}
function view() {
  const l = $('#fLang').value, a = +$('#fFrom').value, b = +$('#fTo').value;
  return S.reviews.filter(r => (!l || r.lang === l) && (!r.ty || (r.ty >= a && r.ty <= b)));
}
function setBanner(k, h) { $('#banner').innerHTML = h ? `<div class="banner ${k}">${h}</div>` : ''; }
function banner() {
  if (DEMO) return setBanner('demo', '⚠ DATI DI ESEMPIO SINTETICI (dashboard/demo): aspetti e sentiment sono casuali e NON rappresentano le recensioni reali.');
  if (!S.hasResults) return setBanner('info', 'Risultati del workflow n8n non ancora presenti: mostro solo i dati esplorativi (EDA). Dopo l\'esecuzione compariranno in <code>data/output/</code> (<code>full_results.json</code> o <code>test_120_results.json</code>) e basterà ricaricare la pagina.');
  const n = S.reviews.filter(r => r.res).length, tot = S.reviews.length;
  setBanner(n < tot ? 'warn' : '', n < tot ? `Run parziale: ${n} recensioni classificate su ${tot} nel dataset. Le statistiche si riferiscono solo alle classificate.` : '');
}

/* ---------- statistiche ---------- */
const wilson = (k, n) => { if (!n) return 0; const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return (c - m) / d; };
const aLabel = a => S.taxLabel[a] || a;
function aspectStats(list) {
  const m = {}; list.forEach(r => r.aspects.forEach(a => { const x = m[a.aspect] = m[a.aspect] || { aspect: a.aspect, mentions: 0, positive: 0, negative: 0, neutral: 0 }; x.mentions++; x[a.sentiment]++; }));
  return m;
}
function periodsOf(list, minN = 35) {
  const by = {}; list.filter(r => r.ty).forEach(r => by[r.ty] = (by[r.ty] || 0) + 1);
  const ys = Object.keys(by).map(Number).sort((a, b) => a - b); const groups = []; let cur = [], n = 0;
  for (const y of ys) { cur.push(y); n += by[y]; if (n >= minN) { groups.push(cur); cur = []; n = 0; } }
  if (cur.length) groups.length ? groups[groups.length - 1].push(...cur) : groups.push(cur);
  return groups.map(g => ({ label: g.length > 1 ? `${g[0]}–${g[g.length - 1]}` : String(g[0]), list: list.filter(r => r.ty >= g[0] && r.ty <= g[g.length - 1]) }));
}
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/* ---------- componenti UI ---------- */
const kpi = (l, v, s = '', cls = '') => `<div class="card kpi ${cls}"><div class="v">${v}</div><div class="l">${l}</div><div class="s">${s}</div></div>`;
const stack = (p, u, g) => { const t = p + u + g || 1; return `<div class="stack" title="${p} pos · ${u} neutri · ${g} neg"><i class="p" style="width:${100 * p / t}%"></i><i class="u" style="width:${100 * u / t}%"></i><i class="g" style="width:${100 * g / t}%"></i></div>`; };
const legend = () => '<div class="legend"><span><b class="p"></b>Positivo</span><span><b class="u"></b>Neutro</span><span><b class="g"></b>Negativo</span></div>';
function bars(items, { h = 170, color = 'var(--blue2)' } = {}) {
  if (!items.length) return '<div class="empty">Nessun dato</div>';
  const W = Math.max(400, items.length * 28), mx = Math.max(...items.map(i => i.v), 1), bw = W / items.length;
  return `<svg viewBox="0 0 ${W} ${h + 34}" width="100%" role="img">` + items.map((it, i) => { const bh = (h - 16) * it.v / mx, x = i * bw + bw * .15;
    return `<g><title>${esc(it.l)}: ${fmt(it.v)}</title><rect x="${x}" y="${h - bh}" width="${bw * .7}" height="${bh}" rx="2" fill="${it.c || color}"/><text x="${x + bw * .35}" y="${h - bh - 3}" text-anchor="middle" font-size="12">${fmt(it.v)}</text><text x="${x + bw * .35}" y="${h + 14}" text-anchor="middle" font-size="12">${esc(it.l)}</text></g>`; }).join('') + '</svg>';
}
function line(series, labels, { min = -100, max = 100, h = 200 } = {}) {
  const W = 1000, L = 36, B = 28, n = labels.length, X = i => L + (n === 1 ? (W - L) / 2 : i * (W - L - 10) / (n - 1)), Y = v => 8 + (h - B - 8) * (1 - (v - min) / (max - min));
  let s = `<svg viewBox="0 0 ${W} ${h}" width="100%">`;
  [min, (min + max) / 2, max].forEach(v => s += `<line x1="${L}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e1e8ef"/><text x="${L - 4}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`);
  labels.forEach((l, i) => s += `<text x="${X(i)}" y="${h - 8}" text-anchor="middle">${esc(l)}</text>`);
  series.forEach(se => { const pts = se.pts.map((v, i) => v == null ? null : [X(i), Y(v), v, i]).filter(Boolean);
    s += `<polyline fill="none" stroke="${se.c}" stroke-width="2.5" points="${pts.map(p => p[0] + ',' + p[1]).join(' ')}"/>` + pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${se.c}"><title>${esc(se.name)} – ${esc(labels[p[3]])}: ${p[2]}</title></circle>`).join(''); });
  return s + '</svg>' + `<div class="legend">${series.map(x => `<span><b style="background:${x.c}"></b>${esc(x.name)}</span>`).join('')}</div>`;
}
function md(src) {
  const inl = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/_(.+?)_/g, '<i>$1</i>').replace(/`(.+?)`/g, '<code>$1</code>');
  const L = src.split('\n'); let o = '', i = 0;
  while (i < L.length) { const l = L[i];
    if (/^#{1,3} /.test(l)) { const n = l.match(/^#+/)[0].length; o += `<h${n}>${inl(l.replace(/^#+ /, ''))}</h${n}>`; i++; }
    else if (/^\|/.test(l)) { const rows = []; while (i < L.length && /^\|/.test(L[i])) rows.push(L[i++]); rows.splice(1, 1); o += '<table>' + rows.map((r, k) => '<tr>' + r.split('|').slice(1, -1).map(c => `<${k ? 'td' : 'th'}>${inl(c.trim())}</${k ? 'td' : 'th'}>`).join('') + '</tr>').join('') + '</table>'; }
    else if (/^>/.test(l)) { let b = []; while (i < L.length && /^>/.test(L[i])) b.push(L[i++].replace(/^>\s?/, '')); o += `<blockquote>${b.map(inl).join('<br>')}</blockquote>`; }
    else if (/^- /.test(l)) { let b = []; while (i < L.length && /^- /.test(L[i])) b.push(L[i++].slice(2)); o += '<ul>' + b.map(x => `<li>${inl(x)}</li>`).join('') + '</ul>'; }
    else { if (l.trim()) o += `<p>${inl(l)}</p>`; i++; } }
  return o;
}

/* ---------- tab ---------- */
const TABS = [['overview', 'Panoramica'], ['aspects', 'Aspetti'], ['trend', 'Evoluzione'], ['alerts', 'Segnalazioni'], ['reviews', 'Recensioni'], ['digest', 'Digest'], ['quality', 'Qualità dati']];
function buildTabs() {
  $('#tabs').innerHTML = TABS.map(([k, l]) => `<button data-k="${k}" class="${S.tab === k ? 'on' : ''}" ${['aspects', 'trend', 'digest'].includes(k) && !S.hasResults ? 'disabled title="Disponibile dopo l\'esecuzione del workflow"' : ''}>${l}</button>`).join('');
  $('#tabs').onclick = e => { const k = e.target.dataset && e.target.dataset.k; if (k && !e.target.disabled) { S.tab = k; S.page = 0; buildTabs(); render(); } };
}
function render() {
  if (!S.reviews.length) { $('#view').innerHTML = '<div class="empty">Nessun dato caricato. Se hai aperto il file direttamente, trascina qui il CSV e i JSON dei risultati.</div>'; return; }
  if (['aspects', 'trend', 'digest'].includes(S.tab) && !S.hasResults) S.tab = 'overview';
  $('#view').innerHTML = ({ overview, aspects, trend, alerts, reviews: reviewsTab, digest, quality })[S.tab]();
  bindTab();
}

function overview() {
  const v = view(), rated = v.filter(r => r.rating), cls = v.filter(r => r.res), n = cls.length;
  const cnt = k => cls.filter(r => r.overall === k).length, att = cls.filter(r => r.attn).length;
  const lags = v.filter(r => r.lagD != null && r.lagD >= 0).map(r => r.lagD);
  const ratingBars = [1, 2, 3, 4, 5].map(k => ({ l: k + '★', v: rated.filter(r => r.rating === k).length, c: k <= 2 ? 'var(--neg)' : k === 3 ? 'var(--neu)' : 'var(--green)' }));
  const yrs = {}; v.forEach(r => { if (r.ty) yrs[r.ty] = (yrs[r.ty] || 0) + 1; });
  const langs = {}; v.forEach(r => langs[r.lang] = (langs[r.lang] || 0) + 1);
  const K = [kpi('Recensioni', fmt(v.length), `${fmt(v.filter(r => !r.ty).length)} senza data di soggiorno`), kpi('Rating medio', rated.length ? r1(avg(rated.map(r => r.rating))).toString().replace('.', ',') : '—', 'dato dichiarato dall\'ospite (non usato per il sentiment)'),
    kpi('Ritardo mediano recensione', lags.length ? Math.round(med(lags)) + ' giorni' : '—', 'soggiorno → pubblicazione')];
  if (S.hasResults) K.push(kpi('Sentiment positivo', pc(cnt('positive'), n) + '%', `${fmt(cnt('positive'))} su ${fmt(n)} classificate`, 'good'), kpi('Sentiment negativo', pc(cnt('negative'), n) + '%', `${fmt(cnt('negative'))} recensioni · misto ${pc(cnt('mixed'), n)}%`, 'bad'), kpi('Da attenzionare', fmt(att), `${pc(att, n)}% delle classificate`, att ? 'bad' : ''));
  let top = '';
  if (S.hasResults) { const A = Object.values(aspectStats(cls)).filter(a => a.aspect !== 'other' && a.mentions >= Math.max(3, Math.round(n * .01)));
    const ap = [...A].filter(a => a.positive).sort((x, y) => wilson(y.positive, y.mentions) - wilson(x.positive, x.mentions)).slice(0, 5), cr = [...A].filter(a => a.negative).sort((x, y) => wilson(y.negative, y.mentions) - wilson(x.negative, x.mentions)).slice(0, 5);
    const li = (l, k, c) => l.map(a => `<tr><td>${esc(aLabel(a.aspect))}</td><td class="n"><span class="tag ${c}">${pc(a[k], a.mentions)}%</span></td><td class="n">${a.mentions} menz.</td></tr>`).join('');
    top = `<div class="card"><h2>Più apprezzati</h2><table>${li(ap, 'positive', 'p')}</table><p class="note">Classifica per limite inferiore di Wilson (95%) della quota positiva: penalizza gli aspetti con poche menzioni.</p></div><div class="card"><h2>Più criticati</h2><table>${li(cr, 'negative', 'g')}</table></div>`; }
  const sentPer = S.hasResults ? `<div class="card"><h2>Sentiment per periodo di soggiorno</h2>${legend()}<table>${periodsOf(cls).map(p => { const t = p.list.length; const c = k => p.list.filter(r => r.overall === k).length; return `<tr><td>${p.label}</td><td style="width:60%">${stack(c('positive'), c('neutral') + c('mixed'), c('negative'))}</td><td class="n">${t} rec.</td></tr>`; }).join('')}</table><p class="note">Neutro = neutro + misto. Anni accorpati fino ad almeno 35 recensioni per periodo.</p></div>` : '';
  return `<div class="grid kpis">${K.join('')}</div><div class="grid cols2" style="margin-top:14px"><div class="card"><h2>Recensioni per anno di soggiorno</h2>${bars(Object.entries(yrs).map(([l, v]) => ({ l: l.slice(2), v })))}</div><div class="card"><h2>Distribuzione rating</h2>${bars(ratingBars)}</div>${sentPer}${top}<div class="card"><h2>Lingue</h2><table>${Object.entries(langs).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([l, c]) => `<tr><td>${l}</td><td class="n">${fmt(c)}</td><td class="n">${pc(c, v.length)}%</td></tr>`).join('')}</table></div></div>`;
}

function aspects() {
  const cls = view().filter(r => r.res), n = cls.length, A = Object.values(aspectStats(cls)).sort((a, b) => b.mentions - a.mentions);
  const minM = Math.max(3, Math.round(n * .01)), rank = A.filter(a => a.aspect !== 'other' && a.mentions >= minM);
  const top = k => new Set([...rank].filter(a => a[k]).sort((x, y) => wilson(y[k], y.mentions) - wilson(x[k], x.mentions)).slice(0, 5).map(a => a.aspect));
  const ap = top('positive'), cr = top('negative');
  return `<div class="card"><h2>Sentiment per aspetto (${fmt(n)} recensioni)</h2>${legend()}<table><tr><th>Aspetto</th><th class="n">Menzioni</th><th class="n">% recensioni</th><th>Giudizi</th><th class="n">Pos.</th><th class="n">Neg.</th><th class="n">Saldo</th><th></th></tr>${A.map(a => `<tr><td>${esc(aLabel(a.aspect))}</td><td class="n">${a.mentions}</td><td class="n">${pc(a.mentions, n)}%</td><td style="min-width:200px">${stack(a.positive, a.neutral, a.negative)}</td><td class="n">${pc(a.positive, a.mentions)}%</td><td class="n">${pc(a.negative, a.mentions)}%</td><td class="n">${r1(100 * (a.positive - a.negative) / a.mentions)}</td><td>${ap.has(a.aspect) ? '<span class="tag p">apprezzato</span> ' : ''}${cr.has(a.aspect) ? '<span class="tag g">criticato</span>' : ''}${a.mentions < minM ? '<span class="tag u">poche menzioni</span>' : ''}</td></tr>`).join('')}</table>
  <p class="note"><b>Menzioni</b> = quanto se ne parla (salienza), non quanto piace. <b>Pos./Neg.</b> = quota dei giudizi sull'aspetto. <b>Saldo</b> = (positivi − negativi) / menzioni × 100, da −100 a +100. Etichette "apprezzato/criticato": limite inferiore di Wilson 95%, soglia ${minM} menzioni.</p></div>`;
}

function trend() {
  const cls = view().filter(r => r.res), P = periodsOf(cls), labels = P.map(p => p.label), sel = S.trendAspect || '';
  const names = Object.keys(aspectStats(cls)).filter(a => a !== 'other'), MIN = 10;
  const stat = (p, a) => { const m = aspectStats(p.list)[a] || { mentions: 0, positive: 0, negative: 0 }; return { ...m, net: m.mentions ? r1(100 * (m.positive - m.negative) / m.mentions) : null }; };
  const pts = P.map(p => sel ? (() => { const s = stat(p, sel); return s.mentions >= MIN ? s.net : null; })() : r1(100 * (p.list.filter(r => r.overall === 'positive').length - p.list.filter(r => r.overall === 'negative').length) / (p.list.length || 1)));
  const heat = names.map(a => `<tr><td style="text-align:left">${esc(aLabel(a))}</td>${P.map(p => { const s = stat(p, a); if (s.mentions < MIN) return '<td style="color:#aab">n/d</td>'; const g = s.net >= 0; const al = Math.min(1, Math.abs(s.net) / 100) * .75 + .08; return `<td title="${s.mentions} menzioni" style="background:${g ? `rgba(46,139,87,${al})` : `rgba(194,65,12,${al})`};color:${al > .5 ? '#fff' : '#1c2733'}">${s.net}</td>`; }).join('')}</tr>`).join('');
  return `<div class="card"><h2>Evoluzione per anno di soggiorno (travelDate)</h2><div class="bar"><label>Indicatore <select id="trSel"><option value="">Sentiment complessivo (saldo positive − negative)</option>${names.map(a => `<option value="${a}" ${a === sel ? 'selected' : ''}>${esc(aLabel(a))}</option>`).join('')}</select></label></div>${line([{ name: sel ? aLabel(sel) : 'Saldo complessivo', c: 'var(--blue2)', pts }], labels)}
  <p class="note">Saldo = (positivi − negativi) / totale × 100. Periodi annuali accorpati fino ad almeno 35 recensioni. Per un aspetto, i periodi con meno di ${MIN} menzioni non sono tracciati. Recensioni senza travelDate escluse (${fmt(cls.filter(r => !r.ty).length)}).</p></div>
  <div class="card" style="margin-top:14px"><h2>Saldo per aspetto e periodo</h2><table class="heat"><tr><th>Aspetto</th>${labels.map(l => `<th style="text-align:center">${l}</th>`).join('')}</tr>${heat}</table><p class="note">Verde = prevalgono i giudizi positivi, arancio = prevalgono i negativi. n/d = meno di ${MIN} menzioni.</p></div>`;
}

function alertsList() {
  const v = view(); let L = S.hasResults ? v.filter(r => r.attn) : v.filter(r => r.rating && r.rating <= 2);
  return { L: L.sort((a, b) => (b.travel || '').localeCompare(a.travel || '') || (b.pub || '').localeCompare(a.pub || '')), proxy: !S.hasResults };
}
function alerts() {
  const { L, proxy } = alertsList(), q = (S.aq || '').toLowerCase(), cat = S.acat || '', hide = S.ahide;
  const F = L.filter(r => (!cat || r.cat === cat) && (!hide || !S.handled[r.id]) && (!q || (r.text + r.title + (r.reason || '')).toLowerCase().includes(q)));
  const cc = {}; L.forEach(r => cc[r.cat || 'n/d'] = (cc[r.cat || 'n/d'] || 0) + 1);
  const head = proxy ? '<div class="banner warn" style="margin-bottom:12px;border-radius:8px">Anteprima basata <b>solo sul rating (1–2★)</b>: non è l\'alert del workflow, che segnala per urgenza, sicurezza e recupero dell\'ospite in base al testo. Dopo l\'esecuzione di n8n qui compariranno le segnalazioni con motivazione.</div>' : '';
  return `${head}<div class="grid kpis" style="margin-bottom:14px">${kpi(proxy ? 'Recensioni 1–2★' : 'Segnalate', fmt(L.length), `${fmt(L.filter(r => S.handled[r.id]).length)} gestite`, 'bad')}${Object.entries(cc).filter(([k]) => !proxy && k !== 'n/d').map(([k, c]) => kpi(CAT[k] || k, c)).join('')}</div>
  <div class="bar"><input type="search" id="aq" placeholder="Cerca nel testo o nella motivazione…" value="${esc(S.aq || '')}" size="34">${proxy ? '' : `<select id="acat"><option value="">Tutte le categorie</option>${Object.entries(CAT).map(([k, l]) => `<option value="${k}" ${cat === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`}<label><input type="checkbox" id="ahide" ${hide ? 'checked' : ''}> nascondi gestite</label><button class="b" id="aexp">Esporta CSV</button><span class="note">${F.length} mostrate · ordinate dalla più recente</span></div>
  ${F.slice(0, 100).map(r => `<div class="card alert ${S.handled[r.id] ? 'done' : ''}"><div class="meta"><b>#${esc(r.id)}</b><span>soggiorno ${r.travel || 'n/d'}</span><span>pubblicata ${esc(r.pub || 'n/d')}</span>${r.rating ? `<span>${r.rating}★</span>` : ''}<span>${esc(r.lang)}</span>${r.cat ? `<span class="tag g">${CAT[r.cat] || esc(r.cat)}</span>` : ''}${r.overall ? `<span class="tag u">${SENT[r.overall]}</span>` : ''}<label style="margin-left:auto"><input type="checkbox" data-h="${esc(r.id)}" ${S.handled[r.id] ? 'checked' : ''}> gestita</label></div>${r.reason ? `<div class="why">${esc(r.reason)}</div>` : ''}${r.title ? `<div><b>${esc(r.title)}</b></div>` : ''}<blockquote>${esc(r.text) || '<i>testo non disponibile (carica il CSV)</i>'}</blockquote></div>`).join('') || '<div class="empty">Nessuna recensione da mostrare.</div>'}${F.length > 100 ? `<p class="note">Mostrate le prime 100 di ${F.length}: usa i filtri o l'export CSV.</p>` : ''}
  <p class="note">"Gestita" è un promemoria salvato solo in questo browser.</p>`;
}

function reviewsTab() {
  const v = view(), q = (S.rq || '').toLowerCase();
  const F = v.filter(r => (!S.rrat || r.rating === +S.rrat) && (!S.rsent || r.overall === S.rsent) && (!S.rasp || r.aspects.some(a => a.aspect === S.rasp)) && (!q || (r.title + r.text).toLowerCase().includes(q)));
  const PG = 40, pages = Math.ceil(F.length / PG) || 1; S.page = Math.min(S.page, pages - 1);
  const asp = [...new Set(S.reviews.flatMap(r => r.aspects.map(a => a.aspect)))].sort();
  return `<div class="bar"><input type="search" id="rq" placeholder="Cerca…" value="${esc(S.rq || '')}"><select id="rrat"><option value="">Rating</option>${[5, 4, 3, 2, 1].map(k => `<option ${S.rrat == k ? 'selected' : ''}>${k}</option>`).join('')}</select>${S.hasResults ? `<select id="rsent"><option value="">Sentiment</option>${Object.entries(SENT).map(([k, l]) => `<option value="${k}" ${S.rsent === k ? 'selected' : ''}>${l}</option>`).join('')}</select><select id="rasp"><option value="">Aspetto</option>${asp.map(a => `<option value="${a}" ${S.rasp === a ? 'selected' : ''}>${esc(aLabel(a))}</option>`).join('')}</select>` : ''}<span class="note">${fmt(F.length)} recensioni</span></div>
  <div class="card"><table><tr><th>ID</th><th>Soggiorno</th><th>Rating</th><th>Titolo / testo</th>${S.hasResults ? '<th>Sentiment</th><th>Aspetti</th>' : ''}</tr>${F.slice(S.page * PG, (S.page + 1) * PG).map(r => `<tr><td>${esc(r.id)}${r.attn ? ' <span class="tag g">!</span>' : ''}</td><td>${r.travel || 'n/d'}</td><td>${r.rating || ''}</td><td style="max-width:520px"><b>${esc(r.title)}</b><br>${esc(r.text.slice(0, 220))}${r.text.length > 220 ? '…' : ''}</td>${S.hasResults ? `<td>${r.overall ? `<span class="tag ${r.overall === 'positive' ? 'p' : r.overall === 'negative' ? 'g' : 'u'}">${SENT[r.overall]}</span>` : ''}</td><td>${r.aspects.map(a => `<span class="tag ${a.sentiment === 'positive' ? 'p' : a.sentiment === 'negative' ? 'g' : 'u'}">${esc(aLabel(a.aspect))}</span>`).join(' ')}</td>` : ''}</tr>`).join('')}</table>
  <div class="pager"><button class="b" id="pp" ${S.page ? '' : 'disabled'}>←</button> pagina ${S.page + 1} / ${pages} <button class="b" id="pn" ${S.page < pages - 1 ? '' : 'disabled'}>→</button></div></div>`;
}

function digest() { return `<div class="card md">${S.files.digest ? md(S.files.digest) : '<div class="empty">Digest non presente: viene generato dal workflow (<code>*_digest.md</code>).</div>'}</div>`; }

function quality() {
  const e = S.files.eda, v = S.reviews, f = S.files;
  const lagB = {}; v.filter(r => r.lag != null).forEach(r => { const k = r.lag < 0 ? '<0' : r.lag > 12 ? '>12' : String(r.lag); lagB[k] = (lagB[k] || 0) + 1; });
  const order = ['<0', ...Array.from({ length: 13 }, (_, i) => String(i)), '>12'];
  const py = {}; v.forEach(r => { if (r.py) py[r.py] = (py[r.py] || 0) + 1; });
  let h = `<div class="grid kpis">${kpi('Recensioni nel file', fmt(v.length))}${kpi('Con travelDate', fmt(v.filter(r => r.ty).length), pc(v.filter(r => r.ty).length, v.length) + '%')}${kpi('Con publishedDate', fmt(v.filter(r => r.py).length))}${S.hasResults ? kpi('Classificate', fmt(v.filter(r => r.res).length), `su ${fmt(v.length)}`) : ''}</div><div class="grid cols2" style="margin-top:14px"><div class="card"><h2>Ritardo soggiorno → pubblicazione (mesi)</h2>${bars(order.filter(k => lagB[k]).map(k => ({ l: k, v: lagB[k] })))}</div><div class="card"><h2>Recensioni per anno di pubblicazione</h2>${bars(Object.entries(py).map(([l, v]) => ({ l: l.slice(2), v })))}</div>`;
  if (e) h += `<div class="card"><h2>Controlli EDA</h2><table>${Object.entries(e.flags || {}).map(([k, c]) => `<tr><td>${esc(k.replace('flag_', '').replace(/_/g, ' '))}</td><td class="n">${c}</td></tr>`).join('')}</table>${e.index ? `<p class="note">${esc(e.index.decision || '')}</p>` : ''}</div>`;
  if (f.qa) h += `<div class="card"><h2>QA della classificazione</h2><pre style="white-space:pre-wrap;font-size:12px">${esc(JSON.stringify(f.qa, null, 2))}</pre></div>`;
  if (f.dq) h += `<div class="card"><h2>Data quality del workflow</h2><pre style="white-space:pre-wrap;font-size:12px">${esc(JSON.stringify(f.dq, null, 2).slice(0, 4000))}</pre></div>`;
  return h + '</div>';
}

/* ---------- eventi per tab ---------- */
function bindTab() {
  const on = (id, ev, fn) => { const el = $('#' + id); if (el) el[ev] = fn; };
  on('trSel', 'onchange', e => { S.trendAspect = e.target.value; render(); });
  const re = (k, tx) => e => { S[k] = tx ? e.target.checked : e.target.value; S.page = 0; render(); if (e.target.type === 'search') { const el = $('#' + e.target.id); el.focus(); el.setSelectionRange(99999, 99999); } };
  on('aq', 'oninput', re('aq')); on('acat', 'onchange', re('acat')); on('ahide', 'onchange', re('ahide', 1));
  on('rq', 'oninput', re('rq')); on('rrat', 'onchange', re('rrat')); on('rsent', 'onchange', re('rsent')); on('rasp', 'onchange', re('rasp'));
  on('pp', 'onclick', () => { S.page--; render(); }); on('pn', 'onclick', () => { S.page++; render(); });
  document.querySelectorAll('[data-h]').forEach(c => c.onchange = () => { c.checked ? S.handled[c.dataset.h] = 1 : delete S.handled[c.dataset.h]; try { localStorage.setItem('ra_handled', JSON.stringify(S.handled)); } catch (e) {} render(); });
  document.querySelectorAll('.alert blockquote').forEach(b => b.onclick = () => b.classList.toggle('open'));
  on('aexp', 'onclick', () => {
    const { L } = alertsList(), q = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
    const csv = '﻿review_id,travelDate,publishedDate,rating,categoria,motivazione,titolo,testo,gestita\r\n' + L.map(r => [r.id, r.travel, r.pub, r.rating, r.cat, r.reason, r.title, r.text, S.handled[r.id] ? 'si' : 'no'].map(q).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'segnalazioni.csv'; a.click(); });
}
boot();
