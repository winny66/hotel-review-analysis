// STAGE 5 - Aggregazione statistica e temporale (deterministica, nessun LLM)
const v = $input.first().json; const qcn = $('Parse CSV & quality checks').first().json; const cfg = qcn.config;
const tax = $('Build taxonomy').first().json.taxonomy;
const label = Object.fromEntries(tax.aspects.map(a => [a.name, a.label_it]));
const aspectNames = tax.aspects.map(a => a.name);
const revById = new Map(qcn.reviews.map(r => [r.review_id, r]));
const enr = new Map(v.enriched.map(e => [e.review_id, e]));
const R = v.results.map(r => ({ ...r, ...revById.get(r.review_id), cat: (enr.get(r.review_id) || {}).attention_category }));
const N = R.length;
const r1 = x => Math.round(x * 10) / 10; const pc = (a, b) => b ? r1(100 * a / b) : 0;
const wilson = (k, n) => { if (!n) return 0; const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return (c - m) / d; };
const quant = (arr, q) => { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y); const p = (a.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return r1(a[lo] + (a[hi] - a[lo]) * (p - lo)); };
const minMent = Math.min(Number(cfg.minMentionsForRanking), Math.max(3, Math.round(N * 0.01)));
const minMentPeriod = Number(cfg.minMentionsPerPeriod) || 10;

// --- sentiment complessivo
const OV = ['positive', 'negative', 'mixed', 'neutral'];
const dist = list => { const c = Object.fromEntries(OV.map(k => [k, 0])); list.forEach(r => c[r.overall_sentiment]++); return { n: list.length, counts: c, pct: Object.fromEntries(OV.map(k => [k, pc(c[k], list.length)])) }; };
// --- metriche per aspetto
function aspectStats(list) {
  const m = Object.fromEntries(aspectNames.map(a => [a, { mentions: 0, positive: 0, negative: 0, neutral: 0 }]));
  list.forEach(r => r.aspects.forEach(a => { m[a.aspect].mentions++; m[a.aspect][a.sentiment]++; }));
  return m;
}
const metr = (s, n) => ({ ...s, mention_rate_pct: pc(s.mentions, n), positive_pct: pc(s.positive, s.mentions), negative_pct: pc(s.negative, s.mentions), neutral_pct: pc(s.neutral, s.mentions), net_sentiment: s.mentions ? r1(100 * (s.positive - s.negative) / s.mentions) : null });
const all = aspectStats(R);
const aspects = aspectNames.map(a => ({ aspect: a, label_it: label[a], ...metr(all[a], N), wilson_positive_lb: Math.round(1000 * wilson(all[a].positive, all[a].mentions)) / 1000, wilson_negative_lb: Math.round(1000 * wilson(all[a].negative, all[a].mentions)) / 1000, reliable: all[a].mentions >= minMent }));
const rankable = aspects.filter(a => a.reliable && a.aspect !== 'other');
const pick = (arr, f) => [...arr].sort(f).slice(0, 5).map(a => a.aspect);
const rankings = {
  min_mentions_applied: minMent,
  most_appreciated: pick(rankable.filter(a => a.positive > 0), (x, y) => y.wilson_positive_lb - x.wilson_positive_lb || y.positive - x.positive),
  most_criticized: pick(rankable.filter(a => a.negative > 0), (x, y) => y.wilson_negative_lb - x.wilson_negative_lb || y.negative - x.negative),
  most_mentioned: pick(aspects.filter(a => a.aspect !== 'other'), (x, y) => y.mentions - x.mentions),
  criteria: 'Appreciati/criticati: limite inferiore di Wilson (95%) della quota di giudizi positivi/negativi sul totale delle menzioni, solo aspetti con menzioni >= soglia. Le menzioni NON misurano la soddisfazione.'
};

