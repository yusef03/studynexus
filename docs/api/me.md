# Eigene Daten (`/me`)

Alles hier braucht eine Anmeldung und betrifft nur das eigene Konto.

## Konto
| Anfrage | Zweck |
|---|---|
| `GET /me` | Profil |
| `PUT /me/profile` | Name, Sprache |
| `PUT /me/password` | Passwort ändern. Alle anderen Sitzungen enden, die Antwort enthält eine neue |
| `POST /me/loeschen` | Konto mit allen Daten löschen, verlangt das Passwort |

## Studium
| Anfrage | Zweck |
|---|---|
| `GET`, `POST`, `PUT /me/program` | Prüfungsordnung, Startsemester, Tempo |
| `GET /me/modules` | Module nach Semester |
| `POST /me/modules` | Wahlpflichtmodul oder eigenes Fach hinzufügen |
| `PUT /me/modules/{id}` | nur die geschickten Felder ändern |
| `DELETE /me/modules/{id}` | entfernen |
| `GET /me/stats` | Durchschnitt, ECTS, Zulassungen |
| `GET /me/plan` | Studienverlauf bis zum Abschluss |
| `POST /me/plan/zuruecksetzen` | eigene Verschiebungen verwerfen |

`status` ist `PLANNED`, `REGISTERED`, `PASSED` oder `FAILED`. Den Verlauf und die Noten berechnet immer das Backend,
siehe [Studienverlauf](../architecture/studienverlauf.md).

## PDF-Import
`POST /me/import?anwenden=false` mit der Datei als Inhalt zeigt eine Vorschau, `anwenden=true` übernimmt sie.
Die Datei wird nicht gespeichert. Erkannt werden Notenspiegel, Prüfungsanmeldungen und Zahlungsbeleg.

## Kalender und Beiträge
| Anfrage | Zweck |
|---|---|
| `GET /me/kalender?von=&bis=` | Vorlesungen, Prüfungen, Fristen und Aufgaben eines Zeitraums |
| `GET /me/kalender/export.ics?sprache=` | dasselbe für andere Kalender-Apps |
| `GET /me/beitraege` | Semesterbeiträge |
| `PUT`, `DELETE /me/beitraege/{semester}` | eigene Angaben |
