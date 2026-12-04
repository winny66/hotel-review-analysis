const c = $('Validation config').first().json;
return [c.annotationsCsv, c.resultsJson, c.taxonomyJson, c.sampleIdsJson].map(p => ({ json: { path: p } }));
