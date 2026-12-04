// Confronto annotazione manuale vs classificazione OpenAI sul campione di validazione
const items = $input.all();
const bufs = []; for (let i = 0; i < items.length; i++) bufs.push((await this.helpers.getBinaryDataBuffer(i, 'data')).toString('utf8').replace(/^﻿/, ''));
const [csvTxt, resTxt, taxTxt, idsTxt] = bufs;
const results = JSON.parse(resTxt); const tax = JSON.parse(taxTxt); const ids = JSON.parse(idsTxt);
const cfg = $('Validation config').first().json;
function parseCSV(text) {
  const head = text.split(/\r?\n/)[0]; const cnt = { ',': 0, ';': 0, '\t': 0 }; let qq = false; for (const ch of head) { if (ch === '"') qq = !qq; else if (!qq && cnt[ch] !== undefined) cnt[ch]++; }
  const d = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true; else if (ch === d) { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; rows.push(row); row = []; } else f += ch; }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}
const t = parseCSV(csvTxt); const h = t[0].map(x => x.trim().toLowerCase());
const col = n => { const i = h.indexOf(n); if (i < 0) throw new Error('Colonna mancante nel file di annotazione: ' + n); return i; };
const iId = col('review_id'), iO = col('human_overall_sentiment'), iA = col('human_aspects'), iN = col('human_needs_attention'), iNote = h.indexOf('human_attention_note');
const OV = ['positive', 'negative', 'mixed', 'neutral'], AS = ['positive', 'negative', 'neutral'];
const aspectSet = new Set(tax.aspects.map(a => a.name));
const resById = new Map(results.map(r => [r.review_id, r]));
const issues = []; const ann = [];
for (const r of t.slice(1)) {
  const id = (r[iId] || '').trim(); const o = (r[iO] || '').trim().toLowerCase();
  if (!o) { issues.push({ review_id: id, problem: 'riga non annotata (human_overall_sentiment vuoto): esclusa' }); continue; }
  if (!OV.includes(o)) { issues.push({ review_id: id, problem: 'human_overall_sentiment non valido: ' + o }); continue; }
  const asp = new Map();
  for (const part of (r[iA] || '').split(/[;|]/).map(x => x.trim()).filter(Boolean)) {
    const [a, s] = part.split(':').map(x => (x || '').trim().toLowerCase());
    if (!aspectSet.has(a) || !AS.includes(s)) { issues.push({ review_id: id, problem: 'voce human_aspects non valida: ' + part }); continue; }
    asp.set(a, s);
  }
  const na = /^(y|yes|si|sì|true|1|x)$/i.test((r[iN] || '').trim());
  ann.push({ id, overall: o, aspects: asp, attention: na, note: iNote >= 0 ? (r[iNote] || '').trim() : '' });
}
const discSet = new Set(ids.discovery_ids || []);
const overlap = ann.filter(a => discSet.has(a.id)).map(a => a.id);
const missingInResults = ann.filter(a => !resById.has(a.id)).map(a => a.id);
const A = ann.filter(a => resById.has(a.id));
const n = A.length; const r3 = x => Math.round(x * 1000) / 1000;
function wilsonCI(k, n) { if (!n) return [null, null]; const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [r3((c - m) / d), r3((c + m) / d)]; }
function prf(tp, fp, fn) { const p = tp + fp ? tp / (tp + fp) : null, r = tp + fn ? tp / (tp + fn) : null; return { tp, fp, fn, precision: p === null ? null : r3(p), recall: r === null ? null : r3(r), f1: p && r ? r3(2 * p * r / (p + r)) : (p === null || r === null ? null : 0) }; }
function kappa(cm, labels) { const N = labels.reduce((s, a) => s + labels.reduce((t2, b) => t2 + cm[a][b], 0), 0); if (!N) return null; const po = labels.reduce((s, a) => s + cm[a][a], 0) / N; const pe = labels.reduce((s, a) => s + (labels.reduce((t2, b) => t2 + cm[a][b], 0) / N) * (labels.reduce((t2, b) => t2 + cm[b][a], 0) / N), 0); return pe === 1 ? null : r3((po - pe) / (1 - pe)); }

