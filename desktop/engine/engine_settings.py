"""Separate installed assets, private application state and an explicitly selected workshop."""

import json
import os
from pathlib import Path
import subprocess
import sys


def plain_path(value):
    path = Path(value)
    if not path.is_absolute():
        raise ValueError("An absolute engine path is required.")
    for candidate in (path, *path.parents):
        if candidate.is_symlink() or candidate.is_junction():
            raise ValueError("Linked engine paths are refused.")
    return path


def launch_vscode(arguments, *, cwd):
    """Request a GUI opening without owning its lifetime or claiming readiness."""
    code = plain_path(Path(os.environ["LOCALAPPDATA"]) / "Programs\\Microsoft VS Code\\Code.exe")
    if not code.is_file():
        raise ValueError("VS Code est absent de son emplacement local prévu.")
    environment = os.environ.copy()
    environment.pop("ELECTRON_RUN_AS_NODE", None)
    return subprocess.Popen(
        [str(code), *arguments], cwd=cwd, env=environment,
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        creationflags=subprocess.CREATE_NO_WINDOW,
    )


class EngineSettings:
    def __init__(self):
        self.home = plain_path(os.environ["XLPRO_INTEGRATION_ENGINE_HOME"])
        self.assets = plain_path(os.environ["XLPRO_INTEGRATION_ENGINE_ASSETS"])
        self.cli = self.assets / "copilot" / "copilot.exe"
        self.workshop = None
        self.root = self.home
        configuration = self.home / "workshop.json"
        plain_path(configuration)
        if configuration.exists():
            if not configuration.is_file() or configuration.stat().st_size > 8192:
                raise ValueError("Invalid workshop configuration.")
            saved = json.loads(configuration.read_text(encoding="utf-8"))
            if not isinstance(saved, dict) or set(saved) != {"workshop"}:
                raise ValueError("Invalid workshop configuration.")
            workshop = plain_path(saved["workshop"])
            root = workshop.parent.parent
            if (workshop.name != "LocalDev" or workshop.parent.name != "Build"
                    or not plain_path(root / "Sources").is_dir()
                    or not plain_path(workshop / "Data").is_dir()
                    or any(not plain_path(workshop / name).is_file()
                           for name in ("Develop.ps1", "LocalSafety.ps1", "BuildDriver.cmd"))):
                raise ValueError("Select an existing Build\\LocalDev workshop with Sources, Data and its build guards.")
            self.workshop, self.root = workshop, root
        self.bundle = Path(getattr(sys, "_MEIPASS", Path(__file__).parent))

    def require_workshop(self):
        if self.workshop is None:
            raise ValueError("Configure l'atelier depuis l'application avant d'utiliser Sources, Data ou la compilation.")
