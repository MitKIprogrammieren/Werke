#!/usr/bin/env python3
"""Baut sternwerk/index.html aus src/ (eine einzige Datei, die der NUC lädt)."""
import os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
html = open('src/app.html', encoding='utf-8').read()
html = html.replace('/*STERN*/', open('src/stern.js', encoding='utf-8').read())
html = html.replace('/*ANLEITUNG*/', open('src/anleitung.js', encoding='utf-8').read())
html = html.replace('/*STIL*/', open('../gemeinsam/stil.css', encoding='utf-8').read() + open('../gemeinsam/modern.css', encoding='utf-8').read())
html = html.replace('/*BEDIENUNG*/', open('../gemeinsam/bedienung.js', encoding='utf-8').read() + open('../gemeinsam/modern.js', encoding='utf-8').read())
open('index.html', 'w', encoding='utf-8').write(html)
print(len(html), 'Bytes')
