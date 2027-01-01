"""Read-only collection of the launcher one plugin: the Yue Link Drop extension.

The launcher has no general plugin system. "Plugin" means the Chrome MV3
extension whose whole lifecycle lives in src-tauri/src/extension_install.rs:
the files are compiled into the exe at build time, written to one fixed local
directory at runtime, and handed to Chrome as an unpacked extension. This
module mirrors that file decisions in Python so an agent can answer

    which version ships with the app,
    which version is actually unpacked on this machine,
    whether the local copy is stale,
    whether Chrome is installed and where,
    whether the enterprise policy is written and whether Chrome would obey it

without starting the GUI and without writing anything. Staging, policy writes
and launching Chrome stay in the app (CLI-Anything rule #1: do not re-implement
the app, report on it).

Directory search order, straight from extension_install.rs:56 resolve_base_dir:
  1. USERPROFILE/AppData/LocalLow/com.yue.launcher   <- the usual winner
  2. the Tauri app-local data dir (Roaming)          <- denied under Low IL
  3. <temp>/com.yue.launcher                         <- last resort
Setting YUE_LAUNCHER_DATA_DIR replaces the whole search; the tests use that to
get a scratch directory instead of the real one.
"""

from __future__ import annotations

import hashlib
import json
import os
import platform
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

# --- constants, copied from extension_install.rs --------------------------- #

EXTENSION_ID = "mofhflbfonjfncfijeaoocfdgmkakbji"
PUBLIC_UPDATE_URL = "https://yue-link-drop.pages.dev/updates.xml"
STAGE_DIR_NAME = "link-drop-extension"

BS = chr(92)  # one backslash, without fighting string escapes
POLICY_KEY_USER = BS.join(["HKCU", "Software", "Policies", "Google", "Chrome", "ExtensionInstallForcelist"])
POLICY_KEY_MACHINE = BS.join(["HKLM", "SOFTWARE", "Policies", "Google", "Chrome", "ExtensionInstallForcelist"])
STORE_UPDATE_PREFIX = "https://clients2.google.com"

_APP_PATH_KEY = BS.join(["HKLM", "SOFTWARE", "Microsoft", "Windows", "CurrentVersion", "App Paths", "chrome.exe"])
_CHROME_FALLBACK = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")

SOURCE_DIR_NAME = "link-drop-extension"
SOURCE_ENV = "YUE_LAUNCHER_EXTENSION_SRC"
DATA_DIR_ENV = "YUE_LAUNCHER_DATA_DIR"

# The three notes are user-facing text in the app. Keep them identical so the
# CLI and the GUI never disagree about why the policy is or is not working.
NOTE_EFFECTIVE = (
    "已写入策略：Chrome 下次启动会自动装上，所有配置文件和新装的浏览器都带，用户卸不掉。"
)
NOTE_WRITTEN_BUT_BLOCKED = (
    "已写进注册表，但 Chrome 157 在未纳管的机器上会把「非商店」条目静默丢掉"
    "（实测：新 profile 启动后一个扩展都没装，连更新请求都不发）。"
    "扩展上商店、更新地址换成商店地址后才会真生效。"
)
NOTE_NOT_WRITTEN = (
    "写一条 Chrome 企业策略（ExtensionInstallForcelist），让所有配置文件与新装的 Chrome 都强制安装；"
    "只有更新地址指向应用商店时 Chrome 才会采纳。"
)
POLICY_BLOCKED_REASON = (
    "Chrome 只在这台机器被企业纳管时，才允许用策略强装商店之外的扩展；"
    "本机没有纳管，所以策略那条走不通。"
)


class PluginError(RuntimeError):
    """A plugin path or manifest could not be read."""


