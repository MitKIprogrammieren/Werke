# ModelBrowser

Private Web-Dateiverwaltung für 3D-Druckmodelle (MakerWorld, Printables, Cults 3D, 3D Sets, YouMagine …) auf dem Proxmox-NUC.

- Link einfügen oder per iOS-Kurzbefehl teilen → Seite wird mit SingleFile gespeichert, Bilder und Infos ausgelesen
- MakerWorld-Konto: 3MF der Druckprofile automatisch laden, STL daraus erzeugen
- 3D-Ansicht, Notizen, Status, eigene Fotos, Suche, ZIP, Update-Hinweis, PIN-Anmeldung
- 3D Sets: nie automatische Downloads

## Dateien
- `server.py` – Python-Server (nur Standardbibliothek, braucht Chromium + single-file-cli im Image)
- `index.html` – Oberfläche
- `start.py` – Starter auf dem NUC: holt beide Dateien über jsDelivr vom neuesten Commit und startet den Server

Daten, Konten und PIN liegen nur auf dem NUC unter `/daten`, nie im Repo.

## Update
Änderung pushen, dann den Stack `modelbrowser` neu starten.

## Nach Updates der Modelle schauen (Claude-Schnittstelle)

- Aktion `alles_pruefen`: 3D Sets, MakerWorld, alle Cults-Modelle mit eigenen Dateien und die Dropbox-Freigaben mit dem heutigen Stand
  vergleichen (etwa 15 Minuten, ohne Handy-Meldung). `cults_pruefen` macht nur den Cults-Teil.
- Befehl `updates`: Modelle mit neuerer Fassung, eigene und aktuelle Version. Befehl `pruefung`: Fortschritt und Einzelergebnis des letzten Laufs.
- Ohne Versionsangabe beim Anbieter und deshalb nicht prüfbar: ZOU3D, Telegram, 3DModelle, STLFLIX, Casadio. Printables blockt Abfragen vom Server.
- 3D Sets: steht im Protokoll „0 von … Produktseiten mit Changelog gelesen“, hat sich der Aufbau der Webseite geändert (`changelog_3dsets`).
