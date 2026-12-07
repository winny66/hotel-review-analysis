# Report tecnico – Review Analytics (n8n + OpenAI)

> **Stato dei risultati.** Le sezioni sui risultati (risultati sul dataset, tassonomia definitiva, validazione) si compilano dopo il primo run: i file generati (`*_taxonomy.md`, `*_aggregations.json`, `*_digest.md`, `*_validation_report.md`) contengono i dati reali. Qui descrivo metodo, criteri e come leggerli. Nel dataset non ho visto alcuna recensione durante lo sviluppo: i prompt sono generici e nessuna scelta è stata tarata su recensioni specifiche.

## 1. Architettura

Ho organizzato il sistema in un workflow principale con stadi separati, ciascuno con input/output espliciti e file di checkpoint:

| Stadio | Nodi | Output su disco |
|---|---|---|
| 0. EDA (fuori da n8n, Python) | `eda/review_eda.py` | `eda/ritz_carlton_reviews_clean.csv`, `eda/eda_report.json` |
| 1. Input e controlli minimi | `Read CSV` (CSV pulito) → `Parse CSV & quality checks` | `data_quality.json`, `sample_ids.json` |
| 2. Discovery e tassonomia | `Prepare discovery requests` → `OpenAI - Discovery` (lotti) → `Parse discovery…` → `OpenAI - Consolidate taxonomy` → `Build taxonomy` | `taxonomy.json/.md`, `discovery_proposals.json`, `annotation_guide.md` |
| 3. Classificazione | `Prepare classification requests` → `OpenAI - Classify review` (1 chiamata per recensione) | – |
| 4. Validazione/normalizzazione | `Validate & normalize outputs` | `results.json`, `classification_qa.json`, `failed_reviews.json` |
| 5. Aggregazione | `Aggregate` (codice deterministico, nessun LLM) | `aggregations.json`, `attention_reviews.json`, `validation_sample_template.csv` |
| 6. Digest | `Prepare digest request` → `OpenAI - Digest` → `Build digest` | `digest.md`, `digest.json` |

Lo stadio 0 si esegue una volta, prima di n8n, e va rifatto su ogni nuova macchina (`data/output/` non è versionata). Ho aggiunto un secondo workflow (`Validazione su campione`) che confronta l'annotazione manuale con `results.json`.

Principio che seguo: **l'LLM giudica, il codice conta.** Uso OpenAI solo per ciò che richiede comprensione del testo (aspetti, sentiment, segnalazioni, narrativa del digest); filtri, validazioni, metriche, tabelle, controllo dei numeri e inserimento delle citazioni sono codice deterministico.

## 2. Ruolo dei campi del CSV

| Campo | Uso | Motivazione |
|---|---|---|
| `review_id` | chiave di tracciabilità | assente nel CSV originale: lo crea l'EDA (sequenziale 1..N); conservato identico in ogni output; n8n ne controlla presenza e unicità |
| `title` | input della classificazione | spesso sintetizza il giudizio (es. "Perfetto/Deludente") ed è testo scritto dall'ospite; ripulito dall'EDA |
| `text` | input principale | unica fonte del sentiment (e della lingua, rilevata da OpenAI); ripulito dall'EDA |
| `rating` | **mai** input della classificazione; usato solo a valle | richiesto sentiment dal solo testo. Serve per controllo di coerenza (rating alto + sentiment negativo e viceversa, elencati per ispezione) e rating medio per periodo come informazione di contesto |
| `travelDate` | asse temporale principale | è quando l'esperienza è stata vissuta; normalizzata dall'EDA in `YYYY-MM`; le recensioni senza data (30 su 1.927) sono escluse dall'analisi temporale e contate |
| `publishedDate` | variabile secondaria | normalizzata dall'EDA in `YYYY-MM-DD`; distribuzione delle pubblicazioni e ritardo soggiorno→recensione; non usata per l'evoluzione dei giudizi, perché i ritardi possono spostare un giudizio di anni |

