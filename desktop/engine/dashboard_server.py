"""Loopback-only dashboard for the local XLPro4 developer workflow."""

import argparse
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import hashlib
import json
import msvcrt
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
import sys
from engine_settings import EngineSettings, launch_vscode, plain_path
from runtime_log import RuntimeLog
from assistant_service import Assistant
from diagnostic_evidence import MAX_STUDY

SETTINGS = EngineSettings()
HOME = SETTINGS.home
ROOT = SETTINGS.root
WORKSHOP = SETTINGS.workshop or HOME
POWERSHELL = str(Path(os.environ["SystemRoot"]) / "System32\\WindowsPowerShell\\v1.0\\powershell.exe")
ACTIONS = {
    "update": "Update", "configure": "Configure", "build": "Build",
    "test": "Test", "run": "Run", "debug": "Open",
    "logs": "CleanupLogs", "objects": "CleanupObjects",
}
NO_WINDOW = subprocess.CREATE_NO_WINDOW
MAX_LOG_BYTES = 8 * 1024 * 1024
OLD_LOGS = ("configure-debug.log", "resume-debug.log", "resume-debug-2.log",
            "build-after-mfc.log", "launch-debug.log", "profile-build.log")
SESSION_FILE = HOME / "dashboard-session.json"


def existing_dashboard_url():
    """Validate an existing loopback session before reopening its browser tab."""
    saved = json.loads(SESSION_FILE.read_text(encoding="utf-8"))
    url = saved["url"]
    parsed = urllib.parse.urlsplit(url)
    if (parsed.scheme != "http" or parsed.hostname != "127.0.0.1" or not parsed.port
            or parsed.netloc != f"127.0.0.1:{parsed.port}" or parsed.path != "/"
            or parsed.query or len(parsed.fragment) != 43
            or not all(c.isalnum() or c in "_-" for c in parsed.fragment)):
        raise ValueError("Invalid local dashboard address.")
    origin = f"http://127.0.0.1:{parsed.port}"
    request = urllib.request.Request(
        origin + "/api/session",
        data=json.dumps({"token": parsed.fragment}).encode("utf-8"),
        headers={"Origin": origin, "Content-Type": "application/json"},
    )
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request, timeout=3) as response:
        if response.status != 200:
            raise ValueError("The saved local session is no longer available.")
    return url


def walk_files(folder, exclude=()):
    """Enumerate regular files without following junctions or symbolic links."""
    for ancestor in (folder, *folder.parents):
        if ancestor.is_symlink() or ancestor.is_junction():
            raise RuntimeError(f"Linked directory refused: {ancestor}")
    if not folder.exists():
        return
    pending = [folder]
    while pending:
        current = pending.pop()
        if current.is_symlink() or current.is_junction():
            raise RuntimeError(f"Linked directory refused: {current}")
        with os.scandir(current) as entries:
            for entry in entries:
                if entry.is_symlink() or os.path.isjunction(entry.path):
                    continue
                if entry.is_dir(follow_symlinks=False):
                    if entry.name not in exclude:
                        pending.append(Path(entry.path))
                elif entry.is_file(follow_symlinks=False):
                    yield Path(entry.path), entry.stat(follow_symlinks=False)


def repository_status(path):
    """Return local Git state without fetching or changing either checkout."""
    def git(*args):
        result = subprocess.run(
            ["git", "-C", str(path), *args], capture_output=True,
            encoding="utf-8", errors="replace", timeout=30, creationflags=NO_WINDOW,
        )
        if result.returncode:
            raise RuntimeError(result.stderr.strip() or f"Git failed: {path}")
        return result.stdout.rstrip()

    changes = git("status", "--porcelain", "--untracked-files=all")
    managed = False
    manifest_path = WORKSHOP / "profile-patch.json"
    if path == ROOT and manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8-sig"))
        expected = sorted(" M " + item["path"] for item in manifest["files"])
        patch_file = WORKSHOP / "profile.patch"
        managed = (
            sorted(changes.splitlines()) == expected
            and not (WORKSHOP / "profile-patch-required").exists()
            and patch_file.is_file()
            and hashlib.sha256(patch_file.read_bytes()).hexdigest().upper()
            == manifest["patchSha256"].upper()
        )
        if managed:
            for item in manifest["files"]:
                file = (ROOT / item["path"].replace("/", "\\")).resolve()
                if not file.is_relative_to(ROOT):
                    raise ValueError("Invalid managed profile patch path.")
                if hashlib.sha256(file.read_bytes()).hexdigest().upper() != item["sha256"].upper():
                    managed = False
                    break
    return {
        "revision": git("rev-parse", "--short=10", "HEAD"),
        "subject": git("log", "-1", "--format=%s"),
        "dirty": bool(changes), "managedPatch": managed,
        "branch": git("rev-parse", "--abbrev-ref", "HEAD"),
        "originRevision": git("rev-parse", "--short=10", "origin/develop"),
    }


