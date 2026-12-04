// STAGE 6b - Assembla il digest: narrativa LLM + tabelle deterministiche + citazioni verbatim + controlli
const prep = $('Prepare digest request').first().json; const agg = $('Aggregate').first().json.aggregations;
const cfg = $('Parse CSV & quality checks').first().json.config; const revById = new Map($('Parse CSV & quality checks').first().json.reviews.map(r => [r.review_id, r]));
const resp = $input.first().json;
if (resp.error) throw new Error('Generazione digest fallita: ' + JSON.stringify(resp.error).slice(0, 300));
const dg = JSON.parse(resp.choices[0].message.content);
const cand = new Map(prep.candidates.map(c => [c.id, c]));
const norm = s => s.replace(/\s+/g, ' ').trim();

// --- citazioni: solo id validi, testo copiato dai candidati e verificato contro la recensione originale
const quotes = []; const seenIds = new Set(); const quoteIssues = [];
for (const q of dg.citazioni) {
  const c = cand.get(q.id); if (!c) { quoteIssues.push('id citazione inesistente scartato: ' + q.id); continue; }
  if (seenIds.has(q.id)) continue; seenIds.add(q.id);
  const original = norm(revById.get(c.review_id).text);
  if (!original.includes(norm(c.text))) { quoteIssues.push('citazione non verbatim scartata: ' + q.id); continue; }
  quotes.push({ ...c, comment: q.commento });
}
// --- verifica numeri nella narrativa: ogni numero deve comparire nei fatti
const allowed = new Set();
const addNum = x => { const f = Number(String(x).replace(',', '.')); if (!isNaN(f)) { allowed.add(f); allowed.add(Math.round(f)); allowed.add(Math.round(f * 10) / 10); } };
(function walk(o) { if (o === null || o === undefined) return; if (typeof o === 'number') addNum(o); else if (typeof o === 'string') (o.match(/\d+(?:[.,]\d+)?/g) || []).forEach(addNum); else if (Array.isArray(o)) o.forEach(walk); else if (typeof o === 'object') Object.values(o).forEach(walk); })(prep.facts);
const narrative = ['titolo', 'sintesi', 'apprezzati', 'criticati', 'evoluzione', 'segnalazioni', 'cautele'].map(k => dg[k]).join('\n');
const numbersUsed = (narrative.match(/\d+(?:[.,]\d+)?/g) || []);
const unverified = [...new Set(numbersUsed.filter(t => !allowed.has(Number(t.replace(',', '.')))))];

// --- tabelle deterministiche
const A = Object.fromEntries(agg.aspects.map(a => [a.aspect, a]));
const row = n => `| ${A[n].label_it} | ${A[n].mentions} | ${A[n].mention_rate_pct}% | ${A[n].positive} (${A[n].positive_pct}%) | ${A[n].negative} (${A[n].negative_pct}%) | ${A[n].net_sentiment} |`;
const head = '| Aspetto | Menzioni | % recensioni | Positivi | Negativi | Saldo (−100/+100) |\n|---|---|---|---|---|---|';
const tr = agg.temporal.trends.filter(t => t.direction !== 'dati insufficienti' && agg.rankings.most_mentioned.concat(agg.rankings.most_appreciated, agg.rankings.most_criticized).includes(t.aspect));
const periodLabels = agg.temporal.periods.map(p => p.label);
const trendTable = tr.length ? `| Aspetto | ${periodLabels.join(' | ')} | Tendenza |\n|---|${periodLabels.map(() => '---').join('|')}|---|\n` + tr.map(t => `| ${t.label_it} | ${t.series.map(s => s.reliable ? s.net_sentiment : 'n/d').join(' | ')} | ${t.direction} |`).join('\n') : '_Dati per periodo insufficienti per mostrare tendenze affidabili._';
const periodTable = `| Periodo (anno del soggiorno) | Recensioni | Rating medio | % positive | % negative | Segnalazioni |\n|---|---|---|---|---|---|\n` + agg.temporal.periods.map(p => `| ${p.label} | ${p.n_reviews} | ${p.avg_rating ?? 'n/d'} | ${p.overall_sentiment.pct.positive} | ${p.overall_sentiment.pct.negative} | ${p.attention_flagged} |`).join('\n');
const qBlock = (sec) => quotes.filter(q => q.section === sec).map(q => `> «${q.text}»\n> — recensione ${q.review_id}${q.travel_date ? ', soggiorno ' + q.travel_date : ''}, lingua originale: ${q.language || 'n/d'}${q.aspect ? ', aspetto: ' + A[q.aspect].label_it : ''}. _${q.comment}_`).join('\n\n');
const att = $('Aggregate').first().json.attention_reviews;
const attLines = att.slice(0, 10).map(x => `- **${x.review_id}** (soggiorno ${x.travel_date || 'n/d'}${x.category ? ', ' + x.category : ''}): ${x.reason}`).join('\n');
const md = [`# ${dg.titolo}`, '',
  `_Periodo di riferimento: soggiorni per anno (travelDate). Recensioni analizzate: ${agg.meta.n_reviews_classified}; con data di soggiorno: ${agg.temporal.n_in_temporal_analysis}; senza data di soggiorno (escluse dall'analisi temporale): ${agg.temporal.n_excluded_without_travel_date}. Generato automaticamente._`, '',
  '## Sintesi', dg.sintesi, '',
  '## Cosa apprezzano gli ospiti', dg.apprezzati, '', head, ...agg.rankings.most_appreciated.map(row), '', qBlock('appreciated'), '',
  '## Cosa criticano gli ospiti', dg.criticati, '', head, ...agg.rankings.most_criticized.map(row), '', qBlock('criticized'), '',
  '## Evoluzione nel tempo', dg.evoluzione, '', periodTable, '', 'Saldo di sentiment per aspetto e periodo (n/d = meno di ' + agg.temporal.min_mentions_per_period_for_trend + ' menzioni nel periodo):', '', trendTable, '',
  '## Recensioni che richiedono attenzione', dg.segnalazioni, '', `Totale segnalate: ${agg.attention.count} (${agg.attention.pct_of_reviews}% delle recensioni). Le più recenti:`, '', attLines, '', 'L\'elenco completo è in `attention_reviews.json`.', '', qBlock('attention'), '',
  '## Note e cautele', dg.cautele, '', 'Le menzioni misurano quanto se ne parla, non quanto piace: la soddisfazione è data dalle quote di giudizi positivi e negativi.',
  ...(unverified.length || quoteIssues.length ? ['', '> ⚠ Controllo automatico: ' + (unverified.length ? `numeri nel testo non trovati nelle aggregazioni: ${unverified.join(', ')}. ` : '') + (quoteIssues.length ? quoteIssues.join('; ') : '') + ' Verificare prima della diffusione.'] : [])
].join('\n');
const check = { numbers_in_narrative: numbersUsed.length, numbers_not_found_in_aggregations: unverified, quotes_used: quotes.length, quotes_verbatim_verified: quotes.length, quote_issues: quoteIssues, ok: !unverified.length && !quoteIssues.length };
const outDir = cfg.outputDir.replace(/\/+$/, ''); const prefix = cfg.runLabel;
const mk = async (name, str, mime) => ({ json: { path: `${outDir}/${prefix}_${name}`, digest_check: check }, binary: { data: await this.helpers.prepareBinaryData(Buffer.from(str, 'utf8'), `${prefix}_${name}`, mime) } });
return [await mk('digest.md', md, 'text/markdown'), await mk('digest.json', JSON.stringify({ digest: dg, quotes, check }, null, 2), 'application/json')];
