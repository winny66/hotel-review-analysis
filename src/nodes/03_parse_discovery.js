// STAGE 2b - Raccoglie le proposte di aspetti dai lotti e prepara la richiesta di consolidamento
const cfg = $('Config').first().json;
const meta = $('Prepare discovery requests').all();
const items = $input.all();
const merged = new Map(); let failed = 0; const errors = [];
items.forEach((it, i) => {
  try {
    if (it.json.error) throw new Error(typeof it.json.error === 'string' ? it.json.error : JSON.stringify(it.json.error).slice(0, 300));
    const parsed = JSON.parse(it.json.choices[0].message.content);
    for (const a of parsed.aspects) {
      const name = String(a.name || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      if (!name) continue;
      const m = merged.get(name) || { name, descriptions: [], n_reviews: 0, n_batches: 0, example_review_ids: [] };
      m.n_reviews += Math.max(0, Number(a.n_reviews) || 0); m.n_batches += 1;
      if (m.descriptions.length < 3 && a.description) m.descriptions.push(String(a.description));
      for (const id of (a.example_review_ids || [])) if (m.example_review_ids.length < 5 && !m.example_review_ids.includes(id)) m.example_review_ids.push(id);
      merged.set(name, m);
    }
  } catch (e) { failed++; errors.push({ batch_no: i + 1, error: String(e.message).slice(0, 300) }); }
});
if (!merged.size) throw new Error('Discovery fallita: nessuna proposta valida. Errori: ' + JSON.stringify(errors));
if (failed > Math.ceil(items.length * 0.3)) throw new Error(`Discovery: troppi lotti falliti (${failed}/${items.length}). Controllare credenziali/modello. ${JSON.stringify(errors)}`);
const proposals = [...merged.values()].sort((a, b) => b.n_reviews - a.n_reviews || a.name.localeCompare(b.name));
const sampleSize = meta.reduce((s, m) => s + m.json.n_reviews, 0);
const SYS = `You consolidate a list of candidate aspects, proposed independently on several batches of guest reviews of a luxury hotel, into ONE shared taxonomy.
GOAL: a taxonomy that can be applied consistently to every review of the hotel.
RULES:
- Merge synonyms, near-duplicates and overlapping proposals; keep distinct aspects that management would act on separately.
- Final size: between 10 and 22 aspects. Prefer aspects supported by many reviews; drop proposals supported by very few reviews unless clearly distinct and hotel-controllable (list them in "dropped" with the reason).
- Aspects must be mutually distinguishable: write clear boundaries.
- Every proposal name must appear exactly once, either in the "merged_from" of one final aspect or in "dropped".
- name: English snake_case, ascii lowercase, unique. label_it: short Italian label. description: Italian, one or two sentences. include: Italian, what belongs to it. exclude: Italian, what does NOT belong (and which aspect it belongs to instead).
- Do NOT create a catch-all/"other" aspect: it is added separately.
- Use only information present in the proposals. Output valid JSON following the schema.`;
const schema = { type: 'object', additionalProperties: false, required: ['aspects', 'dropped'], properties: {
  aspects: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'label_it', 'description', 'include', 'exclude', 'merged_from'], properties: { name: { type: 'string' }, label_it: { type: 'string' }, description: { type: 'string' }, include: { type: 'string' }, exclude: { type: 'string' }, merged_from: { type: 'array', items: { type: 'string' } } } } },
  dropped: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'reason'], properties: { name: { type: 'string' }, reason: { type: 'string' } } } } } };
const body = { model: cfg.modelStrong, messages: [{ role: 'system', content: SYS }, { role: 'user', content: `Reviews analysed in discovery: ${sampleSize}. Candidate aspects (n_reviews = sum over batches of reviews mentioning it; n_batches = number of batches where it was proposed):\n` + JSON.stringify(proposals.map(p => ({ name: p.name, descriptions: p.descriptions, n_reviews: p.n_reviews, n_batches: p.n_batches }))) }], response_format: { type: 'json_schema', json_schema: { name: 'taxonomy', strict: true, schema } } };
if (Number(cfg.temperature) >= 0) body.temperature = Number(cfg.temperature);
if (Number(cfg.openaiSeed) > 0) body.seed = Number(cfg.openaiSeed);
return [{ json: { body, proposals, discovery_stats: { batches: items.length, failed_batches: failed, errors, reviews_in_sample: sampleSize } } }];
