# Sternwerk – Leuchtsterne in jeder Größe

Web-App auf dem Proxmox-NUC (Port 8144, Reiter im Generatorwerk) für drei 3D-gedruckte Leuchtsterne: 12 Zacken mit Magneten, 20 Zacken (Bascetta-Art) und der rote Stern mit 25 Zacken.

- **Größe** – Durchmesser und Zackenform; Kern und Zacken wachsen mit.
- **Immer gleich** – Magnetfächer, LED-Löcher, Schrauben, Buchse, Stecker, Wandstärken und Spiel. Der Kern wird nie kleiner als im 3D-Modell.
- **Vorschau** – auseinanderziehen, Licht warm oder bunt.
- Ausgabe als 3MF (alle Teile in Drucklage) oder als ZIP mit einer STL je Teil, auf Wunsch nur Kern, nur Zacken oder ein Probedruck.

## Aufbau

- `src/stern.js` – Geometrie (Browser und Node, braucht manifold-3d 4.0.0), `src/app.html` – Oberfläche
- `build.py` – baut daraus `index.html` (eine Datei)
- `server.py` – kleiner Server im eigenen Stack `sternwerk`

Nach Änderungen in `src/` immer `python3 sternwerk/build.py` ausführen und `index.html` mit committen.
Test: `node tools/sternwerk_test.mjs sternwerk <node_modules mit manifold-3d 4.x> laut`