// --- sentiment complessivo (righe = umano, colonne = modello)
const cm = Object.fromEntries(OV.map(a => [a, Object.fromEntries(OV.map(b => [b, 0]))])); const ovErr = [];
A.forEach(a => { const m = resById.get(a.id).overall_sentiment; cm[a.overall][m]++; if (m !== a.overall) ovErr.push({ review_id: a.id, human: a.overall, model: m }); });
const ovAcc = A.filter(a => resById.get(a.id).overall_sentiment === a.overall).length;
const ovClass = Object.fromEntries(OV.map(c => [c, prf(cm[c][c], OV.reduce((s, o) => s + (o === c ? 0 : cm[o][c]), 0), OV.reduce((s, o) => s + (o === c ? 0 : cm[c][o]), 0))]));
const f1s = Object.values(ovClass).map(x => x.f1).filter(x => x !== null);
const overall = { n, accuracy: n ? r3(ovAcc / n) : null, accuracy_ci95: wilsonCI(ovAcc, n), macro_f1: f1s.length ? r3(f1s.reduce((a, b) => a + b, 0) / f1s.length) : null, cohen_kappa: kappa(cm, OV), per_class: ovClass, confusion_matrix_rows_human_cols_model: cm, errors: ovErr };

// --- aspetti
const perAsp = Object.fromEntries([...aspectSet].map(a => [a, { tp: 0, fp: 0, fn: 0 }])); const aspErr = [];
const scm = Object.fromEntries(AS.map(a => [a, Object.fromEntries(AS.map(b => [b, 0]))])); let sentOk = 0, sentN = 0; const sentErr = [];
A.forEach(a => {
  const m = new Map(resById.get(a.id).aspects.map(x => [x.aspect, x.sentiment]));
  for (const k of aspectSet) {
    const h1 = a.aspects.has(k), m1 = m.has(k);
    if (h1 && m1) { perAsp[k].tp++; sentN++; scm[a.aspects.get(k)][m.get(k)]++; if (a.aspects.get(k) === m.get(k)) sentOk++; else sentErr.push({ review_id: a.id, aspect: k, human: a.aspects.get(k), model: m.get(k) }); }
    else if (m1) { perAsp[k].fp++; aspErr.push({ review_id: a.id, type: 'aspetto extra del modello', aspect: k, model: m.get(k) }); }
    else if (h1) { perAsp[k].fn++; aspErr.push({ review_id: a.id, type: 'aspetto mancante nel modello', aspect: k, human: a.aspects.get(k) }); }
  }
});
const tot = Object.values(perAsp).reduce((s, x) => ({ tp: s.tp + x.tp, fp: s.fp + x.fp, fn: s.fn + x.fn }), { tp: 0, fp: 0, fn: 0 });
const perAspOut = Object.fromEntries(Object.entries(perAsp).map(([k, x]) => [k, prf(x.tp, x.fp, x.fn)]));
const f1a = Object.values(perAspOut).filter(x => x.tp + x.fn > 0).map(x => x.f1).filter(x => x !== null);
const aspects = { micro: prf(tot.tp, tot.fp, tot.fn), macro_f1_over_aspects_present_in_annotation: f1a.length ? r3(f1a.reduce((a, b) => a + b, 0) / f1a.length) : null, per_aspect: perAspOut,
  sentiment_on_matched_aspects: { n: sentN, accuracy: sentN ? r3(sentOk / sentN) : null, accuracy_ci95: wilsonCI(sentOk, sentN), cohen_kappa: kappa(scm, AS), confusion_matrix_rows_human_cols_model: scm, errors: sentErr }, errors: aspErr };

// --- segnalazioni
let tp = 0, fp = 0, fn = 0, tn = 0; const fpL = [], fnL = [];
A.forEach(a => { const m = resById.get(a.id); if (a.attention && m.needs_attention) tp++; else if (!a.attention && m.needs_attention) { fp++; fpL.push({ review_id: a.id, model_reason: m.attention_reason }); } else if (a.attention && !m.needs_attention) { fn++; fnL.push({ review_id: a.id, human_note: a.note }); } else tn++; });
const attention = { n, ...prf(tp, fp, fn), true_negatives: tn, accuracy: n ? r3((tp + tn) / n) : null, human_positive: tp + fn, model_positive: tp + fp, false_positives: fpL, false_negatives: fnL,
  caveat: (tp + fn) < 10 ? 'Poche segnalazioni positive nel campione: precisione e richiamo sono poco stabili.' : null };

const report = { generated_at: new Date().toISOString(), run_label: ids.run_label, sample: { annotated_rows_used: n, annotation_issues: issues, overlap_with_discovery_sample: overlap, annotated_ids_missing_in_results: missingInResults, independence_ok: overlap.length === 0 },
  overall_sentiment: overall, aspects, attention,
  limits: ['Un solo annotatore: nessuna misura di accordo tra annotatori umani.', 'Campione di dimensione limitata: vedere gli intervalli di confidenza (Wilson 95%).', 'La tassonomia è stata costruita sul campione di discovery, disgiunto da questo.', "Le etichette 'mixed' e 'neutral' e le soglie delle segnalazioni sono soggettive."] };
