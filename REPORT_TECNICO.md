# Report tecnico – Review Analytics (n8n + OpenAI)

> **Stato dei risultati.** Il workflow è stato consegnato ma non eseguito. Le sezioni sui risultati (numeri sul dataset, tassonomia definitiva, validazione) si compilano dopo il primo run: i file generati (`*_taxonomy.md`, `*_aggregations.json`, `*_digest.md`, `*_validation_report.md`) contengono i dati reali. Qui sono descritti metodo, criteri e come leggerli. Nel dataset non ho visto alcuna recensione durante lo sviluppo: i prompt sono generici e nessuna scelta è stata tarata su recensioni specifiche.

## 1. Architettura

Un workflow principale con stadi separati, ciascuno con input/output espliciti e file di checkpoint:

| Stadio | Nodi | Output su disco |
|---|---|---|
| 1. Input e qualità | `Read CSV` → `Parse CSV & quality checks` | `data_quality.json`, `sample_ids.json` |
| 2. Discovery e tassonomia | `Prepare discovery requests` → `OpenAI - Discovery` (lotti) → `Parse discovery…` → `OpenAI - Consolidate taxonomy` → `Build taxonomy` | `taxonomy.json/.md`, `discovery_proposals.json`, `annotation_guide.md` |
| 3. Classificazione | `Prepare classification requests` → `OpenAI - Classify review` (1 chiamata per recensione) | – |
| 4. Validazione/normalizzazione | `Validate & normalize outputs` | `results.json`, `classification_qa.json`, `failed_reviews.json` |
| 5. Aggregazione | `Aggregate` (codice deterministico, nessun LLM) | `aggregations.json`, `attention_reviews.json`, `validation_sample_template.csv` |
| 6. Digest | `Prepare digest request` → `OpenAI - Digest` → `Build digest` | `digest.md`, `digest.json` |

Un secondo workflow (`Validazione su campione`) confronta l'annotazione manuale con `results.json`.

Principio: **l'LLM giudica, il codice conta.** OpenAI è usato solo per ciò che richiede comprensione del testo (aspetti, sentiment, segnalazioni, narrativa del digest); filtri, validazioni, metriche, tabelle, controllo dei numeri e inserimento delle citazioni sono codice deterministico.

## 2. Ruolo dei campi del CSV

| Campo | Uso | Motivazione |
|---|---|---|
| `review_id` | chiave di tracciabilità | conservato identico in ogni output; controlli di duplicati e completezza |
| `title` | input della classificazione | spesso sintetizza il giudizio (es. "Perfetto/Deludente") ed è testo scritto dall'ospite |
| `text` | input principale | unica fonte del sentiment |
| `rating` | **mai** input della classificazione; usato solo a valle | richiesto sentiment dal solo testo. Serve per controllo di coerenza (rating alto + sentiment negativo e viceversa, elencati per ispezione) e rating medio per periodo come informazione di contesto |
| `travelDate` | asse temporale principale | è quando l'esperienza è stata vissuta; le recensioni senza data sono escluse dall'analisi temporale e contate |
| `publishedDate` | variabile secondaria | distribuzione delle pubblicazioni e ritardo soggiorno→recensione; non usata per l'evoluzione dei giudizi, perché i ritardi possono spostare un giudizio di anni |

## 3. Scelte progettuali

**Discovery e consolidamento degli aspetti.** (1) Campione deterministico (hash del `review_id` con seed; default 150, disgiunto dal campione di validazione), analizzato a lotti da 25: il modello propone aspetti emersi (nome, descrizione, n. recensioni) senza lista predefinita. (2) Il codice fonde le proposte per nome sommando i conteggi. (3) Una chiamata di consolidamento (modello più forte) accorpa sinonimi e sovrapposizioni in 10–22 aspetti con descrizione, "include" ed "esclude" (i confini riducono le ambiguità), dichiara cosa scarta e da quali proposte deriva ogni aspetto; il codice verifica unicità, nomi validi e proposte non assegnate. (4) Viene aggiunto un solo aspetto tecnico, `other`, residuale: garantisce copertura senza forzare classificazioni errate; è l'unico non emerso dalla discovery e lo si dichiara. *Trade-off*: una tassonomia da campione può mancare temi rari; `other` e il numero di menzioni in `other` segnalano se serve rieseguire la discovery. Fissare la tassonomia prima di classificare mantiene la coerenza fra recensioni.