def storage_report():
    """Measure fixed build scopes; never delete files or traverse linked directories."""
    scopes = {
        "Compilation Debug": WORKSHOP / "out\\debug",
        "Application Debug": WORKSHOP / "bin\\debug",
        "Données indépendantes": WORKSHOP / "Data",
        "Profil de l’atelier": WORKSHOP / "Profile",
        "Messages XLPro4": HOME / "runtime-logs",
        "État technique du chat": HOME / "assistant-state",
        "Copie de travail du débogueur": HOME / "debug-study",
        "Ancienne compilation Release": ROOT / "build-release",
        "Ancienne application de test": ROOT / "Build\\Windows-msvc64\\release",
        "SDK et caches partagés": Path(os.environ["LOCALAPPDATA"]) / "XLPro4Build",
    }
    sizes = []
    objects = {"bytes": 0, "count": 0}
    for label, folder in scopes.items():
        size = 0
        for path, stat in walk_files(folder):
            size += stat.st_size
            if label == "Compilation Debug":
                relative = path.relative_to(folder)
                if "vcpkg_installed" not in relative.parts and path.suffix.lower() in (".obj", ".pch"):
                    objects["bytes"] += stat.st_size
                    objects["count"] += 1
        sizes.append({"label": label, "bytes": size})
    logs = {"bytes": 0, "count": 0}
    for folder in (WORKSHOP,):
        if folder.is_symlink() or folder.is_junction():
            raise RuntimeError(f"Linked directory refused: {folder}")
        if folder.exists():
            for name in OLD_LOGS:
                path = folder / name
                if path.is_file() and not path.is_symlink() and not path.is_junction():
                    logs["bytes"] += path.stat().st_size
                    logs["count"] += 1
    return {"scopes": sizes, "objects": objects, "logs": logs, "measuredAt": time.time()}


