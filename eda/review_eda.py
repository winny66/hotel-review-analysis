#!/usr/bin/env python3
"""EDA + pulizia non distruttiva del CSV recensioni.

- Il file di input NON viene mai modificato; nessuna riga viene eliminata.
- Anomalie e duplicati sono segnalati con colonne flag_*.
- Output: <outdir>/<nome>_clean.csv, eda_report.json, language_summary.csv
"""
import argparse, html, json, re, sys, unicodedata
from pathlib import Path
import numpy as np
import pandas as pd

EXPECTED = ["review_id", "title", "rating", "travelDate", "publishedDate", "text"]
NULL_TOKENS = {"", "nan", "none", "null", "n/a", "na", "-", "--"}
ENCODINGS = ["utf-8-sig", "utf-8", "cp1252", "latin-1"]
TRAVEL_FMTS = ["%B %Y", "%b %Y", "%Y-%m", "%m/%Y", "%Y/%m", "%Y-%m-%d", "%Y"]
PUB_FMTS = ["%Y-%m-%dT%H:%M:%S.%fZ", "%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%dT%H:%M:%S%z",
            "%Y-%m-%d %H:%M:%S", "%Y-%m-%d", "%d/%m/%Y", "%B %d, %Y", "%d %B %Y", "%b %d, %Y"]
CTRL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f​‎‏﻿]")
MOJIBAKE_RE = re.compile("(?:\u00c3[\u0080-\u00bf]|\u00e2\u20ac|\u00c2[\u0080-\u00bf ]|\ufffd)")
SHORT_TEXT = 20  # sotto questa soglia la lingua e' poco affidabile
LANG_SEED = 42   # lingua e' deterministica; il seed fissa anche ogni eventuale campionamento


def read_raw(path):
    for enc in ENCODINGS:
        try:
            df = pd.read_csv(path, dtype=str, keep_default_na=False, encoding=enc)
            return df, enc
        except UnicodeDecodeError:
            continue
    raise SystemExit("Impossibile decodificare il file")


def is_null(s):
    return s.fillna("").astype(str).str.strip().str.lower().isin(NULL_TOKENS)


def parse_dates(s, fmts):
    """Prova i formati in ordine; restituisce (serie datetime, serie formato usato)."""
    out = pd.Series(pd.NaT, index=s.index, dtype="datetime64[ns]")
    used = pd.Series("", index=s.index, dtype=object)
    todo = ~is_null(s)
    for f in fmts:
        idx = todo & out.isna()
        if not idx.any():
            break
        p = pd.to_datetime(s[idx].str.strip(), format=f, errors="coerce", utc=True)
        p = p.dt.tz_localize(None)
        ok = p.notna()
        out.loc[p.index[ok]] = p[ok]
        used.loc[p.index[ok]] = f
    return out, used


def clean_text(x):
    if x == "":
        return x
    x = html.unescape(x)
    x = unicodedata.normalize("NFC", x)
    x = CTRL_RE.sub("", x)
    x = x.replace(" ", " ")
    return re.sub(r"\s+", " ", x).strip()


