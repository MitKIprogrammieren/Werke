#!/usr/bin/env python3
"""Setzt den gemeinsamen Stil und die Bedienung ins Etikettwerk ein (liegt im SchichtLohn-Repo),
dazu den modernen Aufbau mit Reitern fürs Handy. Kann beliebig oft laufen.
Aufruf: python3 gemeinsam/etikettwerk_einsetzen.py <Pfad zum SchichtLohn-Repo>"""
import os, re, sys
hier = os.path.dirname(os.path.abspath(__file__))
ziel = os.path.join(sys.argv[1], 'homeassistant', 'etikettwerk-card.js')
lesen = lambda n: open(os.path.join(hier, n), encoding='utf-8').read()
def css(n):
    t = re.sub(r'/\*.*?\*/', '', lesen(n), flags=re.S)
    return '\n'.join(z for z in t.split('\n') if z.strip())
# Nur im Etikettwerk nötig: Etikett frei auf der Bühne, eigene Auswahlknöpfe im selben Schwarz
EIGEN = """
@media (max-width:820px){
.app{grid-template-rows:minmax(0,1fr) var(--blatt) auto}
.app>.buehne{margin:62px 18px 48px}
.chip[aria-pressed="true"]{background:var(--tinte);color:var(--karte)}
.chips,.printers,.logos,.els,.sllist{margin-left:0}
}"""
js = open(ziel, encoding='utf-8').read()
# Fehlende Plätze einmal anlegen: Stil hinter dem letzten eigenen Stil im Kopf, Reiter hinter dem Hauptskript
if '<style id="gw-modern">' not in js:
    i = js.index('</style>', js.index('<style>', js.index('<style id="gw-stil">'))) + len('</style>')
    js = js[:i] + '\n<style id="gw-modern">\n\n</style>' + js[i:]
if '<script id="gw-reiter">' not in js:
    i = js.index('@@*/}'); i = js.rindex('</script>', 0, i) + len('</script>')
    js = js[:i] + '\n<script id="gw-reiter">\n\n</script>' + js[i:]
teile = (('<style id="gw-stil">\n', '\n</style>', css('stil.css')), ('<script id="gw-bedienung">\n', '\n</script>', lesen('bedienung.js')),
         ('<style id="gw-modern">\n', '\n</style>', css('modern.css') + EIGEN), ('<script id="gw-reiter">\n', '\n</script>', lesen('modern.js')))
for marke, ende, neu in teile:
    assert '*/' not in neu, 'Die Karte steckt in einem JavaScript-Kommentar, */ ist dort verboten'
    a = js.index(marke) + len(marke)
    js = js[:a] + neu + js[js.index(ende, a):]
open(ziel, 'w', encoding='utf-8').write(js)
print('Etikettwerk aktualisiert')
