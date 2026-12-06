# Rigenera il PDF di progetto (richiede reportlab): python docs/build_pdf.py
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.units import mm
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import pathlib, glob

NAVY, GREEN, LIGHT = colors.HexColor("#0f3a5c"), colors.HexColor("#2a7f62"), colors.HexColor("#eaf1f8")
fd = glob.glob("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")
if fd:
    d = pathlib.Path(fd[0]).parent
    pdfmetrics.registerFont(TTFont("F", str(d/"DejaVuSans.ttf"))); pdfmetrics.registerFont(TTFont("FB", str(d/"DejaVuSans-Bold.ttf")))
    pdfmetrics.registerFontFamily("F", normal="F", bold="FB", italic="F", boldItalic="FB")
    F, FB = "F", "FB"
else:
    F, FB = "Helvetica", "Helvetica-Bold"
S = lambda n, **k: ParagraphStyle(n, fontName=k.pop("fontName", F), **k)
body = S("b", fontSize=8.6, leading=12.5, spaceAfter=5)
h1 = S("h1", fontName=FB, fontSize=15, leading=19, textColor=NAVY, spaceBefore=8, spaceAfter=6)
h2 = S("h2", fontName=FB, fontSize=10.5, leading=14, textColor=GREEN, spaceBefore=6, spaceAfter=3)
bul = S("bl", fontSize=8.6, leading=12.5, leftIndent=10, bulletIndent=0, spaceAfter=2)
cell = S("c", fontSize=8, leading=11); cellb = S("cb", fontName=FB, fontSize=8, leading=11, textColor=NAVY)
head = S("hd", fontName=FB, fontSize=7.5, leading=10, textColor=colors.white)
title = S("t", fontName=FB, fontSize=24, leading=30, textColor=NAVY)
sub = S("s", fontSize=10, leading=14, textColor=GREEN, spaceBefore=8, spaceAfter=10)
P = lambda t, s=body: Paragraph(t, s)
B = lambda t: Paragraph(t, bul, bulletText="•")

def table(rows, widths, first_bold=True):
    data = [[Paragraph(c, head) for c in rows[0]]]
    for r in rows[1:]:
        data.append([Paragraph(c, cellb if (i == 0 and first_bold) else cell) for i, c in enumerate(r)])
    t = Table(data, colWidths=[w*mm for w in widths], repeatRows=1)
    st = [("BACKGROUND", (0, 0), (-1, 0), NAVY), ("VALIGN", (0, 0), (-1, -1), "TOP"),
          ("LINEBELOW", (0, 1), (-1, -1), 0.3, colors.HexColor("#b9c6d3")),
          ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]
    for i in range(2, len(data), 2): st.append(("BACKGROUND", (0, i), (-1, i), LIGHT))
    t.setStyle(TableStyle(st)); return t

def box(title_, text):
    t = Table([[P(f"<b>{title_}</b>", cellb)], [P(text, cell)]], colWidths=[170*mm])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), LIGHT), ("LINEBEFORE", (0, 0), (0, -1), 2.5, NAVY),
                           ("LEFTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]))
    return t

def deco(c, doc):
    c.saveState()
    if doc.page == 1:
        c.setFillColor(NAVY); c.rect(0, A4[1]-14*mm, A4[0], 14*mm, fill=1, stroke=0)
        c.setFillColor(GREEN); c.rect(0, A4[1]-16*mm, A4[0], 2*mm, fill=1, stroke=0)
        c.setFont(F, 7); c.setFillColor(colors.grey); c.drawString(20*mm, 15*mm, "Documento di progetto – dicembre 2026 – Vincenzo")
    else:
        c.setFont(F, 7); c.setFillColor(colors.grey)
        c.drawString(20*mm, 12*mm, "Review Analytics | Come è stato sviluppato il progetto"); c.drawRightString(A4[0]-20*mm, 12*mm, f"Pagina {doc.page}")
        c.setStrokeColor(colors.lightgrey); c.line(20*mm, 16*mm, A4[0]-20*mm, 16*mm)
    c.restoreState()

doc = BaseDocTemplate(str(pathlib.Path(__file__).with_name("Come_e_stato_sviluppato_ReviewAnalytics.pdf")), pagesize=A4,
                      title="Come è stato sviluppato il progetto Review Analytics", author="Vincenzo")
doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(20*mm, 20*mm, 170*mm, 245*mm, id="f")], onPage=deco)])

