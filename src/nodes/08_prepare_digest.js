// STAGE 6a - Digest: fatti dall'aggregazione + candidati-citazione estratti VERBATIM dalle recensioni
const agg = $input.first().json.aggregations; const qcn = $('Parse CSV & quality checks').first().json; const cfg = qcn.config;
const res = $('Validate & normalize outputs').first().json.results;
const revById = new Map(qcn.reviews.map(r => [r.review_id, r]));
function fmix(h) { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; }
function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return fmix(h); }
const A = Object.fromEntries(agg.aspects.map(a => [a.aspect, a]));
const slim = n => { const a = A[n]; return { aspect: n, label_it: a.label_it, mentions: a.mentions, mention_rate_pct: a.mention_rate_pct, positive: a.positive, negative: a.negative, neutral: a.neutral, positive_pct: a.positive_pct, negative_pct: a.negative_pct, net_sentiment: a.net_sentiment }; };
const top = agg.rankings;
const trend = agg.temporal.trends.filter(t => t.direction !== 'dati insufficienti' || top.most_mentioned.includes(t.aspect)).slice(0, 14).map(t => ({ aspect: t.aspect, label_it: t.label_it, direction: t.direction, delta_net_sentiment_points: t.delta_net_sentiment_points, from_period: t.first_reliable_period, to_period: t.last_reliable_period, series: t.series.map(s => ({ period: s.period, mentions: s.mentions, net_sentiment: s.net_sentiment, reliable: s.reliable })) }));
const facts = {
  perimetro: { recensioni_classificate: agg.meta.n_reviews_classified, recensioni_non_classificate: agg.meta.n_reviews_failed, con_travelDate: agg.temporal.n_in_temporal_analysis, senza_travelDate_escluse_da_analisi_temporale: agg.temporal.n_excluded_without_travel_date, periodi: agg.temporal.periods.map(p => ({ periodo: p.label, recensioni: p.n_reviews, rating_medio: p.avg_rating, sentiment_positive_pct: p.overall_sentiment.pct.positive, negative_pct: p.overall_sentiment.pct.negative, mixed_pct: p.overall_sentiment.pct.mixed, neutral_pct: p.overall_sentiment.pct.neutral, segnalazioni: p.attention_flagged })), ritardo_mediano_mesi_soggiorno_recensione: agg.dates.lag_between_travel_and_publication_months.median },
  sentiment_complessivo: agg.overall_sentiment,
  aspetti_piu_apprezzati: top.most_appreciated.map(slim), aspetti_piu_criticati: top.most_criticized.map(slim), aspetti_piu_menzionati: top.most_mentioned.map(slim),
  evoluzione: trend,
  segnalazioni: { totale: agg.attention.count, pct: agg.attention.pct_of_reviews, per_categoria: agg.attention.by_category, per_periodo: agg.attention.by_period }
};
const attList = $('Aggregate').first().json.attention_reviews.slice(0, 10).map(x => ({ review_id: x.review_id, travel_date: x.travel_date, category: x.category, reason: x.reason }));
facts.segnalazioni_piu_recenti = attList;

