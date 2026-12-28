# Stapelwerk – stapelbare Flechtboxen mit Deckel

Web-App auf dem Proxmox-NUC (Port 8147, Reiter im Generatorwerk) für eckige Boxen im Flechtlook zum 3D-Druck.

- **Größe** – sechs fertige Größen von 10 × 10 × 10 bis 20 × 20 × 19 cm oder eigene Maße.
- **Geflecht** – klassisch oder Fischgrät; Bandbreite, Stakenabstand und Tiefe einstellbar.
- **Stapeln** – der Fuß steht in einer 3 mm tiefen Stufe im Rand der unteren Box, mit und ohne Deckel.
- **Griffloch** – in beiden Schmalseiten, läuft oben mit 45° zu.
- **Zweifarbig** – Rahmen und Geflecht als getrennte Teile im 3MF; bei der Box reichen zwei Filamentwechsel.
- Alle Unterseiten haben höchstens 45°, gedruckt wird ohne Stützen (kurze Brücke oben im Griffloch).

Eigene Konstruktion, es sind keine fremden Modelldaten enthalten.

## Aufbau

- `src/stapel.js` – Geometrie (Browser und Node, braucht manifold-3d 4.0.0), `src/app.html` – Oberfläche
- `build.py` – baut daraus `index.html` (eine Datei)
- `server.py` – kleiner Server im Stack `stapelwerk`: liefert die Seite aus (jsDelivr, neuester Commit) und die Bibliotheken unter `/cdn/`

Nach Änderungen in `src/` immer `python3 stapelwerk/build.py` ausführen und `index.html` mit committen.