s = []
s += [Spacer(1, 45*mm), P("COME È STATO<br/>SVILUPPATO IL PROGETTO", title),
      P("Review Analytics – dalle recensioni di un hotel di lusso a informazioni utili per la direzione", sub),
      P("<b>Di cosa si tratta</b>"),
      P("Ho costruito un sistema che legge le 1.927 recensioni pubbliche del Ritz-Carlton e le trasforma in un quadro chiaro per la direzione: cosa piace agli ospiti, cosa viene criticato, come cambiano i giudizi nel tempo e quali recensioni richiedono un intervento."),
      P("<b>Come l’ho sviluppato</b>"),
      P("In due fasi separate. Prima uno script Python valuta e prepara il file delle recensioni (EDA e pulizia). Poi un workflow n8n parte dal file pulito: lascia che siano le recensioni a indicare i temi, classifica ogni recensione con l’intelligenza artificiale, conta i risultati con regole fisse e scrive il riepilogo per la direzione."),
      Spacer(1, 4),
      table([["AREA", "SCELTA"],
             ["Dati", "1.927 recensioni in più lingue, con titolo, voto, date e testo."],
             ["Strumenti", "Python (preparazione dei dati); n8n in Docker sul proprio computer (automazione dei passaggi); OpenAI per leggere e capire i testi."],
             ["Risultati", "Classificazione per recensione, temi, statistiche, segnalazioni e riepilogo in italiano."],
             ["Principio guida", "L’intelligenza artificiale giudica i testi; i conti li fa un programma con regole fisse."]], [35, 135]),
      PageBreak()]

s += [P("1. Perché questo progetto", h1),
      P("Le recensioni sono una miniera di informazioni, ma 1.927 testi non si leggono uno per uno. Volevo rispondere a quattro domande semplici:"),
      B("Cosa apprezzano e cosa criticano gli ospiti?"),
      B("Quali aspetti del soggiorno (personale, camere, ristorazione…) sono i più apprezzati e i più criticati?"),
      B("Come sono cambiati i giudizi nel tempo?"),
      B("Quali recensioni richiedono l’attenzione della direzione, e perché?"),
      P("Due regole mi hanno guidato: non inventare nulla (né giudizi né citazioni) e poter ricostruire ogni risultato fino alla recensione originale."),
      Spacer(1, 3),
      box("Cosa non fa", "Non pubblica risposte agli ospiti e non cancella recensioni. Le decisioni restano alla direzione: il sistema le prepara e le motiva."),
      P("2. I dati di partenza e la fase Python (EDA)", h1),
      P("Prima di analizzare, lo script Python <i>eda/review_eda.py</i> valuta il file, lo pulisce solo formalmente (spazi doppi, simboli di controllo, formato delle date), lo arricchisce dove serve e produce una statistica descrittiva semplice. Non elimina né modifica il contenuto delle recensioni. Il suo risultato, il <b>CSV pulito</b>, è l’unico file che legge n8n."),
      table([["CONTROLLO", "ESITO"],
             ["Recensioni", "1.927, nessuna eliminata; nessun duplicato, nessun testo vuoto."],
             ["Identificativo", "Nel file mancava la colonna review_id: lo script ha assegnato numeri progressivi da 1 a 1.927."],
             ["Voto (rating)", "Media 4,51 su 5; 1.395 recensioni (72%) con 5 stelle, 112 con 1 o 2 stelle."],
             ["Data del soggiorno", "Mancante in 30 recensioni (1,6%); 2 hanno una data di soggiorno successiva alla pubblicazione e sono segnalate. Date normalizzate in formato AAAA-MM e AAAA-MM-GG."],
             ["Distanza soggiorno-recensione", "Mediana 27 giorni; tre recensioni su quattro entro circa 2 mesi; massimo 922 giorni."],
             ["Lunghezza", "Mediana 84 parole; da pochissime a oltre 1.800."]], [42, 128]),
      Spacer(1, 4),
      P("<b>Lingua.</b> Non viene rilevata in Python: è uno dei risultati dell’analisi OpenAI in n8n, così esiste una sola fonte di verità. Il dataset è comunque in larga parte in inglese, con alcune altre lingue."),
      P("<b>Distribuzione nel tempo.</b> I soggiorni vanno dal 2003 al 2024, ma si concentrano tra il 2012 e il 2019 (picco di 350 nel 2017). Gli anni 2020, 2021 e 2024 hanno pochissime recensioni: lo terrò presente nell’analisi temporale."),
      P("<b>Divisione dei ruoli.</b> Python prepara e descrive i dati; n8n li analizza. In n8n restano solo salvaguardie minime (colonne obbligatorie, review_id presente e univoco, testo non vuoto, formato delle date) e non si ripetono pulizia e statistica. Il file grezzo non viene mai modificato."),
      PageBreak()]

