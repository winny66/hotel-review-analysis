#!/usr/bin/env python3
"""Genera DATI DI ESEMPIO SINTETICI (solo per provare la dashboard).
NON sono classificazioni reali: aspetti e sentiment sono casuali, vagamente correlati al rating.
Uso: python3 dashboard/demo/make_demo.py   ->  scrive dashboard/demo/demo_*.json"""
import csv, json, os, random
here = os.path.dirname(__file__)
src = os.path.join(here, '..', '..', 'data', 'output', 'eda', 'ritz_carlton_reviews_clean.csv')
rnd = random.Random(7)
tax = [('staff','Personale'),('room','Camera'),('cleanliness','Pulizia'),('location','Posizione'),('food_beverage','Ristorazione'),('spa_wellness','Spa e benessere'),('value','Rapporto qualità/prezzo'),('noise_sleep','Rumore e riposo'),('facilities','Strutture e servizi'),('other','Altro')]
res, att = [], []
reasons = ['[DEMO] Assenza di acqua calda segnalata dall\'ospite','[DEMO] Rumori notturni che impediscono il riposo','[DEMO] Problema igienico in camera','[DEMO] Comportamento scorretto del personale, richiesto recupero']
cats = ['urgency','guest_recovery','safety','guest_recovery']
for r in csv.DictReader(open(src, encoding='utf-8-sig')):
    rt = int(r['rating']); pos = {5:.9,4:.7,3:.4,2:.2,1:.1}[rt]
    ov = 'positive' if rnd.random() < pos else rnd.choice(['negative','mixed','neutral'] if rt<=3 else ['mixed','neutral'])
    asp = []
    for a,_ in rnd.sample(tax[:-1], rnd.randint(1,4)):
        p = pos if a not in ('noise_sleep','value') else pos*.6
        s = 'positive' if rnd.random()<p else rnd.choice(['negative','negative','neutral'])
        asp.append({'aspect':a,'sentiment':s})
    flag = rt<=2 and rnd.random()<.35
    k = rnd.randrange(4)
    res.append({'review_id':r['review_id'],'language':r.get('language') or 'en','overall_sentiment':ov,'aspects':asp,'needs_attention':flag,'attention_reason':reasons[k] if flag else None})
    if flag: att.append({'review_id':r['review_id'],'travel_date':r['travelDate'] or None,'category':cats[k],'reason':reasons[k],'overall_sentiment':ov})
json.dump(res, open(os.path.join(here,'demo_results.json'),'w'), ensure_ascii=False)
json.dump(att, open(os.path.join(here,'demo_attention_reviews.json'),'w'), ensure_ascii=False)
json.dump({'version':1,'run_label':'demo','aspects':[{'name':a,'label_it':l,'description':'[DEMO]'} for a,l in tax]}, open(os.path.join(here,'demo_taxonomy.json'),'w'), ensure_ascii=False)
print(len(res),'recensioni demo,',len(att),'segnalate')
