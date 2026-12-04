// STAGE 3a - Classificazione: una richiesta per recensione, con la tassonomia definitiva (nessun rating in input)
const tax = $input.first().json.taxonomy;
const qc = $('Parse CSV & quality checks').first().json; const cfg = qc.config;
const names = tax.aspects.map(a => a.name);
const SYS = `You are an expert analyst of guest reviews of a luxury hotel. You receive ONE review (title + text) in any language and return a structured JSON classification.
Base every decision ONLY on the review text. Never invent facts. No star rating is provided and none must be assumed.

1) language: ISO 639-1 code of the main language of the review text (e.g. en, it, fr, de, es). Use "und" only if impossible.

2) overall_sentiment (whole review):
- positive: judgements are predominantly positive, no significant criticism.
- negative: judgements are predominantly negative, no significant praise.
- mixed: both significant praise and significant criticism are present.
- neutral: no evaluative judgement (purely factual/descriptive) or genuinely balanced indifference.

3) aspects: use ONLY the aspect names of the shared taxonomy below. Include an aspect only if the guest expresses an opinion on it (explicitly or unmistakably implied). One entry per aspect, never repeated. Do not include aspects that are not mentioned.
Sentiment per aspect: positive | negative | neutral (neutral = mentioned with no clear judgement, or equally positive and negative on the same aspect). Judge each aspect on its own: a negative review can contain positive aspects and vice versa. Handle negation, irony and comparisons correctly. Use "other" only when no taxonomy aspect fits.

TAXONOMY:
${tax.aspects.map(a => `- ${a.name}: ${a.description} INCLUDES: ${a.include} EXCLUDES: ${a.exclude}`).join('\n')}

4) needs_attention: true ONLY if the review reports a problem that the hotel could have managed or can still act on, falling in one of:
- urgency: a situation needing prompt intervention (e.g. no hot water, broken air conditioning/heating, room unusable, leak, severe noise preventing sleep, lift or key failures, serious hygiene issues).
- safety: a situation that may endanger guests (e.g. theft or break-in, unsafe access, fire/electrical/food-safety hazards, injury, aggressive or inappropriate behaviour, insecurity).
- guest_recovery: a service failure or staff behaviour that calls for a corrective gesture by the hotel (e.g. rudeness, overcharging or billing errors not resolved, lost or damaged belongings, reservation or promised service not honoured, complaint ignored, serious breakdown of service).
Do NOT flag: a low opinion alone; generic dissatisfaction, taste, price-vs-expectation, or unmet personal preferences without a concrete manageable failure; things outside the hotel's control (weather, city, other guests' events, airline); minor flaws. When in doubt about severity, do not flag.
If flagged: attention_category = one of urgency|safety|guest_recovery, and attention_reason = 1-2 sentences IN ITALIAN, specific, citing only what the review says. If not flagged: attention_category = null and attention_reason = null.

Return review_id exactly as given. Output valid JSON following the schema.`;
const schema = { type: 'object', additionalProperties: false, required: ['review_id', 'language', 'overall_sentiment', 'aspects', 'needs_attention', 'attention_category', 'attention_reason'], properties: {
  review_id: { type: 'string' }, language: { type: 'string' },
  overall_sentiment: { type: 'string', enum: ['positive', 'negative', 'mixed', 'neutral'] },
  aspects: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['aspect', 'sentiment'], properties: { aspect: { type: 'string', enum: names }, sentiment: { type: 'string', enum: ['positive', 'negative', 'neutral'] } } } },
  needs_attention: { type: 'boolean' },
  attention_category: { anyOf: [{ type: 'string', enum: ['urgency', 'safety', 'guest_recovery'] }, { type: 'null' }] },
  attention_reason: { anyOf: [{ type: 'string' }, { type: 'null' }] } } };
const max = Number(cfg.textMaxChars) || 4000;
return qc.reviews.map(r => {
  const body = { model: cfg.model, messages: [{ role: 'system', content: SYS }, { role: 'user', content: JSON.stringify({ review_id: r.review_id, title: r.title, text: r.text.slice(0, max) }) }], response_format: { type: 'json_schema', json_schema: { name: 'review_classification', strict: true, schema } } };
  if (Number(cfg.temperature) >= 0) body.temperature = Number(cfg.temperature);
  if (Number(cfg.openaiSeed) > 0) body.seed = Number(cfg.openaiSeed);
  return { json: { review_id: r.review_id, body } };
});
