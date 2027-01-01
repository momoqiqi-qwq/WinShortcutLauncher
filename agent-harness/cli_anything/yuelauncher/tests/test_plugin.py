"""Unit tests for the plugin collector (Phase 6).

Everything here runs offline on a synthetic extension tree: the source lookup is
forced through YUE_LAUNCHER_EXTENSION_SRC, the staging base through
YUE_LAUNCHER_DATA_DIR, and the registry readers are never asked to parse a real
policy value. No GUI, no staging, no policy writes.
"""

import json
from pathlib import Path

import pytest

from cli_anything.yuelauncher.core import plugin


MANIFEST = {
    "manifest_version": 3,
    "name": "Yue Link Drop",
    "short_name": "Yue Link Drop",
    "description": "test fixture",
    "version": "0.2.1",
    "permissions": ["tabs", "storage"],
    "host_permissions": ["http://127.0.0.1/*"],
    "action": {"default_title": "Yue Link Drop", "default_popup": "popup.html"},
    "side_panel": {"default_path": "sidepanel.html"},
    "background": {"service_worker": "background.js"},
    "icons": {"16": "icon/16.png", "32": "icon/32.png"},
    "content_security_policy": {"extension_pages": "script-src self"},
    "update_url": None,
    "key": "",
}


CHROME_STUB = {"installed": True, "path": "C:/fake/chrome.exe", "profiles": [], "bytes": 1}
POLICY_STUB = {"applied": False, "takesEffect": False, "note": "stub"}


