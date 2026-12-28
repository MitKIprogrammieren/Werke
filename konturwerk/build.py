#!/usr/bin/env python3
"""Baut konturwerk/static/index.html aus oberflaeche/app.html und dem gemeinsamen Stil (wird in das Programm eingebaut)."""
import os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
html = open('oberflaeche/app.html', encoding='utf-8').read()
html = html.replace('/*STIL*/', open('../gemeinsam/stil.css', encoding='utf-8').read() + open('../gemeinsam/modern.css', encoding='utf-8').read())
html = html.replace('/*BEDIENUNG*/', open('../gemeinsam/bedienung.js', encoding='utf-8').read() + open('../gemeinsam/modern.js', encoding='utf-8').read())
open('static/index.html', 'w', encoding='utf-8').write(html)
print(len(html), 'Bytes')
