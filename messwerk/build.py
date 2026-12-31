#!/usr/bin/env python3
"""Baut messwerk/index.html aus src/ (eine einzige Datei, die der NUC lädt)."""
import os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
lies = lambda n: open("src/" + n, encoding="utf-8").read()
html = lies("app.html").replace("/*KERN*/", lies("kern.js") + lies("teil.js") + lies("auto.js")).replace("/*ARBEIT*/", lies("arbeit.js"))
open("index.html", "w", encoding="utf-8").write(html)
print(len(html), "Zeichen")
