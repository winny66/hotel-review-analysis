# Review Analytics – Luxury Hotel NY (n8n + Docker + OpenAI)

Contenuto della cartella

| File | Cosa è |
|---|---|
| `review_analytics_workflow.json` | Workflow principale (import in n8n) |
| `review_analytics_validation_workflow.json` | Workflow di confronto con l'annotazione manuale |
| `docker-compose.yml` | n8n locale con cartella condivisa `./data` ⇄ `/files` |
| `eda/` | Script Python di EDA e pulizia del CSV grezzo (vedi `eda/README.md`) |
| `dashboard/` | Dashboard statica di consultazione dei risultati (vedi `dashboard/README.md`) |
| `REPORT_TECNICO.md` | Architettura, scelte, trade-off, limiti, protocollo di validazione, spunti |
| `src/nodes/` | Codice leggibile dei nodi Code (lo script `build_workflow.py` che assembla il JSON non è versionato) |
| `docs/` | Documenti di sviluppo (PDF/DOCX e script di generazione), non versionati |
| `.gitattributes` | Normalizzazione dei fine riga (LF) |

Repository: https://github.com/winny66/hotel-review-analysis

> `data/output/` e `data/validation/` non sono versionate: i risultati (`test_120_*`, `full_*`), la tassonomia, le aggregazioni, il digest e il report di validazione vengono **generati dai tuoi run** e restano in locale.

## 1. Avvio

1. Installa Docker Desktop.
2. In questa cartella: `docker compose up -d` (monta `./data` in `/files`; le variabili di timeout e `N8N_RESTRICT_FILE_ACCESS_TO=/files` sono già nel compose), poi apri http://localhost:5678 e crea l'utente locale.
3. Il dataset grezzo è già nel repository (`data/input/ritz_carlton_reviews.csv`). Esegui l'EDA (comando esatto in `eda/README.md`, da `eda/`: `python review_eda.py --input ../data/input/ritz_carlton_reviews.csv --outdir ../data/output/eda`): legge il CSV grezzo e produce in `data/output/eda/` il file `ritz_carlton_reviews_clean.csv` (con `review_id`, date normalizzate `YYYY-MM` / `YYYY-MM-DD`, testi puliti) e `eda_report.json`. `data/output/` non è versionata, quindi va generata con questo passo su ogni nuova macchina. **Il workflow n8n legge il CSV pulito**, non quello grezzo.
4. In n8n: *Workflows → Import from File* e importa i due JSON.
5. Crea la credenziale **OpenAI** (*Credentials → New → OpenAI API*, con la tua API key) e selezionala nei 4 nodi HTTP: `OpenAI - Discovery`, `OpenAI - Consolidate taxonomy`, `OpenAI - Classify review`, `OpenAI - Digest`. (La chiave resta nelle credenziali di n8n, non nel workflow.)

## 2. Configurazione (nodo `Config`)

| Parametro | Default | Note |
|---|---|---|
| `csvPath` | `/files/output/eda/ritz_carlton_reviews_clean.csv` | percorso **nel container** |
| `outputDir` | `/files/output` | |
| `maxRecords` | **120** | limitatore: 120 = collaudo; **0 = tutte le recensioni** |
| `seed` | `review-analytics-v1` | rende riproducibili limitatore e campioni |
| `discoverySampleSize` / `validationSampleSize` | 150 / 100 | (ridotti automaticamente al 50% / 25% se `maxRecords` è piccolo) |
| `discoveryBatchSize` | 25 | recensioni per chiamata di discovery |
| `textMaxChars` | 4000 | troncamento del testo inviato al modello (registrato nel QA) |
| `model` / `modelStrong` | `gpt-4.1-mini` / `gpt-4.1` | classificazione e discovery / consolidamento tassonomia e digest. Modificabili; se un modello non accetta `temperature`, imposta `temperature` a `-1` |
| `temperature`, `openaiSeed` | 0, 42 | massima ripetibilità (OpenAI non garantisce determinismo assoluto) |
| `minReviewsPerPeriod` | 35 | soglia per accorpare anni adiacenti |
| `minMentionsForRanking` | 20 | soglia per la classifica apprezzati/criticati (ridotta automaticamente su dataset piccoli) |
| `minMentionsPerPeriod` | 10 | menzioni minime per considerare affidabile un aspetto in un periodo |

## 3. Procedura

1. **Collaudo** (`maxRecords=120`): *Execute workflow*. Serve solo a verificare cablaggio, mapping, trasformazioni e output. I file hanno prefisso `test_120_`.
2. **Elaborazione definitiva**: imposta `maxRecords = 0` ed esegui di nuovo. La discovery viene rifatta sul dataset completo (la tassonomia definitiva è quella del run `full`). File con prefisso `full_`.
3. **Validazione su campione indipendente**:
   - apri `full_validation_sample_template.csv` (stesse recensioni di `full_sample_ids.json → validation_ids`, mai usate nella discovery) e `full_annotation_guide.md`;
   - compila **senza guardare i risultati del modello** `human_overall_sentiment`, `human_aspects` (`staff:positive;room:negative`), `human_needs_attention` (yes/no), `human_attention_note`;
   - salva come `data/validation/validation_annotations.csv` (CSV UTF-8);
   - esegui il workflow *Validazione su campione*; produce `full_validation_report.md/.json`.

## 4. File prodotti in `data/output/` (prefisso `test_120_` o `full_`)

| File | Deliverable |
|---|---|
| `results.json` | Risultati per tutte le recensioni, schema esatto del punto 4 della specifica |
| `taxonomy.json` / `taxonomy.md` | Tassonomia definitiva con descrizioni, confini, aspetti scartati; `discovery_proposals.json` = proposte grezze |
| `aggregations.json` | Metriche per aspetto, classifiche, analisi delle date, periodi e trend, segnalazioni, coerenze |
| `attention_reviews.json` | Elenco completo delle recensioni segnalate (ordinate dalla più recente) |
| `digest.md` / `digest.json` | Digest per la direzione in italiano + esito dei controlli (numeri, citazioni) |
| `data_quality.json` | Controlli preliminari, esclusioni, completezza delle date |
| `classification_qa.json`, `failed_reviews.json` | Controlli di completezza/validità; eventuali recensioni non classificate |
| `sample_ids.json`, `validation_sample_template.csv`, `annotation_guide.md` | Materiale per la validazione |

## 5. Note operative

- Una chiamata OpenAI per recensione (~1.900) più poche chiamate di discovery/consolidamento/digest. Il nodo di classificazione ha 5 richieste/secondo e 4 tentativi; eventuali fallimenti finiscono in `failed_reviews.json` e il QA lo segnala: rilancia il workflow.
- I nodi di scrittura non creano cartelle: `data/input`, `data/output`, `data/validation` esistono già. I file si sovrascrivono a ogni run con lo stesso prefisso.
- Il workflow è stato progettato per n8n con task runner per i nodi Code (nessun modulo esterno, nessun accesso a `fs`/`crypto`). Se la tua versione di n8n differisce, i parametri di `Read/Write Files from Disk` e `HTTP Request` sono quelli standard (v1 / v4.2).
- Costo: dipende dai modelli scelti; con i default è dell'ordine di pochi dollari per l'intero dataset (stima da verificare sul tuo account).

## 6. Dashboard

`python3 dashboard/serve.py` apre http://localhost:8080/dashboard/ e legge `data/output/`. Con `?demo=1` usa dati sintetici di prova (mai come risultati). Dettagli in `dashboard/README.md`.
