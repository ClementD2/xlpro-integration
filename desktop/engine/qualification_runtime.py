"""Prepare single-use, verified runtime copies without changing the selected workshop."""

import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import uuid

from engine_settings import plain_path


MAX_FILES = 40000
MAX_BYTES = 8 * 1024 ** 3
MAX_MANIFEST = 16 * 1024 ** 2
MIN_FREE_BYTES = 60 * 1024 ** 3


def file_identity(path):
    """Hash a regular, unlinked file and refuse changes observed during reading."""
    plain_path(path)
    before = path.stat()
    if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1:
        raise ValueError(f"Fichier lié ou non ordinaire refusé : {path}")
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    after = path.stat()
    if (before.st_size, before.st_mtime_ns, before.st_ino) != (
            after.st_size, after.st_mtime_ns, after.st_ino):
        raise ValueError(f"Fichier modifié pendant sa lecture : {path}")
    return {"bytes": after.st_size, "sha256": digest.hexdigest()}


def data_inventory(root):
    """Inventory runtime data, excluding Git metadata, with bounded size and no links."""
    plain_path(root)
    if not root.is_dir():
        raise ValueError("Le dossier Data de l'atelier est absent.")
    records = []
    total = 0
    def failed_walk(error):
        raise error

    for folder, directories, filenames in os.walk(root, followlinks=False, onerror=failed_walk):
        plain_path(folder)
        if ".git" in directories:
            directories.remove(".git")
        for directory in directories:
            plain_path(Path(folder) / directory)
        for name in sorted(filenames):
            if name == ".git":
                continue
            path = Path(folder) / name
            plain_path(path)
            if len(records) >= MAX_FILES or total + path.stat().st_size > MAX_BYTES:
                raise ValueError("Data dépasse la limite de qualification (40 000 fichiers, 8 Gio).")
            identity = file_identity(path)
            total += identity["bytes"]
            records.append({"path": path.relative_to(root).as_posix(), **identity})
    if not records:
        raise ValueError("Le dossier Data est vide.")
    return sorted(records, key=lambda item: item["path"])


def prepare_runtime(home, workshop, study):
    """Create one fresh Data/profile/study environment; never launch or overwrite anything.

    The caller must obtain explicit native approval and supply authorized study bytes.
    Failure preserves the incomplete directory without a ready manifest. No caches are
    deleted or regenerated. A ready environment is single-use, not an OS sandbox.
    """
    home, workshop = plain_path(home), plain_path(workshop)
    if study is None or hashlib.sha256(study.data).hexdigest() != study.sha256:
        raise ValueError("Une étude autorisée et identifiée est requise pour la qualification.")
    source = workshop / "Data"
    if home.is_relative_to(source):
        raise ValueError("Le stockage de qualification doit être hors des données à copier.")
    records = data_inventory(source)
    total = sum(item["bytes"] for item in records) + len(study.data)
    if shutil.disk_usage(home).free < MIN_FREE_BYTES + total:
        raise ValueError("Espace insuffisant : conserver 60 Gio libres après la copie de qualification.")
    common = workshop / "bin" / "debug" / "Common"
    binary = file_identity(common / "XLPro4.exe")
    symbols = file_identity(common / "XLPro4.pdb")
    parent = plain_path(home / "qualification")
    parent.mkdir(exist_ok=True)
    isolation_id = uuid.uuid4().hex
    target = parent / isolation_id
    target.mkdir()
    (target / "Data").mkdir()
    (target / "Profile").mkdir()
    (target / "Profile" / "cache").mkdir()
    for record in records:
        relative = Path(record["path"])
        original, copy = source / relative, target / "Data" / relative
        plain_path(original)
        copy.parent.mkdir(parents=True, exist_ok=True)
        with original.open("rb") as reader, copy.open("xb") as writer:
            shutil.copyfileobj(reader, writer, length=1024 * 1024)
        expected = {key: record[key] for key in ("bytes", "sha256")}
        if file_identity(original) != expected or file_identity(copy) != expected:
            raise ValueError("Data a changé pendant sa copie ; environnement incomplet conservé, non lançable.")
    if data_inventory(source) != records:
        raise ValueError("L'inventaire Data a changé pendant la préparation ; lancement refusé.")
    study_path = target / "study.xl4"
    with study_path.open("xb") as stream:
        stream.write(study.data)
    manifest = {
        "format": "xlpro-qualification-v1", "id": isolation_id,
        "workshop": str(workshop), "binary": binary, "symbols": symbols,
        "study": {"bytes": len(study.data), "sha256": study.sha256},
        "files": records,
    }
    ready = target / "ready.json"
    encoded = json.dumps(manifest, ensure_ascii=True, separators=(",", ":")).encode("utf-8")
    if len(encoded) > MAX_MANIFEST:
        raise ValueError("Inventaire de qualification trop volumineux ; lancement refusé.")
    with ready.open("xb") as stream:
        stream.write(encoded)
    return {
        "isolationId": isolation_id, "dataFiles": len(records), "copiedBytes": total,
        "data": str(target / "Data"), "profile": str(target / "Profile"),
        "study": str(study_path), "studySha256": study.sha256,
        "launched": False, "singleUse": True,
    }


def verify_runtime(home, workshop, isolation_id, study):
    """Verify a prepared baseline before requesting its separate launch approval."""
    if not isinstance(isolation_id, str) or not re.fullmatch(r"[a-f0-9]{32}", isolation_id):
        raise ValueError("Identifiant de qualification invalide.")
    target = plain_path(home / "qualification" / isolation_id)
    ready = plain_path(target / "ready.json")
    if (target / "launch-consumed").exists():
        raise ValueError("Qualification déjà utilisée : prépare un nouvel environnement.")
    if not ready.is_file() or ready.stat().st_size > MAX_MANIFEST or ready.stat().st_nlink != 1:
        raise ValueError("Préparation absente ou incomplète.")
    encoded = ready.read_bytes()
    manifest = json.loads(encoded)
    if (not isinstance(manifest, dict) or manifest.get("format") != "xlpro-qualification-v1"
            or manifest.get("id") != isolation_id or manifest.get("workshop") != str(workshop)):
        raise ValueError("La qualification ne correspond pas à cet atelier.")
    if study is None or manifest.get("study") != {"bytes": len(study.data), "sha256": study.sha256}:
        raise ValueError("Autorise la même étude pour cet envoi avant le lancement isolé.")
    common = workshop / "bin" / "debug" / "Common"
    if (file_identity(common / "XLPro4.exe") != manifest.get("binary")
            or file_identity(common / "XLPro4.pdb") != manifest.get("symbols")):
        raise ValueError("Exécutable ou PDB modifié depuis la préparation.")
    if file_identity(target / "study.xl4") != manifest["study"]:
        raise ValueError("La copie d'étude de qualification a changé.")
    if data_inventory(target / "Data") != manifest.get("files"):
        raise ValueError("Les données de qualification ont changé.")
    profile = plain_path(target / "Profile")
    if not profile.is_dir() or sorted(item.name for item in profile.iterdir()) != ["cache"]:
        raise ValueError("Le profil de qualification n'est plus vierge.")
    cache = plain_path(profile / "cache")
    if not cache.is_dir() or any(cache.iterdir()):
        raise ValueError("Le cache de qualification n'est plus vierge.")
    return hashlib.sha256(encoded).hexdigest()