const pc = x => x === null || x === undefined ? 'n/d' : (Math.round(x * 1000) / 10) + '%';
const md = ['# Report di validazione su campione indipendente', '',
  `Run: ${report.run_label} · Recensioni annotate e confrontate: ${n} · Indipendenza dal campione di discovery: ${report.sample.independence_ok ? 'verificata (nessuna sovrapposizione)' : 'NON verificata: ' + overlap.length + ' id in comune'}`, '',
  '## Sentiment complessivo', `- Accordo (accuracy): ${pc(overall.accuracy)} (IC95% ${pc(overall.accuracy_ci95[0])}-${pc(overall.accuracy_ci95[1])}) · Macro-F1: ${overall.macro_f1 ?? 'n/d'} · Kappa di Cohen: ${overall.cohen_kappa ?? 'n/d'}`, '', '| Classe | Precisione | Richiamo | F1 |', '|---|---|---|---|', ...OV.map(c => `| ${c} | ${pc(ovClass[c].precision)} | ${pc(ovClass[c].recall)} | ${ovClass[c].f1 ?? 'n/d'} |`), '',
  'Matrice di confusione (righe = annotazione umana, colonne = modello):', '', '| umano \\ modello | ' + OV.join(' | ') + ' |', '|---|' + OV.map(() => '---').join('|') + '|', ...OV.map(a => `| ${a} | ${OV.map(b => cm[a][b]).join(' | ')} |`), '',
  '## Aspetti', `- Individuazione degli aspetti (micro): precisione ${pc(aspects.micro.precision)}, richiamo ${pc(aspects.micro.recall)}, F1 ${aspects.micro.f1 ?? 'n/d'}`, `- Sentiment sugli aspetti concordi: accuracy ${pc(aspects.sentiment_on_matched_aspects.accuracy)} su ${sentN} aspetti (IC95% ${pc(aspects.sentiment_on_matched_aspects.accuracy_ci95[0])}-${pc(aspects.sentiment_on_matched_aspects.accuracy_ci95[1])}), kappa ${aspects.sentiment_on_matched_aspects.cohen_kappa ?? 'n/d'}`, '', '| Aspetto | TP | FP | FN | Precisione | Richiamo | F1 |', '|---|---|---|---|---|---|---|', ...Object.entries(perAspOut).filter(([, x]) => x.tp + x.fp + x.fn > 0).map(([k, x]) => `| ${k} | ${x.tp} | ${x.fp} | ${x.fn} | ${pc(x.precision)} | ${pc(x.recall)} | ${x.f1 ?? 'n/d'} |`), '',
  '## Segnalazioni', `- Positivi umani: ${attention.human_positive} · Positivi modello: ${attention.model_positive} · TP ${tp}, FP ${fp}, FN ${fn}, TN ${tn}`, `- Precisione ${pc(attention.precision)} · Richiamo ${pc(attention.recall)} · F1 ${attention.f1 ?? 'n/d'}`, ...(attention.caveat ? ['- ' + attention.caveat] : []), '',
  '### Falsi positivi', ...(fpL.length ? fpL.map(x => `- ${x.review_id}: ${x.model_reason}`) : ['- nessuno']), '', '### Falsi negativi', ...(fnL.length ? fnL.map(x => `- ${x.review_id}: ${x.human_note || '(nessuna nota)'}`) : ['- nessuno']), '',
  '## Errori di classificazione', `- Sentiment complessivo errato: ${ovErr.length} · Aspetti mancanti/extra: ${aspErr.length} · Sentiment di aspetto discordante: ${sentErr.length}`, '- Elenco completo in `validation_report.json`. Analisi qualitativa degli errori: da compilare dopo la lettura dei casi.', '',
  '## Limiti', ...report.limits.map(x => '- ' + x), ...(issues.length ? ['', '## Problemi nel file di annotazione', ...issues.map(x => `- ${x.review_id}: ${x.problem}`)] : [])].join('\n');
const outDir = cfg.outputDir.replace(/\/+$/, ''); const prefix = ids.run_label || 'run';
const mk = async (name, str, mime) => ({ json: { path: `${outDir}/${prefix}_${name}` }, binary: { data: await this.helpers.prepareBinaryData(Buffer.from(str, 'utf8'), `${prefix}_${name}`, mime) } });
return [await mk('validation_report.json', JSON.stringify(report, null, 2), 'application/json'), await mk('validation_report.md', md, 'text/markdown')];
