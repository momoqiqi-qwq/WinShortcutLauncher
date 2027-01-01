"""End-to-end tests for cli-anything-yue-launcher.

These drive the real console entry point in a subprocess, so they cover
argument parsing, JSON output, the file lock and the real Windows shell calls
that unit tests deliberately avoid. Run with -s to see the paths involved.
"""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest


CLI_NAME = "cli-anything-yue-launcher"
PACKAGE = "cli_anything.yuelauncher"
FORCE_INSTALLED = os.environ.get("CLI_ANYTHING_FORCE_INSTALLED") == "1"


def _resolve_cli(name: str = CLI_NAME):
    """Return the argv prefix that runs the CLI.

    Prefers an installed console script so CI exercises the shipped entry
    point; falls back to `python -m` for a source checkout. With
    CLI_ANYTHING_FORCE_INSTALLED=1 a missing console script is a hard failure.
    """
    found = shutil.which(name)
    if found:
        return [found]
    if FORCE_INSTALLED:
        raise AssertionError(
            "CLI_ANYTHING_FORCE_INSTALLED=1 but '" + name + "' is not on PATH. "
            "Install the harness first: pip install -e ."
        )
    return [sys.executable, "-m", PACKAGE]


def run_cli(*args, project=None, expect=0):
    argv = _resolve_cli()
    if project is not None:
        argv = argv + ["--project", str(project)]
    argv = argv + [str(a) for a in args]
    env = dict(os.environ)
    env["PYTHONUTF8"] = "1"
    env["YUE_LAUNCHER_HOME"] = str(Path(project).parent / "cli-home") if project else env.get("YUE_LAUNCHER_HOME", "")
    completed = subprocess.run(
        argv,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=env,
    )
    if expect is not None:
        assert completed.returncode == expect, (
            "exit " + str(completed.returncode) + " from " + " ".join(argv)
            + "\n--- stdout ---\n" + completed.stdout
            + "\n--- stderr ---\n" + completed.stderr
        )
    return completed


def run_json(*args, project=None, expect=0):
    completed = run_cli(*args, "--json", project=project, expect=expect)
    return json.loads(completed.stdout)


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def all_items(config):
    for group in config["groups"]:
        for directory in group["directories"]:
            for item in directory["items"]:
                yield group, directory, item


def assert_gui_invariants(path):
    """The invariants the Tauri GUI relies on when it loads a config."""
    config = load(path)
    assert isinstance(config["groups"], list)
    for group in config["groups"]:
        assert isinstance(group["id"], str) and group["id"]
        assert isinstance(group["name"], str) and group["name"]
        assert group["order"] == config["groups"].index(group)
        for directory in group["directories"]:
            assert isinstance(directory["id"], str) and directory["id"]
            assert directory["order"] == group["directories"].index(directory)
            assert directory["kind"] in {
                "normal", "all", "notes", "startMenu", "mapped", "link", "html",
            }
            assert isinstance(directory["items"], list)
            for item in directory["items"]:
                assert isinstance(item["id"], str) and item["id"]
                assert item["type"] in {"file", "folder", "url", "command", "text"}
                assert item["order"] == directory["items"].index(item)
    for key in ("groups", "theme", "display", "behavior", "windowState", "autoSave", "githubBackup"):
        assert key in config, key


# --------------------------------------------------------------------------- #
# E1-E2 basics
# --------------------------------------------------------------------------- #

def test_help_and_version(tmp_path):
    help_run = run_cli("--help")
    for command in ("project", "group", "directory", "item", "launch", "export", "app", "repl"):
        assert command in help_run.stdout
    version_run = run_cli("--version")
    assert "yue-launcher" in version_run.stdout


def test_init_and_info(tmp_path):
    cfg = tmp_path / "cfg.json"
    created = run_cli("project", "init", project=cfg)
    assert cfg.exists()
    assert "Created" in created.stdout
    info = run_json("project", "info", project=cfg)
    assert info["groups"] == 2
    assert info["items"] == 0
    assert info["theme"] == "dark-soft"
    assert_gui_invariants(cfg)


def test_init_refuses_to_overwrite(tmp_path):
    cfg = tmp_path / "cfg.json"
    run_cli("project", "init", project=cfg)
    run_cli("project", "init", project=cfg, expect=1)


# --------------------------------------------------------------------------- #
# E3-E5 build a tree, infer types, keep the JSON contract
# --------------------------------------------------------------------------- #

def test_build_tree_and_infer_types(tmp_path):
    cfg = tmp_path / "cfg.json"
    run_cli("project", "init", project=cfg)
    run_cli("group", "add", "开发", project=cfg)
    run_cli("directory", "add", "脚本", "--group", "开发", project=cfg)

    target = tmp_path / "app.exe"
    target.write_text("x", encoding="utf-8")
    run_json("item", "add", str(target), "--name", "App", "--group", "开发", "--directory", "脚本", project=cfg)
    run_json("item", "add", "https://example.com", "--name", "站点", "--group", "开发", "--directory", "脚本", project=cfg)
    run_json("item", "add", "cmd:echo hi", "--name", "回声", "--group", "开发", "--directory", "脚本", project=cfg)

    config = load(cfg)
    types = {item["name"]: item["type"] for _, _, item in all_items(config)}
    assert types["App"] == "file"
    assert types["站点"] == "url"
    assert types["回声"] == "command"
    assert_gui_invariants(cfg)


