// STAGE 2c - Valida il consolidamento, aggiunge l'aspetto residuale e documenta la tassonomia
const cfg = $('Config').first().json;
const prev = $('Parse discovery & build consolidation request').first().json;
const resp = $input.first().json;
if (resp.error) throw new Error('Consolidamento tassonomia fallito: ' + JSON.stringify(resp.error).slice(0, 400));
const parsed = JSON.parse(resp.choices[0].message.content);
const propByName = new Map(prev.proposals.map(p => [p.name, p]));
const used = new Set(); const names = new Set(); const aspects = [];
for (const a of parsed.aspects) {
  const name = String(a.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error('Nome aspetto non valido: ' + a.name);
  if (names.has(name)) throw new Error('Aspetto duplicato nella tassonomia: ' + name);
  if (name === 'other') continue; // riservato
  names.add(name);
  const mf = (a.merged_from || []).filter(x => propByName.has(x));
  mf.forEach(x => used.add(x));
  aspects.push({ name, label_it: a.label_it, description: a.description, include: a.include, exclude: a.exclude, merged_from: mf,
    discovery_support: { n_reviews_mentions: mf.reduce((s, x) => s + propByName.get(x).n_reviews, 0), n_proposals_merged: mf.length } });
}
if (aspects.length < 6 || aspects.length > 30) throw new Error('Tassonomia con numero di aspetti anomalo: ' + aspects.length);
const unmapped = prev.proposals.map(p => p.name).filter(x => !used.has(x) && !(parsed.dropped || []).some(d => d.name === x));
aspects.push({ name: 'other', label_it: 'Altro', description: "Aspetto residuale tecnico: giudizio esplicito su un tema dell'esperienza non riconducibile a nessun altro aspetto. Da usare solo se nessun altro aspetto è pertinente.", include: 'Giudizi espliciti non coperti dagli altri aspetti.', exclude: 'Qualsiasi tema coperto da un altro aspetto.', merged_from: [], discovery_support: { n_reviews_mentions: 0, n_proposals_merged: 0 }, technical: true });
const taxonomy = { version: 1, run_label: cfg.runLabel, generated_with_model: cfg.modelStrong, discovery: prev.discovery_stats, n_aspects: aspects.length, aspects,
  dropped_proposals: parsed.dropped || [], unmapped_proposals: unmapped, note: "L'aspetto 'other' è l'unico elemento non emerso dalla discovery: garantisce la copertura senza forzare classificazioni errate." };
const md = [`# Tassonomia degli aspetti (${cfg.runLabel})`, '',
  `Generata dalla discovery su ${prev.discovery_stats.reviews_in_sample} recensioni (${prev.discovery_stats.batches} lotti, ${prev.discovery_stats.failed_batches} falliti) e consolidata dal modello ${cfg.modelStrong}.`, '',
  '| Aspetto | Etichetta | Descrizione | Include | Esclude | Menzioni in discovery |', '|---|---|---|---|---|---|',
  ...aspects.map(a => `| \`${a.name}\` | ${a.label_it} | ${a.description} | ${a.include} | ${a.exclude} | ${a.discovery_support.n_reviews_mentions || '-'} |`), '',
  '## Proposte scartate', ...(taxonomy.dropped_proposals.length ? taxonomy.dropped_proposals.map(x => `- \`${x.name}\`: ${x.reason}`) : ['- nessuna']), '',
  ...(unmapped.length ? ['## Proposte non assegnate dal modello (da revisionare)', ...unmapped.map(x => `- \`${x}\``), ''] : []),
  "Nota: `other` è un aspetto residuale tecnico, non emerso dalla discovery."].join('\n');
return [{ json: { taxonomy, taxonomy_md: md, proposals: prev.proposals } }];
