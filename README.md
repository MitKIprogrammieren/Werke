# Werke

Alle kleinen Web-Apps („Werke“), die auf dem Proxmox-NUC laufen – ausgelagert aus dem
[SchichtLohn-Repo](https://github.com/MitKIprogrammieren/Schichtlohn) am 22.12.2026, samt Verlauf.

| Ordner | Was |
|---|---|
| `werke/` | Startseite, Werke-Server (Container, Stacks, Proxmox, Claude-Schnittstelle), Piwerk |
| `mcpserver/` | Claude-Schnittstelle für Proxmox, unabhängig von Werke |
| `nuc/` | Bauplan des Servers: alle Docker-Stacks und das Einrichtungsskript |
| `pulswerk/` | Server- und Netzwerkübersicht, Strom-Wächter |
| `modelbrowser/` | Archiv für 3D-Modelle |
| `fundwerk/` | Modelle entdecken (Printables, MakerWorld, …) |
| `krankwerk/` | Krankheitstagebuch: Krankheitstage, Abstände, Wachstum, Arztbericht, Kalender-Abo |
| `backwerk/`, `flechtwerk/`, `kistenwerk/`, `stapelwerk/`, `sternwerk/`, `schnitzwerk/`, `gridwerk/`, `lichtwerk/`, `konturwerk/` | Generatoren: Lebkuchen-Anhänger, geflochtene Körbe, Batteriekisten, stapelbare Flechtboxen, Leuchtsterne, eigene Kirchen- und Weihnachtsmodelle, Gridfinity, Projektionslampen, Werkzeug-Einsätze |
| `formwerk/`, `werkstatt/`, `duesenwerk/` | Modelle teilen und bearbeiten, vom Handy slicen (mit Farbwerk) |
| `bauwerk/`, `kraftwerk/`, `messwerk/` | CAD, Träger und Schrauben nachrechnen, Teile auf Fotos messen |
| `spoolmanager/` | Spoolmanager mit RFID-Chips |
| `meldewerk/`, `paketwerk/`, `fernwerk/` | WhatsApp-Meldungen, Paketverfolgung, Fernbedienung |
| `netzplatte/`, `speedtest/` | Netzwerkplatte, Speedtest |
| `tools/` | Selbsttest |

Das Etikettwerk liegt weiter im SchichtLohn-Repo (`homeassistant/etikettwerk-card.js`), ebenso der Repetier-Look.

Viele Werke holen ihren Code beim Start direkt aus dem Zweig `main`. Ordner deshalb nicht umbenennen,
ohne den passenden Stack auf dem NUC mit umzustellen.