def test_json_contract_every_command(tmp_path):
    cfg = tmp_path / "cfg.json"
    run_cli("project", "init", project=cfg)
    payloads = [
        run_json("project", "info", project=cfg),
        run_json("project", "keys", project=cfg),
        run_json("group", "list", project=cfg),
        run_json("item", "list", project=cfg),
        run_json("project", "validate", project=cfg),
        run_json("project", "check", project=cfg),
    ]
    for payload in payloads:
        assert payload is not None


# --------------------------------------------------------------------------- #
# E6-E7 regressions: global flags and cross-group directory resolution
# --------------------------------------------------------------------------- #

def test_global_flags_work_on_subcommands(tmp_path):
    cfg = tmp_path / "cfg.json"
    # -p after the subcommand used to fail with "No such option '-p'".
    run_cli("project", "init", "-p", str(cfg))
    assert cfg.exists()
    # --json after the subcommand must switch the output format too.
    out = run_cli("project", "info", "-p", str(cfg), "--json")
    assert json.loads(out.stdout)["groups"] == 2


def test_directory_resolves_across_groups(tmp_path):
    cfg = tmp_path / "cfg.json"
    run_cli("project", "init", project=cfg)
    run_cli("group", "add", "开发", project=cfg)
    run_cli("directory", "add", "脚本", "--group", "开发", project=cfg)
    target = tmp_path / "b.txt"
    target.write_text("x", encoding="utf-8")
    run_cli("item", "add", str(target), "--name", "b", "--group", "开发", "--directory", "脚本", project=cfg)
    # No --group: the directory lives in the second group, not the first.
    run_cli("item", "sort", "--directory", "脚本", "--mode", "name", project=cfg)


# --------------------------------------------------------------------------- #
# E8-E10 mutation
# --------------------------------------------------------------------------- #

def test_move_reorder_and_pin(tmp_path):
    cfg = tmp_path / "cfg.json"
    run_cli("project", "init", project=cfg)
    run_cli("group", "add", "开发", project=cfg)
    run_cli("directory", "add", "脚本", "--group", "开发", project=cfg)
    run_cli("directory", "add", "工具", "--group", "开发", project=cfg)
    for name in ("A", "B", "C"):
        path = tmp_path / (name + ".txt")
        path.write_text("x", encoding="utf-8")
        run_cli("item", "add", str(path), "--name", name, "--group", "开发", "--directory", "脚本", project=cfg)

    run_cli("item", "move", "C", "--to-group", "开发", "--to-directory", "工具", project=cfg)
    run_cli("item", "pin", "A", project=cfg)
    config = load(cfg)
    pinned = [item["name"] for _, _, item in all_items(config) if item.get("pinned")]
    assert pinned == ["A"]
    moved = [item["name"] for _, d, item in all_items(config) if d["name"] == "工具"]
    assert moved == ["C"]
    assert_gui_invariants(cfg)


def test_delete_with_force(tmp_path):
    cfg = tmp_path / "cfg.json"
    run_cli("project", "init", project=cfg)
    path = tmp_path / "a.txt"
    path.write_text("x", encoding="utf-8")
    # The item must live in the group we then try to delete; without --group
    # 'item add' targets the first group, which is not 我的快捷方式.
    run_cli("item", "add", str(path), "--name", "A", "--group", "我的快捷方式", project=cfg)
    # Non-empty group: a plain delete refuses, --force goes through.
    run_cli("group", "delete", "我的快捷方式", project=cfg, expect=1)
    run_cli("group", "delete", "我的快捷方式", "--force", project=cfg)
    assert len(load(cfg)["groups"]) == 1


# --------------------------------------------------------------------------- #
# E11-E12 launch: dry run plus one real shell call
# --------------------------------------------------------------------------- #

def test_launch_dry_run(tmp_path):
    cfg = tmp_path / "cfg.json"
    run_cli("project", "init", project=cfg)
    path = tmp_path / "a.txt"
    path.write_text("x", encoding="utf-8")
    run_cli("item", "add", str(path), "--name", "A", project=cfg)
    plan = run_json("launch", "item", "A", "--dry-run", project=cfg)
    assert plan["dry_run"] is True
    assert plan["path"] == str(path)


def test_launch_real_file(tmp_path):
    """One real backend call: the .txt is handed to the Windows shell."""
    cfg = tmp_path / "cfg.json"
    run_cli("project", "init", project=cfg)
    path = tmp_path / "opened-by-cli.txt"
    path.write_text("hello", encoding="utf-8")
    run_cli("item", "add", str(path), "--name", "打开我", project=cfg)
    result = run_json("launch", "item", "打开我", project=cfg)
    assert result["action"] == "open-path"
    assert "dry_run" not in result
    assert result["path"] == str(path)
    assert path.exists(), "the shell call must not consume the file"