**Classificazione del sentiment.** Una chiamata per recensione (maggiore affidabilità e tracciabilità rispetto ai lotti, dove i risultati si "contaminano" e il mapping per id si rompe). Input: solo `review_id`, `title`, `text`; nessun rating né data. Output vincolato da JSON Schema *strict* (enum del sentiment; l'enum degli aspetti è generato dalla tassonomia, quindi il modello non può inventare nomi). `temperature` 0 e `seed` fissi. Definizioni operative: *positive/negative* = giudizi prevalentemente di un segno; *mixed* = elogi e critiche entrambi rilevanti; *neutral* = nessun giudizio valutativo; sentiment di aspetto valutato separatamente (una recensione negativa può lodare il personale). La lingua è rilevata dal modello (ISO 639-1) e i prompt in inglese gestiscono qualunque lingua.

**Segnalazioni.** Solo problemi gestibili dall'hotel in tre classi: urgenza, sicurezza, recupero dell'ospite, con esempi nel prompt e criteri di esclusione espliciti (rating basso da solo, gusto personale, prezzo vs aspettative, fattori esterni). In caso di dubbio non si segnala (privilegia la precisione: il tempo della direzione è scarso). Il motivo è in italiano, specifico, e prefissato dalla categoria. Il codice impone coerenza (flag senza motivazione → marcata per verifica manuale; flag falso → motivo `null`). Le segnalazioni non dipendono dall'età del soggiorno: l'elenco è ordinato dalla più recente.

**Data e granularità.** `travelDate` come asse (vedi §2). Il nodo di QC misura completezza e interpretabilità di entrambe le date (formati multilingua come "March 2019", `2019-03`, `03/2019`; date gg/mm ambigue non interpretate); `aggregations.json → dates` riporta distribuzione per anno di soggiorno e di pubblicazione e statistiche del ritardo (mediana, quartili, p90, quote > 6 e > 12 mesi, anomalie con ritardo negativo). La granularità è annuale con accorpamento: gli anni, in ordine, si sommano finché il periodo raggiunge `minReviewsPerPeriod` (35); l'eventuale residuo finale confluisce nell'ultimo periodo. Perciò i primi anni, di solito rari, formano un unico periodo. *Limite*: periodi di anni diversi hanno ampiezze diverse; ogni periodo riporta la propria numerosità e la tendenza è calcolata solo con ≥ 10 menzioni per periodo.

**Metriche.** Per aspetto: `mentions` (recensioni con un giudizio), `mention_rate_pct` (salienza), numero e % di positivi/negativi/neutri sulle menzioni, `net_sentiment` = (pos−neg)/menzioni×100. Le menzioni misurano quanto se ne parla, **non** quanto piace: la soddisfazione è letta solo dalle quote di giudizi. Le classifiche "più apprezzati/criticati" usano il limite inferiore di Wilson al 95% della quota positiva/negativa (penalizza gli aspetti con poche menzioni) con soglia minima di menzioni; i conteggi assoluti restano sempre visibili. Il trend è la variazione del saldo tra primo e ultimo periodo affidabile (±10 punti = miglioramento/peggioramento: soglia euristica, modificabile nel codice).

**Digest.** Il modello riceve solo fatti già aggregati e una lista di frasi candidate-citazione estratte dal codice, parola per parola, dalle recensioni. Il modello sceglie gli id e commenta; **il testo della citazione è inserito dal sistema** e riverificato come sottostringa della recensione originale. Tabelle e classifiche nel digest sono generate dal codice, quindi coincidono con `aggregations.json`. I numeri della narrativa sono controllati: ogni valore deve comparire nei fatti; altrimenti il digest riporta un avviso e `digest.json → check` elenca le discrepanze. *Limite*: il controllo verifica i numeri, non la correttezza di interpretazioni qualitative.

**Validazione e qualità dei dati.** Vedi §5. Divisione dei ruoli: lo script Python `eda/review_eda.py` valuta e pulisce il CSV grezzo (encoding, spazi/caratteri di controllo, date normalizzate, `review_id` creato se assente, statistica descrittiva, flag su anomalie) e produce il CSV pulito; n8n parte da quello e mantiene solo salvaguardie minime, senza ripetere pulizia o statistica: colonne obbligatorie, `review_id` presente e univoco, testo/titolo non vuoti (righe escluse e registrate), formato fisso delle date, limitatore e campioni. Poi i controlli sugli output: schema JSON, aspetti fuori tassonomia, duplicati di aspetto, completezza (classificate + fallite = attese), unicità degli id, coerenza sentiment complessivo/aspetti (solo diagnostica).

## 4. Trade-off e limiti

- **Costo/tempo vs affidabilità**: una chiamata per recensione costa più dei lotti, ma evita errori di mapping.
- **Non determinismo**: temperature 0 e seed riducono ma non eliminano la variabilità tra run; `results.json` va archiviato come risultato di riferimento.
- **Tassonomia dipendente dal campione e dal modello**; `other` e la rilettura di `taxonomy.md` sono i controlli.
- **Soggettività** di *mixed/neutral* e della soglia di segnalazione; la validazione quantifica l'accordo ma con un solo annotatore.
- **Taglio dei testi** oltre `textMaxChars` (conteggio in `data_quality.json`).
- **Date**: la completezza di `travelDate` è nota solo dopo il run; se bassa, l'analisi temporale copre solo una parte del dataset (dichiarato nel digest).
- **Segnalazioni** non filtrate per recenza, né per lingua o piattaforma.
- Il workflow non è stato eseguito: possibili adattamenti minori ai parametri dei nodi in base alla versione di n8n.

## 5. Validazione su recensioni non usate nello sviluppo

- **Selezione**: campione casuale riproducibile (hash di seed+`review_id`), dimensione 100 (default), **disgiunto** dal campione di discovery; l'indipendenza è verificata dal workflow di validazione (sovrapposizione = 0). Nessuna recensione è stata usata per scrivere o tarare i prompt.
- **Annotazione**: manuale e cieca (il template non contiene output del modello) seguendo `annotation_guide.md` con la stessa tassonomia.
- **Criteri**: sentiment complessivo (accuracy con IC 95% di Wilson, macro-F1, kappa di Cohen, matrice di confusione); aspetti (precisione/richiamo/F1 per aspetto e micro; accordo sul sentiment dei soli aspetti individuati da entrambi, kappa); segnalazioni (TP/FP/FN, precisione, richiamo, con elenco dei casi e motivazioni).
- **Qualità delle segnalazioni**: leggere uno a uno falsi positivi e falsi negativi; la motivazione deve citare fatti presenti nella recensione.
- **Coerenza**: confronto sentiment complessivo vs aspetti, rating vs sentiment (`aggregations.json → consistency`).
- **Risultati**: *da inserire dopo il run* (`full_validation_report.md`). Limiti noti: un solo annotatore, n piccolo (IC larghi, in particolare per `neutral` e per le segnalazioni, rare), la validazione non copre le aggregazioni né il digest.
- **Analisi degli errori**: da compilare dopo la lettura dei casi discordanti (tipologie: ironia, giudizi impliciti, confini fra aspetti, soglia di severità).

## 6. Possibili miglioramenti

Seconda annotazione indipendente e accordo tra annotatori; rieseguire la classificazione su un sottoinsieme per misurare la stabilità tra run; revisione umana della tassonomia prima della classificazione definitiva; peso decrescente/filtro di recenza per le segnalazioni; intervalli di confidenza nei trend; caricamento dei risultati in un database o dashboard; notifica automatica delle segnalazioni.

## 7. Due spunti di discussione (nessuna implementazione)

1. **Dalla fotografia al monitoraggio.** Con lo stesso schema applicato in continuo alle nuove recensioni, il sistema potrebbe diventare un allarme precoce (un disservizio ricorrente prima che incida sul punteggio pubblico) e un modo per misurare se gli interventi della direzione cambiano davvero i giudizi.
2. **Oltre le recensioni.** Aspetti e segnalazioni potrebbero incrociarsi con dati interni (ticket di manutenzione, sondaggi, occupazione) e con i concorrenti per capire quali criticità siano specifiche dell'hotel e quali di mercato; resta da discutere quale ruolo dare al giudizio umano nelle decisioni derivate.
