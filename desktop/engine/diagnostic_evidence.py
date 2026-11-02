"""Read-only, bounded study and catalog evidence for explicitly authorized chat requests.

XL4 archives stay in memory and are never extracted to disk. Binary study inspection
recovers readable strings with byte offsets, not a full deserialization or recalculation.
Catalog queries use SQLite read-only mode, an authorizer and resource/time limits.
"""

import hashlib
from contextlib import closing
import io
import json
from pathlib import PureWindowsPath
import re
import sqlite3
import time
import zipfile
import zlib


MAX_STUDY = 64 * 1024 * 1024
MAX_ENTRY = 64 * 1024 * 1024
STUDY_LIMITATION = (
    "Lecture partielle du fichier enregistré : chaînes lisibles et positions dans les blocs, "
    "sans désérialisation complète, calcul ni visualisation. La proximité de deux chaînes "
    "ne prouve pas une relation métier. L'historique undo n'est pas analysé."
)
ENTRY_PATTERN = re.compile(
    r"(?:etude|plugins/[A-Za-z0-9_]+|panels/[A-Za-z0-9_-]+/(?:panel|plugins/[A-Za-z0-9_]+))"
)
STRING_PATTERN = re.compile(rb"(?:\x00[\x20-\x7e\xa0-\xff]){2,}|[\x20-\x7e]{3,}")


def readable_strings(raw):
    """Yield bounded readable binary excerpts and their byte offsets without executing data."""
    for match in STRING_PATTERN.finditer(raw):
        value = match.group()
        text = value[:4096].decode("utf-16-be" if value.startswith(b"\x00") else "ascii")
        if len(value) > 4096:
            text += " [chaîne tronquée]"
        yield match.start(), text


