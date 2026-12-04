const d = $input.first().json; const cfg = $('Config').first().json;
const outDir = cfg.outputDir.replace(/\/+$/, ''); const prefix = $('Parse CSV & quality checks').first().json.config.runLabel;
const mk = async (name, str, mime = 'application/json') => ({ json: { path: `${outDir}/${prefix}_${name}` }, binary: { data: await this.helpers.prepareBinaryData(Buffer.from(str, 'utf8'), `${prefix}_${name}`, mime) } });
const guide = ['# Guida all\'annotazione manuale (campione di validazione)', '',
  'Annota ogni recensione del file `*_validation_sample_template.csv` SENZA consultare i risultati del modello.', '',
  '- `human_overall_sentiment`: positive | negative | mixed | neutral. Basati solo sul testo (non su rating o altri dati).',
  '- `human_aspects`: elenco `aspetto:sentiment` separato da `;`, es. `staff:positive;room:negative`. Sentiment: positive | negative | neutral. Includi solo aspetti su cui l\'ospite esprime un giudizio.',
  '- `human_needs_attention`: yes | no. "yes" solo per problemi gestibili dall\'hotel riconducibili a urgenza, sicurezza o recupero dell\'ospite. Un rating basso, da solo, non è un motivo.',
  '- `human_attention_note`: motivo breve se yes.', '', '## Aspetti ammessi', '',
  ...d.taxonomy.aspects.map(a => `- \`${a.name}\` (${a.label_it}): ${a.description} Include: ${a.include} Esclude: ${a.exclude}`)].join('\n');
return [
  await mk('taxonomy.json', JSON.stringify(d.taxonomy, null, 2)),
  await mk('taxonomy.md', d.taxonomy_md, 'text/markdown'),
  await mk('discovery_proposals.json', JSON.stringify(d.proposals, null, 2)),
  await mk('annotation_guide.md', guide, 'text/markdown')
];
