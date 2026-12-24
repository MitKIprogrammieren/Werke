# Flechtwerk – geflochtene Körbe und Töpfe

Web-App auf dem Proxmox-NUC (Port 8142, Reiter im Generatorwerk) für geflochtene Körbe und Pflanztöpfe zum 3D-Druck.

- **Umriss** – rund, oval, Viereck, Herz oder eine eigene Form: Ecken zeichnen, Maße je Seite eintragen.
- **Geflecht** – einzelne Reihen oder eine durchgehende Spirale, Staken, Bänder und gedrehtes Seil an Rand und Fuß.
- **Henkel** – runder Bogen als eigenes Teil, flach gedruckt; rastet mit zwei Zapfen in Seil-Ösen auf dem Rand, klappbar und abnehmbar.
- **Untersetzer** – Platte mit dem gleichen Seilring wie am Fuß.
- **Schnitt** – waagerecht oder senkrecht durch die Vorschau; „Druckbett zeigen“ legt alle Teile so hin, wie sie gedruckt werden.
- Ausgabe als 3MF (ein Objekt je Teil) oder STL.

Die Standardmaße sind an einem gekauften Pflanztopf nachgemessen; die Vorlage selbst liegt nicht im Repo.

## Aufbau

- `src/flecht.js` – Geometrie (läuft im Browser und in Node), `src/app.html` – Oberfläche
- `build.py` – baut daraus `index.html` (eine Datei)
- `server.py` – kleiner Server im Stack `generatorwerk`: liefert die Seite aus (jsDelivr, neuester Commit) und die Bibliotheken unter `/cdn/`

Nach Änderungen in `src/` immer `python3 flechtwerk/build.py` ausführen und `index.html` mit committen.
