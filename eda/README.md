# EDA e pulizia recensioni

Analisi esplorativa e pulizia **non distruttiva** del CSV grezzo (`ritz_carlton_reviews.csv`).

## Uso
```bash
cd n8n-review-analytics/eda
python -m venv .venv && . .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python review_eda.py --input ../data/input/ritz_carlton_reviews.csv --outdir ../data/output/eda
```
Opzione `--force-id`: crea l'indice sequenziale anche se `review_id` è già valido.

## Cosa fa
- Controlla struttura, encoding, nulli/vuoti, rating (1–5), formato date, testi vuoti/brevi/mojibake.
- **Indice**: se `review_id` è completo e univoco viene usato come indice; altrimenti crea `review_id` sequenziale (1..N, nome configurabile con `--index-name`). La scelta è riportata nel riepilogo.
- **Pulizia** (solo formale): trim, spazi multipli, caratteri di controllo, entità HTML, NFC; date normalizzate (`travelDate` → `YYYY-MM`, `publishedDate` → `YYYY-MM-DD`; originali in `*_raw`); rating a intero.
- **Niente cancellazioni**: righe e file originale intatti; duplicati e anomalie marcati con colonne `flag_*`.
- **Lingue**: `lingua-language-detector` (offline, deterministico; nessun seed necessario, `LANG_SEED=42` fissato per eventuali campionamenti). Colonne `language`, `language_confidence`, `flag_lang_low_reliability` (testo <20 caratteri o confidenza <0.5).
- Statistica descrittiva (rating, lunghezza testi, distribuzione per anno, distanza soggiorno→pubblicazione) e riepilogo a console.

## Output (in `--outdir`)
`<nome>_clean.csv`, `eda_report.json`, `language_summary.csv`.
