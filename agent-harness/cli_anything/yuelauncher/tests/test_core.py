"""Unit tests for cli-anything-yue-launcher (Phase 5, no backend required).

Every test here works on synthetic configs written to a temporary directory.
The real Windows shell / Yue Launcher.exe is only touched in test_full_e2e.py.
"""

import json
import os
import re
import sys
from pathlib import Path

import pytest

from cli_anything.yuelauncher.core import catalog
from cli_anything.yuelauncher.core import export as export_mod
from cli_anything.yuelauncher.core import session as session_mod
from cli_anything.yuelauncher.core.project import (
    CONFIG_KEYS,
    DEFAULT_CONFIG_NAME,
    ENV_CONFIG_PATH,
    ITEM_TYPES,
    NotFound,
    ProjectError,
    YueProject,
    default_config,
    make_id,
)
from cli_anything.yuelauncher.utils import yuelauncher_backend as backend


ID_RE = re.compile(r"^(?P<prefix>[a-z]+)_[0-9a-z]+_[0-9a-z]{8}$")


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #

def new_project(tmp_path, name="cfg.json"):
    return YueProject.new(tmp_path / name)


def raw_config(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def add_group_with_directory(project, group_name, directory_name):
    catalog.add_group(project, group_name)
    group = project.resolve_group(group_name)
    catalog.add_directory(project, group["id"], directory_name)
    return group["id"]


# --------------------------------------------------------------------------- #
# 2.1 project layer
# --------------------------------------------------------------------------- #

def test_make_id_shape():
    value = make_id("dir")
    match = ID_RE.match(value)
    assert match is not None, value
    assert match.group("prefix") == "dir"


def test_make_id_is_unique():
    ids = {make_id("item") for _ in range(200)}
    assert len(ids) == 200


def test_default_config_keys():
    config = default_config()
    assert set(config.keys()) == set(CONFIG_KEYS)
    assert len(CONFIG_KEYS) == 19


def test_default_config_groups():
    config = default_config()
    assert config["theme"] == "dark-soft"
    names = [group["name"] for group in config["groups"]]
    assert "系统工具" in names
    assert "我的快捷方式" in names
    for group in config["groups"]:
        assert len(group["directories"]) >= 1
        assert group["directories"][0]["kind"] == "normal"
        assert group["directories"][0]["items"] == []


def test_new_and_load_roundtrip(tmp_path):
    path = tmp_path / "cfg.json"
    project = YueProject.new(path)
    assert path.exists()
    again = YueProject.load(path)
    assert again.to_dict()["theme"] == "dark-soft"
    assert len(again.groups) == len(project.groups)


def test_load_missing_without_create(tmp_path):
    with pytest.raises(ProjectError) as excinfo:
        YueProject.load(tmp_path / "nope.json")
    assert "nope.json" in str(excinfo.value)


def test_load_create_flag(tmp_path):
    path = tmp_path / "made.json"
    project = YueProject.load(path, create=True)
    assert path.exists()
    assert project.groups


def test_load_rejects_bad_json(tmp_path):
    path = tmp_path / "broken.json"
    path.write_text("{ this is not json", encoding="utf-8")
    with pytest.raises(ProjectError) as excinfo:
        YueProject.load(path)
    assert "broken.json" in str(excinfo.value)


def test_normalize_fills_defaults(tmp_path):
    path = tmp_path / "slim.json"
    path.write_text(
        json.dumps({"groups": [], "theme": "dark-soft"}, ensure_ascii=False),
        encoding="utf-8",
    )
    project = YueProject.load(path)
    data = project.to_dict()
    for key in CONFIG_KEYS:
        assert key in data, key
    assert data["display"]
    assert data["behavior"]


def test_save_is_utf8_indent_two(tmp_path):
    path = tmp_path / "cfg.json"
    project = YueProject.new(path)
    group = project.resolve_group(None)
    catalog.rename_group(project, group["id"], "中文分组")
    project.save()
    text = path.read_text(encoding="utf-8")
    assert "中文分组" in text
    assert '\n  "' in text
    assert json.loads(text)["groups"][0]["name"] == "中文分组"


def test_save_preserves_unknown_keys(tmp_path):
    path = tmp_path / "cfg.json"
    config = default_config()
    config["futureFeature"] = {"enabled": True}
    path.write_text(json.dumps(config, ensure_ascii=False), encoding="utf-8")
    project = YueProject.load(path)
    catalog.add_group(project, "新组")
    project.save()
    assert raw_config(path)["futureFeature"] == {"enabled": True}


def test_resolve_path_explicit(tmp_path):
    explicit = tmp_path / "explicit.json"
    assert YueProject.resolve_path(str(explicit)) == Path(explicit)


def test_resolve_path_env(tmp_path, monkeypatch):
    target = tmp_path / "from-env.json"
    monkeypatch.setenv(ENV_CONFIG_PATH, str(target))
    assert YueProject.resolve_path(None) == Path(target)


def test_resolve_path_cwd_default(tmp_path, monkeypatch):
    monkeypatch.delenv(ENV_CONFIG_PATH, raising=False)
    monkeypatch.chdir(tmp_path)
    assert YueProject.resolve_path(None) == Path.cwd() / DEFAULT_CONFIG_NAME


# --------------------------------------------------------------------------- #
# 2.2 resolution
# --------------------------------------------------------------------------- #

def test_resolve_group_by_id_and_name(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group("我的快捷方式")
    assert project.resolve_group(group["id"])["id"] == group["id"]
    assert project.resolve_group("我的快捷方式")["id"] == group["id"]
    assert project.resolve_group("我的快捷方式")["id"] == group["id"]


def test_resolve_group_case_insensitive(tmp_path):
    project = new_project(tmp_path)
    catalog.add_group(project, "Dev")
    assert project.resolve_group("dev")["name"] == "Dev"


def test_resolve_group_default_first(tmp_path):
    project = new_project(tmp_path)
    assert project.resolve_group(None)["id"] == project.groups[0]["id"]


def test_resolve_group_ambiguous(tmp_path):
    project = new_project(tmp_path)
    catalog.add_group(project, "同名")
    catalog.add_group(project, "同名")
    with pytest.raises(NotFound) as excinfo:
        project.resolve_group("同名")
    assert "ambiguous" in str(excinfo.value)


def test_resolve_group_partial_unique(tmp_path):
    project = new_project(tmp_path)
    catalog.add_group(project, "开发环境")
    assert project.resolve_group("开发")["name"] == "开发环境"


def test_resolve_group_partial_ambiguous(tmp_path):
    project = new_project(tmp_path)
    catalog.add_group(project, "开发一")
    catalog.add_group(project, "开发二")
    with pytest.raises(NotFound) as excinfo:
        project.resolve_group("开发")
    assert "matches several" in str(excinfo.value)


def test_resolve_directory_without_group_searches_all(tmp_path):
    project = new_project(tmp_path)
    add_group_with_directory(project, "开发", "脚本")
    _, found = project.resolve_directory(None, "脚本")
    assert found["name"] == "脚本"


def test_resolve_directory_cross_group_ambiguous(tmp_path):
    project = new_project(tmp_path)
    add_group_with_directory(project, "甲", "脚本")
    add_group_with_directory(project, "乙", "脚本")
    with pytest.raises(NotFound) as excinfo:
        project.resolve_directory(None, "脚本")
    assert "--group" in str(excinfo.value)


def test_resolve_directory_scoped_by_group(tmp_path):
    project = new_project(tmp_path)
    add_group_with_directory(project, "甲", "脚本")
    add_group_with_directory(project, "乙", "脚本")
    _, found = project.resolve_directory("乙", "脚本")
    assert found["name"] == "脚本"
    with pytest.raises(NotFound):
        project.resolve_directory("乙", "不存在的目录")


def test_resolve_directory_empty_group(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    catalog.delete_directory(project, group["directories"][0]["id"], force=True)
    with pytest.raises(NotFound) as excinfo:
        project.resolve_directory(group["id"], None)
    assert "directory add" in str(excinfo.value)


def test_resolve_item_by_id_name_and_partial(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    directory = group["directories"][0]
    catalog.add_item(project, group["id"], directory["id"], "记事本", "C:/Windows/System32/notepad.exe")
    catalog.add_item(project, group["id"], directory["id"], "计算器", "C:/Windows/System32/calc.exe")
    _, _, by_name = project.resolve_item("记事本")
    assert project.resolve_item(by_name["id"])[2]["name"] == "记事本"
    assert project.resolve_item("记事")[2]["name"] == "记事本"


def test_resolve_item_ambiguous(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    directory = group["directories"][0]
    catalog.add_item(project, group["id"], directory["id"], "同名", "C:/a.txt", allow_duplicate=True)
    catalog.add_item(project, group["id"], directory["id"], "同名", "C:/b.txt", allow_duplicate=True)
    with pytest.raises(NotFound) as excinfo:
        project.resolve_item("同名")
    assert "ambiguous" in str(excinfo.value)


def test_resolve_item_scope(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    first = group["directories"][0]["id"]
    catalog.add_directory(project, group["id"], "第二个")
    _, second_dir = project.resolve_directory(group["id"], "第二个")
    second = second_dir["id"]
    catalog.add_item(project, group["id"], first, "只在第一个", "C:/a.txt")
    with pytest.raises(NotFound):
        project.resolve_item("只在第一个", group["id"], second)
    assert project.resolve_item("只在第一个", group["id"], first)[2]["name"] == "只在第一个"


def test_stats_counts(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    directory = group["directories"][0]["id"]
    catalog.add_item(project, group["id"], directory, "A", "C:/a.txt")
    catalog.add_item(project, group["id"], directory, "B", "https://example.com")
    catalog.toggle_pin(project, "A", True)
    stats = project.stats()
    assert stats["items"] == 2
    assert stats["pinned"] == 1
    assert stats["items_by_type"]["url"] == 1
    assert stats["directories"] >= 2


# --------------------------------------------------------------------------- #
# 2.3 catalog: groups and directories
# --------------------------------------------------------------------------- #

def test_add_group_seeds_directory(tmp_path):
    project = new_project(tmp_path)
    catalog.add_group(project, "开发")
    group = project.resolve_group("开发")
    assert len(group["directories"]) == 1
    assert group["directories"][0]["kind"] == "normal"
    assert group["order"] == len(project.groups) - 1


def test_rename_group(tmp_path):
    project = new_project(tmp_path)
    catalog.add_group(project, "旧名")
    catalog.rename_group(project, "旧名", "新名")
    assert project.resolve_group("新名")["name"] == "新名"


def test_delete_group_requires_force(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    directory = group["directories"][0]["id"]
    catalog.add_item(project, group["id"], directory, "A", "C:/a.txt")
    before = len(project.groups)
    with pytest.raises(ProjectError) as excinfo:
        catalog.delete_group(project, group["id"])
    assert "force" in str(excinfo.value).lower()
    assert len(project.groups) == before


def test_delete_group_with_force(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    catalog.add_item(project, group["id"], group["directories"][0]["id"], "A", "C:/a.txt")
    catalog.delete_group(project, group["id"], force=True)
    names = [item["name"] for item in project.groups]
    assert group["name"] not in names
    assert [item["order"] for item in project.groups] == list(range(len(project.groups)))


def test_move_group_reorders(tmp_path):
    project = new_project(tmp_path)
    catalog.add_group(project, "末尾组")
    catalog.move_group(project, "末尾组", 0)
    assert project.groups[0]["name"] == "末尾组"
    assert [item["order"] for item in project.groups] == list(range(len(project.groups)))


def test_merge_group_regenerates_ids(tmp_path):
    project = new_project(tmp_path)
    add_group_with_directory(project, "源组", "脚本")
    add_group_with_directory(project, "目标组", "常用")
    source_ids = [d["id"] for d in project.resolve_group("源组")["directories"]]
    catalog.merge_group(project, "源组", "目标组")
    target = project.resolve_group("目标组")
    target_ids = [d["id"] for d in target["directories"]]
    assert "脚本" in [d["name"] for d in target["directories"]]
    for old in source_ids:
        assert old not in target_ids


def test_add_directory_order_and_kind(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    catalog.add_directory(project, group["id"], "笔记", kind="notes")
    _, directory = project.resolve_directory(group["id"], "笔记")
    assert directory["kind"] == "notes"
    assert directory["order"] == len(project.resolve_group(group["id"])["directories"]) - 1


def test_delete_directory_guards(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    directory = group["directories"][0]["id"]
    catalog.add_item(project, group["id"], directory, "A", "C:/a.txt")
    # Items still inside: a plain delete must refuse.
    with pytest.raises(ProjectError):
        catalog.delete_directory(project, directory)
    # Force deletes the directory together with its items, and the group is
    # allowed to end up empty because force was given.
    result = catalog.delete_directory(project, directory, force=True)
    assert result["items"] == 1
    assert project.resolve_group(group["id"])["directories"] == []

    # A group with a single empty directory still needs force to lose it.
    project2 = new_project(tmp_path, name="cfg2.json")
    group2 = project2.resolve_group(None)
    only = group2["directories"][0]["id"]
    with pytest.raises(ProjectError):
        catalog.delete_directory(project2, only)


def test_move_directory_between_groups(tmp_path):
    project = new_project(tmp_path)
    add_group_with_directory(project, "源组", "脚本")
    add_group_with_directory(project, "目标组", "常用")
    catalog.move_directory(project, "脚本", "目标组", 0)
    target = project.resolve_group("目标组")
    assert target["directories"][0]["name"] == "脚本"
    assert "脚本" not in [d["name"] for d in project.resolve_group("源组")["directories"]]


def test_set_directory_note(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    catalog.set_directory_note(project, group["directories"][0]["id"], "第一行")
    _, directory = project.resolve_directory(group["id"], None)
    assert directory["kind"] == "notes"
    assert directory["note"] == "第一行"


# --------------------------------------------------------------------------- #
# 2.4 catalog: items
# --------------------------------------------------------------------------- #

def test_infer_type(tmp_path):
    folder = tmp_path / "folder"
    folder.mkdir()
    assert catalog.infer_type("https://example.com") == "url"
    assert catalog.infer_type("http://example.com") == "url"
    assert catalog.infer_type("shell:startup") == "command"
    assert catalog.infer_type("cmd:echo hi") == "command"
    assert catalog.infer_type(str(folder)) == "folder"
    assert catalog.infer_type("C:/not/a/real/file.exe") == "file"


def test_infer_type_explicit_wins(tmp_path):
    assert catalog.infer_type("https://example.com", "command") == "command"
    with pytest.raises(ProjectError) as excinfo:
        catalog.infer_type("C:/a.txt", "nonsense")
    assert "nonsense" in str(excinfo.value)


def test_add_item_defaults(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    directory = group["directories"][0]["id"]
    catalog.add_item(project, group["id"], directory, None, "C:/tools/tool.exe")
    _, _, item = project.resolve_item("tool")
    assert item["name"] == "tool"
    assert item["type"] == "file"
    assert item["order"] == 0
    assert ID_RE.match(item["id"])


def test_add_item_duplicate_guard(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    directory = group["directories"][0]["id"]
    catalog.add_item(project, group["id"], directory, "A", "C:/a.txt")
    with pytest.raises(ProjectError) as excinfo:
        catalog.add_item(project, group["id"], directory, "A again", "C:/a.txt")
    assert "allow-duplicate" in str(excinfo.value)
    catalog.add_item(project, group["id"], directory, "A again", "C:/a.txt", allow_duplicate=True)
    assert len(project.resolve_directory(group["id"], directory)[1]["items"]) == 2


def test_add_item_rejects_non_normal_directory(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    catalog.add_directory(project, group["id"], "笔记", kind="notes")
    with pytest.raises(ProjectError) as excinfo:
        catalog.add_item(project, group["id"], "笔记", "A", "C:/a.txt")
    assert "normal" in str(excinfo.value)


def test_update_delete_reorder(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    directory = group["directories"][0]["id"]
    for name in ("A", "B", "C"):
        catalog.add_item(project, group["id"], directory, name, "C:/" + name + ".txt")
    catalog.update_item(project, "A", name="A2", color="#ff0000")
    _, _, item = project.resolve_item("A2")
    assert item["color"] == "#ff0000"
    result = catalog.delete_items(project, ["C"])
    assert result["deleted"] == 1
    ids = [i["id"] for i in project.resolve_directory(group["id"], directory)[1]["items"]]
    catalog.reorder_items(project, directory, [ids[1], ids[0]])
    items = project.resolve_directory(group["id"], directory)[1]["items"]
    assert [i["order"] for i in items] == [0, 1]
    assert items[0]["id"] == ids[1]


def test_move_item_between_directories(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    source = group["directories"][0]["id"]
    catalog.add_directory(project, group["id"], "目标")
    catalog.add_item(project, group["id"], source, "A", "C:/a.txt")
    catalog.move_item(project, "A", group["id"], "目标", 0)
    assert project.resolve_directory(group["id"], "目标")[1]["items"][0]["name"] == "A"
    assert project.resolve_directory(group["id"], source)[1]["items"] == []


def test_sort_items_modes(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    directory = group["directories"][0]["id"]
    catalog.add_item(project, group["id"], directory, "b", "https://b.example")
    catalog.add_item(project, group["id"], directory, "a", "C:/a.txt")
    catalog.add_item(project, group["id"], directory, "c", "C:/c.txt")
    catalog.update_item(project, "a", launchCount=5, lastLaunchedAt=1000)
    catalog.update_item(project, "c", launchCount=1, lastLaunchedAt=2000)

    def names():
        return [i["name"] for i in project.resolve_directory(group["id"], directory)[1]["items"]]

    catalog.sort_items(project, directory, "name")
    assert names() == ["a", "b", "c"]

    catalog.sort_items(project, directory, "type")
    types = [i["type"] for i in project.resolve_directory(group["id"], directory)[1]["items"]]
    assert types == sorted(types)

    catalog.sort_items(project, directory, "recent")
    assert names()[0] == "c"

    catalog.sort_items(project, directory, "frequent")
    assert names()[0] == "a"

    with pytest.raises(ProjectError):
        catalog.sort_items(project, directory, "nonsense")


def test_toggle_pin(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    directory = group["directories"][0]["id"]
    catalog.add_item(project, group["id"], directory, "A", "C:/a.txt")
    assert catalog.toggle_pin(project, "A")["pinned"] is True
    assert catalog.toggle_pin(project, "A")["pinned"] is False
    assert catalog.toggle_pin(project, "A", True)["pinned"] is True


def test_find_items_and_check_paths(tmp_path):
    project = new_project(tmp_path)
    group = project.resolve_group(None)
    directory = group["directories"][0]["id"]
    real = tmp_path / "real.txt"
    real.write_text("x", encoding="utf-8")
    catalog.add_item(project, group["id"], directory, "真实文件", str(real))
    catalog.add_item(project, group["id"], directory, "缺失文件", str(tmp_path / "gone.txt"))
    catalog.add_item(project, group["id"], directory, "站点", "https://example.com")

    hits = catalog.find_items(project, "真实")
    assert len(hits) == 1
    assert hits[0]["name"] == "真实文件"
    assert catalog.find_items(project, "example.com")[0]["name"] == "站点"

    missing = catalog.check_paths(project)
    assert [entry["name"] for entry in missing] == ["缺失文件"]


# --------------------------------------------------------------------------- #
# 2.5 export and session
# --------------------------------------------------------------------------- #

def test_export_config_roundtrip(tmp_path):
    project = new_project(tmp_path)
    target = tmp_path / "out.json"
    export_mod.export_config(project, target)
    reloaded = YueProject.load(target)
    assert reloaded.to_dict()["theme"] == project.to_dict()["theme"]
    assert len(reloaded.groups) == len(project.groups)


def test_export_group_and_import_group(tmp_path):
    project = new_project(tmp_path)
    add_group_with_directory(project, "导出组", "脚本")
    catalog.add_item(project, "导出组", "脚本", "A", "C:/a.txt")
    target = tmp_path / "group.json"
    export_mod.export_group(project, "导出组", target)

    imported = export_mod.import_group(project, target, rename="导入组")
    assert imported["items"] == 1
    group = project.resolve_group("导入组")
    original = project.resolve_group("导出组")
    _, new_scripts = project.resolve_directory(group["id"], "脚本")
    _, old_scripts = project.resolve_directory(original["id"], "脚本")
    assert new_scripts["items"], "imported group lost its items"
    assert group["id"] != original["id"]
    assert new_scripts["id"] != old_scripts["id"]
    assert new_scripts["items"][0]["id"] != old_scripts["items"][0]["id"]
    assert new_scripts["items"][0]["name"] == "A"


def test_to_markdown_contains_tree(tmp_path):
    project = new_project(tmp_path)
    add_group_with_directory(project, "文档组", "脚本")
    catalog.add_item(project, "文档组", "脚本", "记事本", "C:/Windows/System32/notepad.exe")
    text = export_mod.to_markdown(project, title="我的启动器")
    assert "我的启动器" in text
    assert "文档组" in text
    assert "脚本" in text
    assert "记事本" in text
    assert "notepad.exe" in text


def test_to_html_is_standalone(tmp_path):
    project = new_project(tmp_path)
    add_group_with_directory(project, "网页组", "脚本")
    catalog.add_item(project, "网页组", "脚本", "<危险>", "C:/a.txt")
    html = export_mod.to_html(project, title="导出")
    assert html.lstrip().lower().startswith("<!doctype html")
    assert "http://" not in html.split("<body")[0]
    assert "<危险>" not in html
    assert "&lt;" in html


def test_session_roundtrip(tmp_path, monkeypatch):
    monkeypatch.setattr(session_mod, "SESSION_DIR", tmp_path / "session")
    session_mod.clear()
    target = tmp_path / "cfg.json"
    target.write_text("{}", encoding="utf-8")
    session_mod.remember_project(target)
    assert Path(session_mod.remembered_project()) == target
    session_mod.remember_selection("组", "目录")
    assert session_mod.selection() == {"group": "组", "directory": "目录"}
    session_mod.clear()
    assert session_mod.remembered_project() is None


# --------------------------------------------------------------------------- #
# 2.6 backend
# --------------------------------------------------------------------------- #

def test_backend_describe():
    info = backend.describe_backend()
    assert isinstance(info, dict)
    assert "app_found" in info


def test_launch_dry_run(tmp_path):
    target = tmp_path / "real.txt"
    target.write_text("x", encoding="utf-8")
    plan = backend.launch_target("file", str(target), dry_run=True)
    assert plan["dry_run"] is True
    assert plan["path"] == str(target)


def test_launch_missing_target(tmp_path):
    with pytest.raises(backend.BackendError):
        backend.launch_target("file", str(tmp_path / "gone.txt"), dry_run=False)


def test_launch_text_item_rejected():
    with pytest.raises(backend.BackendError):
        backend.launch_target("text", "只是一段文字", dry_run=True)