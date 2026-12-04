const d = $input.first().json; const cfg = $('Parse CSV & quality checks').first().json.config;
const outDir = cfg.outputDir.replace(/\/+$/, ''); const prefix = cfg.runLabel;
const mk = async (name, str, mime = 'application/json') => ({ json: { path: `${outDir}/${prefix}_${name}` }, binary: { data: await this.helpers.prepareBinaryData(Buffer.from(str, 'utf8'), `${prefix}_${name}`, mime) } });
return [
  await mk('results.json', JSON.stringify(d.results, null, 2)),
  await mk('classification_qa.json', JSON.stringify(d.qa, null, 2)),
  await mk('failed_reviews.json', JSON.stringify(d.failed, null, 2))
];
