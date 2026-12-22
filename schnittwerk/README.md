# Schnittwerk

Nachbau von Cutaway (cutawayhq.com) als eigenes Werk: STL → STEP im Browser, auf dem Mesh2STEP-Kern.

- **STL zu Volumenkörper**: STL/3MF ablegen, umwandeln (Ebenen, Zylinder, Kegel, Kugeln, Tori, Freiform; Rest als Facetten),
  Toleranz automatisch nach Bauteilgröße oder fest, Maßstab bleibt, STEP in mm.
- **Ansicht**: Schattiert mit Kanten / Schattiert / Drahtgitter, „Netz zeigen“, Umwandlungskarte (Farbe je Flächenart).
- **Bearbeiten**: Flächen wählen, messen, schneiden (Achse oder an Fläche, Schnittfläche wird geschlossen),
  Fläche löschen und Loch schließen, als Ebene glätten, Löcher schließen, Bohrung/Zapfen hinzufügen, Rückgängig,
  bearbeitetes STL laden, „Bauen“ wandelt das bearbeitete Netz um. Rechtsklick (Handy: lange drücken) öffnet alle Werkzeuge.
- **Schnitt-Generator**: Schnitte entlang X/Y/Z (Serie oder eigene Lagen, auch geneigt) → ZIP mit DXF je Schnitt,
  3D-DXF, Fusion-Skript und `schnitte.json`.
- **Fusion-360-Add-in** (`/fusion-addin.zip`): Einfügen → „Schnittwerk-Schnitte“ → ZIP wählen → Skizzen an der richtigen Stelle.

Grenze: 120.000 Dreiecke (`SCHNITTWERK_MAX_DREIECKE`). Ohne Anmeldung, Aufträge werden nach einer Stunde vergessen.

## Aufbau
Der Code von Schnittwerk liegt hier im Repo Werke. Der Mesh2STEP-Kern (`core`, `frei`) bleibt im privaten
Repo `mesh2step` und wird beim Bauen daneben geholt (`../mesh2step`). Verbesserungen am Kern kommen so
automatisch mit, sobald Schnittwerk neu gebaut wird.

## Starten
Auf dem eigenen Rechner: das Repo `mesh2step` neben diesen Ordner legen (also `Werke/mesh2step`), dann
```
cargo run --release -- --port 8095
```
NUC: Dienst `schnittwerk` im Stack `druckwerk` (`nuc/stacks/druckwerk/compose.yaml`), erreichbar unter
http://192.168.1.43:8062. Der Stack braucht `GITHUB_TOKEN` in seiner `.env` (wird nur als Bau-Geheimnis eingebunden); `M2S_STAND` legt fest, welcher
Stand des Kerns gebaut wird.
