const d = $input.first().json; const cfg = $('Parse CSV & quality checks').first().json.config;
const outDir = cfg.outputDir.replace(/\/+$/, ''); const prefix = cfg.runLabel;
const mk = async (name, str, mime = 'application/json') => ({ json: { path: `${outDir}/${prefix}_${name}` }, binary: { data: await this.helpers.prepareBinaryData(Buffer.from(str, 'utf8'), `${prefix}_${name}`, mime) } });
return [
  await mk('aggregations.json', JSON.stringify(d.aggregations, null, 2)),
  await mk('attention_reviews.json', JSON.stringify(d.attention_reviews, null, 2)),
  await mk('validation_sample_template.csv', d.template, 'text/csv')
];
