# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Benny, Aufzugsmonteur und 3D-Druck-Bastler, einziger Nutzer. Er öffnet die Generatoren meist am Handy (iPhone, Hochformat), seltener am Mac, im eigenen Heimnetz oder über Tailscale. Er will ein druckbares Teil einstellen, ansehen und als Datei mitnehmen – oft nebenbei, mit einer Hand.

## Product Purpose

Das Generatorwerk ist eine Gruppe kleiner Web-Apps („Werke“) auf dem Proxmox-NUC, die parametrische 3D-Druck-Teile erzeugen: Gridfinity-Behälter und Etiketten (Gridwerk), Projektionslampen (Lichtwerk), Lebkuchen-Anhänger (Backwerk), geflochtene Körbe (Flechtwerk), Batteriekisten im Bierkasten-Look (Kistenwerk), stapelbare Flechtboxen (Stapelwerk), Werkzeug-Einsätze aus Fotos (Konturwerk) und Etiketten für Etikettendrucker (Etikettwerk). Erfolg heißt: Maße einstellen, Modell sehen, 3MF oder STL speichern, ohne Umweg über ein CAD-Programm.

## Positioning

Eigene Generatoren für eigene Teile, die im Browser rechnen (Geometriekern Manifold) und fertige, stützenfrei druckbare Dateien für Bambu-Drucker ausgeben. Kein Konto, keine Cloud, alles im Heimnetz.

## Operating Context

- Aufruf über die Werke-Startseite: Kachel „Generatorwerk“, darin ein Reiter je Werk.
- Jedes Werk ist eine einzige HTML-Datei (`<werk>/index.html`, gebaut aus `src/` per `build.py`), die der NUC aus dem Zweig `main` lädt.
- Ausgabe: 3MF (auch mehrfarbig für Bambu), STL, teils Probering/Testteile; Etikettwerk druckt auf Phomemo-Drucker.
- Drucker: Bambu A1 mini, H2C, H2S.

## Capabilities and Constraints

- Alle Funktionen, Berechnungen, Exportwege und Einstellungen bleiben, wie sie sind. Geändert wird nur die Oberfläche.
- Ordner- und Dateinamen nicht ändern; `python3 tools/selbsttest.py` muss vor dem Hochladen „Alles in Ordnung.“ melden.
- Sprache der Oberfläche: Deutsch. Maße in mm.
- Etikettwerk liegt im SchichtLohn-Repo (`homeassistant/etikettwerk-card.js`), Konturwerk ist eine Rust-App mit `static/index.html`.
- Lithowerk und Tracefinity sind fremde Programme und bleiben unverändert.
- Hell und dunkel werden heute beide unterstützt.

## Brand Commitments

- Namen der Werke bleiben (…werk).
- Bei allem Optischen zuerst eine Vorschau zeigen, dann einbauen.

## Evidence on Hand

- Ist-Zustand der fünf Generatoren im Repo; Bildschirmfotos aus dem Testlauf vom 24.12.2026.
- Vom Nutzer genannte Störfaktoren (24.12.2026): zu viel Scrollen, Regler zu ungenau (Zahl nicht eintippbar), Speichern schwer zu finden, jedes Werk sieht anders aus.
- Vom Nutzer gewünscht: der „typische KI-Look“ soll weg.
- Erste Runde (24.12.2026) mit den Richtungen Bauanleitung, technische Zeichnung und Typenschild hat der Nutzer abgelehnt: „spricht mich keine an“.

## Product Principles

1. Das Modell ist die Hauptsache; die Bedienung dient ihm.
2. Am Handy mit einer Hand bedienbar, wenig Scrollen.
3. Jede Zahl lässt sich genau eintippen.
4. Speichern ist immer in Reichweite.
5. Alle Werke der Gruppe bedienen sich gleich.