class Dashboard:
    def __init__(self, runtime=None):
        self.runtime = runtime
        self.lock = threading.RLock()
        self.pool = ThreadPoolExecutor(max_workers=2)
        self.job = None
        self.output = deque(maxlen=400)
        self.repos = None
        self.repo_error = None
        self.repo_busy = False
        self.repo_time = 0
        self.application = None
        self.storage = None
        self.storage_error = None
        self.storage_busy = False
        self.closed = False
        self.session = secrets.token_urlsafe(32)
        self.bootstrap = secrets.token_urlsafe(32)
        self.origin = ""
        self.assistant = Assistant(HOME, ROOT, self.assert_assistant_write_safe,
                                   runtime=SETTINGS.cli, workshop=WORKSHOP, assets=SETTINGS.assets)
        self.assistant.runtime_endpoint = getattr(runtime, "endpoint", None)
        self.refresh_repositories()

    def assert_assistant_write_safe(self):
        """Refuse source changes during workshop jobs or while local XLPro4 is running."""
        SETTINGS.require_workshop()
        if self.closed or self.storage_busy or (self.job and self.job["running"]):
            raise ValueError("Attends la fin de l’opération de l’atelier.")
        result = subprocess.run(
            [POWERSHELL, "-NoProfile", "-Command",
             ". $env:XLPRO_INTEGRATION_SAFETY; Assert-LocalAppClosed"],
            env={**os.environ, "XLPRO_INTEGRATION_SAFETY": str(WORKSHOP / "LocalSafety.ps1")},
            capture_output=True, encoding="utf-8", errors="replace", timeout=20,
            creationflags=NO_WINDOW,
        )
        if result.returncode:
            raise ValueError("Ferme uniquement le XLPro4 local avant d’appliquer ou restaurer une correction.")

    def refresh_repositories(self):
        if SETTINGS.workshop is None or self.closed:
            return
        with self.lock:
            if self.repo_busy or (self.job and self.job["running"]):
                return
            self.repo_busy = True
        self.pool.submit(self._repositories)

    def _repositories(self):
        try:
            repos = {"sources": repository_status(ROOT), "data": repository_status(WORKSHOP / "Data")}
            result = subprocess.run(
                [POWERSHELL, "-NoProfile", "-Command",
                 "$ErrorActionPreference='Stop'; "
                 "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); "
                 "@(Get-Process -Name XLPro4 -ErrorAction SilentlyContinue | "
                 "Select-Object Id,Path,Responding,MainWindowTitle) | ConvertTo-Json -Compress"],
                capture_output=True, encoding="utf-8", errors="replace", timeout=20,
                creationflags=NO_WINDOW,
            )
            if result.returncode:
                raise RuntimeError(result.stderr.strip() or "XLPro4 process status unavailable.")
            processes = json.loads(result.stdout) if result.stdout.strip() else []
            if isinstance(processes, dict):
                processes = [processes]
            local = [p for p in processes if p.get("Path") and
                     p["Path"].casefold().startswith(str(ROOT).casefold() + "\\")]
            application = {
                "running": bool(local), "responding": all(p["Responding"] for p in local),
                "consultation": any("Consultation" in p.get("MainWindowTitle", "") for p in local),
            }
            with self.lock:
                self.repos, self.repo_error = repos, None
                self.application = application
        except Exception as error:
            with self.lock:
                self.repo_error = str(error)
        finally:
            with self.lock:
                self.repo_busy = False
                self.repo_time = time.time()

    def scan(self):
        SETTINGS.require_workshop()
        with self.lock:
            if self.closed or self.storage_busy or (self.job and self.job["running"]):
                raise ValueError("Une opération est déjà en cours. Attends sa fin avant l'analyse.")
            self.storage_busy = True
            self.storage_error = None
        self.pool.submit(self._scan)

    def _scan(self):
        try:
            report = storage_report()
            with self.lock:
                self.storage = report
        except Exception as error:
            with self.lock:
                self.storage_error = str(error)
        finally:
            with self.lock:
                self.storage_busy = False

    def start(self, action, confirmed=False, preview=None):
        SETTINGS.require_workshop()
        with self.lock:
            if action not in ACTIONS:
                raise ValueError("Action non autorisée.")
            if self.closed or self.storage_busy or (self.job and self.job["running"]):
                raise ValueError("Une opération est déjà en cours.")
            if action in ("objects", "logs"):
                if not confirmed or not self.storage or preview != self.storage["measuredAt"]:
                    raise ValueError("Analyse le stockage puis confirme le nettoyage affiché.")
            self.output.clear()
            self.job = {"action": action, "running": True, "startedAt": time.time(),
                        "endedAt": None, "exitCode": None, "message": ""}
        self.pool.submit(self._run, action)

    def _run(self, action):
        process = None
        try:
            logs = HOME / "dashboard-logs"
            logs.mkdir(exist_ok=True)
            if logs.is_symlink() or logs.is_junction():
                raise RuntimeError("Linked log directory refused.")
            current, previous = logs / "current.log", logs / "previous.log"
            if current.is_symlink() or previous.is_symlink():
                raise RuntimeError("Linked log file refused.")
            if current.exists():
                current.replace(previous)
            if action == "debug":
                workspace = plain_path(WORKSHOP / "XLPro4-local.code-workspace")
                if not workspace.is_file():
                    raise ValueError("L'espace VS Code de cet atelier est absent. Configure d'abord l'atelier.")
                launcher = launch_vscode([str(workspace)], cwd=ROOT)
                code = launcher.poll()
                if code is not None and code != 0:
                    raise RuntimeError(f"VS Code a refusé la demande d'ouverture (code {code}).")
                message = ("Ouverture de l'atelier demandée à VS Code. "
                           "Vérifie sa fenêtre ; XLPro4 n'est pas lancé par cette action.")
                current.write_text(message + "\n", encoding="utf-8")
                with self.lock:
                    self.output.append(message)
                    self.job.update(running=False, endedAt=time.time(), exitCode=code,
                                    outcome="requested", message=message)
                return
            args = [POWERSHELL, "-NoProfile", "-File",
                    str(WORKSHOP / "Develop.ps1"), "-Action", ACTIONS[action], "-Configuration", "Debug"]
            if action == "run":
                if not self.runtime or not self.runtime.snapshot()["listening"] or self.runtime.error:
                    raise RuntimeError("La réception des messages XLPro4 est indisponible. Relance le dashboard.")
                self.runtime.begin_session()
                args += ["-RuntimeLogEndpoint", self.runtime.endpoint]
            if action in ("objects", "logs"):
                args.append("-ConfirmCleanup")
            with current.open("w", encoding="utf-8") as log:
                process = subprocess.Popen(
                    args, cwd=ROOT, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                    encoding="utf-8", errors="replace", creationflags=NO_WINDOW,
                )
                written = 0
                for line in process.stdout:
                    text = line.rstrip()[-4000:]
                    with self.lock:
                        self.output.append(text)
                    if written >= MAX_LOG_BYTES:
                        log.seek(0)
                        log.truncate()
                        log.write("[Earlier output trimmed: 8 MiB local log limit]\n")
                        written = 0
                    log.write(text + "\n")
                    log.flush()
                    written += len(text.encode("utf-8")) + 1
                code = process.wait()
            with self.lock:
                self.job.update(running=False, endedAt=time.time(), exitCode=code,
                                message="Opération terminée." if code == 0 else
                                "Opération arrêtée. Consulte le journal ci-dessous ; aucune modification locale n'a été écartée.")
                if action in ("objects", "logs"):
                    self.storage = None
        except Exception as error:
            if process and process.poll() is None:
                process.wait()
            with self.lock:
                self.output.append(str(error))
                self.job.update(running=False, endedAt=time.time(), exitCode=-1, message=str(error))
        finally:
            self.refresh_repositories()

    def snapshot(self):
        if time.time() - self.repo_time > 20:
            self.refresh_repositories()
        disk = shutil.disk_usage(HOME)
        with self.lock:
            return {
                "repositories": self.repos, "repositoryError": self.repo_error,
                "repositoryBusy": self.repo_busy, "job": self.job,
                "output": list(self.output), "freeBytes": disk.free, "totalBytes": disk.total,
                "minimumBytes": 60 * 1024 ** 3, "storage": self.storage,
                "storageBusy": self.storage_busy, "storageError": self.storage_error,
                "executableExists": bool(SETTINGS.workshop and (WORKSHOP / "bin\\debug\\Common\\XLPro4.exe").is_file()),
                "application": self.application,
                "environment": self.environment_status(),
                "runtime": self.runtime.snapshot() if self.runtime else None,
                "assistant": self.assistant.snapshot(),
                "location": str(HOME), "checkedAt": time.time(),
            }

    def environment_status(self):
        if SETTINGS.workshop is None:
            return {"profileVerified": False, "debuggerVerified": False, "workshopConfigured": False}
        path = WORKSHOP / "environment-status.json"
        if not path.exists():
            return {"profileVerified": False, "debuggerVerified": False}
        try:
            result = json.loads(path.read_text(encoding="utf-8-sig"))
            for relative, expected in result["binaries"].items():
                binary = (WORKSHOP / relative).resolve()
                if not binary.is_relative_to(WORKSHOP):
                    raise ValueError("Invalid verification binary path.")
                stat = binary.stat()
                if stat.st_size != expected["size"] or stat.st_mtime_ns != expected["mtimeNs"]:
                    return {"profileVerified": False, "debuggerVerified": False,
                            "error": "La compilation a changé depuis la dernière vérification."}
            return result
        except (OSError, ValueError, KeyError, TypeError) as error:
            return {"profileVerified": False, "debuggerVerified": False,
                    "error": f"Vérification de l'environnement indisponible : {error}"}


