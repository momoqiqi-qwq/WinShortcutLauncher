"""Project model for Yue Launcher.

The whole application state is one JSON document. The frontend serializes it and
hands it to the Tauri command `save_config` (src-tauri/src/commands.rs:819), then
reads it back through `load_config` (src-tauri/src/commands.rs:824). Every key
except `groups` and `theme` is normalized on import by `importConfig`
(src/stores/appStore/slices/configSlice.ts:38), so a file carrying only those two
keys still loads in the GUI.

This module owns the on-disk contract: load, validate, mutate, save atomically
under a file lock.
"""

from __future__ import annotations

import json
import os
import random
import string
import time
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Tuple

DEFAULT_CONFIG_NAME = "yue-launcher-config.json"
ENV_CONFIG_PATH = "YUE_LAUNCHER_CONFIG"

CONFIG_KEYS = (
    "groups", "theme", "display", "behavior", "browserRouter", "multiAccount",
    "windowState", "autoSave", "githubBackup", "transferItems",
    "imageBrowserItems", "globalSearch", "transferStation", "imageBrowser",
    "notes", "rainbow", "experience", "shortcuts", "commandUsage",
)

ITEM_TYPES = ("file", "folder", "url", "command", "text")
DIRECTORY_KINDS = ("normal", "all", "notes", "startMenu", "mapped", "link", "html")
SORT_MODES = ("custom", "name", "type", "recent", "frequent")


class ProjectError(RuntimeError):
    """Anything the caller can fix: missing file, bad id, bad value."""


class NotFound(ProjectError):
    """A group / directory / item reference did not resolve."""


def make_id(prefix: str = "id") -> str:
    """Mirror makeId from src/lib/id.ts:1-3: <prefix>_<base36 ms>_<8 chars>."""
    stamp = format(int(time.time() * 1000), "x")
    tail = "".join(random.choice(string.ascii_lowercase + string.digits) for _ in range(8))
    return prefix + "_" + stamp + "_" + tail


def default_config() -> Dict[str, Any]:
    """Skeleton shaped like cloneConfig() (src/stores/appStore/defaults.ts:286)."""
    return {
        "groups": [
            {
                "id": "group_system_tools",
                "name": "系统工具",
                "order": 0,
                "directories": [
                    {"id": make_id("dir"), "name": "常用", "order": 0, "kind": "normal", "items": []}
                ],
            },
            {
                "id": "group_default",
                "name": "我的快捷方式",
                "order": 1,
                "directories": [
                    {"id": "dir_default", "name": "常用", "order": 0, "kind": "normal", "items": []}
                ],
            },
        ],
        "theme": "dark-soft",
        "display": {
            "modernWinUI3Mode": True, "viewMode": "grid", "sortMode": "custom",
            "iconSize": 48, "itemWidth": 108, "itemHeight": 116, "gridGap": 14,
            "sidebarWidth": 176, "uiScale": 1, "fontScale": 1, "labelLines": 2,
        },
        "behavior": {
            "edgeAutoHide": True, "launchMode": "double", "urlOpenMode": "default",
            "autoStart": False, "closeAction": "tray", "alwaysOnTop": False,
            "rememberMainWindowBounds": True,
        },
        "browserRouter": {"mode": "system", "customBrowsers": [], "profileOverrides": {}},
        "multiAccount": {"urlsText": "", "templates": []},
        "windowState": {"opacity": 0.96, "edgeAutoHide": True},
        "autoSave": {
            "enabled": False, "saveOnExit": True, "directory": "",
            "intervalMinutes": 10, "fileName": "win-launcher-config-autosave.json",
        },
        "githubBackup": {
            "enabled": False, "repository": "", "branch": "main",
            "autoBackup": False, "intervalMinutes": 60, "deviceName": "",
        },
        "transferItems": [],
        "imageBrowserItems": [],
        "globalSearch": {},
        "transferStation": {},
        "imageBrowser": {},
        "notes": {},
        "rainbow": {},
        "experience": {},
        "shortcuts": {},
        "commandUsage": {},
    }


