"""Liest Dokumente der Hochschulen. Jede Hochschule bringt ihr Format selbst mit.

Neues Format: Modul mit ``lies(text) -> Dokument`` anlegen, unten eintragen und
``universities.importformat`` setzen. Alles danach (Abgleich, Vorschau, Speichern)
kennt nur noch ``Dokument`` und ist für alle Hochschulen gleich.
"""
from app.importers import hsh
from app.importers.dokument import Dokument, Unlesbar

FORMATE = {"HSH": hsh.lies}

__all__ = ["FORMATE", "Dokument", "Unlesbar"]
