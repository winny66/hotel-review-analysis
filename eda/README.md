# EDA e pulizia recensioni

Analisi esplorativa e pulizia **non distruttiva** del CSV grezzo (`ritz_carlton_reviews.csv`).

## Uso
```bash
cd n8n-review-analytics/eda
python -m venv .venv && . .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```
Poi, dalla cartella `eda` (anche da PowerShell):
```powershell
python review_eda.py --input ../data/input/ritz_carlton_reviews.csv --outdir ../data/output/eda
```

## Cosa fa
- Controlla struttura, encoding, nulli/vuoti, rating (1–5), formato date, testi vuoti.
- **Indice**: se `review_id` è completo e univoco viene usato come indice; altrimenti crea `review_id` sequenziale (1..N, nome configurabile con `--index-name`). La scelta è riportata nel riepilogo.
- **Pulizia** (solo formale): trim, spazi multipli, caratteri di controllo, entità HTML, NFC; date normalizzate (`travelDate` → `YYYY-MM`, `publishedDate` → `YYYY-MM-DD`); rating a intero.
- **Niente cancellazioni**: righe e file originale intatti; duplicati e anomalie marcati con colonne `flag_*`.
- La **lingua** non è rilevata qui: è un output della classificazione OpenAI in n8n.
- Statistica descrittiva (rating, lunghezza testi, distribuzione per anno, distanza soggiorno→pubblicazione) e riepilogo a console.

## Output (in `--outdir`)
`<nome>_clean.csv` (input del workflow n8n), `eda_report.json`.