## 3. Scelte progettuali

Per ogni scelta indico come agisco, perché, e cosa succede se non basta.

**Come si individuano gli aspetti (discovery).**
- *Come agisco.* Non parto da una lista decisa a tavolino. Faccio leggere a OpenAI un campione fisso di recensioni (default 150, scelto con un criterio ripetibile) a gruppi di 25, e chiedo di proporre i temi di cui parlano gli ospiti. Il codice unisce le proposte uguali e somma le menzioni; una seconda chiamata, con il modello più forte, accorpa i sinonimi e arriva a 10–22 aspetti, ciascuno con descrizione e confini ("include" / "esclude"). Il codice controlla che i nomi siano unici e che nessuna proposta sia rimasta fuori.
- *Perché.* Gli aspetti devono emergere dalle recensioni, non essere imposti. Fissare la lista prima di classificare fa sì che tutte le recensioni siano giudicate con lo stesso metro.
- *Aspetto "other".* È l'unico aggiunto a mano, come contenitore per ciò che non rientra altrove: evita classificazioni forzate ed è dichiarato come non emerso dalla discovery.
- *Limite.* Un campione può non vedere temi rari. Se `other` raccoglie troppe menzioni, si rilegge `taxonomy.md` e si ripete la discovery.

**Come si valuta il sentiment.**
- *Come agisco.* Faccio una chiamata per recensione, passando solo titolo e testo: niente rating, niente date. Il modello deve rispondere in un formato rigido (sentiment ammessi e nomi degli aspetti ammessi sono quelli della tassonomia), quindi non può inventare etichette. Temperatura 0 e seed fisso per avere risultati il più possibile ripetibili. La lingua la rileva solo OpenAI.
- *Regole.* *positive* o *negative* = giudizi prevalentemente di un segno; *mixed* = elogi e critiche entrambi rilevanti; *neutral* = nessun giudizio. Ogni aspetto è valutato a parte: una recensione negativa può lodare il personale.
- *Perché una chiamata per recensione.* Costa di più dei lotti, ma evita che le recensioni si "contaminino" tra loro e che l'abbinamento agli id si rompa. Conta di più l'affidabilità.
- *Perché senza rating.* Così il sentiment misura ciò che dice il testo; il rating resta come controllo a valle.

**Quando una recensione va alla direzione.**
- *Come agisco.* Segnalo solo problemi che l'hotel può gestire, in tre classi: urgenza (es. niente acqua calda, camera inutilizzabile), sicurezza, recupero dell'ospite (disservizio o comportamento da correggere). Il prompt esclude esplicitamente: rating basso da solo, gusti personali, prezzo contro aspettative, fattori esterni all'hotel.
- *Come si legge.* Nel dubbio non segnalo: il tempo della direzione è poco, quindi privilegio la precisione. La motivazione è in italiano, specifica, e cita solo ciò che dice la recensione. Se il segnale è attivo senza motivazione, il codice lo marca per verifica; se non è attivo, il motivo è `null`. L'elenco è ordinato dalla più recente.

