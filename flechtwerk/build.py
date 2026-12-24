#!/usr/bin/env python3
"""Baut flechtwerk/index.html aus src/ (eine einzige Datei, die der NUC lädt)."""
import os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
kern = open('src/flecht.js', encoding='utf-8').read()
html = open('src/app.html', encoding='utf-8').read().replace('/*FLECHT*/', kern)
open('index.html', 'w', encoding='utf-8').write(html)
print(len(html), 'Bytes')
