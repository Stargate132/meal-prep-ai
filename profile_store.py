"""Sélection locale par requête. Le profil principal garde ses chemins historiques."""
from contextvars import ContextVar
from pathlib import Path
from uuid import UUID


ROOT = Path("data/profiles")
active_directory = ContextVar("active_directory", default=None)


def directory(profile_id):
    if profile_id == "default":
        return None
    if str(UUID(profile_id)) != profile_id:
        raise ValueError("Identifiant invalide")
    folder = ROOT / profile_id
    if folder.resolve().parent != ROOT.resolve() or not (folder / "profile.json").is_file():
        raise ValueError("Profil inconnu")
    return folder


def scoped(path):
    folder = active_directory.get()
    return folder / path.name if folder is not None else path