// --- analisi delle date
const withT = R.filter(r => r.travel_year), noT = R.filter(r => !r.travel_year);
const ycount = (list, k) => { const c = {}; list.forEach(r => { if (r[k]) c[r[k]] = (c[r[k]] || 0) + 1; }); return Object.fromEntries(Object.entries(c).sort()); };
const lags = R.filter(r => r.lag_months !== null && r.lag_months >= 0).map(r => r.lag_months);
const dates = {
  travelDate: { usable: withT.length, missing_or_unusable: noT.length, usable_pct: pc(withT.length, N), by_year: ycount(R, 'travel_year') },
  publishedDate: { usable: R.filter(r => r.published_year).length, by_year: ycount(R, 'published_year') },
  lag_between_travel_and_publication_months: { n: lags.length, median: quant(lags, .5), mean: lags.length ? r1(lags.reduce((a, b) => a + b, 0) / lags.length) : null, p25: quant(lags, .25), p75: quant(lags, .75), p90: quant(lags, .9), share_over_6_months_pct: pc(lags.filter(x => x > 6).length, lags.length), share_over_12_months_pct: pc(lags.filter(x => x > 12).length, lags.length), negative_lag_anomalies: R.filter(r => r.lag_months !== null && r.lag_months < 0).length },
  decision: "Asse temporale = travelDate (momento in cui l'esperienza è stata vissuta). publishedDate usata solo per distribuzione delle pubblicazioni e ritardo soggiorno-recensione. Recensioni senza travelDate escluse dall'analisi temporale e conteggiate a parte."
};

// --- periodi annuali con accorpamento
const minPer = Number(cfg.minReviewsPerPeriod) || 35;
const years = Object.keys(dates.travelDate.by_year).map(Number).sort((a, b) => a - b);
let groups = [], cur = [], curN = 0;
for (const y of years) { cur.push(y); curN += dates.travelDate.by_year[y]; if (curN >= minPer) { groups.push(cur); cur = []; curN = 0; } }
if (cur.length) { if (groups.length) groups[groups.length - 1].push(...cur); else groups.push(cur); }
const periods = groups.map(g => {
  const list = withT.filter(r => r.travel_year >= g[0] && r.travel_year <= g[g.length - 1]);
  const st = aspectStats(list); const rated = list.filter(r => r.rating);
  return { label: g.length > 1 ? `${g[0]}-${g[g.length - 1]}` : String(g[0]), years: g, n_reviews: list.length, avg_rating: rated.length ? Math.round(100 * rated.reduce((a, r) => a + r.rating, 0) / rated.length) / 100 : null,
    overall_sentiment: dist(list), attention_flagged: list.filter(r => r.needs_attention).length,
    median_lag_months: quant(list.filter(r => r.lag_months !== null && r.lag_months >= 0).map(r => r.lag_months), .5),
    aspects: Object.fromEntries(aspectNames.map(a => [a, metr(st[a], list.length)])) };
});
const trends = aspects.filter(a => a.aspect !== 'other' && a.mentions > 0).map(a => {
  const series = periods.map(p => { const s = p.aspects[a.aspect]; return { period: p.label, mentions: s.mentions, positive: s.positive, negative: s.negative, net_sentiment: s.net_sentiment, reliable: s.mentions >= minMentPeriod }; });
  const rel = series.filter(s => s.reliable); let delta = null, dir = 'dati insufficienti';
  if (rel.length >= 2) { delta = r1(rel[rel.length - 1].net_sentiment - rel[0].net_sentiment); dir = delta >= 10 ? 'in miglioramento' : delta <= -10 ? 'in peggioramento' : 'stabile'; }
  return { aspect: a.aspect, label_it: a.label_it, total_mentions: a.mentions, series, first_reliable_period: rel.length ? rel[0].period : null, last_reliable_period: rel.length ? rel[rel.length - 1].period : null, delta_net_sentiment_points: delta, direction: dir };
});

