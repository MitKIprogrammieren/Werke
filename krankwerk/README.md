# Krankwerk – Krankheitstagebuch

Krankheitstage, Abstände, Beschwerden, Größe und Gewicht festhalten; Arztbericht als PDF und Kalender-Abo.

- Stack `krankwerk`, Port 8146; öffentlich über den Werke-nginx unter `/krank/` (setzt `X-Oeffentlich`).
- Das Passwort lässt sich nur im Heimnetz oder per VPN festlegen: `http://192.168.1.43:8146/`.
- Daten liegen nur in `/opt/stacks/krankwerk/daten/krank.db`, nie in diesem Repo.
- Der Kalender zeigt nur „krank, Tag n“. Die Adresse enthält einen geheimen Schlüssel.
- Test: `python3 tools/krankwerk_test.py`
