// Scrive data_quality.json e gli id dei campioni
const d = $input.first().json; const cfg = d.config;
const outDir = cfg.outputDir.replace(/\/+$/, ''); const prefix = cfg.runLabel;
const mk = async (name, str, mime = 'application/json') => ({ json: { path: `${outDir}/${prefix}_${name}` }, binary: { data: await this.helpers.prepareBinaryData(Buffer.from(str, 'utf8'), `${prefix}_${name}`, mime) } });
return [
  await mk('data_quality.json', JSON.stringify(d.qc, null, 2)),
  await mk('sample_ids.json', JSON.stringify({ run_label: prefix, seed: cfg.seed, discovery_ids: d.discoveryIds, validation_ids: d.validationIds }, null, 2))
];
