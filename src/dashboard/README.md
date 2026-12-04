# Dashboard Review Analytics

Webapp statica in italiano (HTML/JS, nessuna dipendenza, nessuna licenza). Palette blu/verde.

## Avvio
```
python3 dashboard/serve.py        # apre http://localhost:8080/dashboard/ (porta opzionale: serve.py 9000)
```
Serve solo Python 3. In alternativa apri `dashboard/index.html` e **trascina** nella pagina i file (CSV pulito + JSON dei risultati).

## Dati letti automaticamente (cartella `data/output/`)
| File | Uso |
|---|---|
| `eda/ritz_carlton_reviews_clean.csv` | testo, rating, date (sempre disponibile) |
| `<run>_results.json` | sentiment, aspetti, segnalazioni (`full_` o `test_120_`) |
| `<run>_taxonomy.json` | etichette italiane degli aspetti |
| `<run>_attention_reviews.json` | categoria della segnalazione (urgenza/sicurezza/recupero) |
| `<run>_digest.md`, `<run>_classification_qa.json`, `<run>_data_quality.json` | tab Digest e Qualità dati |
| `eda/eda_report.json` | controlli EDA |

Il selettore "Run" elenca i run trovati. Senza risultati n8n la dashboard mostra solo i dati esplorativi; dopo il run del workflow basta ricaricare la pagina.

## Schede
Panoramica (KPI) · Aspetti (menzioni vs soddisfazione, apprezzati/criticati con Wilson) · Evoluzione (per travelDate, anni accorpati ≥35 recensioni, heatmap) · Segnalazioni (alert con motivazione, filtri, "gestita", export CSV) · Recensioni (ricerca e filtri) · Digest · Qualità dati. Filtri globali: lingua e anni di soggiorno.

Le statistiche sono ricalcolate dal browser su `results.json` con le stesse definizioni del workflow (saldo = (pos−neg)/menzioni, soglie 35/10 menzioni).

## Dati di esempio
`?demo=1` (http://localhost:8080/dashboard/?demo=1) carica `dashboard/demo/`: dati **sintetici casuali**, solo per provare la grafica, con banner rosso. Rigenerabili con `python3 dashboard/demo/make_demo.py`. Non vanno mai usati come risultati.