# One plugin exists today. The mapping exists so `plugin list` has a shape to
# grow into instead of hard-coding link-drop inside the command layer.
PLUGINS: Dict[str, Dict[str, str]] = {
    "link-drop": {
        "id": EXTENSION_ID,
        "name": "Yue Link Drop",
        "kind": "chrome-extension",
        "manifestVersion": "3",
        "source": "src-tauri/" + SOURCE_DIR_NAME,
        "statusCommand": "link_drop_extension_status",
        "purpose": "把当前网址和书签一键发送到月启动器（WebSocket · 本地实时）",
    }
}


def known_plugins() -> List[str]:
    return sorted(PLUGINS)


# --- source side: what ships with the app -------------------------------- #

def source_dir(explicit: Optional[str] = None, start: Optional[Path] = None) -> Optional[Path]:
    """Locate src-tauri/link-drop-extension.

    Order: the explicit argument, $YUE_LAUNCHER_EXTENSION_SRC, then walk up from
    the working directory looking for src-tauri/link-drop-extension. Returns None
    when the CLI runs outside the repo, which is normal for an installed CLI, so
    every caller has to cope with a missing source.
    """
    candidates: List[Path] = []
    if explicit:
        candidates.append(Path(explicit))
    env = os.environ.get(SOURCE_ENV)
    if env:
        candidates.append(Path(env))
    base = start or Path.cwd()
    for directory in [base, *base.parents]:
        candidates.append(directory / "src-tauri" / SOURCE_DIR_NAME)
        candidates.append(directory / SOURCE_DIR_NAME)
    for candidate in candidates:
        try:
            resolved = candidate.expanduser()
        except (OSError, RuntimeError):
            continue
        if (resolved / "manifest.json").is_file():
            return resolved.resolve()
    return None


def read_manifest(directory: Optional[Path]) -> Optional[Dict[str, Any]]:
    """Parse manifest.json, or None when it is absent or unreadable."""
    if directory is None:
        return None
    path = Path(directory) / "manifest.json"
    try:
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return None


def manifest_version(directory: Optional[Path]) -> Optional[str]:
    data = read_manifest(directory)
    if not data:
        return None
    version = data.get("version")
    return version if isinstance(version, str) else None


