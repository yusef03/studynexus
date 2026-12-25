# Konto und Anmeldung

| Anfrage | Zweck | Antwort |
|---|---|---|
| `POST /auth/register` | Konto anlegen (`email`, `full_name`, `password`, `preferred_language`) | 202 |
| `POST /auth/verify` | Code bestätigen (`email`, `password`, `code`) | Token |
| `POST /auth/code` | neuen Code schicken (`email`, `password`) | 202 |
| `POST /auth/login` | anmelden | Token, 401, 403 `NICHT_BESTAETIGT`, 429 |
| `POST /auth/logout` | Sitzung sofort sperren | 204 |
| `POST /auth/passwort-vergessen` | Code zum Zurücksetzen (`email`) | 202 |
| `POST /auth/passwort-neu` | neues Passwort (`email`, `code`, `new_password`) | 204 |

- Erlaubt sind die Endungen in `universities.email_domains`. Eine weitere Hochschule braucht keinen neuen Code.
- 202 kommt auch, wenn es das Konto schon oder noch nicht gibt. So lässt sich nicht ausprobieren, wer angemeldet ist.
- Codes gelten 15 Minuten und höchstens 5 Versuche.
- Je Viertelstunde sind 10 falsche Anmeldungen pro Konto und 100 pro Adresse möglich, danach folgt 429 mit `Retry-After`.