s += [P("3. Come funziona il sistema", h1),
      P("Il sistema è un percorso in tappe: una preparazione in Python e sei tappe in n8n. Ogni tappa riceve dei dati, produce un risultato salvato su file e può essere rifatta da sola senza ricominciare tutto."),
      table([["TAPPA", "COSA FA", "COSA PRODUCE"],
             ["0. Preparazione (Python)", "Valuta e pulisce il file grezzo, crea review_id, calcola statistiche semplici.", "CSV pulito e rapporto EDA"],
             ["1. Lettura e controlli minimi", "Legge il CSV pulito, verifica colonne, identificativi e testi, applica il limitatore e i campioni.", "Riepilogo di lettura e campioni"],
             ["2. Scoperta dei temi", "Su un campione, l’IA propone i temi ricorrenti; poi li unisco in un elenco unico.", "Tassonomia (elenco dei temi)"],
             ["3. Classificazione", "L’IA legge ogni recensione: lingua, sentiment, giudizio per tema, eventuale segnalazione.", "Una scheda per recensione"],
             ["4. Controllo dei risultati", "Verifica che ogni scheda sia completa e rispetti le regole.", "Risultati validati ed eventuali errori"],
             ["5. Statistiche", "Conta menzioni e giudizi per tema e per periodo, con regole fisse.", "Aggregazioni"],
             ["6. Riepilogo", "Scrive in italiano il resoconto per la direzione, con citazioni verificate.", "Riepilogo per la direzione"]], [38, 85, 47]),
      Spacer(1, 5),
      box("Principio: l’IA giudica, il programma conta", "L’intelligenza artificiale interviene solo dove serve capire un testo (temi, lingua, sentiment, segnalazioni, scrittura del riepilogo). Filtri, controlli, percentuali, tabelle e inserimento delle citazioni sono fatti da regole fisse: così i numeri sono sempre ripetibili e verificabili."),
      Spacer(1, 5),
      P("<b>Esecuzione e riproducibilità.</b> Lo script Python si lancia una volta sul file grezzo; poi tutto il resto gira in n8n dentro Docker: chi riceve la cartella la avvia sul proprio computer con pochi passaggi. La chiave di OpenAI resta nelle credenziali di n8n, non nel file del workflow. Un limitatore di recensioni (maxRecords) permette un collaudo su 120 recensioni solo per verificare i collegamenti; per il risultato definitivo si imposta 0 e vengono elaborate tutte le recensioni."),
      P("4. Le scelte principali", h1),
      P("Temi emersi dalle recensioni", h2),
      P("Non ho deciso i temi in anticipo. Un campione di 150 recensioni viene letto a gruppi di 25 e l’IA propone i temi che emergono. Poi i suggerimenti simili vengono uniti in 10–22 temi, ciascuno con una descrizione e i confini (cosa include e cosa no). Aggiungo un solo tema “altro” per ciò che non rientra altrove, così non si forzano classificazioni sbagliate. Fissare l’elenco prima di classificare rende coerenti i giudizi su tutte le recensioni."),
      P("Sentiment", h2),
      P("Il giudizio nasce solo dal testo (titolo incluso); il voto in stelle non viene mai dato all’IA, ed è usato dopo solo come controllo di coerenza. Le categorie sono positivo, negativo, misto (lodi e critiche rilevanti) e neutro. Ogni tema ha il suo giudizio: una recensione negativa può lodare il personale. Ogni recensione è analizzata in una richiesta separata, più lenta ma più affidabile dell’analisi a gruppi, dove i risultati possono confondersi."),
      P("Recensioni da segnalare", h2),
      P("Si segnala solo ciò che l’hotel può gestire: urgenza (es. niente acqua calda), sicurezza e recupero dell’ospite (disservizi gravi). Un voto basso da solo non basta. Nel dubbio non segnalo: il tempo della direzione è prezioso. Ogni segnalazione ha una motivazione scritta in italiano."),
      P("Date e periodi", h2),
      P("Uso la data del soggiorno perché racconta quando l’esperienza è stata vissuta; la data di pubblicazione serve solo a vedere quando e con quale ritardo si scrive. Le 30 recensioni senza data soggiorno restano fuori dall’analisi temporale e sono contate a parte. I periodi sono annuali; gli anni con poche recensioni vengono uniti fino ad avere almeno 35 recensioni per periodo."),
      P("Metriche", h2),
      P("Per ogni tema distinguo quanto se ne parla da quanto piace: le menzioni misurano l’importanza, mentre la soddisfazione si legge dalle quote di giudizi positivi e negativi e dal saldo tra i due. Le classifiche tengono conto del numero di menzioni, così un tema citato poche volte non sale in cima per caso."),
      P("Riepilogo per la direzione", h2),
      P("Il riepilogo riceve solo numeri già calcolati. Le citazioni sono copiate parola per parola dalle recensioni e riverificate; i numeri scritti nel testo vengono confrontati con le statistiche e ogni differenza viene segnalata."),
      P("5. Controlli di qualità e validazione", h1),
      P("<b>Controlli sui dati.</b> Python valuta e pulisce il file (struttura, valori mancanti, rating, date, testi, duplicati) e ne documenta l’esito nel rapporto EDA. n8n non li ripete: tiene solo le salvaguardie minime sul CSV pulito (colonne presenti, identificativi unici, testi non vuoti, formato delle date)."),
      P("<b>Controlli sugli output.</b> Durante il workflow il sistema verifica: risposte dell’IA nel formato previsto, temi dentro l’elenco, nessuna recensione persa o duplicata (classificate + fallite = attese) e coerenza tra giudizio complessivo e giudizi per tema."),
      P("<b>Validazione su recensioni indipendenti.</b> Per misurare l’affidabilità ho previsto un secondo workflow:"),
      B("<b>Campione:</b> 100 recensioni scelte a caso in modo ripetibile e mai usate per scrivere o tarare le istruzioni all’IA né per la scoperta dei temi (sovrapposizione verificata uguale a zero)."),
      B("<b>Annotazione:</b> le leggo e le classifico io a mano, senza vedere le risposte dell’IA, con la stessa guida e lo stesso elenco di temi."),
      B("<b>Confronto:</b> accordo sul sentiment complessivo, sui temi e sulle segnalazioni, con gli errori elencati caso per caso."),
      Spacer(1, 4),
      table([["AMBITO", "COME LO MISURO"],
             ["Sentiment", "Percentuale di accordo, accordo corretto per il caso, tabella degli errori."],
             ["Temi", "Quanti temi trovati dall’IA coincidono con i miei, quanti mancano e quanti sono in più."],
             ["Segnalazioni", "Segnalazioni corrette, errate e mancate; lettura della motivazione di ognuna."]], [35, 135]),
      P("6. A che punto siamo e limiti", h1),
      box("Stato attuale", "Il sistema è completo e pronto, ma non è ancora stato eseguito: il collaudo è a mio carico. Per questo qui non compaiono risultati di classificazione, tassonomia definitiva o esiti della validazione: verranno generati al primo run e non sono stati anticipati o inventati. Le istruzioni sono state scritte senza leggere recensioni del dataset."),
      Spacer(1, 4),
      B("<b>Variabilità dell’IA:</b> a parità di impostazioni i risultati possono differire leggermente tra due esecuzioni; conservo quindi il risultato di riferimento."),
      B("<b>Temi dipendenti dal campione:</b> temi rari potrebbero mancare; il tema “altro” mostra se serve rifare la scoperta."),
      B("<b>Giudizio soggettivo:</b> “misto”, “neutro” e la soglia di segnalazione sono opinabili; la validazione ha un solo annotatore e 100 recensioni, quindi margini di errore ampi."),
      B("<b>Dati temporali:</b> anni con poche recensioni (2020, 2021, 2024) e 30 recensioni senza data soggiorno limitano l’analisi nel tempo."),
      B("<b>Lingue:</b> il dataset è in gran parte in inglese; per le altre lingue i numeri sono troppo piccoli per confronti."),
      B("<b>Controllo del riepilogo:</b> verifico i numeri e le citazioni, non la correttezza delle interpretazioni."),
      B("<b>Ordine di esecuzione:</b> n8n legge il CSV pulito: lo script Python va eseguito prima, altrimenti il workflow si ferma segnalando le colonne mancanti."),
      P("7. Possibili miglioramenti", h1),
      B("Seconda annotazione indipendente e misura dell’accordo tra annotatori."),
      B("Ripetere la classificazione su un sottoinsieme per misurarne la stabilità."),
      B("Revisione umana dell’elenco dei temi prima della classificazione definitiva."),
      B("Dare più peso alle segnalazioni recenti; invio automatico alla direzione."),
      B("Collegare i risultati a una dashboard."),
      P("Due spunti di discussione", h2),
      P("<b>Dalla fotografia al monitoraggio.</b> Applicato in continuo alle nuove recensioni, il sistema potrebbe diventare un allarme precoce per disservizi ricorrenti e un modo per capire se gli interventi della direzione cambiano davvero i giudizi."),
      P("<b>Oltre le recensioni.</b> Temi e segnalazioni potrebbero incrociarsi con dati interni (manutenzioni, sondaggi) e con i concorrenti, per distinguere le criticità dell’hotel da quelle del mercato; resta da discutere quale ruolo dare al giudizio umano."),
      P("8. Cosa viene consegnato", h1),
      table([["ELEMENTO", "CONTENUTO"],
             ["Script Python (EDA)", "Valutazione e pulizia del file, creazione di review_id, statistica descrittiva; produce il CSV pulito."],
             ["Workflow n8n", "Principale e di validazione, importabili; avvio in Docker."],
             ["Istruzioni", "Installazione, credenziali OpenAI, parametri."],
             ["Risultati (dopo il run)", "Risultati per recensione, tassonomia, aggregazioni, segnalazioni, riepilogo in italiano."],
             ["Analisi dei dati", "Rapporto EDA sulla qualità del file e dati puliti."],
             ["Report tecnico", "Architettura, scelte, limiti e protocollo di validazione."]], [42, 128])]
doc.build(s)
print("ok")