def detect_languages(df):
    from lingua import LanguageDetectorBuilder
    det = LanguageDetectorBuilder.from_all_languages().build()
    codes, confs = [], []
    for t, ti in zip(df["text"], df["title"]):
        src = t if t else ti
        if not src:
            codes.append("und"); confs.append(np.nan); continue
        res = det.compute_language_confidence_values(src)
        if not res:
            codes.append("und"); confs.append(np.nan); continue
        top = res[0]
        codes.append(top.language.iso_code_639_1.name.lower())
        confs.append(round(float(top.value), 4))
    return codes, confs


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--input", required=True, help="CSV grezzo (sola lettura)")
    ap.add_argument("--outdir", default="output", help="cartella di output")
    ap.add_argument("--force-id", action="store_true",
                    help="crea l'indice sequenziale anche se review_id e' valido")
    ap.add_argument("--index-name", default="review_id",
                    help="nome della colonna indice creata (default: review_id, atteso dal workflow n8n)")
    a = ap.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    src = Path(a.input); out = Path(a.outdir); out.mkdir(parents=True, exist_ok=True)
    raw, enc = read_raw(src)
    n = len(raw)
    rep = {"input": str(src), "encoding": enc, "rows": n, "columns": list(raw.columns), "seed": LANG_SEED}

    # ---- struttura
    orig_cols = list(raw.columns)
    missing_cols = [c for c in EXPECTED if c not in raw.columns]
    extra_cols = [c for c in raw.columns if c not in EXPECTED]
    rep["missing_columns"], rep["extra_columns"] = missing_cols, extra_cols
    for c in missing_cols:
        raw[c] = ""
    df = raw.copy()
    for c in df.columns:
        df[c] = df[c].astype(str)

    # ---- null / vuoti prima della pulizia
    rep["nulls_raw"] = {c: int(is_null(df[c]).sum()) for c in EXPECTED}

    # ---- indice
    rid = df["review_id"].str.strip()
    rid_ok = (~is_null(df["review_id"])).all() and rid.is_unique
    rep["index"] = {"review_id_complete": bool((~is_null(df["review_id"])).all()),
                    "review_id_unique": bool(rid.is_unique),
                    "review_id_duplicates": int(rid.duplicated(keep=False).sum())}
    rep["index"]["created"] = False
    if rid_ok and "review_id" in orig_cols and not a.force_id:
        rep["index"]["decision"] = "review_id valido (completo e univoco): usato come indice, nessuna colonna creata"
    else:
        idx = a.index_name
        if idx in orig_cols:  # conserva i valori originali, nulla viene sovrascritto
            df[idx + "_orig"] = raw[idx]
        if idx in df.columns:
            df = df.drop(columns=[idx])
        df.insert(0, idx, np.arange(1, n + 1))
        why = ("colonna assente nel file originale" if idx not in orig_cols else
               "richiesto con --force-id" if rid_ok else "valori originali incompleti/duplicati, conservati in " + idx + "_orig")
        rep["index"].update(created=True, created_column=idx, decision=f"{idx} sequenziale 1..N creato ({why})")

    # ---- pulizia (valori sostituiti nella copia; originale intatto)
    for c in ["title", "text"]:
        df["raw_" + c + "_len"] = df[c].str.len()
        df[c] = df[c].map(clean_text)
    if not rep["index"]["created"]:
        df["review_id"] = df["review_id"].str.strip()
    for c in ["travelDate", "publishedDate", "rating"]:
        df[c] = df[c].str.strip()
    # flag testo
    df["flag_text_empty"] = is_null(df["text"]) | (df["text"] == "")
    df["flag_text_short"] = (~df["flag_text_empty"]) & (df["text"].str.len() < SHORT_TEXT)
    df["flag_mojibake"] = raw["text"].str.contains(MOJIBAKE_RE) | raw["title"].str.contains(MOJIBAKE_RE)
    df["flag_text_modified"] = (raw["text"] != df["text"]) | (raw["title"] != df["title"])

    # ---- rating
    r = pd.to_numeric(df["rating"].replace("", np.nan), errors="coerce")
    df["rating_num"] = r
    df["flag_rating_invalid"] = r.isna() | ~r.between(1, 5) | (r % 1 != 0)
    df["rating"] = r.astype("Int64").where(~df["flag_rating_invalid"], pd.NA)

    # ---- date
    td, tf = parse_dates(df["travelDate"], TRAVEL_FMTS)
    pd_, pf = parse_dates(df["publishedDate"], PUB_FMTS)
    df["travelDate_raw"] = raw["travelDate"]; df["publishedDate_raw"] = raw["publishedDate"]
    df["travelDate"] = td.dt.strftime("%Y-%m")
    df["publishedDate"] = pd_.dt.strftime("%Y-%m-%d")
    df["flag_travel_missing"] = is_null(raw["travelDate"])
    df["flag_travel_unparsed"] = ~df["flag_travel_missing"] & td.isna()
    df["flag_published_missing"] = is_null(raw["publishedDate"])
    df["flag_published_unparsed"] = ~df["flag_published_missing"] & pd_.isna()
    lag = (pd_ - td).dt.days
    df["lag_days_travel_to_published"] = lag
    # soggiorno dichiarato in un mese successivo a quello di pubblicazione
    df["flag_travel_after_published"] = (td.dt.to_period("M") > pd_.dt.to_period("M")).fillna(False)
    rep["date_formats"] = {"travelDate": tf[tf != ""].value_counts().to_dict(),
                           "publishedDate": pf[pf != ""].value_counts().to_dict()}

    # ---- duplicati (solo flag)
    norm = df["text"].str.lower()
    df["flag_dup_review_id"] = (rid.duplicated(keep=False) & ~is_null(df["review_id"])) if not rep["index"]["created"] else False
    df["flag_dup_text"] = norm.duplicated(keep=False) & ~df["flag_text_empty"]
    key = (df["title"] + "|" + df["rating"].astype(str) + "|" + df["travelDate"].fillna("").astype(str) + "|" + df["publishedDate"].fillna("").astype(str) + "|" + df["text"]).astype(str)
    df["flag_dup_row"] = key.duplicated(keep=False)

    # ---- lingue
    codes, confs = detect_languages(df)
    df["language"] = codes; df["language_confidence"] = confs
    df["flag_lang_low_reliability"] = df["flag_text_short"] | df["flag_text_empty"] | (df["language_confidence"] < 0.5)
    lc = df["language"].value_counts()
    lang = pd.DataFrame({"language": lc.index, "count": lc.values, "pct": (lc.values / n * 100).round(2)})
    lang.to_csv(out / "language_summary.csv", index=False)
    rep["languages"] = lang.to_dict("records")

    # ---- statistica descrittiva
    L = df["text"].str.len()
    W = df["text"].str.split().str.len()
    stats = {
        "rating_distribution": {int(k): int(v) for k, v in df["rating"].value_counts().sort_index().items()},
        "rating_describe": df["rating_num"].describe().round(3).to_dict(),
        "text_chars_describe": L.describe().round(1).to_dict(),
        "text_words_describe": W.describe().round(1).to_dict(),
        "travel_per_year": df["travelDate"].dropna().str[:4].value_counts().sort_index().to_dict(),
        "published_per_year": df["publishedDate"].dropna().str[:4].value_counts().sort_index().to_dict(),
        "lag_days_describe": lag.describe().round(1).to_dict(),
        "rating_by_language_top": df.groupby("language")["rating_num"].agg(["count", "mean"]).round(2)
                                    .sort_values("count", ascending=False).head(10).to_dict("index"),
    }
    stats["corr_rating_textlen"] = round(float(df["rating_num"].corr(L)), 3) if L.nunique() > 1 else None
    rep["descriptive"] = stats

    # ---- riepilogo flag
    flags = [c for c in df.columns if c.startswith("flag_")]
    rep["flags"] = {c: int(df[c].sum()) for c in flags}
    rep["rows_with_any_critical_flag"] = int(df[["flag_text_empty", "flag_rating_invalid", "flag_dup_review_id",
                                                 "flag_dup_row"]].any(axis=1).sum())

    # ---- ordine colonne e salvataggio
    first = EXPECTED
    rest = [c for c in df.columns if c not in first and c != "rating_num"]
    df = df[first + rest]
    outcsv = out / f"{src.stem}_clean.csv"
    df.to_csv(outcsv, index=False, encoding="utf-8-sig")
    rep["output_rows"] = len(df)
    rep["rows_preserved"] = (len(df) == n)
    (out / "eda_report.json").write_text(json.dumps(rep, ensure_ascii=False, indent=2, default=str), encoding="utf-8")

    # ---- console
    bar = "=" * 64
    p = print
    p(bar); p("RIEPILOGO EDA RECENSIONI"); p(bar)
    p(f"File: {src.name} | encoding: {enc} | righe: {n} | colonne originali: {len(rep['columns'])}")
    p(f"Colonne mancanti: {missing_cols or 'nessuna'} | extra: {extra_cols or 'nessuna'}")
    p(f"Indice: {rep['index']['decision']}")
    p("\n-- Valori nulli/vuoti (raw) --")
    for c, v in rep["nulls_raw"].items():
        p(f"  {c:<14}{v:>6}  ({v / n * 100:5.1f}%)")
    p("\n-- Date --")
    p(f"  travelDate: formati {rep['date_formats']['travelDate']}, non interpretabili: {int(df['flag_travel_unparsed'].sum())}")
    p(f"  publishedDate: formati {rep['date_formats']['publishedDate']}, non interpretabili: {int(df['flag_published_unparsed'].sum())}")
    p(f"  soggiorno successivo alla pubblicazione: {int(df['flag_travel_after_published'].sum())}")
    p(f"  distanza soggiorno->pubblicazione (gg): mediana {lag.median():.0f}, media {lag.mean():.0f}, max {lag.max():.0f}" if lag.notna().any() else "  distanza: n/d")
    p("\n-- Rating --")
    p(f"  distribuzione: {stats['rating_distribution']} | media {stats['rating_describe'].get('mean')} | non validi: {rep['flags']['flag_rating_invalid']}")
    p("\n-- Testo --")
    p(f"  caratteri: media {L.mean():.0f}, mediana {L.median():.0f}, min {L.min()}, max {L.max()}")
    p(f"  vuoti {rep['flags']['flag_text_empty']} | molto brevi (<{SHORT_TEXT}) {rep['flags']['flag_text_short']} | mojibake {rep['flags']['flag_mojibake']} | modificati dalla pulizia {rep['flags']['flag_text_modified']}")
    p("\n-- Duplicati (solo flag, nulla rimosso) --")
    p(f"  review_id: {rep['flags']['flag_dup_review_id']} | testo: {rep['flags']['flag_dup_text']} | riga intera: {rep['flags']['flag_dup_row']}")
    p("\n-- Lingue --")
    for _, r_ in lang.iterrows():
        p(f"  {r_['language']:<5}{r_['count']:>6}  {r_['pct']:>6.2f}%")
    p(f"  a bassa affidabilita': {rep['flags']['flag_lang_low_reliability']}")
    p("\n-- Output --")
    p(f"  {outcsv}\n  {out / 'eda_report.json'}\n  {out / 'language_summary.csv'}")
    p(f"  righe in/out: {n}/{len(df)} -> {'OK, nessuna riga eliminata' if len(df) == n else 'ATTENZIONE'}")
    p(bar)


if __name__ == "__main__":
    main()
