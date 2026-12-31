# Messwerk

Misst Teile auf Fotos vom Messblatt (Millimeterkästchen, 180 × 220 mm, vier Eckmarken ArUco 4×4 Nr. 0–3).

1. `src/kern.js`: Eckmarken und 10-mm-Kreuzungen finden, auch ohne Marken
2. `src/teil.js`: Restverzug ausgleichen, Foto geraderechnen, verdeckte Kästchen suchen
3. `src/auto.js`: Kreis, Ring oder Rechteck erkennen und Kanten genau anlegen
4. `src/arbeit.js`: läuft als Hintergrund-Worker
5. `src/app.html`: Oberfläche

Alles rechnet im Browser, Fotos verlassen das Gerät nicht. Nach Änderungen `python3 messwerk/build.py` ausführen.
Der Stack `nuc/stacks/messwerk` liefert die Seite auf Port 8148 aus, sie erscheint als Reiter im Zeichenwerk.
