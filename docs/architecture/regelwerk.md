# Regelwerk: Prüfungsordnungen als Daten

Was sich zwischen Hochschulen, Fakultäten oder PO-Versionen unterscheidet, steht nicht im Code,
sondern als JSON in `exam_regulations.regelwerk`. Das Format ist in
[`backend/app/schemas/regelwerk.py`](../../backend/app/schemas/regelwerk.py) festgelegt und wird
beim Speichern geprüft. Beispiel: [`hsh_f4_bin_po2019.json`](../../backend/app/regelwerke/hsh_f4_bin_po2019.json).

## Neuen Studiengang anlegen

Alles im Admin-Bereich, ohne neuen Code:

1. Hochschule, Fakultät, Studiengang und Prüfungsordnung anlegen
2. Modulkatalog importieren (JSON-Import auf der Seite der Prüfungsordnung)
3. Voraussetzungen der Module eintragen
4. **Regelwerk bearbeiten** und das JSON einfügen

Ohne Regelwerk rechnet StudyNexus mit Standardwerten und weist in der Studienordnung darauf hin.

## Inhalt

| Bereich | Regelt |
|---|---|
| `bewertung` | Notenstufen, Bestehensgrenze, Gewichtung (`GEWICHT`, `ECTS`, `ECTS_X_GEWICHT`), Nachkommastellen, `ABSCHNEIDEN` oder `RUNDEN`, Prädikate, Auszeichnung |
| `versuche` | Standardzahl der Versuche, Ergänzungsprüfungen, Fristen, Notenverbesserung |
| `wahlpflicht` | Wie viele Wahlpflichtmodule für den Abschluss zählen |
| `sammelmodule` | Module aus mehreren freien Fächern, mit Pflichtbereichen und Vorschlägen |
| `zusatzmodule_zaehlen` | Ob freiwillige Module in ECTS eingehen |
| `meilensteine` | Vorprüfung und Zulassungen, die angezeigt werden |
| `pruefungsarten` | Kürzel und Bezeichnungen |
| `semesterbeginn` | Monate, in denen Winter- und Sommersemester beginnen |
| `hinweise`, `quellen` | Texte und Belege für die Studienordnung |

Abweichende Versuche einzelner Module stehen am Modul (`max_versuche`), Zulassungen in
`module_prerequisites`. Meilensteine verweisen nur auf diese Module, damit jede Regel an einer Stelle steht.

## Berechnung

[`study_rules.py`](../../backend/app/services/study_rules.py) ist die einzige Stelle, die Noten, ECTS und
Zulassungen berechnet. Dashboard, Modulliste und Admin-Bereich nutzen dasselbe Ergebnis.

- Sammelmodul: bestanden, sobald genug Fächer bestanden und alle Pflichtbereiche abgedeckt sind. Die Note ist der Durchschnitt.
- Überzählige Wahlmodule: Es zählen die besten, außer die Person legt es selbst fest (`zaehlt`).
- Gerechnet wird mit `Decimal`, damit beim Abschneiden keine Gleitkommafehler entstehen.

## Tests

- `test_regelwerk.py`: Format und Berechnung mit erfundenen Studiengängen
- `test_studienverlauf.py`: PO BIN 2019 über die echte API und eine echte Datenbank

```bash
TEST_DATABASE_URL=postgresql://user:pass@localhost/studynexus_test pytest
```

Ohne `TEST_DATABASE_URL` werden die Datenbanktests übersprungen. In der CI läuft dafür ein eigener Postgres.
