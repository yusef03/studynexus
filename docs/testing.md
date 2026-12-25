# Teststrategie

Tests haben ein bekanntes Problem: Beruhen Code und Test auf derselben falschen Annahme, ist alles
grün und trotzdem falsch. Genau das ist passiert. Bei 100 % Coverage fehlten zwei Leistungspunkte
gegenüber dem echten Notenspiegel, weil Fächer eines Sammelmoduls erst zählten, wenn alle bestanden waren.

Coverage zeigt nur, welche Zeilen gelaufen sind. Deshalb gibt es mehrere Ebenen, die sich nicht
dieselbe Annahme teilen.

| Ebene | Frage | Datei |
|---|---|---|
| Beispiele | Stimmt dieser Fall? | `test_studienverlauf.py`, `test_planung.py` und weitere, gegen echtes PostgreSQL |
| Eigenschaften | Was gilt in jedem Studienverlauf? | `test_eigenschaften.py` |
| Architektur | Hält der Code die Grenzen ein? | `test_architektur.py` |
| Mutationen | Merken die Tests, wenn der Code falsch ist? | `mutmut`, Ergebnis unten |
| Vergleich von außen | Stimmt es mit der Hochschule überein? | von Hand, mit Notenspiegel und Prüfungsordnung |

## Eigenschaften

Hypothesis erzeugt je Regel 100 zufällige Studienverläufe mit dem echten Modulkatalog. Geprüft wird unter anderem:

- Ein bestandenes Fach erhöht sofort die Punktzahl. Diese Regel hätte den Fehler oben gefunden, nachgeprüft mit dem alten Code.
- Die Gesamtnote stimmt mit einer zweiten, bewusst anders geschriebenen Berechnung überein.
- Der Planer verletzt von sich aus nie eine Zulassung, ein Angebot oder das gewählte Tempo.
- Die Reihenfolge der Daten ändert weder Note noch Plan.

## Architektur

- Abhängigkeiten zeigen nur nach innen. Der Rechenkern kennt weder Datenbank noch Web.
- Noten werden an genau einer Stelle berechnet.
- Kein Semester und kein Modulkürzel steht fest im Code.
- Jede Adresse verlangt eine Anmeldung, außer sie steht auf der Liste der öffentlichen.

## Mutationen

`mutmut` baut in `study_rules.py` und `planung.py` einzelne Fehler ein, zum Beispiel `<` statt `<=`,
und lässt jedes Mal die Tests laufen. Bleiben sie grün, fehlt ein Test.

| Stand 23.12.2026 | gefunden | von | Anteil |
|---|---|---|---|
| vorher, bei 100 % Coverage | 756 | 855 | 88,4 % |
| mit `test_eigenschaften.py` und `test_grenzfaelle.py` | 838 | 855 | 98,0 % |

Vorher unbemerkt blieb zum Beispiel ein vertauschter Vergleich beim Prädikat: Mit genau 1,5 wäre aus „Sehr gut“ ein „Gut“ geworden.

Die übrigen 17 sind durchgesehen. Die meisten ändern das Ergebnis nachweislich nicht. Der Rest betrifft nur
Randfälle ohne Bedeutung, etwa die Reihenfolge von Modulen ohne Kürzel oder eine Mindestzahl von null Punkten.

```bash
cd backend
TEST_DATABASE_URL=postgresql://user:pass@localhost/studynexus_test mutmut run
mutmut results
```

Das dauert einige Minuten und läuft deshalb nicht bei jedem Commit. `mutmut` legt einen Ordner `mutants/`
an. Läuft das Backend gerade in Docker, startet es dadurch neu, dann besser in einer Kopie messen.
