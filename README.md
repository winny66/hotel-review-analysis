# Review Analytics – Ritz-Carlton

Workflow **n8n + OpenAI** che trasforma le recensioni pubbliche di un hotel di lusso in informazioni utili alla direzione.

## Scopo
Dato un CSV di 1.927 recensioni multilingua, il sistema individua:
- cosa gli ospiti **apprezzano** e **criticano**, per aspetto dell'esperienza;
- l'**evoluzione dei giudizi nel tempo** (per data di soggiorno);
- le recensioni che richiedono **attenzione** (urgenza, sicurezza, recupero dell'ospite), con motivazione;
- un **digest in italiano** per un pubblico non tecnico, coerente con i dati aggregati.

## Come è nato
Progetto nato da una specifica funzionale: classificare sentiment e aspetti con OpenAI **solo dal testo** (rating escluso), con aspetti **emersi dai dati** e non imposti, tutto in n8n su Docker locale, riproducibile e senza inventare informazioni o citazioni.

## Come si è sviluppato
1. **EDA e pulizia** non distruttiva del CSV (qualità, lingue, completezza e distanza tra `travelDate` e `publishedDate`).
2. **Discovery** degli aspetti su un campione → consolidamento in una **tassonomia condivisa**.
3. **Classificazione** di ogni recensione con la tassonomia fissata, poi **validazione e normalizzazione** del JSON.
4. **Aggregazione** deterministica (menzioni vs soddisfazione, intervalli di Wilson, anni accorpati a ≥35 recensioni) e **digest** con controllo di numeri e citazioni.
5. **Validazione** su un campione indipendente annotato a mano (secondo workflow).
6. **Dashboard** web statica per esplorare i risultati.

Principio guida: *l'LLM giudica, il codice conta.* Il workflow non è stato eseguito durante lo sviluppo: i risultati si generano al primo run.

## Struttura
```
├── README.md
├── .gitignore
└── src/
    ├── review_analytics_workflow.json              # workflow principale (import in n8n)
    ├── review_analytics_validation_workflow.json   # confronto con annotazione manuale
    ├── build_workflow.py + nodes/                  # sorgenti leggibili dei nodi Code
    ├── docker-compose.yml                          # n8n locale (./data ⇄ /files)
    ├── eda/                                        # analisi e pulizia del CSV (Python)
    ├── dashboard/                                  # webapp statica (python3 serve.py)
    ├── docs/REPORT_TECNICO.md                      # architettura, scelte, limiti, validazione
    └── data/{input,output,validation}/             # vuote: dati e output non versionati
```

## Avvio rapido
1. Copia il dataset in `src/data/input/ritz_carlton_reviews.csv` (non incluso nel repository).
2. `cd src && docker compose up -d`, apri http://localhost:5678.
3. In n8n importa i due JSON e crea la credenziale **OpenAI**, assegnandola ai 4 nodi `OpenAI - …`.
4. Nodo `Config`: `maxRecords=120` per il collaudo, `0` per tutte le recensioni. Esegui.
5. Risultati in `src/data/output/`; dashboard: `python3 src/dashboard/serve.py`.

Dettagli e parametri: `src/docs/REPORT_TECNICO.md`.
