# Schnitzwerk – eigene Kirchen und Waldpyramide

Web-App auf dem Proxmox-NUC (Port 8145, Reiter im Generatorwerk) mit fertigen Modellen: drehen, auseinanderziehen, Schritt für Schritt zusammenbauen und Druckdateien (3MF) laden.

- `src/app.html` – Oberfläche, `build.py` baut daraus `index.html` (eine Datei)
- `server.py` – kleiner Server im eigenen Stack `schnitzwerk`; holt Seite, `modelle/modelle.json` und nur geänderte Modelldateien von GitHub und liefert alles aus dem Heimnetz
- `modelle/` – je Modell `<id>.json.gz` (Netze, Teile, Bauschritte, Kaufteile) und die Druckdateien
- `tools/schnitzwerk_modell.py` – wandelt ein fertiges 3D-Modell um und trägt es ein

Nach Änderungen in `src/` immer `python3 schnitzwerk/build.py` ausführen und `index.html` mit committen.
