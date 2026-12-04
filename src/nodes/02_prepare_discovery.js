// STAGE 2a - Discovery: richieste a OpenAI su lotti del campione di discovery (nessun rating in input)
const d = $input.first().json; const cfg = d.config;
const byId = new Map(d.reviews.map(r => [r.review_id, r]));
const sample = d.discoveryIds.map(id => byId.get(id));
const SYS = `You are analysing guest reviews of a luxury hotel. Reviews are in many languages.
TASK: list the specific ASPECTS of the hotel experience on which guests express a judgement (positive or negative) in the reviews you receive.
Aspects must EMERGE from the reviews: do not use any predefined list and do not invent aspects that no review supports.
RULES:
- An aspect is a specific, recurring theme of the stay on which a guest gives an opinion (e.g. a service, a place, a facility, a process), not a feeling and not a generic word such as "experience" or "hotel".
- Granularity: specific enough to be actionable for hotel management (prefer "breakfast" over "food_and_beverage_and_everything"), general enough to recur across many reviews.
- name: short English snake_case identifier (1-3 words, ascii lowercase).
- description: one sentence defining what the aspect covers.
- n_reviews: how many reviews IN THIS BATCH express a judgement on it.
- example_review_ids: up to 3 review_ids from this batch that mention it.
- Do not output sentiment. Ignore anything that is not an opinion about the stay.
- Return only aspects supported by the batch. Output valid JSON following the schema.`;
const schema = { type: 'object', additionalProperties: false, required: ['aspects'], properties: { aspects: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'description', 'n_reviews', 'example_review_ids'], properties: { name: { type: 'string' }, description: { type: 'string' }, n_reviews: { type: 'integer' }, example_review_ids: { type: 'array', items: { type: 'string' } } } } } } };
const size = Number(cfg.discoveryBatchSize) || 25; const out = [];
for (let i = 0; i < sample.length; i += size) {
  const chunk = sample.slice(i, i + size).map(r => ({ review_id: r.review_id, title: r.title, text: r.text.slice(0, 1500) }));
  const body = { model: cfg.model, messages: [{ role: 'system', content: SYS }, { role: 'user', content: 'Reviews (JSON):\n' + JSON.stringify(chunk) }], response_format: { type: 'json_schema', json_schema: { name: 'aspect_discovery', strict: true, schema } } };
  if (Number(cfg.temperature) >= 0) body.temperature = Number(cfg.temperature);
  if (Number(cfg.openaiSeed) > 0) body.seed = Number(cfg.openaiSeed);
  out.push({ json: { batch_no: out.length + 1, n_reviews: chunk.length, body } });
}
return out;
