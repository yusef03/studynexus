# Sicherheit

Stand: 23.12.2026. Alle Lücken wurden zuerst nachgestellt, dann geschlossen und durch Tests abgesichert.

## Gefunden und geschlossen

| Lücke | Folge | Lösung |
|---|---|---|
| Next.js 14.2.3 mit bekannten kritischen Fehlern | Zugriffsschutz umgehbar | Next.js 16, Prüfung der Pakete in der CI |
| Bestätigungscode ohne Begrenzung | Code in Minuten erratbar | 5 Versuche je Code, 15 Minuten gültig |
| Anmeldung ohne Begrenzung | Passwörter durchprobieren | Grenzen je Konto und je Adresse |
| Erfundene `X-Forwarded-For`-Adresse wurde geglaubt | Grenze je Adresse umgehbar | nur hinter eigenem Proxy (`TRUST_PROXY`) |
| Token blieb nach Abmelden gültig | gestohlene Sitzung läuft weiter | Sperrliste, Sitzungsversion je Konto |
| Origin-Prüfung mit `startsWith` | `app.de.boese.de` galt als eigene Seite | exakter Vergleich |
| API-Pfade mit Punkt ohne CSRF-Schutz | Anfragen von fremden Seiten | Prüfung für alle Pfade |
| Weiterleitung über `from` | Link führt nach dem Anmelden auf fremde Seite | nur eigene Seiten |
| Fremde Modul-ID an eigenen Terminen | Bezug auf fremde Daten | Eigentum wird bei jeder ID geprüft |
| Eingabefehler wiederholten die Eingabe | Passwort stand in der Antwort | nur Feld und Meldung |
| Admin sah neue Passwörter im Klartext | unnötige Kenntnis | Versand nur an die Person |
| Keine Sicherheitsheader | XSS und Clickjacking leichter | CSP mit Nonce, `frame-ancestors 'none'`, HSTS |
| Alle Ports im Netzwerk offen | Datenbank im WLAN erreichbar | nur `127.0.0.1`, Datenbank und Redis gar nicht |
| Lokale `.env` mit `SECRET_KEY` aus der öffentlichen Beispieldatei | Admin-Token selbst ausstellbar | zufälliger Schlüssel, `.env.example` ohne brauchbare Werte |
| Nullzeichen in Texten | Serverfehler 500 | zentrale Prüfung, Antwort 422 |

## Aufbau

- Das Token liegt in einem `httpOnly`-Cookie und erreicht JavaScript nie.
- Das Backend prüft jede Berechtigung selbst. Das Frontend blendet nur aus.
- Löschen und Archivieren als Admin verlangt eine zweite Anmeldung (15 Minuten) und steht im Audit-Log.
- PDFs werden gelesen, nicht gespeichert. Matrikelnummer und Geburtsdatum fragt die Registrierung nicht mehr ab.
- In Produktion startet das Backend nicht mit einem schwachen `SECRET_KEY`.

## Vor einem öffentlichen Betrieb

- HTTPS über einen Reverse Proxy, der `X-Forwarded-For` anhängt, dann `TRUST_PROXY=true`
- `ENVIRONMENT=production`, eigene Werte für `SECRET_KEY` und Datenbank, eigene Absenderadresse
- Backup der Datenbank, Impressum und Datenschutzerklärung