// --- segnalazioni
const flagged = R.filter(r => r.needs_attention);
const ymKey = r => (r.travel_year ? r.travel_year * 100 + (r.travel_month || 0) : 0);
const attention = {
  count: flagged.length, pct_of_reviews: pc(flagged.length, N),
  by_category: Object.fromEntries(['urgency', 'safety', 'guest_recovery', null].map(c => [c || 'unspecified', flagged.filter(r => (r.cat || null) === c).length])),
  by_period: periods.map(p => ({ period: p.label, flagged: p.attention_flagged, pct: pc(p.attention_flagged, p.n_reviews) })),
  without_travel_date: flagged.filter(r => !r.travel_year).length,
  note: "Le segnalazioni sono indipendenti dall'anzianità del soggiorno: la direzione dovrebbe dare priorità a quelle più recenti.",
  reviews: [...flagged].sort((a, b) => ymKey(b) - ymKey(a) || (a.review_id < b.review_id ? -1 : 1)).map(r => ({ review_id: r.review_id, travel_date: r.travel_year ? `${r.travel_year}${r.travel_month ? '-' + String(r.travel_month).padStart(2, '0') : ''}` : null, category: r.cat || null, reason: r.attention_reason, overall_sentiment: r.overall_sentiment }))
};

// --- controllo di coerenza con il rating (solo audit, il rating NON è usato dalla classificazione)
const cross = {}; R.forEach(r => { const k = r.rating ? String(r.rating) : 'n/d'; cross[k] = cross[k] || Object.fromEntries(OV.map(o => [o, 0])); cross[k][r.overall_sentiment]++; });
const sus = R.filter(r => r.rating && ((r.rating >= 4 && r.overall_sentiment === 'negative') || (r.rating <= 2 && r.overall_sentiment === 'positive'))).map(r => r.review_id);
const consistency = { rating_vs_overall_sentiment: cross, suspicious_rating_sentiment_pairs: { count: sus.length, review_ids: sus.slice(0, 100), note: 'Rating alto con sentiment negativo o rating basso con sentiment positivo: da ispezionare, non corretti automaticamente.' }, classification_qa: v.qa };

const aggregations = {
  meta: { run_label: cfg.runLabel, generated_at: new Date().toISOString(), model: cfg.model, n_reviews_classified: N, n_reviews_failed: v.failed.length, n_reviews_in_file: qcn.qc.rows_in_file, n_excluded_in_qc: qcn.qc.rows_excluded
  },
  overall_sentiment: dist(R), aspects, rankings, dates, temporal: { basis: 'travelDate', min_reviews_per_period: minPer, min_mentions_per_period_for_trend: minMentPeriod, n_in_temporal_analysis: withT.length, n_excluded_without_travel_date: noT.length, periods, trends }, attention: { ...attention, reviews: undefined }, consistency
};
aggregations.meta.metrics_definition = { mentions: 'recensioni in cui l\'aspetto riceve un giudizio (max 1 per recensione)', mention_rate_pct: 'menzioni / recensioni classificate: misura la salienza, NON la soddisfazione', positive_pct_negative_pct_neutral_pct: 'quota dei giudizi sull\'aspetto, calcolata sulle menzioni di quell\'aspetto', net_sentiment: '(positivi - negativi) / menzioni x 100, intervallo -100..+100', wilson_lb: 'limite inferiore di Wilson al 95% della quota positiva/negativa: penalizza gli aspetti con poche menzioni' };

// --- template campione di validazione (senza output del modello, per annotazione cieca)
const q = s => '"' + String(s).replace(/"/g, '""') + '"';
const vRows = qcn.validationIds.map(id => revById.get(id)).filter(Boolean);
const template = '﻿' + ['review_id,title,text,human_overall_sentiment,human_aspects,human_needs_attention,human_attention_note', ...vRows.map(r => [q(r.review_id), q(r.title), q(r.text), '', '', '', ''].join(','))].join('\r\n');
return [{ json: { aggregations, attention_reviews: attention.reviews, template, n_validation: vRows.length } }];
