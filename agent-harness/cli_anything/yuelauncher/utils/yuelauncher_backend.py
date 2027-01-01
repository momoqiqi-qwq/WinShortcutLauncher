"""Real-backend bridge for Yue Launcher.

CLI-Anything rule #1: never re-implement the app in Python. Reading and writing
the config is genuinely offline work (the GUI itself only serializes JSON), but
"launch this shortcut" is the application's actual job, so it must go through the
real Windows shell:

- file / folder -> ShellExecuteW via os.startfile, exactly what the launcher's
  Rust side does when it calls into the shell;
- url -> the user's default browser or the configured router target;
- command -> cmd.exe /c, detached;
- text -> printed, never launched.

If the real target is missing the call fails loudly with the path that is gone,
so an agent can self-correct instead of silently succeeding.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, Optional

APP_NAMES = ("Yue Launcher.exe", "shortcut-launcher.exe", "Yue launcher.exe")


class BackendError(RuntimeError):
    """The real backend refused or is missing."""


def find_app() -> Optional[Path]:
    """Locate the Yue Launcher executable, mirroring the documented install spots."""
    env = os.environ.get("YUE_LAUNCHER_EXE")
    if env and Path(env).exists():
        return Path(env)
    for name in APP_NAMES:
        found = shutil.which(name)
        if found:
            return Path(found)
    candidates = [
        Path(os.environ.get("USERPROFILE", "C:/Users/Default")) / "DeskBox" / "DeskBox" / "Yue Launcher.exe",
        Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Yue launcher" / "Yue Launcher.exe",
        Path("C:/Program Files/Yue launcher/Yue Launcher.exe"),
    ]
    for candidate in candidates:
        if candidate.exists():
            return candidate
    return None


def describe_backend() -> Dict[str, Any]:
    app = find_app()
    return {
        "platform": sys.platform,
        "app_executable": str(app) if app else None,
        "app_found": app is not None,
        "shell": "os.startfile (ShellExecuteW)" if sys.platform == "win32" else "xdg-open/open",
        "notes": (
            "Launching uses the real Windows shell; the CLI never simulates opening a target. "
            "Set YUE_LAUNCHER_EXE to point at a non-standard install."
        ),
    }


def _open_path_windows(path: str) -> None:
    os.startfile(path)  # type: ignore[attr-defined]


def launch_target(item_type: str, path: str, dry_run: bool = False) -> Dict[str, Any]:
    """Open one shortcut target through the real shell."""
    if not path or not path.strip():
        raise BackendError("Item has an empty path; nothing to launch")
    target = path.strip()

    if item_type == "text":
        raise BackendError("Text cards hold no launchable target; read them with: item show <id>")

    if item_type in ("file", "folder"):
        expanded = os.path.expandvars(os.path.expanduser(target))
        if not os.path.exists(expanded):
            raise BackendError(
                "Target does not exist: " + expanded + chr(10)
                + "Fix it with: item update <id> --path <new path>, or remove it."
            )
        if dry_run:
            return {"action": "open-path", "path": expanded, "dry_run": True}
        if sys.platform == "win32":
            _open_path_windows(expanded)
        elif sys.platform == "darwin":
            subprocess.Popen(["open", expanded])
        else:
            subprocess.Popen(["xdg-open", expanded])
        return {"action": "open-path", "path": expanded}

    if item_type == "url":
        if dry_run:
            return {"action": "open-url", "url": target, "dry_run": True}
        if sys.platform == "win32":
            _open_path_windows(target)
        elif sys.platform == "darwin":
            subprocess.Popen(["open", target])
        else:
            subprocess.Popen(["xdg-open", target])
        return {"action": "open-url", "url": target}

    if item_type == "command":
        body = target
        for prefix in ("shell:", "cmd:", "pwsh:", "command:"):
            if body.lower().startswith(prefix):
                body = body[len(prefix):]
                break
        body = body.strip()
        if not body:
            raise BackendError("Command item has an empty command body")
        if dry_run:
            return {"action": "run-command", "command": body, "dry_run": True}
        if sys.platform == "win32":
            subprocess.Popen(["cmd.exe", "/c", body], creationflags=0x00000008)
        else:
            subprocess.Popen(["/bin/sh", "-c", body])
        return {"action": "run-command", "command": body}

    raise BackendError("Unknown item type '" + item_type + "'")


def launch_app(extra_args: Optional[list] = None) -> Dict[str, Any]:
    """Start the GUI itself (used by the 'app start' command)."""
    app = find_app()
    if app is None:
        raise BackendError(
            "Yue Launcher executable not found. Looked for " + ", ".join(APP_NAMES)
            + " on PATH and in DeskBox / Programs / Program Files." + chr(10)
            + "Set YUE_LAUNCHER_EXE to the full path if it lives elsewhere."
        )
    args = [str(app)] + list(extra_args or [])
    subprocess.Popen(args)
    return {"started": str(app), "args": extra_args or []}
