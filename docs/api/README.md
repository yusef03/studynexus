# API

Alle Pfade beginnen mit `/api/v1`. Der Browser spricht nie direkt mit dem Backend, sondern mit `/api/<pfad>` im
Frontend. Dort wird das Cookie in einen `Authorization`-Header übersetzt.

Felder und Typen stehen immer aktuell in der erzeugten Beschreibung unter http://localhost:8000/api/docs
(nur in der Entwicklung). Diese Dateien erklären, was dort nicht steht.

- [auth.md](auth.md): Konto, Code, Anmeldung
- [me.md](me.md): Studiengang, Module, Plan, Import, Kalender, Beiträge
- [mission.md](mission.md): eigene Termine und Aufgaben
- [admin.md](admin.md): Verwaltung
- [health.md](health.md): Systemstatus

Semester sind überall Codes wie `2026W` (Winter 2026/27) oder `2027S` (Sommer 2027).
