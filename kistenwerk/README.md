# Kistenwerk – Batteriekisten im Bierkasten-Look

Web-App auf dem Proxmox-NUC (Port 8143, Reiter im Generatorwerk) für Batteriekisten im Bierkasten-Look zum 3D-Druck.

- **Batterie** – AAA, AA, C, D, 18650 oder eigene Fachweite (längs und quer getrennt); die Kiste wächst mit der Fächerzahl.
- **Fuß** – „Stapelrand“ (umlaufender Rand oben, zurückgesetzter Fuß unten, Höhe und Spiel einstellbar),
  „Ecknasen“ (Nasen an den vier Ecken oben, Aussparungen unten, maßgleich zum stapelbaren Thingiverse-Modell thing:4921392) oder „Original“.
- **Schrift** – frei änderbarer Text auf Längs- und Stirnseiten, erhaben und von unten mit 45° angefast.
- **Fenster** – Anzahl je Seite und Bogenradius; Rippen, Bänder und Gitterboden wie beim Original.
- **Vorschau** – Batterien einblenden, zweite Kiste aufstapeln, Schnitt, Ansicht von unten.
- Ausgabe als 3MF oder STL.

Die Maße sind an den Originaldateien (AAA 5 × 4, AA 4 × 3) und an der stapelbaren Variante nachgemessen; die Vorlagen selbst liegen nicht im Repo.

## Aufbau

- `src/kiste.js` – Geometrie (läuft im Browser und in Node, braucht den Geometriekern manifold-3d 4.0.0),
  `src/schrift.js` – Buchstabenumrisse (DejaVu Sans Condensed Bold), `src/app.html` – Oberfläche
- `build.py` – baut daraus `index.html` (eine Datei)
- `server.py` – kleiner Server im Stack `generatorwerk`: liefert die Seite aus (jsDelivr, neuester Commit) und die Bibliotheken unter `/cdn/`

Nach Änderungen in `src/` immer `python3 kistenwerk/build.py` ausführen und `index.html` mit committen.