// --- candidati citazione: frasi originali (verbatim) di recensioni che hanno dato quel giudizio sull'aspetto
function sentences(text) { const parts = text.split(/(?<=[.!?])\s+/).map(s => s.trim()); return parts.filter(s => s.length >= 40 && s.length <= 280); }
const candidates = []; let n = 0;
function addFor(aspect, sentiment, section) {
  const pool = res.filter(r => r.aspects.some(a => a.aspect === aspect && a.sentiment === sentiment)).sort((a, b) => a.aspects.length - b.aspects.length || hash('q' + cfg.seed + a.review_id) - hash('q' + cfg.seed + b.review_id));
  let c = 0;
  for (const r of pool) {
    const rev = revById.get(r.review_id); if (!rev.text) continue;
    const ss = rev.text.length <= 280 ? [rev.text] : sentences(rev.text).slice(0, 2);
    for (const s of ss) { if (c >= 6) break; n++; candidates.push({ id: 'C' + n, section, aspect, sentiment, review_id: r.review_id, language: r.language, travel_date: rev.travel_year ? `${rev.travel_year}${rev.travel_month ? '-' + String(rev.travel_month).padStart(2, '0') : ''}` : null, text: s }); c++; }
    if (c >= 6) break;
  }
}
top.most_appreciated.slice(0, 3).forEach(a => addFor(a, 'positive', 'appreciated'));
top.most_criticized.slice(0, 3).forEach(a => addFor(a, 'negative', 'criticized'));
const attSet = new Set(attList.map(x => x.review_id));
for (const x of attList.slice(0, 4)) { const rev = revById.get(x.review_id); const ss = rev.text.length <= 280 ? [rev.text] : sentences(rev.text).slice(0, 1); ss.forEach(s => { n++; candidates.push({ id: 'C' + n, section: 'attention', aspect: null, sentiment: null, review_id: x.review_id, language: (res.find(r => r.review_id === x.review_id) || {}).language, travel_date: x.travel_date, text: s }); }); }

const SYS = `Sei l'analista che scrive il digest per la direzione di un hotel di lusso. Scrivi in ITALIANO, in modo chiaro per un pubblico non tecnico, senza gergo statistico.
REGOLE VINCOLANTI:
- Usa SOLO i dati forniti in FATTI. Ogni numero citato deve comparire nei FATTI (puoi riportare percentuali e conteggi esattamente come forniti, non calcolarne di nuovi). Non inventare cause, giudizi, episodi o confronti non supportati.
- Distingui sempre la frequenza delle menzioni dalla soddisfazione: un aspetto molto citato non è per forza apprezzato.
- Per l'evoluzione nel tempo commenta solo gli aspetti con dati affidabili (reliable=true), usando i periodi indicati; segnala la cautela quando i dati sono scarsi.
- Le segnalazioni sono problemi potenzialmente gestibili dall'hotel; non trattarle come giudizio complessivo.
- Citazioni: scegli dai CANDIDATI soltanto gli id che supportano davvero ciò che affermi (max 3 per 'appreciated', 3 per 'criticized', 2 per 'attention'). Non riscrivere le citazioni: verranno inserite dal sistema. Per ogni citazione scrivi un breve commento in italiano (max 20 parole) senza numeri.
- Testi brevi: summary 3-5 frasi; ogni sezione 3-6 frasi.
- Non scrivere elenchi di dati tabellari: le tabelle sono aggiunte dal sistema.`;
const schema = { type: 'object', additionalProperties: false, required: ['titolo', 'sintesi', 'apprezzati', 'criticati', 'evoluzione', 'segnalazioni', 'cautele', 'citazioni'], properties: { titolo: { type: 'string' }, sintesi: { type: 'string' }, apprezzati: { type: 'string' }, criticati: { type: 'string' }, evoluzione: { type: 'string' }, segnalazioni: { type: 'string' }, cautele: { type: 'string' }, citazioni: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'commento'], properties: { id: { type: 'string' }, commento: { type: 'string' } } } } } };
const body = { model: cfg.modelStrong, messages: [{ role: 'system', content: SYS }, { role: 'user', content: 'FATTI (JSON):\n' + JSON.stringify(facts) + '\n\nCANDIDATI CITAZIONE (JSON):\n' + JSON.stringify(candidates.map(c => ({ id: c.id, section: c.section, aspect: c.aspect, sentiment: c.sentiment, language: c.language, text: c.text }))) }], response_format: { type: 'json_schema', json_schema: { name: 'digest', strict: true, schema } } };
if (Number(cfg.temperature) >= 0) body.temperature = Number(cfg.temperature);
if (Number(cfg.openaiSeed) > 0) body.seed = Number(cfg.openaiSeed);
return [{ json: { body, facts, candidates } }];