class Handler(BaseHTTPRequestHandler):
    server_version = "XLProLocal"

    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def log_message(self, *_):
        pass  # Do not log session credentials or study paths to an HTTP access log.

    def reply(self, status, content, mime="application/json; charset=utf-8", cookie=False):
        if isinstance(content, (dict, list)):
            content = json.dumps(content, ensure_ascii=False).encode("utf-8")
        elif isinstance(content, str):
            content = content.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy",
                         "default-src 'none'; script-src 'self'; style-src 'self'; "
                         "img-src 'self'; connect-src 'self'; base-uri 'none'; "
                         "frame-ancestors 'none'; form-action 'none'")
        if cookie:
            self.send_header("Set-Cookie",
                             f"xlpro_session={self.server.app.session}; HttpOnly; SameSite=Strict; Path=/")
        self.end_headers()
        self.wfile.write(content)

    def valid_host(self):
        return self.headers.get("Host") == urllib.parse.urlsplit(self.server.app.origin).netloc

    def authenticated(self):
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get("Cookie", ""))
            value = cookie.get("xlpro_session")
            return bool(value and secrets.compare_digest(value.value, self.server.app.session))
        except (ValueError, KeyError):
            return False

    def do_GET(self):
        if not self.valid_host():
            self.reply(403, {"error": "Hôte non autorisé."})
            return
        assets = {}
        if self.path in assets:
            name, mime = assets[self.path]
            self.reply(200, (HOME / name).read_bytes(), mime)
        elif self.path == "/api/state" and self.authenticated():
            self.reply(200, self.server.app.snapshot())
        else:
            self.reply(403, {"error": "Session locale requise. Relance Ouvrir-Dashboard.cmd."})

    def do_POST(self):
        app = self.server.app
        if app.closed:
            self.reply(409, {"error": "Le moteur est en cours de fermeture."})
            return
        if not self.valid_host() or self.headers.get("Origin") != app.origin:
            self.reply(403, {"error": "Origine non autorisée."})
            return
        if self.path != "/api/session" and (
                not self.authenticated() or self.headers.get("X-XLPro-Action") != "local"):
            self.reply(403, {"error": "Session locale requise."})
            return
        if self.path == "/api/chat/study":
            try:
                if self.headers.get("Content-Type") != "application/octet-stream":
                    raise ValueError("Un fichier d'étude binaire est requis.")
                length = int(self.headers.get("Content-Length", "0"))
                if not 1 <= length <= MAX_STUDY or self.headers.get("Transfer-Encoding"):
                    raise ValueError("Étude limitée à 64 Mio, avec une taille explicite.")
                name = urllib.parse.unquote(self.headers.get("X-XLPro-Study-Name", ""),
                                            errors="strict")
                with app.assistant.lock:
                    if app.assistant.busy or app.assistant.closed:
                        raise ValueError("Attends la réponse en cours avant de joindre une étude.")
                    self.connection.settimeout(30)
                    data = self.rfile.read(length)
                    if len(data) != length:
                        raise ValueError("Transfert d'étude incomplet. Sélectionne à nouveau le fichier.")
                    app.assistant.attach_study(name, data)
                self.reply(202, {"ok": True})
            except (ValueError, OSError) as error:
                self.reply(409, {"error": str(error)})
            return
        if self.headers.get("Content-Type") != "application/json":
            self.reply(415, {"error": "JSON requis."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            maximum = 3 * 1024 * 1024 if self.path == "/api/chat/send" else 4096
            if length < 2 or length > maximum:
                raise ValueError("Requête trop volumineuse ou vide.")
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                raise ValueError("Objet JSON requis.")
        except (ValueError, json.JSONDecodeError) as error:
            self.reply(400, {"error": str(error)})
            return
        if self.path == "/api/session":
            token = payload.get("token")
            if not isinstance(token, str) or not secrets.compare_digest(token, app.bootstrap):
                self.reply(403, {"error": "Clé locale invalide."})
                return
            self.reply(200, {"ok": True}, cookie=True)
            return
        if not self.authenticated() or self.headers.get("X-XLPro-Action") != "local":
            self.reply(403, {"error": "Session locale requise."})
            return
        try:
            if self.path == "/api/action":
                action = payload.get("action")
                if not isinstance(action, str):
                    raise ValueError("Action requise.")
                app.start(action, payload.get("confirmed") is True, payload.get("preview"))
            elif self.path == "/api/chat/send":
                if payload.get("allowSources") is True or payload.get("allowData") is True or payload.get("agentMode") is True:
                    SETTINGS.require_workshop()
                context = None
                if payload.get("includeDiagnostic") is True:
                    state = app.snapshot()
                    context = dict(
                        repositories=state["repositories"], application=state["application"],
                        recentAlerts=state["runtime"]["alerts"][-10:] if state["runtime"] else [],
                        lastOperation=state["job"],
                    )
                with app.assistant.lock:
                    if payload.get("allowStudy") is True and (
                            app.assistant.study is None
                            or payload.get("studySha256") != app.assistant.study.sha256):
                        raise ValueError("L'étude jointe a changé. Vérifie son nom et autorise à nouveau sa lecture.")
                    app.assistant.send(payload.get("text"), payload.get("consent"),
                                       payload.get("allowSources") is True, context, payload.get("image"),
                                       payload.get("allowStudy") is True, payload.get("allowData") is True,
                                       payload.get("agentMode") is True)
            elif self.path == "/api/chat/decide":
                app.assistant.control.respond(payload.get("id"), payload.get("approved"), payload.get("answer"))
            elif self.path == "/api/chat/interrupt":
                app.assistant.interrupt()
            elif self.path == "/api/chat/study/clear":
                with app.assistant.lock:
                    if app.assistant.study is not None and (
                            payload.get("studySha256") != app.assistant.study.sha256):
                        raise ValueError("L'étude jointe a changé. Vérifie son nom avant de la retirer.")
                    app.assistant.remove_study()
            elif self.path == "/api/chat/clear":
                app.assistant.clear(payload.get("confirmed"))
            elif self.path in ("/api/chat/apply", "/api/chat/restore"):
                with app.lock:
                    app.assistant.apply(payload.get("id"), payload.get("confirmed"),
                                        restore=self.path.endswith("/restore"))
                app.refresh_repositories()
            elif self.path == "/api/scan":
                app.scan()
            elif self.path == "/api/shutdown":
                with app.lock:
                    if app.storage_busy or (app.job and app.job["running"]) or app.assistant.busy:
                        raise ValueError("Attends la fin de l'opération avant de fermer le dashboard.")
                    app.closed = True
                self.reply(200, {"ok": True})
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                return
            else:
                self.reply(404, {"error": "Action inconnue."})
                return
        except (ValueError, OSError) as error:
            self.reply(409, {"error": str(error)})
            return
        self.reply(202, {"ok": True})


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--embedded", action="store_true")
    mode.add_argument("--verify-sdk", action="store_true")
    mode.add_argument("--auth-status", action="store_true")
    args = parser.parse_args()
    if args.verify_sdk or args.auth_status:
        import asyncio
        from importlib.metadata import version
        from copilot import CopilotClient, RuntimeConnection
        state = plain_path(HOME / "assistant-state") if args.auth_status else HOME
        if args.auth_status:
            state.mkdir(exist_ok=True)
        client = CopilotClient(connection=RuntimeConnection.for_stdio(path=str(SETTINGS.cli)),
                               mode="empty", base_directory=str(state), working_directory=str(state),
                               use_logged_in_user=args.auth_status, log_level="error")
        if client is None or not SETTINGS.cli.is_file():
            raise ValueError("The bundled SDK or runtime is unavailable.")
        async def verify_transport():
            try:
                await asyncio.wait_for(client.start(), 25)
                query = client.get_auth_status if args.auth_status else client.get_status
                return await asyncio.wait_for(query(), 10)
            finally:
                await asyncio.wait_for(client.stop(), 10)
        status = asyncio.run(verify_transport())
        if args.auth_status:
            if not isinstance(status.isAuthenticated, bool):
                raise ValueError("Invalid runtime authentication status.")
            print(json.dumps({"authenticated": status.isAuthenticated}), flush=True)
            return
        runtime_version = subprocess.run([str(SETTINGS.cli), "--version"], capture_output=True,
                                         text=True, timeout=30, check=True, creationflags=NO_WINDOW)
        print(json.dumps({"sdk": version("github-copilot-sdk"), "cli": runtime_version.stdout.strip(),
                          "transportVersion": status.version, "protocol": status.protocol_version,
                          "cloudRequest": False}), flush=True)
        return
    HOME.mkdir(parents=True, exist_ok=True)
    with (HOME / "dashboard.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            print(json.dumps({"event": "fatal", "code": "ENGINE_ALREADY_RUNNING"}), flush=True)
            raise SystemExit(1)
        runtime = RuntimeLog(HOME)
        app = None
        server = None
        try:
            runtime.start()
            app = Dashboard(runtime)
            server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
            server.app = app
            app.origin = f"http://127.0.0.1:{server.server_port}"
            url = app.origin + "/#" + app.bootstrap
            def stop_requested():
                for line in sys.stdin:
                    if line != "stop\n":
                        continue
                    with app.lock:
                        if app.storage_busy or (app.job and app.job["running"]) or app.assistant.busy:
                            print(json.dumps({"event": "busy"}), flush=True)
                            continue
                        app.closed = True
                    server.shutdown()
                    return
                # Parent failure must not terminate an accepted build or XLPro4.
                app.assistant.interrupt()
                while app.storage_busy or (app.job and app.job["running"]) or app.assistant.busy:
                    time.sleep(.25)
                app.closed = True
                server.shutdown()

            print(json.dumps({"event": "ready", "descriptor": {"url": url}}), flush=True)
            threading.Thread(target=stop_requested, daemon=True).start()
            server.serve_forever(poll_interval=0.25)
        finally:
            if server:
                server.server_close()
            if app:
                app.pool.shutdown(wait=True)
                app.assistant.close()
            runtime.close()


if __name__ == "__main__":
    main()