def summarize_manifest(data: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Flatten a Chrome manifest into the fields worth reporting."""
    if not data:
        return {}
    action = data.get("action") or {}
    background = data.get("background") or {}
    side_panel = data.get("side_panel") or {}
    csp = data.get("content_security_policy") or {}
    return {
        "name": data.get("name"),
        "shortName": data.get("short_name"),
        "description": data.get("description"),
        "version": data.get("version"),
        "manifestVersion": data.get("manifest_version"),
        "permissions": list(data.get("permissions") or []),
        "hostPermissions": list(data.get("host_permissions") or []),
        "optionalPermissions": list(data.get("optional_permissions") or []),
        "action": {
            "title": action.get("default_title"),
            "popup": action.get("default_popup"),
        },
        "sidePanel": side_panel.get("default_path"),
        "backgroundWorker": background.get("service_worker"),
        "contentScripts": len(data.get("content_scripts") or []),
        "icons": len(data.get("icons") or {}),
        "extensionPagesCsp": csp.get("extension_pages"),
        "updateUrl": data.get("update_url"),
        "hasKey": bool(data.get("key")),
    }


def _hash_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 16), b""):
            digest.update(chunk)
    return digest.hexdigest()


def list_tree(root: Optional[Path]) -> List[Dict[str, Any]]:
    """Every file under root as {path, bytes, sha256}; path relative, /-joined."""
    if root is None or not Path(root).is_dir():
        return []
    base = Path(root)
    entries: List[Dict[str, Any]] = []
    for path in sorted(base.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(base).as_posix()
        try:
            entries.append({"path": rel, "bytes": path.stat().st_size, "sha256": _hash_file(path)})
        except OSError:
            entries.append({"path": rel, "bytes": None, "sha256": None})
    return entries


def compare_trees(src: Optional[Path], dst: Optional[Path]) -> Dict[str, Any]:
    """Diff the shipped source against the copy actually unpacked on disk."""
    source_entries = {entry["path"]: entry for entry in list_tree(src)}
    staged_entries = {entry["path"]: entry for entry in list_tree(dst)}
    added = sorted(set(source_entries) - set(staged_entries))
    stale = sorted(set(staged_entries) - set(source_entries))
    shared = set(source_entries) & set(staged_entries)
    changed = sorted(path for path in shared if source_entries[path]["sha256"] != staged_entries[path]["sha256"])
    identical = sorted(path for path in shared if source_entries[path]["sha256"] == staged_entries[path]["sha256"])
    return {
        "sourcePath": str(src) if src else None,
        "stagedPath": str(dst) if dst else None,
        "sourceFiles": len(source_entries),
        "stagedFiles": len(staged_entries),
        "added": added,
        "stale": stale,
        "changed": changed,
        "identical": len(identical),
        "inSync": not added and not stale and not changed,
    }


# --- staged side: what is actually on this machine ----------------------- #

def data_dir_candidates() -> List[Path]:
    """The three directories extension_install.rs:56 tries, in order."""
    candidates: List[Path] = []
    profile = os.environ.get("USERPROFILE")
    if profile:
        candidates.append(Path(profile) / "AppData" / "LocalLow" / "com.yue.launcher")
    local = os.environ.get("LOCALAPPDATA")
    if local:
        candidates.append(Path(local) / "com.yue.launcher")
    candidates.append(Path(tempfile.gettempdir()) / "com.yue.launcher")
    unique: List[Path] = []
    for candidate in candidates:
        if candidate not in unique:
            unique.append(candidate)
    return unique


def dir_is_writable(directory: Path) -> bool:
    """Mirror of extension_install.rs:80: create it, write a probe, drop the probe."""
    try:
        directory.mkdir(parents=True, exist_ok=True)
    except OSError:
        return False
    probe = directory / ".link-drop-write-test"
    try:
        probe.write_bytes(b"1")
    except OSError:
        return False
    try:
        probe.unlink()
    except OSError:
        pass
    return True


def resolve_base_dir(initialise: bool = True) -> Path:
    """The app chosen base directory for plugin state.

    $YUE_LAUNCHER_DATA_DIR wins outright (tests, and anyone who moved the app).
    With initialise=False nothing is created, so read-only queries stay
    read-only; the first writable candidate is still the one reported.
    """
    override = os.environ.get(DATA_DIR_ENV)
    if override:
        return Path(override).expanduser()
    candidates = data_dir_candidates()
    for candidate in candidates:
        if initialise:
            if dir_is_writable(candidate):
                return candidate
        else:
            try:
                if candidate.is_dir() and os.access(candidate, os.W_OK):
                    return candidate
            except OSError:
                continue
    return candidates[-1]


def staged_dir(base: Optional[Path] = None) -> Path:
    return Path(base or resolve_base_dir()) / STAGE_DIR_NAME


# --- chrome + registry ---------------------------------------------------- #

def _run(command: List[str]) -> Optional[str]:
    """Run a Windows helper and decode stdout; None on any failure."""
    try:
        completed = subprocess.run(command, capture_output=True, check=False, timeout=15)
    except (OSError, subprocess.SubprocessError):
        return None
    if completed.returncode != 0:
        return None
    raw = completed.stdout or b""
    for encoding in ("utf-8", "mbcs"):
        try:
            return raw.decode(encoding)
        except (UnicodeDecodeError, LookupError):
            continue
    return raw.decode("utf-8", errors="replace")


def _is_windows() -> bool:
    return platform.system() == "Windows"


def chrome_path() -> Optional[Path]:
    """Mirror of extension_install.rs:145 — App Paths first, then the default prefix."""
    if not _is_windows():
        return None
    text = _run(["reg", "query", _APP_PATH_KEY, "/ve"])
    if text:
        for line in text.splitlines():
            if "REG_SZ" not in line:
                continue
            value = line.split("REG_SZ", 1)[1].strip().strip(chr(34))
            if not value:
                continue
            candidate = Path(value)
            try:
                if candidate.is_file():
                    return candidate
            except OSError:
                continue
    try:
        if _CHROME_FALLBACK.is_file():
            return _CHROME_FALLBACK
    except OSError:
        pass
    return None


def chrome_info() -> Dict[str, Any]:
    """Where Chrome lives, when it was built, and which profiles exist."""
    from datetime import datetime

    path = chrome_path()
    info: Dict[str, Any] = {
        "installed": path is not None,
        "path": str(path) if path else None,
        "searchKey": _APP_PATH_KEY,
        "fallbackPath": str(_CHROME_FALLBACK),
        "bytes": None,
        "modified": None,
        "userDataDir": None,
        "profiles": [],
    }
    if path is not None:
        try:
            stat = path.stat()
            info["bytes"] = stat.st_size
            info["modified"] = datetime.fromtimestamp(stat.st_mtime).isoformat(timespec="seconds")
        except OSError:
            pass
    local = os.environ.get("LOCALAPPDATA")
    if local:
        user_data = Path(local) / "Google" / "Chrome" / "User Data"
        if user_data.is_dir():
            info["userDataDir"] = str(user_data)
            profiles: List[str] = []
            try:
                for child in sorted(user_data.iterdir()):
                    if child.is_dir() and (child.name == "Default" or child.name.startswith("Profile ")):
                        profiles.append(child.name)
            except OSError:
                pass
            info["profiles"] = profiles
    return info


def reg_values(key: str) -> List[Dict[str, str]]:
    """Mirror of extension_install.rs:266 — only REG_SZ and REG_EXPAND_SZ count."""
    if not _is_windows():
        return []
    text = _run(["reg", "query", key])
    if not text:
        return []
    values: List[Dict[str, str]] = []
    for line in text.splitlines()[1:]:
        tokens = line.split()
        if len(tokens) < 3:
            continue
        kind = tokens[1].upper()
        if kind not in ("REG_SZ", "REG_EXPAND_SZ"):
            continue
        values.append({"name": tokens[0], "value": " ".join(tokens[2:]), "kind": kind})
    return values


def find_entry(key: str) -> Optional[Dict[str, str]]:
    """The first value in key whose data starts with our extension id."""
    for entry in reg_values(key):
        if entry["value"].startswith(EXTENSION_ID):
            return entry
    return None


def free_slot(values: List[Dict[str, str]]) -> str:
    """Mirror of extension_install.rs:298 — first unused 1..200, else 999."""
    taken = {entry["name"] for entry in values}
    for index in range(1, 201):
        name = str(index)
        if name not in taken:
            return name
    return "999"


def policy_status() -> Dict[str, Any]:
    """Read-only view of the ExtensionInstallForcelist entries Chrome would see."""
    user_entry = find_entry(POLICY_KEY_USER)
    machine_entry = find_entry(POLICY_KEY_MACHINE)
    applied = user_entry is not None or machine_entry is not None
    takes_effect = PUBLIC_UPDATE_URL.startswith(STORE_UPDATE_PREFIX)
    if takes_effect:
        note = NOTE_EFFECTIVE
    elif applied:
        note = NOTE_WRITTEN_BUT_BLOCKED
    else:
        note = NOTE_NOT_WRITTEN
    return {
        "extensionId": EXTENSION_ID,
        "entry": EXTENSION_ID + ";" + PUBLIC_UPDATE_URL,
        "updateUrl": PUBLIC_UPDATE_URL,
        "userValueName": user_entry["name"] if user_entry else None,
        "machineValueName": machine_entry["name"] if machine_entry else None,
        "userValue": user_entry["value"] if user_entry else None,
        "machineValue": machine_entry["value"] if machine_entry else None,
        "applied": applied,
        "takesEffect": takes_effect,
        "note": note,
        "machineError": None,
        "userKey": POLICY_KEY_USER,
        "machineKey": POLICY_KEY_MACHINE,
        "nextFreeSlot": free_slot(reg_values(POLICY_KEY_USER)),
        "storeUpdatePrefix": STORE_UPDATE_PREFIX,
        "applyPrerequisite": "写策略要管理员权限；而且只有更新地址指向应用商店时 Chrome 才会采纳。本 CLI 只读，写入留给 GUI。",
    }


# --- the aggregate views the CLI prints ----------------------------------- #

def extension_status(
    source: Optional[str] = None,
    base: Optional[str] = None,
    initialise: bool = True,
    chrome: Optional[Dict[str, Any]] = None,
    policy: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """The GUI ExtensionStatus fields, plus the extras only a CLI can offer.

    Key names match extension_install.rs, so anyone who has read the Rust can
    read this. With initialise=False nothing is created on disk.
    """
    src = Path(source).expanduser() if source else source_dir()
    data_base = Path(base).expanduser() if base else resolve_base_dir(initialise=initialise)
    dst = Path(data_base) / STAGE_DIR_NAME
    bundled_manifest = read_manifest(src)
    bundled_version = None
    if bundled_manifest:
        candidate = bundled_manifest.get("version")
        bundled_version = candidate if isinstance(candidate, str) else None
    staged_present = (dst / "manifest.json").is_file()
    staged_path = str(dst) if staged_present else None
    staged_version = manifest_version(dst) if staged_present else None
    if staged_present and bundled_version is not None:
        needs_refresh = staged_version != bundled_version
    elif not staged_present and bundled_version is not None:
        needs_refresh = True
    else:
        needs_refresh = False
    staged_files = list_tree(dst) if staged_present else []
    chrome_view = chrome if chrome is not None else chrome_info()
    policy_view = policy if policy is not None else policy_status()
    return {
        "extensionId": EXTENSION_ID,
        "updateUrl": PUBLIC_UPDATE_URL,
        "stagedPath": staged_path,
        "stagedVersion": staged_version,
        "bundledVersion": bundled_version,
        "needsRefresh": needs_refresh,
        "chromeInstalled": bool(chrome_view.get("installed")),
        "policyBlockedReason": POLICY_BLOCKED_REASON,
        "sourcePath": str(src) if src else None,
        "baseDir": str(data_base),
        "stagedDir": str(dst),
        "stageDirName": STAGE_DIR_NAME,
        "manifest": summarize_manifest(bundled_manifest),
        "stagedFiles": len(staged_files),
        "stagedBytes": sum(entry["bytes"] or 0 for entry in staged_files),
        "diff": compare_trees(src, dst if staged_present else None),
        "chrome": chrome_view,
        "policy": policy_view,
    }


def plugin_info(
    name: str = "link-drop",
    source: Optional[str] = None,
    base: Optional[str] = None,
    initialise: bool = True,
    files: bool = False,
) -> Dict[str, Any]:
    """Everything the CLI knows about one plugin, in one dict."""
    spec = PLUGINS.get(name)
    if spec is None:
        raise PluginError("unknown plugin: " + str(name) + " (known: " + ", ".join(known_plugins()) + ")")
    src = Path(source).expanduser() if source else source_dir()
    status = extension_status(source=source, base=base, initialise=initialise)
    payload: Dict[str, Any] = {
        "name": name,
        "displayName": spec.get("name"),
        "kind": spec.get("kind"),
        "manifestVersion": spec.get("manifestVersion"),
        "purpose": spec.get("purpose"),
        "statusCommand": spec.get("statusCommand"),
        "sourcePath": status["sourcePath"],
        "sourceVersion": status["bundledVersion"],
        "stagedPath": status["stagedPath"],
        "stagedVersion": status["stagedVersion"],
        "needsRefresh": status["needsRefresh"],
        "baseDir": status["baseDir"],
        "files": {
            "source": status["diff"]["sourceFiles"],
            "staged": status["diff"]["stagedFiles"],
            "stagedBytes": status["stagedBytes"],
        },
        "diff": status["diff"],
        "chromeInstalled": status["chromeInstalled"],
        "policyApplied": status["policy"]["applied"],
        "policyTakesEffect": status["policy"]["takesEffect"],
        "manifest": status["manifest"],
    }
    if files:
        payload["sourceFiles"] = list_tree(src)
        payload["stagedFiles"] = list_tree(Path(status["stagedDir"]))
    return payload


def plugin_list(
    source: Optional[str] = None,
    base: Optional[str] = None,
    initialise: bool = True,
) -> List[Dict[str, Any]]:
    """One compact row per known plugin."""
    rows: List[Dict[str, Any]] = []
    for name in known_plugins():
        info = plugin_info(name, source=source, base=base, initialise=initialise)
        rows.append({
            "name": info["name"],
            "displayName": info["displayName"],
            "kind": info["kind"],
            "sourcePath": info["sourcePath"],
            "sourceVersion": info["sourceVersion"],
            "stagedPath": info["stagedPath"],
            "stagedVersion": info["stagedVersion"],
            "needsRefresh": info["needsRefresh"],
            "fileCount": info["files"]["staged"],
            "chromeInstalled": info["chromeInstalled"],
        })
    return rows


def health(
    name: str = "link-drop",
    source: Optional[str] = None,
    base: Optional[str] = None,
    initialise: bool = True,
) -> Dict[str, Any]:
    """Walk the pieces in dependency order and say which ones are usable.

    Each check carries a level: required checks decide "ok", advisory ones
    only explain a limitation (writing a policy is never available to this CLI).
    """
    info = plugin_info(name, source=source, base=base, initialise=initialise)
    checks: List[Dict[str, Any]] = []

    def add(check: str, level: str, ok: bool, detail: str) -> None:
        checks.append({"check": check, "level": level, "ok": bool(ok), "detail": detail})

    src = info["sourcePath"]
    add(
        "source",
        "required",
        src is not None,
        ("找到源目录：" + src) if src else "没找到 src-tauri/link-drop-extension；用 --source 或 YUE_LAUNCHER_EXTENSION_SRC 指过去。",
    )
    staged = info["stagedPath"]
    add(
        "staged",
        "required",
        staged is not None,
        ("已铺开副本：" + staged) if staged else "这份副本还没铺过；启动器的「插件」页点一次准备即可。",
    )
    same_version = bool(staged) and info["stagedVersion"] == info["sourceVersion"]
    add(
        "version",
        "required",
        same_version,
        ("版本一致：" + str(info["sourceVersion"])) if same_version else
        ("源版本 " + str(info["sourceVersion"]) + " vs 已铺开 " + str(info["stagedVersion"]) + "，需要重新准备。"),
    )
    diff = info["diff"]
    add(
        "files",
        "required",
        bool(diff.get("inSync")),
        ("文件一致：" + str(diff.get("stagedFiles")) + " 个") if diff.get("inSync") else
        ("文件不一致：新增 " + str(len(diff.get("added") or [])) + "，缺少 " + str(len(diff.get("stale") or [])) + "，内容不同 " + str(len(diff.get("changed") or [])) + "。"),
    )
    chrome = info["chromeInstalled"]
    add(
        "chrome",
        "advisory",
        bool(chrome),
        "Chrome 已安装，可直接打开扩展页。" if chrome else "没找到 Chrome；手动打开 chrome://extensions 也能装。",
    )
    policy = info["policyTakesEffect"]
    add(
        "policy",
        "advisory",
        bool(policy),
        "策略可用：更新地址指向应用商店。" if policy else "策略这条路走不通（未纳管机器丢弃非商店条目），只能加载已解压的扩展。",
    )
    failed = [entry["check"] for entry in checks if entry["level"] == "required" and not entry["ok"]]
    return {
        "plugin": name,
        "ok": not failed,
        "failed": failed,
        "checks": checks,
        "harness": harness_run_command(name),
    }


def harness_run_command(name: str = "link-drop") -> str:
    """The exact shell line that collects this plugin, for docs and tests."""
    return "cli-anything-yue-launcher --json plugin health " + name

