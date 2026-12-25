# Termine und Aufgaben (`/mission`)

| Anfrage | Zweck |
|---|---|
| `GET`, `POST /mission/events` | Termine lesen, anlegen |
| `PUT`, `DELETE /mission/events/{id}` | ändern, löschen |
| `GET`, `POST /mission/tasks` | Aufgaben lesen, anlegen |
| `PUT`, `DELETE /mission/tasks/{id}` | ändern, löschen |

Ein Termin ist entweder einmalig (`event_date`) oder wiederkehrend (`day_of_week` 0 bis 6, `intervall_wochen`,
`gueltig_ab`, `gueltig_bis`). Wiederkehrende Termine gelten in der Vorlesungszeit ihres Semesters.

Überschneidet sich ein Termin mit einem anderen, antwortet das Backend mit 409 und `...|COLLISION|<Titel>`.
Mit `?force=true` wird trotzdem gespeichert.