class StudyEvidence:
    """Validate one uploaded XL4 and expose only bounded evidence from current study blocks."""

    def __init__(self, name, data):
        if (not isinstance(name, str) or not 1 <= len(name) <= 240
                or PureWindowsPath(name).name != name or ":" in name
                or any(ord(char) < 32 for char in name) or not name.lower().endswith(".xl4")):
            raise ValueError("Choisis un fichier d'étude .xl4 avec un nom simple.")
        if not isinstance(data, bytes) or not 1 <= len(data) <= MAX_STUDY:
            raise ValueError("Étude limitée à 64 Mio.")
        self.data = data
        self.name = name
        self.sha256 = hashlib.sha256(data).hexdigest()
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                entries = archive.infolist()
                if len(entries) > 1024:
                    raise ValueError("Archive trop complexe : 1 024 blocs maximum.")
                names = [entry.filename for entry in entries]
                if len(set(names)) != len(names):
                    raise ValueError("Archive ambiguë : blocs dupliqués.")
                if "etude" not in names or "streamType" not in names:
                    raise ValueError("Ce fichier n'est pas une archive XL4 reconnue.")
                self.entries = {}
                for entry in entries:
                    if (len(entry.filename) > 240 or "\\" in entry.filename
                            or ":" in entry.filename or entry.filename.startswith("/")
                            or any(part in (".", "..") for part in entry.filename.split("/"))):
                        raise ValueError("Archive contenant un chemin non autorisé.")
                    if not ENTRY_PATTERN.fullmatch(entry.filename):
                        continue
                    if (entry.flag_bits & 1 or entry.compress_type not in (
                            zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)
                            or entry.file_size > MAX_ENTRY
                            or entry.file_size > max(1, entry.compress_size) * 1000):
                        raise ValueError("Bloc chiffré, trop volumineux ou compression non autorisée.")
                    self.entries[entry.filename] = entry.file_size
                if sum(self.entries.values()) > 128 * 1024 * 1024:
                    raise ValueError("Les blocs utiles dépassent 128 Mio décompressés.")
                marker = archive.getinfo("streamType")
                if marker.file_size != 4:
                    raise ValueError("Marqueur de format XL4 invalide.")
                archive.read(marker)
        except (zipfile.BadZipFile, NotImplementedError, RuntimeError, zlib.error, EOFError) as error:
            raise ValueError(f"Archive XL4 illisible : {error}") from error

    def snapshot(self):
        """Return upload identity and limitations, never its raw content."""
        return dict(name=self.name, bytes=len(self.data), sha256=self.sha256,
                    limitation=STUDY_LIMITATION, blocks=len(self.entries))

    def inspect(self, arguments):
        """Return inventory or at most 80 readable excerpts, optionally filtered by literal text.

        entry selects an inventoried block, query searches literal text (2-120 characters),
        and start is a one-based readable-string cursor for paging through a selected block.
        No original file is opened, written, extracted or recalculated.
        """
        entry, query, start = (arguments.get(key, default) for key, default in (
            ("entry", ""), ("query", ""), ("start", 1)))
        if (not isinstance(entry, str) or not isinstance(query, str)
                or (query and not 2 <= len(query) <= 120)
                or type(start) is not int or not 1 <= start <= 1000000):
            raise ValueError("Bloc, recherche ou position de lecture invalide.")
        if entry and entry not in self.entries:
            raise ValueError("Bloc absent ou non autorisé. Demande d'abord l'inventaire.")
        if not entry and not query:
            items = list(self.entries.items())
            limited = start - 1 + 40 < len(items)
            return json.dumps(dict(study=self.snapshot(), entries=dict(items[start - 1:start + 39]),
                                   limited=limited, nextStart=start + 40 if limited else None),
                              ensure_ascii=False)
        results, size, limited = [], 0, False
        try:
            with zipfile.ZipFile(io.BytesIO(self.data)) as archive:
                for name in ([entry] if entry else self.entries):
                    with archive.open(name) as source:
                        raw = source.read(MAX_ENTRY + 1)
                    if len(raw) != self.entries[name] or len(raw) > MAX_ENTRY:
                        raise ValueError("Taille du bloc incohérente.")
                    for index, (offset, text) in enumerate(readable_strings(raw), 1):
                        if index < start or (query and query.casefold() not in text.casefold()):
                            continue
                        record = dict(entry=name, index=index, byteOffset=offset, text=text)
                        cost = len(json.dumps(record, ensure_ascii=False))
                        if len(results) >= 80 or size + cost > 14000:
                            limited = True
                            break
                        size += cost
                        results.append(record)
                    if limited:
                        break
        except (zipfile.BadZipFile, RuntimeError, EOFError, zlib.error) as error:
            raise ValueError(f"Lecture du bloc XL4 impossible : {error}") from error
        return json.dumps(dict(limitation=STUDY_LIMITATION, results=results,
                               limited=limited), ensure_ascii=False)