# --------------------------------------------------------------------------- #
# file locking
# --------------------------------------------------------------------------- #

def _lock(fh) -> None:
    try:
        import msvcrt

        fh.seek(0)
        msvcrt.locking(fh.fileno(), msvcrt.LK_LOCK, 1)
        return
    except ImportError:
        pass
    try:
        import fcntl

        fcntl.flock(fh.fileno(), fcntl.LOCK_EX)
    except ImportError:
        pass


def _unlock(fh) -> None:
    try:
        import msvcrt

        fh.seek(0)
        msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
        return
    except ImportError:
        pass
    try:
        import fcntl

        fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
    except ImportError:
        pass


def locked_save_json(path: Path, data: Any) -> None:
    """Write data to path atomically, holding an exclusive lock while writing."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, ensure_ascii=False, indent=2) + chr(10)

    if not path.exists():
        tmp = path.with_name(path.name + ".tmp")
        tmp.write_text(payload, encoding="utf-8", newline="")
        os.replace(tmp, path)
        return

    with open(path, "r+", encoding="utf-8", newline="") as fh:
        _lock(fh)
        try:
            fh.seek(0)
            fh.truncate()
            fh.write(payload)
            fh.flush()
            os.fsync(fh.fileno())
        finally:
            _unlock(fh)


def read_json(path: Path) -> Any:
    path = Path(path)
    if not path.exists():
        raise ProjectError("Config file not found: " + str(path))
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise ProjectError(
            "Config file is not valid JSON: " + str(path)
            + " (line " + str(exc.lineno) + " column " + str(exc.colno) + ": " + exc.msg + ")"
        ) from exc


# --------------------------------------------------------------------------- #
# normalization (mirror the GUI so the CLI never writes what it cannot read back)
# --------------------------------------------------------------------------- #

def normalize_item(raw: Dict[str, Any], order: int) -> Dict[str, Any]:
    item = dict(raw)
    item["id"] = str(item.get("id") or make_id("item"))
    item["name"] = str(item.get("name") or "未命名")
    item["path"] = str(item.get("path") or "")
    item["type"] = item.get("type") if item.get("type") in ITEM_TYPES else "file"
    item["order"] = order
    return item


def normalize_directory(raw: Dict[str, Any], order: int) -> Dict[str, Any]:
    directory = dict(raw)
    directory["id"] = str(directory.get("id") or make_id("dir"))
    directory["name"] = str(directory.get("name") or "未命名目录")
    directory["order"] = order
    kind = directory.get("kind")
    directory["kind"] = kind if kind in DIRECTORY_KINDS else "normal"
    items = directory.get("items")
    items = items if isinstance(items, list) else []
    directory["items"] = [
        normalize_item(entry, index) for index, entry in enumerate(items) if isinstance(entry, dict)
    ]
    return directory


def normalize_group(raw: Dict[str, Any], order: int) -> Dict[str, Any]:
    group = dict(raw)
    group["id"] = str(group.get("id") or make_id("group"))
    group["name"] = str(group.get("name") or "未命名分组")
    group["order"] = order
    directories = group.get("directories")
    directories = directories if isinstance(directories, list) else []
    group["directories"] = [
        normalize_directory(entry, index)
        for index, entry in enumerate(directories)
        if isinstance(entry, dict)
    ]
    return group


def normalize_config(raw: Dict[str, Any]) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        raise ProjectError("Config root must be a JSON object")
    # Keep every top-level key, not just CONFIG_KEYS: a config written by a
    # newer GUI build must survive a CLI round-trip instead of being silently
    # trimmed down to what this CLI version knows about.
    config = {key: raw[key] for key in CONFIG_KEYS if key in raw}
    for key, value in raw.items():
        if key not in config:
            config[key] = value
    groups = raw.get("groups")
    groups = groups if isinstance(groups, list) else []
    config["groups"] = [
        normalize_group(entry, index) for index, entry in enumerate(groups) if isinstance(entry, dict)
    ]
    theme = raw.get("theme")
    config["theme"] = theme.strip() if isinstance(theme, str) and theme.strip() else "dark-soft"
    defaults = default_config()
    for key in ("display", "behavior", "browserRouter", "multiAccount", "windowState",
                "autoSave", "githubBackup", "globalSearch", "transferStation",
                "imageBrowser", "notes", "rainbow", "experience", "shortcuts", "commandUsage"):
        if key not in config:
            config[key] = defaults[key]
    for key in ("transferItems", "imageBrowserItems"):
        value = config.get(key)
        config[key] = value if isinstance(value, list) else []
    return config


# --------------------------------------------------------------------------- #
# project
# --------------------------------------------------------------------------- #

class YueProject:
    """A loaded config document plus the path it came from."""

    def __init__(self, data: Dict[str, Any], path: Optional[Path] = None):
        self.data = normalize_config(data)
        self.path = Path(path).expanduser().resolve() if path else None

    @classmethod
    def new(cls, path: Optional[Path] = None) -> "YueProject":
        project = cls(default_config(), path)
        if path is not None:
            project.save()
        return project

    @classmethod
    def load(cls, path: Path, create: bool = False) -> "YueProject":
        path = Path(path).expanduser()
        if not path.exists():
            if not create:
                raise ProjectError(
                    "Config file not found: " + str(path) + chr(10)
                    + "Create one with:  yue-launcher project init --project <path>"
                )
            project = cls.new(path)
            project.save()
            return project
        return cls(read_json(path), path)

    @classmethod
    def resolve_path(cls, explicit: Optional[str] = None) -> Path:
        """Order: --project, $YUE_LAUNCHER_CONFIG, ./yue-launcher-config.json."""
        if explicit:
            return Path(explicit).expanduser()
        env = os.environ.get(ENV_CONFIG_PATH)
        if env:
            return Path(env).expanduser()
        return Path.cwd() / DEFAULT_CONFIG_NAME

    def save(self, path: Optional[Path] = None) -> Path:
        target = Path(path).expanduser().resolve() if path else self.path
        if target is None:
            raise ProjectError("No path: pass --project or call save(path)")
        locked_save_json(target, self.data)
        self.path = target
        return target

    def to_dict(self) -> Dict[str, Any]:
        return self.data

    @property
    def groups(self) -> List[Dict[str, Any]]:
        return self.data["groups"]

    def iter_directories(self) -> Iterator[Tuple[Dict[str, Any], Dict[str, Any]]]:
        for group in self.groups:
            for directory in group["directories"]:
                yield group, directory

    def iter_items(self) -> Iterator[Tuple[Dict[str, Any], Dict[str, Any], Dict[str, Any]]]:
        for group, directory in self.iter_directories():
            for item in directory["items"]:
                yield group, directory, item

    def resolve_group(self, ref: Optional[str]) -> Dict[str, Any]:
        if ref is None or str(ref).strip() == "":
            if not self.groups:
                raise NotFound("This config has no groups yet. Add one with: group add <name>")
            return self.groups[0]
        text = str(ref).strip()
        for group in self.groups:
            if group["id"] == text:
                return group
        lowered = text.lower()
        matches = [g for g in self.groups if g["name"].lower() == lowered]
        if len(matches) == 1:
            return matches[0]
        if len(matches) > 1:
            ids = ", ".join(g["id"] for g in matches)
            raise NotFound("Group name '" + text + "' is ambiguous (" + ids + "); use the id")
        partial = [g for g in self.groups if lowered in g["name"].lower()]
        if len(partial) == 1:
            return partial[0]
        if partial:
            ids = ", ".join(g["name"] + " (" + g["id"] + ")" for g in partial)
            raise NotFound("Group '" + text + "' matches several: " + ids)
        raise NotFound(
            "No group with id or name '" + text + "'. Known groups: "
            + ", ".join(g["name"] for g in self.groups)
        )

    def resolve_directory(
        self, group_ref: Optional[str], dir_ref: Optional[str]
    ) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        if dir_ref is not None and str(dir_ref).strip():
            text = str(dir_ref).strip()
            for group, directory in self.iter_directories():
                if directory["id"] == text:
                    return group, directory
            lowered = text.lower()
            # Without an explicit group, search the whole config and accept a
            # name only when it is unambiguous. Guessing the first group here
            # silently picked the wrong directory.
            if group_ref is None or str(group_ref).strip() == "":
                exact = [(g, d) for g, d in self.iter_directories()
                         if d["name"].lower() == lowered]
                if len(exact) == 1:
                    return exact[0]
                if len(exact) > 1:
                    where = ", ".join(g["name"] + " / " + d["name"] for g, d in exact)
                    raise NotFound(
                        "Directory name '" + text + "' appears in several groups (" + where
                        + "); pass --group to disambiguate"
                    )
                partial_all = [(g, d) for g, d in self.iter_directories()
                               if lowered in d["name"].lower()]
                if len(partial_all) == 1:
                    return partial_all[0]
                known = ", ".join(d["name"] for _, d in self.iter_directories()) or "(none)"
                raise NotFound(
                    "No directory '" + text + "'. Known directories: " + known
                )
            group = self.resolve_group(group_ref)
            for directory in group["directories"]:
                if directory["name"].lower() == lowered:
                    return group, directory
            partial = [d for d in group["directories"] if lowered in d["name"].lower()]
            if len(partial) == 1:
                return group, partial[0]
            names = ", ".join(d["name"] for d in group["directories"]) or "(none)"
            raise NotFound(
                "No directory '" + text + "' in group '" + group["name"] + "'. Directories: " + names
            )
        group = self.resolve_group(group_ref)
        if not group["directories"]:
            raise NotFound(
                "Group '" + group["name"] + "' has no directories. Add one with: directory add <name>"
            )
        return group, group["directories"][0]

    def resolve_item(
        self,
        ref: str,
        group_ref: Optional[str] = None,
        dir_ref: Optional[str] = None,
    ) -> Tuple[Dict[str, Any], Dict[str, Any], Dict[str, Any]]:
        text = str(ref).strip()
        if group_ref or dir_ref:
            group, directory = self.resolve_directory(group_ref, dir_ref)
            pool = [(group, directory, item) for item in directory["items"]]
        else:
            pool = list(self.iter_items())

        for group, directory, item in pool:
            if item["id"] == text:
                return group, directory, item

        lowered = text.lower()
        by_name = [entry for entry in pool if entry[2]["name"].lower() == lowered]
        if len(by_name) == 1:
            return by_name[0]
        if len(by_name) > 1:
            ids = ", ".join(entry[2]["id"] for entry in by_name)
            raise NotFound("Item name '" + text + "' is ambiguous (" + ids + "); use the id")
        partial = [entry for entry in pool if lowered in entry[2]["name"].lower()]
        if len(partial) == 1:
            return partial[0]
        if partial:
            listing = ", ".join(e[2]["name"] + " (" + e[2]["id"] + ")" for e in partial[:8])
            raise NotFound("Item '" + text + "' matches several: " + listing)
        raise NotFound("No item with id or name '" + text + "' in the selected scope")

    def stats(self) -> Dict[str, Any]:
        directories = [d for _, d in self.iter_directories()]
        items = [i for _, _, i in self.iter_items()]
        by_type: Dict[str, int] = {}
        for item in items:
            by_type[item["type"]] = by_type.get(item["type"], 0) + 1
        return {
            "path": str(self.path) if self.path else None,
            "theme": self.data["theme"],
            "groups": len(self.groups),
            "directories": len(directories),
            "items": len(items),
            "items_by_type": dict(sorted(by_type.items())),
            "pinned": sum(1 for item in items if item.get("pinned")),
        }
