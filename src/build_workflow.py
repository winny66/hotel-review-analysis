import json, uuid, pathlib
N = pathlib.Path('nodes')
def code(name, fn, pos):
    return {"parameters": {"jsCode": (N/fn).read_text()}, "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, name)), "name": name, "type": "n8n-nodes-base.code", "typeVersion": 2, "position": pos}
def http(name, pos, batch=None, retries=True):
    opts = {"timeout": 180000}
    if batch: opts["batching"] = {"batch": {"batchSize": batch, "batchInterval": 1000}}
    n = {"parameters": {"method": "POST", "url": "https://api.openai.com/v1/chat/completions", "authentication": "predefinedCredentialType", "nodeCredentialType": "openAiApi",
         "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json.body) }}", "options": opts},
         "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, name)), "name": name, "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2, "position": pos,
         "retryOnFail": True, "maxTries": 4, "waitBetweenTries": 4000, "onError": "continueRegularOutput"}
    return n
def writer(name, pos):
    return {"parameters": {"operation": "write", "fileName": "={{ $json.path }}", "dataPropertyName": "data", "options": {}}, "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, name)), "name": name, "type": "n8n-nodes-base.readWriteFile", "typeVersion": 1, "position": pos}
def sticky(text, pos, w, h, color=7):
    return {"parameters": {"content": text, "height": h, "width": w, "color": color}, "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, text[:40])), "name": "Nota " + text.split('\n')[0].strip('# '), "type": "n8n-nodes-base.stickyNote", "typeVersion": 1, "position": pos}
def setnode(name, fields, pos):
    a = []
    for k, (v, t) in fields.items():
        a.append({"id": str(uuid.uuid5(uuid.NAMESPACE_DNS, name + k)), "name": k, "value": v, "type": t})
    return {"parameters": {"assignments": {"assignments": a}, "options": {}}, "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, name)), "name": name, "type": "n8n-nodes-base.set", "typeVersion": 3.4, "position": pos}
def trig(pos): return {"parameters": {}, "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "trigger")), "name": "Avvio manuale", "type": "n8n-nodes-base.manualTrigger", "typeVersion": 1, "position": pos}
def readf(name, sel, pos): return {"parameters": {"operation": "read", "fileSelector": sel, "options": {"dataPropertyName": "data"}}, "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, name)), "name": name, "type": "n8n-nodes-base.readWriteFile", "typeVersion": 1, "position": pos}
def conns(pairs):
    c = {}
    for a, b in pairs: c.setdefault(a, {"main": [[]]})["main"][0].append({"node": b, "type": "main", "index": 0})
    return c

S, T = ("string", "string"), None
cfg = {
 "csvPath": ("/files/output/eda/ritz_carlton_reviews_clean.csv", "string"),
 "outputDir": ("/files/output", "string"),
 "maxRecords": (120, "number"),
 "seed": ("review-analytics-v1", "string"),
 "discoverySampleSize": (150, "number"),
 "validationSampleSize": (100, "number"),
 "discoveryBatchSize": (25, "number"),
 "textMaxChars": (4000, "number"),
 "model": ("gpt-4.1-mini", "string"),
 "modelStrong": ("gpt-4.1", "string"),
 "temperature": (0, "number"),
 "openaiSeed": (42, "number"),
 "minReviewsPerPeriod": (35, "number"),
 "minMentionsForRanking": (20, "number"),
 "minMentionsPerPeriod": (10, "number"),
}
nodes = [
 trig([0, 300]),
 setnode("Config", cfg, [220, 300]),
 readf("Read CSV", "={{ $json.csvPath }}", [440, 300]),
 code("Parse CSV & quality checks", "01_parse_qc.js", [660, 300]),
 code("Files - data quality", "01b_files_quality.js", [880, 120]), writer("Write data quality", [1100, 120]),
 code("Prepare discovery requests", "02_prepare_discovery.js", [880, 300]),
 http("OpenAI - Discovery", [1100, 300], batch=3),
 code("Parse discovery & build consolidation request", "03_parse_discovery.js", [1320, 300]),
 http("OpenAI - Consolidate taxonomy", [1540, 300]),
 code("Build taxonomy", "04_build_taxonomy.js", [1760, 300]),
 code("Files - taxonomy", "04b_files_taxonomy.js", [1980, 120]), writer("Write taxonomy", [2200, 120]),
 code("Prepare classification requests", "05_prepare_classification.js", [1980, 300]),
 http("OpenAI - Classify review", [2200, 300], batch=5),
 code("Validate & normalize outputs", "06_validate_normalize.js", [2420, 300]),
 code("Files - results", "06b_files_results.js", [2640, 120]), writer("Write results", [2860, 120]),
 code("Aggregate", "07_aggregate.js", [2640, 300]),
 code("Files - aggregation", "07b_files_aggregation.js", [2860, 120+0]), writer("Write aggregation", [3080, 120]),
 code("Prepare digest request", "08_prepare_digest.js", [2860, 300]),
 http("OpenAI - Digest", [3080, 300]),
 code("Build digest", "09_build_digest.js", [3300, 300]), writer("Write digest", [3520, 300]),
]
nodes[-5]["position"] = [2860, 480]; nodes[-4]["position"] = [3080, 480]
nodes[ [n["name"] for n in nodes].index("Write aggregation") ]["position"] = [3080, 480]
nodes[ [n["name"] for n in nodes].index("Files - aggregation") ]["position"] = [2860, 480]
nodes += [
 sticky("## 1. Input e qualità dati\nLettura del CSV pulito dall'EDA, controlli minimi (colonne, review_id, testo), limitatore `maxRecords` (0 = tutte) e campioni deterministici.", [200, 220+0], 700, 230+0, 4),
 sticky("## 2. Discovery e tassonomia\nGli aspetti emergono da un campione (lotti) e vengono consolidati in una tassonomia condivisa. Nessun rating in input.", [860, 200], 960, 280, 5),
 sticky("## 3. Classificazione (una chiamata per recensione)\nSentiment complessivo e per aspetto, lingua, segnalazioni: solo dal testo. Enum degli aspetti = tassonomia.", [1960, 200], 480, 280, 6),
 sticky("## 4. Validazione/normalizzazione e 5. Aggregazione\nControlli di schema, dedup, completezza. Poi metriche per aspetto e per periodo (travelDate).", [2400, 200], 520, 280, 3),
 sticky("## 6. Digest in italiano\nNarrativa LLM + tabelle deterministiche + citazioni verbatim verificate.", [2840, 200], 800, 280, 2),
 sticky("# Review Analytics - workflow principale\n1) Collega la credenziale OpenAI ai 4 nodi 'OpenAI - ...'.\n2) Primo giro: maxRecords=120 (solo collaudo).\n3) Elaborazione definitiva: maxRecords=0 (tutte le recensioni).\nVedi README per Docker e file di output.", [0, 20], 460, 170, 7),
]
pairs = [("Avvio manuale","Config"),("Config","Read CSV"),("Read CSV","Parse CSV & quality checks"),
 ("Parse CSV & quality checks","Files - data quality"),("Files - data quality","Write data quality"),
 ("Parse CSV & quality checks","Prepare discovery requests"),("Prepare discovery requests","OpenAI - Discovery"),
 ("OpenAI - Discovery","Parse discovery & build consolidation request"),("Parse discovery & build consolidation request","OpenAI - Consolidate taxonomy"),
 ("OpenAI - Consolidate taxonomy","Build taxonomy"),("Build taxonomy","Files - taxonomy"),("Files - taxonomy","Write taxonomy"),
 ("Build taxonomy","Prepare classification requests"),("Prepare classification requests","OpenAI - Classify review"),
 ("OpenAI - Classify review","Validate & normalize outputs"),("Validate & normalize outputs","Files - results"),("Files - results","Write results"),
 ("Validate & normalize outputs","Aggregate"),("Aggregate","Files - aggregation"),("Files - aggregation","Write aggregation"),
 ("Aggregate","Prepare digest request"),("Prepare digest request","OpenAI - Digest"),("OpenAI - Digest","Build digest"),("Build digest","Write digest")]
wf = {"name": "Review Analytics - Hotel (principale)", "nodes": nodes, "connections": conns(pairs), "active": False,
      "settings": {"executionOrder": "v1", "saveDataSuccessExecution": "all", "saveManualExecutions": True}, "pinData": {}, "meta": {"templateCredsSetupCompleted": False}, "tags": []}
out = pathlib.Path('/mnt/project-files/n8n-review-analytics'); out.mkdir(exist_ok=True)
(out/'review_analytics_workflow.json').write_text(json.dumps(wf, ensure_ascii=False, indent=2))

# --- workflow di validazione
vn = [trig([0,200]),
 setnode("Validation config", {"annotationsCsv": ("/files/validation/validation_annotations.csv","string"), "resultsJson": ("/files/output/full_results.json","string"), "taxonomyJson": ("/files/output/full_taxonomy.json","string"), "sampleIdsJson": ("/files/output/full_sample_ids.json","string"), "outputDir": ("/files/output","string")}, [220,200]),
 code("Build file list","v1_file_list.js",[440,200]),
 readf("Read files","={{ $json.path }}",[660,200]),
 code("Compute validation","v2_compute.js",[880,200]), writer("Write validation report",[1100,200]),
 sticky("# Validazione su campione indipendente\nPrerequisito: file di annotazione compilato a mano (da *_validation_sample_template.csv) in /files/validation/.\nSe hai eseguito il collaudo con 120 recensioni cambia i percorsi da full_* a test_120_*.", [0,0], 700, 150, 7)]
vp = [("Avvio manuale","Validation config"),("Validation config","Build file list"),("Build file list","Read files"),("Read files","Compute validation"),("Compute validation","Write validation report")]
vw = {"name": "Review Analytics - Validazione su campione", "nodes": vn, "connections": conns(vp), "active": False, "settings": {"executionOrder": "v1"}, "pinData": {}, "meta": {}, "tags": []}
(out/'review_analytics_validation_workflow.json').write_text(json.dumps(vw, ensure_ascii=False, indent=2))
print("ok", len(nodes), len(vn))
