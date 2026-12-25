# Studienverlauf, Semester und Import

## Echte Semester
Ein Semester ist ein Code wie `2026W`. Das laufende Semester und das Fachsemester werden aus dem Datum und dem
Startsemester berechnet, nirgends steht ein festes Semester im Code. Vorlesungszeiten, Fristen und Beiträge
liegen als Daten in `semesterkalender` und lassen sich im Admin-Bereich je Hochschule oder Studiengang pflegen.

## Planer
[`planung.py`](../../backend/app/services/planung.py) verteilt alles, was noch offen ist, auf die nächsten Semester:

1. Bestandene und angemeldete Module bleiben, wo sie sind. Eigene Verschiebungen haben Vorrang.
2. Der Rest folgt der Empfehlung der Prüfungsordnung, sobald die Zulassung erfüllt ist und das Modul angeboten wird.
3. Pro Semester gilt die eingestellte Zahl an ECTS. Wiederholungen mit Frist kommen zuerst.

Gespeichert wird nur, was jemand selbst festlegt. Ändert sich eine Note, passt sich der Plan deshalb von allein an.
Regelwidrige Verschiebungen sind möglich, werden aber mit einem Hinweis gezeigt.

## Import
Jede Hochschule kann ein Importformat haben (`universities.importformat`). Ein Format ist eine Funktion in
[`app/importers`](../../backend/app/importers), die Text in ein einheitliches Dokument übersetzt. Alles danach
(Vorschau, Zuordnung, Speichern) ist für alle Hochschulen gleich.

- Der Text wird in einem eigenen Prozess gelesen, mit Grenzen für Größe, Seiten und Zeit.
- Ein weiter fortgeschrittener eigener Stand wird nicht überschrieben.
- Zweimal dasselbe PDF ändert nichts.
