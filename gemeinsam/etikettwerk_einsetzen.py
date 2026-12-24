#!/usr/bin/env python3
"""Setzt den gemeinsamen Stil und die Bedienung ins Etikettwerk ein (liegt im SchichtLohn-Repo).
Aufruf: python3 gemeinsam/etikettwerk_einsetzen.py <Pfad zum SchichtLohn-Repo>"""
import os, re, sys
hier = os.path.dirname(os.path.abspath(__file__))
ziel = os.path.join(sys.argv[1], 'homeassistant', 'etikettwerk-card.js')
js = open(ziel, encoding='utf-8').read()
stil = re.sub(r'/\*.*?\*/', '', open(os.path.join(hier, 'stil.css'), encoding='utf-8').read(), flags=re.S)
stil = '\n'.join(z for z in stil.split('\n') if z.strip())
bed = open(os.path.join(hier, 'bedienung.js'), encoding='utf-8').read()
assert '*/' not in stil + bed, 'Die Karte steckt in einem JavaScript-Kommentar, */ ist dort verboten'
for marke, ende, neu in (('<style id="gw-stil">\n', '\n</style>', stil), ('<script id="gw-bedienung">\n', '\n</script>', bed)):
    a = js.index(marke) + len(marke)
    js = js[:a] + neu + js[js.index(ende, a):]
open(ziel, 'w', encoding='utf-8').write(js)
print('Etikettwerk aktualisiert')
