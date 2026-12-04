// STAGE 4 - Validazione e normalizzazione degli output (schema, tassonomia, dedup, completezza)
const qc = $('Parse CSV & quality checks').first().json; const reviews = qc.reviews;
const tax = $('Build taxonomy').first().json.taxonomy; const aspectSet = new Set(tax.aspects.map(a => a.name));
const reqs = $('Prepare classification requests').all();
const items = $input.all();
const OVERALL = ['positive', 'negative', 'mixed', 'neutral'], ASP = ['positive', 'negative', 'neutral'];
const CAT = { urgency: 'Urgenza', safety: 'Sicurezza', guest_recovery: 'Recupero ospite' };
const byId = new Map(); const failed = []; const notes = [];
const stats = { http_errors: 0, parse_errors: 0, invalid_overall: 0, review_id_echo_mismatch: 0, aspects_not_in_taxonomy_dropped: 0, aspects_invalid_sentiment_dropped: 0, aspects_duplicate_merged: 0, aspects_duplicate_conflicting: 0, attention_without_reason: 0, language_normalized: 0, attention_flag_without_category: 0 };
items.forEach((it, i) => {
  const pi = it.pairedItem; const k = (pi && typeof pi === 'object' && !Array.isArray(pi) && pi.item !== undefined) ? pi.item : i;
  const id = reqs[k].json.review_id;
  try {
    if (it.json.error) { stats.http_errors++; throw new Error('HTTP/OpenAI: ' + (typeof it.json.error === 'string' ? it.json.error : JSON.stringify(it.json.error)).slice(0, 250)); }
    const choice = it.json.choices && it.json.choices[0];
    if (!choice || choice.finish_reason === 'length' || (choice.message && choice.message.refusal)) throw new Error('risposta incompleta o rifiutata: ' + (choice ? (choice.finish_reason + ' ' + (choice.message.refusal || '')) : 'nessuna choice'));
    let p; try { p = JSON.parse(choice.message.content); } catch (e) { stats.parse_errors++; throw new Error('JSON non valido'); }
    if (p.review_id !== id) stats.review_id_echo_mismatch++;
    const o = String(p.overall_sentiment || '').toLowerCase().trim();
    if (!OVERALL.includes(o)) { stats.invalid_overall++; throw new Error('overall_sentiment non valido: ' + p.overall_sentiment); }
    let lang = String(p.language || '').toLowerCase().trim().slice(0, 2);
    if (!/^[a-z]{2}$/.test(lang)) { lang = 'und'; stats.language_normalized++; }
    const seen = new Map(); const nn = [];
    for (const a of (Array.isArray(p.aspects) ? p.aspects : [])) {
      const an = String(a.aspect || '').toLowerCase().trim(); const s = String(a.sentiment || '').toLowerCase().trim();
      if (!aspectSet.has(an)) { stats.aspects_not_in_taxonomy_dropped++; nn.push('aspetto fuori tassonomia scartato: ' + a.aspect); continue; }
      if (!ASP.includes(s)) { stats.aspects_invalid_sentiment_dropped++; nn.push('sentiment aspetto non valido scartato: ' + an); continue; }
      if (seen.has(an)) { stats.aspects_duplicate_merged++; if (seen.get(an) !== s) { stats.aspects_duplicate_conflicting++; nn.push(`aspetto duplicato con sentiment in conflitto (${an}): mantenuto il primo`); } continue; }
      seen.set(an, s);
    }
    const aspects = [...seen].map(([aspect, sentiment]) => ({ aspect, sentiment }));
    let na = p.needs_attention === true; let cat = na && CAT[p.attention_category] ? p.attention_category : null; let reason = null;
    if (na) {
      if (!cat) stats.attention_flag_without_category++;
      reason = String(p.attention_reason || '').trim();
      if (!reason) { stats.attention_without_reason++; reason = 'Segnalazione priva di motivazione da parte del modello: verifica manuale necessaria.'; }
      else if (cat && !reason.toLowerCase().startsWith(CAT[cat].toLowerCase())) reason = CAT[cat] + ': ' + reason;
    }
    byId.set(id, { rec: { review_id: id, language: lang, overall_sentiment: o, aspects, needs_attention: na, attention_reason: na ? reason : null }, cat: na ? cat : null, notes: nn });
  } catch (e) { failed.push({ review_id: id, error: String(e.message).slice(0, 300) }); }
});
// completezza: ogni recensione selezionata deve essere in results oppure in failed
const results = []; const enriched = []; const failedIds = new Set(failed.map(f => f.review_id));
for (const r of reviews) {
  const x = byId.get(r.review_id);
  if (x) { results.push(x.rec); enriched.push({ review_id: r.review_id, attention_category: x.cat, notes: x.notes }); }
  else if (!failedIds.has(r.review_id)) failed.push({ review_id: r.review_id, error: 'nessuna risposta ricevuta' });
}
// consistenza (solo diagnostica, nessuna correzione automatica)
const cons = { positive_with_negative_aspects: 0, negative_with_positive_aspects: 0, mixed_without_both_polarities: 0, no_aspects: 0 };
for (const r of results) {
  const hasP = r.aspects.some(a => a.sentiment === 'positive'), hasN = r.aspects.some(a => a.sentiment === 'negative');
  if (r.overall_sentiment === 'positive' && hasN) cons.positive_with_negative_aspects++;
  if (r.overall_sentiment === 'negative' && hasP) cons.negative_with_positive_aspects++;
  if (r.overall_sentiment === 'mixed' && !(hasP && hasN)) cons.mixed_without_both_polarities++;
  if (!r.aspects.length) cons.no_aspects++;
}
const ids = results.map(r => r.review_id);
const checks = {
  expected_reviews: reviews.length, classified: results.length, failed: failed.length,
  complete: results.length + failed.length === reviews.length,
  unique_ids: new Set(ids).size === ids.length
};
const known = new Set(reviews.map(r => r.review_id)); checks.all_ids_known = ids.every(i => known.has(i));
if (!checks.complete || !checks.unique_ids || !checks.all_ids_known) throw new Error('Controllo di completezza fallito: ' + JSON.stringify(checks));
const qa = { run_label: qc.config.runLabel, checks, normalization_stats: stats, overall_vs_aspects_consistency: cons,
  attention_flagged: results.filter(r => r.needs_attention).length, truncated_texts: qc.qc.text.longer_than_textMaxChars,
  message: failed.length ? `${failed.length} recensioni non classificate: rilanciare il workflow (vedi failed_reviews.json).` : 'Tutte le recensioni classificate.' };
return [{ json: { results, enriched, failed, qa } }];