def test_launch_missing_target_fails_loudly(tmp_path):
    cfg = tmp_path / "cfg.json"
    run_cli("project", "init", project=cfg)
    run_cli("item", "add", str(tmp_path / "gone.txt"), "--name", "缺失", project=cfg)
    completed = run_cli("launch", "item", "缺失", project=cfg, expect=None)
    assert completed.returncode != 0
    assert "gone.txt" in (completed.stdout + completed.stderr)


# --------------------------------------------------------------------------- #
# E13-E14 export, validate, check
# --------------------------------------------------------------------------- #

def test_export_markdown_and_html(tmp_path):
    cfg = tmp_path / "cfg.json"
    run_cli("project", "init", project=cfg)
    path = tmp_path / "a.txt"
    path.write_text("x", encoding="utf-8")
    run_cli("item", "add", str(path), "--name", "A", project=cfg)

    md = tmp_path / "out.md"
    run_cli("export", "markdown", str(md), project=cfg)
    text = md.read_text(encoding="utf-8")
    assert "A" in text and "a.txt" in text

    html = tmp_path / "out.html"
    run_cli("export", "html", str(html), project=cfg)
    markup = html.read_text(encoding="utf-8")
    assert markup.lstrip().lower().startswith("<!doctype html")
    assert "<style" in markup


def test_check_reports_missing_paths(tmp_path):
    cfg = tmp_path / "cfg.json"
    run_cli("project", "init", project=cfg)
    run_cli("item", "add", str(tmp_path / "nope.txt"), "--name", "缺失", project=cfg)
    report = run_json("project", "check", project=cfg)
    assert report["missing"] == 1
    assert [entry["name"] for entry in report["items"]] == ["缺失"]


# --------------------------------------------------------------------------- #
# E15 REPL smoke test
# --------------------------------------------------------------------------- #

def test_repl_starts_and_exits(tmp_path):
    cfg = tmp_path / "cfg.json"
    run_cli("project", "init", project=cfg)
    argv = _resolve_cli() + ["repl", "--project", str(cfg)]
    env = dict(os.environ)
    env["PYTHONUTF8"] = "1"
    env["YUE_LAUNCHER_HOME"] = str(tmp_path / "cli-home")
    completed = subprocess.run(
        argv,
        input="info\nquit\n",
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=env,
        timeout=60,
    )
    assert completed.returncode == 0, completed.stdout + completed.stderr


# --------------------------------------------------------------------------- #
# The real workflow an agent would run
# --------------------------------------------------------------------------- #

def test_full_workflow_dev_group(tmp_path):
    cfg = tmp_path / "cfg.json"
    run_cli("project", "init", project=cfg)
    run_cli("group", "add", "开发", project=cfg)
    run_cli("directory", "add", "脚本", "--group", "开发", project=cfg)

    keep = tmp_path / "keep.txt"
    keep.write_text("keep", encoding="utf-8")
    gone = tmp_path / "gone.txt"
    gone.write_text("gone", encoding="utf-8")
    run_cli("item", "add", str(keep), "--name", "保留", "--group", "开发", "--directory", "脚本", project=cfg)
    run_cli("item", "add", str(gone), "--name", "稍后删", "--group", "开发", "--directory", "脚本", project=cfg)
    run_cli("item", "add", "https://github.com", "--name", "GitHub", "--group", "开发", "--directory", "脚本", project=cfg)
    run_cli("item", "add", "cmd:echo hi", "--name", "回声", "--group", "开发", "--directory", "脚本", project=cfg)

    run_cli("item", "sort", "--directory", "脚本", "--mode", "type", project=cfg)
    run_cli("item", "pin", "保留", project=cfg)
    run_cli("item", "move", "回声", "--to-group", "开发", "--to-directory", "脚本", "--position", "0", project=cfg)

    gone.unlink()
    report = run_json("project", "check", project=cfg)
    assert report["missing"] == 1
    assert [entry["name"] for entry in report["items"]] == ["稍后删"]

    exported = tmp_path / "snapshot.json"
    run_cli("export", "config", str(exported), project=cfg)
    assert_gui_invariants(exported)

    plan = run_json("launch", "directory", "--group", "开发", "--directory", "脚本", "--dry-run", project=cfg)
    assert plan["dry_run"] is True
    # 稍后删 lost its file above, so the launch reports it as failed and the
    # other three go through: the CLI must never silently skip a broken item.
    assert len(plan["launched"]) == 3
    assert [entry["name"] for entry in plan["failed"]] == ["稍后删"]

    found = run_json("item", "find", "GitHub", project=cfg)
    assert found["query"] == "GitHub"
    assert [hit["name"] for hit in found["hits"]] == ["GitHub"]