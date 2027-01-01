"""Session state: remembers the last project so REPL and follow-up commands stay scoped."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Dict, Optional

SESSION_DIR = Path(os.environ.get("YUE_LAUNCHER_HOME") or (Path.home() / ".yue-launcher-cli"))
SESSION_FILE = SESSION_DIR / "session.json"


def _read() -> Dict[str, Any]:
    if not SESSION_FILE.exists():
        return {}
    try:
        return json.loads(SESSION_FILE.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {}


def _write(data: Dict[str, Any]) -> None:
    SESSION_DIR.mkdir(parents=True, exist_ok=True)
    SESSION_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def remember_project(path: Path) -> None:
    data = _read()
    data["project"] = str(Path(path).resolve())
    _write(data)


def remembered_project() -> Optional[Path]:
    value = _read().get("project")
    if not value:
        return None
    candidate = Path(value)
    return candidate if candidate.exists() else None


def remember_selection(group: Optional[str], directory: Optional[str]) -> None:
    data = _read()
    if group is not None:
        data["group"] = group
    if directory is not None:
        data["directory"] = directory
    _write(data)


def selection() -> Dict[str, Optional[str]]:
    data = _read()
    return {"group": data.get("group"), "directory": data.get("directory")}


def clear() -> None:
    if SESSION_FILE.exists():
        SESSION_FILE.unlink()