**Quale data usare e come raggruppare.**
- *Come agisco.* Leggo l'evoluzione su `travelDate`, perché è quando l'ospite ha vissuto l'esperienza. `publishedDate` serve a vedere quando si pubblica e quanto tempo passa dal soggiorno alla recensione, non a datare i giudizi. Le recensioni senza `travelDate` (30 nel dataset, 1,6%) restano nei conteggi generali ma fuori dall'analisi temporale, e sono dichiarate.
- *Granularità.* Per anno. Gli anni si sommano in ordine finché il periodo arriva a 35 recensioni (`minReviewsPerPeriod`), l'eventuale residuo finale va nell'ultimo periodo. Nei dati reali gli anni iniziali sono pochissimi (2003–2009: da 1 a 38 recensioni l'anno) e formeranno un unico periodo; il 2017 ne ha 350.
- *Limite.* Periodi di ampiezza diversa non sono perfettamente confrontabili: ciascuno riporta la propria numerosità e il trend si calcola solo con almeno 10 menzioni per periodo.

**Come si misurano apprezzamento e critica.**
- *Come agisco.* Per ogni aspetto conto le menzioni (quante recensioni lo giudicano), la quota di giudizi positivi, negativi e neutri, e il saldo netto = (positivi − negativi) / menzioni × 100.
- *Attenzione.* Le menzioni dicono *quanto se ne parla*, non *quanto piace*: la soddisfazione si legge solo dalle quote.
- *Classifiche.* Per "più apprezzati" e "più criticati" uso il limite inferiore di Wilson (95%) della quota, così un aspetto con 5 menzioni non scavalca uno con 300. Servono almeno `minMentionsForRanking` menzioni; i numeri assoluti restano sempre visibili.
- *Trend.* Calcolo la differenza del saldo tra primo e ultimo periodo affidabile; ±10 punti = miglioramento/peggioramento (soglia pratica che ho scelto, modificabile).

**Come si scrive il digest.**
- *Come agisco.* Al modello passo solo numeri già calcolati e una lista di frasi candidate-citazione, estratte dal codice parola per parola. Il modello sceglie quali usare e scrive la narrativa in italiano. Il testo della citazione lo inserisco io via codice, ricontrollandolo contro la recensione originale. Tabelle e classifiche sono generate dal codice, quindi coincidono con `aggregations.json`.
- *Controllo.* Pretendo che ogni numero della narrativa compaia nei dati; altrimenti il digest mostra un avviso e `digest.json → check` elenca le differenze. Il controllo copre i numeri, non le interpretazioni.

**Chi fa cosa: EDA Python e n8n.**
- *EDA (`eda/review_eda.py`).* Preparo il dato: leggo il CSV grezzo senza modificarlo, pulisco i testi (spazi, caratteri di controllo, entità HTML), normalizzo le date (`YYYY-MM` e `YYYY-MM-DD`), **creo `review_id`** (sequenziale 1..N, perché il file originale non lo contiene), segnalo con flag date incongruenti, date mancanti e testi duplicati, e calcolo la statistica descrittiva. Non elimino righe e non rilevo la lingua. Produco un CSV pulito a 10 colonne (le 6 originali più 4 di servizio: `flag_travel_missing`, `lag_days_travel_to_published`, `flag_travel_after_published`, `flag_dup_text`) ed `eda_report.json`.
- *n8n.* Parto dal CSV pulito e faccio solo controlli minimi: colonne obbligatorie, `review_id` presente e univoco, titolo o testo non vuoti (le righe escluse sono registrate), limitatore e campioni. Non ripeto pulizia né statistiche.
- *Perché.* Voglio che ogni passo abbia un solo responsabile e un solo posto in cui guardare; la lingua dipende solo dal modello, senza due fonti in conflitto.

**Come si controlla la qualità.**
- *Sugli output.* Schema JSON, aspetti fuori tassonomia, duplicati di aspetto, completezza (classificate + fallite = attese), unicità degli id, coerenza tra sentiment complessivo e aspetti (solo diagnostica).
- *Sul campione indipendente.* Vedi §5.

## 4. Trade-off e limiti

- **Costo/tempo vs affidabilità**: una chiamata per recensione costa più dei lotti, ma ho scelto l'affidabilità perché evita errori di mapping.
- **Non determinismo**: temperature 0 e seed riducono ma non eliminano la variabilità tra run; `results.json` va archiviato come risultato di riferimento.
- **Tassonomia dipendente dal campione e dal modello**; `other` e la rilettura di `taxonomy.md` sono i controlli.
- **Soggettività** di *mixed/neutral* e della soglia di segnalazione; la validazione quantifica l'accordo ma con un solo annotatore.
- **Taglio dei testi** oltre `textMaxChars` (conteggio in `data_quality.json`).
- **Date**: `travelDate` manca in 30 recensioni su 1.927 (1,6%, da `eda_report.json`), escluse dall'analisi temporale e dichiarate nel digest; 2 recensioni hanno un soggiorno dichiarato successivo alla pubblicazione (flag EDA, ritardo negativo contato come anomalia e non usato nelle statistiche del ritardo).
- **Duplicati**: l'EDA li segnala ma non li elimina (testi duplicati nel dataset: 0).
- **Segnalazioni** non filtrate per recenza, né per lingua o piattaforma.
- Non ho eseguito il workflow: sono possibili adattamenti minori ai parametri dei nodi in base alla versione di n8n.

## 4.1 Repository e riproducibilità

Sul repository GitHub `hotel-review-analysis` ho pubblicato codice, workflow, README e il CSV originale (`data/input/`). Ho escluso con `.gitignore` `data/output/` e `data/validation/` (rigenerabili o personali; restano le cartelle con `.gitkeep`), `docs/` e `src/build_workflow.py` (script che assembla il JSON, resta su disco). Per riprodurre: Docker + `docker compose up`, esecuzione dell'EDA, import dei due workflow, credenziale OpenAI (vedi README). Il README usa il nome "Luxury Hotel NY" nel testo; i nomi dei file restano `ritz_carlton_*`.

## 5. Validazione su recensioni non usate nello sviluppo

- **Selezione**: uso un campione casuale riproducibile (hash di seed+`review_id`), di dimensione 100 (default), **disgiunto** dal campione di discovery; l'indipendenza è verificata dal workflow di validazione (sovrapposizione = 0). Non ho usato nessuna recensione per scrivere o tarare i prompt.
- **Annotazione**: manuale e cieca (il template non contiene output del modello), da fare seguendo `annotation_guide.md` con la stessa tassonomia.
- **Criteri**: sentiment complessivo (accuracy con IC 95% di Wilson, macro-F1, kappa di Cohen, matrice di confusione); aspetti (precisione/richiamo/F1 per aspetto e micro; accordo sul sentiment dei soli aspetti individuati da entrambi, kappa); segnalazioni (TP/FP/FN, precisione, richiamo, con elenco dei casi e motivazioni).
- **Qualità delle segnalazioni**: leggo uno a uno falsi positivi e falsi negativi; verifico che la motivazione citi fatti presenti nella recensione.
- **Coerenza**: confronto sentiment complessivo vs aspetti, rating vs sentiment (`aggregations.json → consistency`).
- **Risultati**: *da inserire dopo il run* (`full_validation_report.md`). Limiti noti: c'è un solo annotatore, n piccolo (IC larghi, in particolare per `neutral` e per le segnalazioni, rare), la validazione non copre le aggregazioni né il digest.
- **Analisi degli errori**: la compilo dopo la lettura dei casi discordanti (tipologie: ironia, giudizi impliciti, confini fra aspetti, soglia di severità).

## 6. Possibili miglioramenti

Seconda annotazione indipendente e accordo tra annotatori; rieseguire la classificazione su un sottoinsieme per misurare la stabilità tra run; revisione umana della tassonomia prima della classificazione definitiva; peso decrescente/filtro di recenza per le segnalazioni; intervalli di confidenza nei trend; caricamento dei risultati in un database o dashboard; notifica automatica delle segnalazioni.

## 7. Due spunti di discussione

1. **Dalla fotografia al monitoraggio.** Con lo stesso schema applicato in continuo alle nuove recensioni, il sistema potrebbe diventare un allarme precoce (un disservizio ricorrente prima che incida sul punteggio pubblico) e un modo per misurare se gli interventi della direzione cambiano davvero i giudizi.
2. **Oltre le recensioni.** Aspetti e segnalazioni potrebbero incrociarsi con dati interni (ticket di manutenzione, sondaggi, occupazione) e con i concorrenti per capire quali criticità siano specifiche dell'hotel e quali di mercato; resta da discutere quale ruolo dare al giudizio umano nelle decisioni derivate.
