"""Text aus einer hochgeladenen PDF, mit engen Grenzen gegen präparierte Dateien."""
import io
import logging
import multiprocessing
from queue import Empty

from pypdf import PdfReader

MAX_BYTES = 5 * 1024 * 1024
MAX_SEITEN = 20
MAX_ZEICHEN = 200_000
MAX_SEKUNDEN = 15


class PdfFehler(ValueError):
    pass


def _lies(inhalt: bytes) -> str:
    leser = PdfReader(io.BytesIO(inhalt))
    if leser.is_encrypted:
        raise PdfFehler("Die PDF ist mit einem Passwort geschützt.")
    if len(leser.pages) > MAX_SEITEN:
        raise PdfFehler(f"Die PDF hat mehr als {MAX_SEITEN} Seiten.")
    return "\n".join(seite.extract_text() or "" for seite in leser.pages)[:MAX_ZEICHEN]


def _arbeite(inhalt: bytes, ergebnis) -> None:  # pragma: no cover - läuft im eigenen Prozess
    logging.disable(logging.CRITICAL)
    try:
        import resource
        resource.setrlimit(resource.RLIMIT_CPU, (MAX_SEKUNDEN, MAX_SEKUNDEN))
    except (ImportError, ValueError, OSError):
        pass
    try:
        ergebnis.put((True, _lies(inhalt)))
    except PdfFehler as e:
        ergebnis.put((False, str(e)))
    except Exception:
        ergebnis.put((False, "Die PDF ist beschädigt oder nicht lesbar."))


def pdf_text(inhalt: bytes) -> str:
    """Liest die PDF in einem eigenen Prozess, der nach kurzer Zeit abgebrochen wird."""
    if len(inhalt) > MAX_BYTES:
        raise PdfFehler("Die Datei ist größer als 5 MB.")
    if not inhalt.startswith(b"%PDF-"):
        raise PdfFehler("Das ist keine PDF-Datei.")
    kontext = multiprocessing.get_context("spawn")
    ergebnis = kontext.Queue(1)
    prozess = kontext.Process(target=_arbeite, args=(inhalt, ergebnis), daemon=True)
    prozess.start()
    try:
        ok, text = ergebnis.get(timeout=MAX_SEKUNDEN)
    except Empty:
        raise PdfFehler("Die PDF braucht zu lange zum Lesen.")
    finally:
        prozess.kill()
        prozess.join()
    if not ok:
        raise PdfFehler(text)
    return text