class CatalogEvidence:
    """Expose scoped text reads, literal filename search and restricted SQLite SELECT queries."""

    def __init__(self, root):
        self.root = root

    def path(self, relative, extensions):
        """Resolve an existing allowed catalog file, refusing traversal, links and Git metadata."""
        if not isinstance(relative, str) or not relative or len(relative) > 400:
            raise ValueError("Chemin de données invalide.")
        parts = PureWindowsPath(relative).parts
        if (PureWindowsPath(relative).is_absolute() or ":" in relative
                or any(part in (".", "..") or part.startswith(".") for part in parts)):
            raise ValueError("Chemin de données hors périmètre.")
        path = self.root.joinpath(*parts)
        for item in (path, *path.parents):
            if item.is_symlink() or item.is_junction():
                raise ValueError("Données liées refusées.")
        if (not path.resolve().is_relative_to(self.root.resolve()) or not path.is_file()
                or path.suffix.lower() not in extensions):
            raise ValueError("Fichier de données absent ou type non autorisé.")
        return path

    def read(self, arguments):
        """Read 120 lines/16k characters, or literal query excerpts even in single-line XML."""
        path = self.path(arguments.get("path"), (".xml", ".json", ".sql", ".xslt", ".txt"))
        start = arguments.get("start", 1)
        if type(start) is not int or start < 1:
            raise ValueError("Position de lecture invalide.")
        if path.stat().st_size > 2 * 1024 * 1024:
            raise ValueError("Fichier texte supérieur à 2 Mio. Cible un fichier plus petit.")
        text = path.read_text(encoding="utf-8-sig")
        query = arguments.get("query", "")
        if not isinstance(query, str) or (query and not 2 <= len(query) <= 120):
            raise ValueError("Recherche littérale limitée à 2–120 caractères.")
        if query:
            results, limited = [], False
            for match in re.finditer(re.escape(query), text, re.IGNORECASE):
                line = text.count("\n", 0, match.start()) + 1
                if line < start:
                    continue
                if len(results) >= 12:
                    limited = True
                    break
                results.append(dict(line=line, characterOffset=match.start(),
                                    excerpt=text[max(0, match.start() - 300):match.end() + 300]))
            return json.dumps(dict(results=results, limited=limited), ensure_ascii=False)
        lines = text.splitlines()
        excerpt = "\n".join(f"{i + 1}: {line}" for i, line in enumerate(lines)
                            if start <= i + 1 < start + 120)
        return excerpt[:16000] + ("\n[Extrait tronqué à 16 000 caractères.]" if len(excerpt) > 16000 else "")

    def query(self, arguments):
        """Run one read-only SQLite SELECT/WITH with at most 30 rows, 64 KiB values and 2 seconds.

        SQLite authorization denies writes, ATTACH, PRAGMA, extensions and unsafe functions.
        SELECT name, sql FROM sqlite_master WHERE type='table' discovers the schema.
        """
        path = self.path(arguments.get("path"), (".db", ".sqlite", ".sqlite3", ".db3"))
        sql = arguments.get("sql")
        if (not isinstance(sql, str) or not 1 <= len(sql) <= 4000
                or not re.match(r"\s*(SELECT|WITH)\b", sql, re.IGNORECASE)):
            raise ValueError("Une requête SELECT/WITH de 4 000 caractères maximum est requise.")
        functions = {"abs", "avg", "coalesce", "count", "glob", "hex", "ifnull", "instr",
                     "length", "like", "lower", "ltrim", "max", "min", "nullif", "quote",
                     "replace", "round", "rtrim", "substr", "substring", "sum", "total",
                     "trim", "typeof", "upper"}

        def authorize(action, first, second, database, trigger):
            if action in (sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ, sqlite3.SQLITE_RECURSIVE):
                return sqlite3.SQLITE_OK
            if action == sqlite3.SQLITE_FUNCTION and (second or "").lower() in functions:
                return sqlite3.SQLITE_OK
            return sqlite3.SQLITE_DENY

        try:
            with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=1)) as db:
                db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 65536)
                db.setlimit(sqlite3.SQLITE_LIMIT_SQL_LENGTH, 16000)
                db.setlimit(sqlite3.SQLITE_LIMIT_ATTACHED, 0)
                db.setlimit(sqlite3.SQLITE_LIMIT_EXPR_DEPTH, 40)
                db.setlimit(sqlite3.SQLITE_LIMIT_COMPOUND_SELECT, 10)
                db.set_authorizer(authorize)
                deadline = time.monotonic() + 2
                db.set_progress_handler(lambda: int(time.monotonic() > deadline), 1000)
                cursor = db.execute(sql)
                rows = cursor.fetchmany(31)
                values = []
                truncated = False
                for row in rows[:30]:
                    result = []
                    for value in row:
                        if isinstance(value, bytes):
                            value = "[BLOB non partagé]"
                        if isinstance(value, str) and len(value) > 1000:
                            value = value[:1000] + " [valeur tronquée]"
                            truncated = True
                        result.append(value)
                    values.append(result)
                output = json.dumps(dict(columns=[c[0] for c in cursor.description], rows=values,
                                         limited=len(rows) > 30, valuesTruncated=truncated),
                                    ensure_ascii=False)
                if len(output) > 16000:
                    raise ValueError("Résultat trop volumineux. Réduis les colonnes ou les lignes.")
                return output
        except sqlite3.Error as error:
            raise ValueError(f"Lecture SQL refusée ou interrompue : {error}") from error