def write_source(root, version="0.2.1", extra=None):
    """Build a fake src-tauri/link-drop-extension tree."""
    root = Path(root)
    (root / "icon").mkdir(parents=True, exist_ok=True)
    manifest = dict(MANIFEST)
    manifest["version"] = version
    (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    (root / "background.js").write_text("console.log(1);", encoding="utf-8")
    (root / "icon" / "16.png").write_bytes(b"png16")
    for name, payload in (extra or {}).items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(payload)
    return root


def write_staged(base, version="0.2.1"):
    """The copy the launcher would unpack, at <base>/link-drop-extension."""
    return write_source(Path(base) / plugin.STAGE_DIR_NAME, version=version)


def status(source, base, initialise=False):
    return plugin.extension_status(
        source=str(source),
        base=str(base),
        initialise=initialise,
        chrome=dict(CHROME_STUB),
        policy=dict(POLICY_STUB),
    )


@pytest.fixture()
def sandbox(tmp_path, monkeypatch):
    source = write_source(tmp_path / "src-tauri" / "link-drop-extension")
    base = tmp_path / "data"
    base.mkdir()
    monkeypatch.setenv(plugin.SOURCE_ENV, str(source))
    monkeypatch.setenv(plugin.DATA_DIR_ENV, str(base))
    return source, base


# --------------------------------------------------------------------------- #
# 6.1 registry of known plugins
# --------------------------------------------------------------------------- #

def test_known_plugins_is_just_link_drop():
    assert plugin.known_plugins() == ["link-drop"]
    spec = plugin.PLUGINS["link-drop"]
    assert spec["id"] == plugin.EXTENSION_ID
    assert spec["kind"] == "chrome-extension"
    assert spec["statusCommand"] == "link_drop_extension_status"
    assert spec["manifestVersion"] in (3, "3")
    assert spec["purpose"]


def test_extension_id_is_the_signed_one():
    assert plugin.EXTENSION_ID == "mofhflbfonjfncfijeaoocfdgmkakbji"
    assert plugin.PUBLIC_UPDATE_URL == "https://yue-link-drop.pages.dev/updates.xml"
    assert plugin.STAGE_DIR_NAME == "link-drop-extension"


# --------------------------------------------------------------------------- #
# 6.2 finding the source tree
# --------------------------------------------------------------------------- #

def test_source_dir_prefers_the_env_var(sandbox):
    source, _base = sandbox
    assert plugin.source_dir() == source


def test_source_dir_walks_up_from_a_nested_cwd(tmp_path, monkeypatch):
    monkeypatch.delenv(plugin.SOURCE_ENV, raising=False)
    source = write_source(tmp_path / "src-tauri" / "link-drop-extension")
    nested = tmp_path / "src-tauri" / "src" / "commands"
    nested.mkdir(parents=True)
    assert plugin.source_dir(start=nested) == source
    assert plugin.source_dir(start=tmp_path / "src-tauri") == source


def test_source_dir_accepts_a_checkout_root(tmp_path, monkeypatch):
    monkeypatch.delenv(plugin.SOURCE_ENV, raising=False)
    source = write_source(tmp_path / "src-tauri" / "link-drop-extension")
    assert plugin.source_dir(start=tmp_path) == source


def test_source_dir_returns_none_when_nothing_is_there(tmp_path, monkeypatch):
    monkeypatch.delenv(plugin.SOURCE_ENV, raising=False)
    empty = tmp_path / "empty"
    empty.mkdir()
    assert plugin.source_dir(start=empty) is None


def test_source_dir_needs_a_manifest(tmp_path, monkeypatch):
    monkeypatch.delenv(plugin.SOURCE_ENV, raising=False)
    stub = tmp_path / "src-tauri" / "link-drop-extension"
    stub.mkdir(parents=True)
    (stub / "background.js").write_text("x", encoding="utf-8")
    assert plugin.source_dir(start=tmp_path) is None


# --------------------------------------------------------------------------- #
# 6.3 manifest reading and summarising
# --------------------------------------------------------------------------- #

def test_read_manifest_and_version(sandbox):
    source, _base = sandbox
    data = plugin.read_manifest(source)
    assert data["name"] == "Yue Link Drop"
    assert plugin.manifest_version(source) == "0.2.1"


def test_read_manifest_tolerates_junk(tmp_path):
    broken = tmp_path / "broken"
    broken.mkdir()
    (broken / "manifest.json").write_text("{not json", encoding="utf-8")
    assert plugin.read_manifest(broken) is None
    assert plugin.manifest_version(broken) is None
    assert plugin.read_manifest(None) is None


def test_summarize_manifest_flattens_the_interesting_fields(sandbox):
    source, _base = sandbox
    summary = plugin.summarize_manifest(plugin.read_manifest(source))
    assert summary["version"] == "0.2.1"
    assert summary["manifestVersion"] == 3
    assert summary["permissions"] == ["tabs", "storage"]
    assert summary["hostPermissions"] == ["http://127.0.0.1/*"]
    assert summary["action"]["popup"] == "popup.html"
    assert summary["action"]["title"] == "Yue Link Drop"
    assert summary["sidePanel"] == "sidepanel.html"
    assert summary["backgroundWorker"] == "background.js"
    assert summary["icons"] == 2
    assert summary["contentScripts"] == 0
    assert summary["hasKey"] is False


def test_summarize_manifest_of_nothing_is_empty():
    assert plugin.summarize_manifest(None) == {}
    assert plugin.summarize_manifest({}) == {}


# --------------------------------------------------------------------------- #
# 6.4 file trees and the source-vs-staged diff
# --------------------------------------------------------------------------- #

def test_list_tree_reports_relative_paths_and_hashes(sandbox):
    source, _base = sandbox
    entries = plugin.list_tree(source)
    paths = [entry["path"] for entry in entries]
    assert paths == sorted(paths)
    assert "manifest.json" in paths
    assert "icon/16.png" in paths
    assert len(entries) == 3
    assert all(len(entry["sha256"]) == 64 for entry in entries)
    assert plugin.list_tree(None) == []


def test_compare_trees_is_in_sync_for_an_identical_copy(sandbox):
    source, base = sandbox
    staged = write_staged(base)
    diff = plugin.compare_trees(source, staged)
    assert diff["inSync"] is True
    assert diff["sourceFiles"] == 3
    assert diff["stagedFiles"] == 3
    assert diff["identical"] == 3
    assert diff["added"] == [] and diff["stale"] == [] and diff["changed"] == []


def test_compare_trees_flags_a_changed_file(sandbox):
    source, base = sandbox
    staged = write_staged(base)
    (staged / "background.js").write_text("console.log(2);", encoding="utf-8")
    diff = plugin.compare_trees(source, staged)
    assert diff["changed"] == ["background.js"]
    assert diff["inSync"] is False


def test_compare_trees_flags_missing_and_stale_files(sandbox):
    source, base = sandbox
    staged = write_staged(base)
    (staged / "icon" / "16.png").unlink()
    (staged / "leftover.map").write_text("x", encoding="utf-8")
    diff = plugin.compare_trees(source, staged)
    assert diff["added"] == ["icon/16.png"]
    assert diff["stale"] == ["leftover.map"]
    assert diff["inSync"] is False


def test_compare_trees_without_a_staged_copy(sandbox):
    source, _base = sandbox
    diff = plugin.compare_trees(source, None)
    assert diff["stagedFiles"] == 0
    assert diff["inSync"] is False


# --------------------------------------------------------------------------- #
# 6.5 where the launcher unpacks
# --------------------------------------------------------------------------- #

def test_resolve_base_dir_honours_the_env_override(sandbox):
    _source, base = sandbox
    assert plugin.resolve_base_dir() == base
    assert plugin.resolve_base_dir(initialise=False) == base


def test_staged_dir_appends_the_fixed_name(sandbox):
    _source, base = sandbox
    assert plugin.staged_dir(base) == base / plugin.STAGE_DIR_NAME
    assert plugin.staged_dir() == base / plugin.STAGE_DIR_NAME


def test_data_dir_candidates_end_with_temp():
    candidates = plugin.data_dir_candidates()
    assert candidates
    assert len(candidates) == len(set(candidates))
    assert "com.yue.launcher" in str(candidates[-1])


def test_dir_is_writable_leaves_no_probe(tmp_path):
    target = tmp_path / "probe"
    assert plugin.dir_is_writable(target) is True
    assert target.is_dir()
    assert not (target / ".link-drop-write-test").exists()


# --------------------------------------------------------------------------- #
# 6.6 the status view the GUI also shows
# --------------------------------------------------------------------------- #

def test_status_marks_a_missing_copy_as_needing_a_refresh(sandbox):
    source, base = sandbox
    view = status(source, base)
    assert view["stagedPath"] is None
    assert view["stagedVersion"] is None
    assert view["bundledVersion"] == "0.2.1"
    assert view["needsRefresh"] is True
    assert view["extensionId"] == plugin.EXTENSION_ID
    assert view["updateUrl"] == plugin.PUBLIC_UPDATE_URL
    assert view["policyBlockedReason"] == plugin.POLICY_BLOCKED_REASON


def test_status_is_up_to_date_for_the_same_version(sandbox):
    source, base = sandbox
    write_staged(base)
    view = status(source, base)
    assert view["needsRefresh"] is False
    assert view["stagedPath"] == str(base / plugin.STAGE_DIR_NAME)
    assert view["stagedFiles"] == 3
    assert view["diff"]["inSync"] is True


def test_status_needs_a_refresh_when_the_versions_differ(sandbox):
    source, base = sandbox
    write_staged(base, version="0.1.9")
    view = status(source, base)
    assert view["stagedVersion"] == "0.1.9"
    assert view["needsRefresh"] is True


def test_status_creates_nothing_when_initialise_is_false(tmp_path, monkeypatch):
    monkeypatch.delenv(plugin.DATA_DIR_ENV, raising=False)
    source = write_source(tmp_path / "src-tauri" / "link-drop-extension")
    base = tmp_path / "fresh" / "data"
    view = status(source, base)
    assert view["baseDir"] == str(base)
    assert view["stagedPath"] is None


# --------------------------------------------------------------------------- #
# 6.7 aggregate views
# --------------------------------------------------------------------------- #

def test_plugin_info_aggregates_everything(sandbox):
    source, base = sandbox
    write_staged(base)
    info = plugin.plugin_info("link-drop", files=True)
    assert info["name"] == "link-drop"
    assert info["displayName"] == "Yue Link Drop"
    assert info["kind"] == "chrome-extension"
    assert info["sourceVersion"] == "0.2.1"
    assert info["stagedVersion"] == "0.2.1"
    assert info["needsRefresh"] is False
    assert info["files"]["source"] == 3
    assert info["files"]["staged"] == 3
    assert info["files"]["stagedBytes"] > 0
    assert len(info["sourceFiles"]) == 3
    assert len(info["stagedFiles"]) == 3
    assert info["manifest"]["version"] == "0.2.1"


def test_plugin_info_rejects_an_unknown_name(sandbox):
    with pytest.raises(plugin.PluginError) as failure:
        plugin.plugin_info("no-such-plugin")
    assert "unknown plugin" in str(failure.value)
    assert "link-drop" in str(failure.value)


def test_plugin_list_returns_one_row(sandbox):
    _source, base = sandbox
    write_staged(base)
    rows = plugin.plugin_list()
    assert len(rows) == 1
    row = rows[0]
    assert row["name"] == "link-drop"
    assert row["sourceVersion"] == "0.2.1"
    assert row["fileCount"] == 3
    assert "purpose" not in row


# --------------------------------------------------------------------------- #
# 6.8 health: required checks decide ok, advisory ones only explain
# --------------------------------------------------------------------------- #

def test_health_passes_for_a_matching_copy(sandbox):
    _source, base = sandbox
    write_staged(base)
    report = plugin.health("link-drop")
    assert report["ok"] is True
    assert report["failed"] == []
    checks = {entry["check"]: entry for entry in report["checks"]}
    assert set(checks) == {"source", "staged", "version", "files", "chrome", "policy"}
    assert checks["source"]["level"] == "required"
    assert checks["policy"]["level"] == "advisory"
    assert checks["version"]["ok"] is True
    assert report["harness"] == "cli-anything-yue-launcher --json plugin health link-drop"


def test_health_fails_when_the_copy_was_never_staged(sandbox):
    report = plugin.health("link-drop")
    assert report["ok"] is False
    assert "staged" in report["failed"]
    assert "version" in report["failed"]
    assert "files" in report["failed"]
    assert "chrome" not in report["failed"]


def test_health_fails_when_the_versions_drift(sandbox):
    _source, base = sandbox
    write_staged(base, version="0.1.9")
    report = plugin.health("link-drop")
    assert report["ok"] is False
    checks = {entry["check"]: entry for entry in report["checks"]}
    assert checks["staged"]["ok"] is True
    assert checks["version"]["ok"] is False
    assert checks["files"]["ok"] is False


# --------------------------------------------------------------------------- #
# 6.9 registry helpers (pure parsing, no registry writes)
# --------------------------------------------------------------------------- #

def test_find_entry_picks_the_first_extension_entry(monkeypatch):
    values = [
        {"name": "1", "value": "otherid;https://example.test/u.xml", "kind": "REG_SZ"},
        {"name": "2", "value": plugin.EXTENSION_ID + ";https://example.test/a.xml", "kind": "REG_SZ"},
        {"name": "3", "value": plugin.EXTENSION_ID + ";https://example.test/b.xml", "kind": "REG_SZ"},
    ]
    monkeypatch.setattr(plugin, "reg_values", lambda key: list(values))
    found = plugin.find_entry("any-key")
    assert found is not None
    assert found["name"] == "2"
    assert found["value"] == plugin.EXTENSION_ID + ";https://example.test/a.xml"


def test_find_entry_returns_none_without_a_match(monkeypatch):
    monkeypatch.setattr(plugin, "reg_values", lambda key: [{"name": "1", "value": "other", "kind": "REG_SZ"}])
    assert plugin.find_entry("any-key") is None
    monkeypatch.setattr(plugin, "reg_values", lambda key: [])
    assert plugin.find_entry("any-key") is None


def test_free_slot_takes_the_first_gap():
    assert plugin.free_slot([]) == "1"
    assert plugin.free_slot([{"name": "1", "value": "x", "kind": "REG_SZ"}]) == "2"
    assert plugin.free_slot([
        {"name": "1", "value": "x", "kind": "REG_SZ"},
        {"name": "2", "value": "x", "kind": "REG_SZ"},
        {"name": "3", "value": "x", "kind": "REG_SZ"},
    ]) == "4"


def test_free_slot_falls_back_after_two_hundred():
    taken = [{"name": str(index), "value": "x", "kind": "REG_SZ"} for index in range(1, 201)]
    assert plugin.free_slot(taken) == "999"


def test_reg_values_on_a_missing_key_is_empty():
    assert plugin.reg_values("yue-launcher-no-such-policy-key") == []


def test_policy_status_shape():
    view = plugin.policy_status()
    assert view["extensionId"] == plugin.EXTENSION_ID
    assert view["entry"] == plugin.EXTENSION_ID + ";" + plugin.PUBLIC_UPDATE_URL
    assert view["updateUrl"] == plugin.PUBLIC_UPDATE_URL
    assert view["takesEffect"] is False
    assert view["note"] in (plugin.NOTE_EFFECTIVE, plugin.NOTE_WRITTEN_BUT_BLOCKED, plugin.NOTE_NOT_WRITTEN)
    assert view["userKey"].startswith("HKCU")
    assert view["machineKey"].startswith("HKLM")
    assert view["applyPrerequisite"]
    assert isinstance(view["nextFreeSlot"], str)


# --------------------------------------------------------------------------- #
# 6.10 the CLI wiring
# --------------------------------------------------------------------------- #

def cli_json(args):
    from click.testing import CliRunner
    from cli_anything.yuelauncher.yuelauncher_cli import cli

    result = CliRunner().invoke(cli, ["--json"] + args)
    assert result.exit_code == 0, result.output
    return result, json.loads(result.output)


def test_cli_plugin_list(sandbox):
    _source, base = sandbox
    write_staged(base)
    result, rows = cli_json(["plugin", "list", "--no-create"])
    assert [row["name"] for row in rows] == ["link-drop"]
    assert rows[0]["stagedVersion"] == "0.2.1"
    assert "Yue Link Drop" in result.output


def test_cli_plugin_info(sandbox):
    _source, base = sandbox
    write_staged(base)
    _result, info = cli_json(["plugin", "info", "--no-create"])
    assert info["name"] == "link-drop"
    assert info["needsRefresh"] is False
    assert info["files"]["staged"] == 3


def test_cli_plugin_status(sandbox):
    _source, base = sandbox
    write_staged(base)
    _result, view = cli_json(["plugin", "status", "--no-create"])
    assert view["extensionId"] == plugin.EXTENSION_ID
    assert view["stagedVersion"] == "0.2.1"


def test_cli_plugin_manifest_and_raw(sandbox):
    _result, summary = cli_json(["plugin", "manifest"])
    assert summary["version"] == "0.2.1"
    assert summary["manifestVersion"] == 3
    _result, raw = cli_json(["plugin", "manifest", "--raw"])
    assert raw["name"] == "Yue Link Drop"
    assert raw["permissions"] == ["tabs", "storage"]


def test_cli_plugin_paths(sandbox):
    source, base = sandbox
    _result, payload = cli_json(["plugin", "paths", "--no-create"])
    assert payload["sourcePath"] == str(source)
    assert payload["baseDir"] == str(base)
    assert payload["stagedPresent"] is False
    assert payload["sourceEnv"] == plugin.SOURCE_ENV


def test_cli_plugin_files_and_diff(sandbox):
    _source, base = sandbox
    write_staged(base)
    _result, files = cli_json(["plugin", "files", "--no-create"])
    assert len(files["sourceFiles"]) == 3
    assert len(files["stagedFiles"]) == 3
    _result, diff = cli_json(["plugin", "diff", "--no-create"])
    assert diff["inSync"] is True


def test_cli_plugin_policy_and_chrome(sandbox):
    _result, policy = cli_json(["plugin", "policy"])
    assert policy["entry"].startswith(plugin.EXTENSION_ID)
    _result, chrome = cli_json(["plugin", "chrome"])
    assert "installed" in chrome
    assert "profiles" in chrome


def test_cli_plugin_health_exit_codes(sandbox):
    from click.testing import CliRunner
    from cli_anything.yuelauncher.yuelauncher_cli import cli

    runner = CliRunner()
    broken = runner.invoke(cli, ["plugin", "health", "--no-create"])
    assert broken.exit_code == 1
    assert "FAIL" in broken.output

    _source, base = sandbox
    write_staged(base)
    healthy = runner.invoke(cli, ["plugin", "health", "--no-create"])
    assert healthy.exit_code == 0
    assert "ok true" in healthy.output


def test_cli_plugin_unknown_name_fails(sandbox):
    from click.testing import CliRunner
    from cli_anything.yuelauncher.yuelauncher_cli import cli

    result = CliRunner().invoke(cli, ["plugin", "info", "nope"])
    assert result.exit_code != 0


def test_cli_plugin_manifest_without_source_fails(tmp_path, monkeypatch):
    from click.testing import CliRunner
    from cli_anything.yuelauncher.yuelauncher_cli import cli

    monkeypatch.delenv(plugin.SOURCE_ENV, raising=False)
    empty = tmp_path / "nowhere"
    empty.mkdir()
    monkeypatch.chdir(empty)
    result = CliRunner().invoke(cli, ["plugin", "manifest", "--source", str(empty / "missing")])
    assert result.exit_code != 0
