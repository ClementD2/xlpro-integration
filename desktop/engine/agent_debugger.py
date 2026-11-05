"""Use the real Microsoft C++ debugger through an owned VS Code extension.

The bridge launches only this workshop's Debug executable, optionally with one managed
study copy. It never attaches to or terminates an existing application. Execution
control, breakpoints and C++ expressions require an explicit per-action approval.
"""

import hashlib
import json
import os
from pathlib import Path
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from assistant_service import checked_path, write_json
from engine_settings import launch_vscode
from qualification_runtime import prepare_runtime, verify_runtime


READ_ACTIONS = {"status", "threads", "stackTrace", "scopes", "variables", "exceptionInfo"}
EXEC_ACTIONS = {"prepareIsolation", "setBreakpoints", "launch", "continue", "next", "stepIn", "stepOut", "pause", "evaluate", "close"}


class AgentDebugger:
    """Provide one authenticated, bounded DAP bridge with user-approved execution control."""

    def __init__(self, home, root, assert_safe, *, workshop=None, assets=None):
        self.home, self.root, self.assert_safe = home, root, assert_safe
        self.workshop = workshop or home
        self.assets = assets or home
        self.descriptor = home / "agent-debugger-session.json"
        self.lock = threading.Lock()

    def _record(self):
        for item in (self.descriptor, *self.descriptor.parents):
            if item.is_symlink() or item.is_junction():
                raise ValueError("Chemin lié refusé pour le débogueur.")
        if not self.descriptor.is_file() or self.descriptor.stat().st_size > 2048:
            raise ValueError("Le pont du débogueur n'est pas ouvert.")
        record = json.loads(self.descriptor.read_text(encoding="utf-8"))
        url = urllib.parse.urlsplit(record.get("url", ""))
        token = record.get("token")
        if (url.scheme != "http" or url.hostname != "127.0.0.1" or not url.port
                or url.netloc != f"127.0.0.1:{url.port}" or url.path != "/debug"
                or url.query or url.fragment or not isinstance(token, str)
                or len(token) != 64 or any(char not in "0123456789abcdef" for char in token)):
            raise ValueError("Adresse privée du débogueur invalide.")
        return record

    def _call(self, payload):
        record = self._record()
        request = urllib.request.Request(
            record["url"], data=json.dumps(payload).encode(),
            headers={"Authorization": "Bearer " + record["token"], "Content-Type": "application/json"})
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            with opener.open(request, timeout=120 if payload.get("isolationId") else 30) as response:
                body = response.read(256 * 1024 + 1)
                if len(body) > 256 * 1024:
                    raise ValueError("Résultat du débogueur trop volumineux.")
                return json.loads(body)["result"]
        except urllib.error.HTTPError as error:
            body = error.read(4096)
            error.close()
            raise ValueError(f"Le débogueur a refusé la demande : {body.decode('utf-8', errors='replace')}") from error
        except urllib.error.URLError as error:
            raise ValueError(f"Le pont VS Code ne répond pas : {error.reason}") from error

    def _open(self):
        try:
            self._call({"action": "status"})
            return
        except ValueError:
            if self.descriptor.exists():
                # Never replace an active or ambiguous bridge descriptor.
                record = self._record()
                pid = record.get("pid")
                if type(pid) is not int or pid < 1:
                    raise ValueError("Ancien pont ambigu : ferme sa fenêtre VS Code avant de le rouvrir.")
                result = subprocess.run(
                    [str(Path(os.environ["SystemRoot"]) / "System32\\WindowsPowerShell\\v1.0\\powershell.exe"),
                     "-NoProfile", "-Command", f"if (Get-Process -Id {pid} -ErrorAction SilentlyContinue) {{ exit 1 }}"],
                    capture_output=True, timeout=10, creationflags=subprocess.CREATE_NO_WINDOW)
                if result.returncode:
                    raise ValueError("Le pont existant ne répond pas mais son processus est présent. Vérifie sa fenêtre VS Code.")
                self.descriptor.unlink()
        workspace = self.home / "XLPro4-local.code-workspace"
        for item in (workspace, *workspace.parents):
            if item.is_symlink() or item.is_junction():
                raise ValueError("Chemin lié refusé pour l'espace du débogueur.")
        write_json(workspace, {
            "folders": [{"path": str(self.root)}],
            "settings": {"xlproIntegration.engineHome": str(self.home),
                         "xlproIntegration.workshop": str(self.workshop),
                         "xlproIntegration.sourcesRoot": str(self.root),
                         "cmake.configureOnOpen": False,
                         "cmake.useCMakePresets": "never"},
        })
        launch_vscode(
            ["--new-window", "--skip-add-to-recently-opened",
             "--extensionDevelopmentPath=" + str(self.assets / "AgentDebugger"),
             str(workspace)],
            cwd=self.root)
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            if self.descriptor.is_file():
                self._call({"action": "status"})
                return
            time.sleep(.25)
        raise ValueError("VS Code n'a pas ouvert le pont en 40 secondes. Vérifie la confiance de l'espace et l'extension C++.")

    def _copy_study(self, study):
        folder = self.home / "debug-study"
        target = folder / "study.xl4"
        record = folder / "origin.json"
        pending = folder / "study.pending"
        for item in (target, record, pending, *target.parents):
            if item.is_symlink() or item.is_junction():
                raise ValueError("Chemin lié refusé pour la copie de débogage.")
        folder.mkdir(exist_ok=True)
        if target.exists():
            if not target.is_file() or target.stat().st_size > 128 * 1024 * 1024:
                raise ValueError("Copie de travail trop volumineuse : conserve-la manuellement avant de continuer.")
            if not record.is_file() or record.stat().st_size > 4096:
                raise ValueError("Copie de travail non identifiée : aucun écrasement autorisé.")
            previous = json.loads(record.read_text(encoding="utf-8"))
            current_hash = hashlib.sha256(target.read_bytes()).hexdigest()
            if current_hash != previous.get("sha256"):
                raise ValueError(
                    "La copie de travail a changé dans debug-study\\study.xl4. Conserve-la dans un fichier "
                    "de ton choix avant de préparer une autre étude ; elle n'a pas été écrasée.")
            if current_hash == study.sha256:
                return
        created = False
        try:
            with pending.open("xb") as file:
                created = True
                file.write(study.data)
            pending.replace(target)
            write_json(record, dict(name=study.name, sha256=study.sha256))
        finally:
            if created:
                pending.unlink(missing_ok=True)

    def execute(self, arguments, control, study=None, runtime_endpoint=None):
        """Read debugger state or request explicit approval before a fixed debugger operation.

        prepareIsolation copies Data and the authorized study into a fresh local profile
        environment without launching. launch with its isolationId verifies and consumes
        that single-use baseline; omission preserves the existing workshop launch.
        action otherwise selects open/status, launch, setBreakpoints or a supported DAP request.
        Sources are workspace-relative. launch can open only the authorized study copy.
        Expressions can have side effects and are never evaluated without human approval.
        """
        action = arguments.get("action")
        if action not in READ_ACTIONS | EXEC_ACTIONS | {"open"}:
            raise ValueError("Action de débogage non autorisée.")
        if "isolationId" in arguments and action != "launch":
            raise ValueError("L'identifiant de qualification s'utilise uniquement au lancement.")
        payload = dict(action=action)
        if action == "prepareIsolation":
            if study is None:
                raise ValueError("Joins l'étude et autorise sa lecture avant de préparer la qualification.")
            payload.update(sourceData=str(self.workshop / "Data"),
                           destination=str(self.home / "qualification"),
                           studySha256=study.sha256,
                           limits="40 000 fichiers / 8 Gio ; conserver 60 Gio libres",
                           effect="Copies locales uniquement, profil vierge ; aucun lancement ni régénération.")
        elif action == "setBreakpoints":
            path = checked_path(self.root, arguments.get("path"), size_limit=8 * 1024 * 1024)
            if path.relative_to(self.root).parts[0] != "Sources":
                raise ValueError("Point d'arrêt limité aux sources de cet atelier.")
            lines = arguments.get("lines")
            if (not isinstance(lines, list) or len(lines) > 20
                    or any(type(line) is not int or not 1 <= line <= 10000000 for line in lines)):
                raise ValueError("Lignes de point d'arrêt invalides.")
            payload.update(path=str(path), lines=lines)
        elif action == "launch":
            if arguments.get("useStudy") is True and study is None:
                raise ValueError("Joins l'étude et autorise sa lecture avant de lancer sa copie.")
            payload.update(study=arguments.get("useStudy") is True,
                           stopAtEntry=arguments.get("stopAtEntry") is True)
            if "isolationId" in arguments:
                if not payload["study"]:
                    raise ValueError("Le lancement isolé exige useStudy=true et la même étude autorisée.")
                payload["isolationId"] = arguments["isolationId"]
                payload["manifestSha256"] = verify_runtime(
                    self.home, self.workshop, arguments["isolationId"], study)
            if runtime_endpoint:
                payload["runtimeEndpoint"] = runtime_endpoint
        elif action not in ("open", "status", "close"):
            parameters = arguments.get("arguments", {})
            if not isinstance(parameters, dict):
                raise ValueError("Paramètres du débogueur invalides.")
            allowed = {
                "threads": set(), "stackTrace": {"threadId", "startFrame", "levels"},
                "scopes": {"frameId"}, "variables": {"variablesReference", "start", "count", "filter"},
                "evaluate": {"expression", "frameId"}, "exceptionInfo": {"threadId"},
                "continue": {"threadId"}, "pause": {"threadId"}, "next": {"threadId"},
                "stepIn": {"threadId"}, "stepOut": {"threadId"},
            }[action]
            if set(parameters) - allowed:
                raise ValueError("Paramètres non autorisés pour cette action.")
            parameters = dict(parameters)
            for key, value in parameters.items():
                if key in ("expression", "filter"):
                    if not isinstance(value, str) or not 1 <= len(value) <= 1000:
                        raise ValueError("Expression ou filtre invalide.")
                elif type(value) is not int or not 0 <= value <= 1000000000:
                    raise ValueError("Identifiant ou position de débogage invalide.")
            if action == "stackTrace":
                parameters["levels"] = min(max(parameters.get("levels", 10), 1), 20)
            if action == "variables":
                parameters["count"] = min(max(parameters.get("count", 50), 1), 100)
            payload["arguments"] = parameters
        preview = json.dumps(payload, ensure_ascii=False, indent=2)
        if action not in READ_ACTIONS:
            title = "Ouvrir VS Code pour le débogage" if action == "open" else f"Débogueur C++ : {action}"
            if action == "launch":
                title = "Lancer le XLPro4 local sous débogueur" + (
                    f" sur une copie de {study.name}" if payload["study"] else " sans étude")
                if payload.get("isolationId"):
                    title += " — qualification isolée à usage unique"
            elif action == "prepareIsolation":
                title = "Préparer des copies Data et étude avec profil/caches dédiés, sans lancer XLPro"
            if not control.request("debugger", title, preview):
                raise ValueError("Action de débogage refusée par l'utilisateur.")
        with self.lock:
            if action == "prepareIsolation":
                self.assert_safe()
                return json.dumps(prepare_runtime(self.home, self.workshop, study), ensure_ascii=False)
            if action == "open":
                self._open()
                return json.dumps(self._call({"action": "status"}), ensure_ascii=False)
            if action == "launch":
                self.assert_safe()
                if payload.get("isolationId"):
                    current_manifest = verify_runtime(
                        self.home, self.workshop, payload["isolationId"], study)
                    if current_manifest != payload["manifestSha256"]:
                        raise ValueError("L'inventaire a changé pendant la confirmation ; aucun lancement effectué.")
                self._open()
                if payload.get("isolationId") and self._call({"action": "status"}).get("isolationProtocol") != 1:
                    raise ValueError("Ce pont ne prend pas en charge l'isolation. Ferme sa fenêtre puis rouvre le nouveau pont ; aucun lancement effectué.")
                if payload["study"] and not payload.get("isolationId"):
                    self._copy_study(study)
            result = self._call(payload)
        output = json.dumps(result, ensure_ascii=False)
        if len(output) > 20000:
            raise ValueError("Résultat supérieur à 20 000 caractères : demande moins de variables ou de frames.")
        return output
