"""Phase 6 link tests -- link directories, link groups and project sync.

Every test builds its config in tmp_path. Nothing here starts the GUI, reads
the Windows registry or touches the network: a link is pure config data,
mirrored the same way src/lib/directoryLinks.ts mirrors it.
"""

import json

import pytest

from cli_anything.yuelauncher.core import catalog, links
from cli_anything.yuelauncher.core.project import NotFound, ProjectError, YueProject


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #

def new_project(tmp_path, name="cfg.json"):
    return YueProject.new(tmp_path / name)


def source_group(project, group_name="工作", directory_name="项目库"):
    """A group with one extra normal directory holding two items."""
    catalog.add_group(project, group_name)
    group = project.resolve_group(group_name)
    catalog.add_directory(project, group["id"], directory_name)
    for stem in ("a", "b"):
        catalog.add_item(project, group["id"], directory_name, stem.upper(), "C:/x/" + stem + ".txt")
    return group


def source_directory(project, group, directory_name="项目库"):
    return project.resolve_directory(group["id"], directory_name)[1]


def names(entries):
    return [entry["name"] for entry in entries]


def cli_json(args, config):
    from click.testing import CliRunner
    from cli_anything.yuelauncher.yuelauncher_cli import cli

    result = CliRunner().invoke(cli, ["--json", "-p", str(config)] + args)
    assert result.exit_code == 0, result.output
    return result, json.loads(result.output)


# --------------------------------------------------------------------------- #
# 6.1 mirrored ids -- the shape the GUI parses back
# --------------------------------------------------------------------------- #

def test_link_owner_key():
    assert links.link_owner_key("group", "g1") == "g:g1"
    assert links.link_owner_key("directory", "d1") == "d:d1"


def test_mirrored_directory_id_roundtrip():
    owner = links.link_owner_key("directory", "dir_x")
    mirrored = links.linked_directory_id(owner, "dir_src")
    assert mirrored == "linkdir:d:dir_x:dir_src"
    assert links.is_mirrored_directory_id(mirrored)
    assert links.mirrored_directory_source_id(mirrored) == "dir_src"
    # Only a group-owned mirror knows a group id; d: owners answer None.
    assert links.mirrored_group_owner_id(mirrored) is None

    group_mirrored = links.linked_directory_id(links.link_owner_key("group", "group_a"), "dir_src")
    assert group_mirrored == "linkdir:g:group_a:dir_src"
    assert links.mirrored_group_owner_id(group_mirrored) == "group_a"
    assert links.mirrored_directory_source_id(group_mirrored) == "dir_src"


def test_mirrored_item_id_roundtrip():
    owner = links.link_owner_key("group", "group_a")
    mirrored = links.linked_item_id(owner, "item_a")
    assert mirrored == "linkitem:g:group_a:item_a"
    assert links.is_mirrored_item_id(mirrored)
    assert not links.is_mirrored_directory_id(mirrored)


def test_flag_helpers_reject_plain_and_broken_ids():
    assert not links.is_mirrored_directory_id("dir_1")
    assert not links.is_mirrored_item_id("item_1")
    assert links.is_pending_directory_id("linkpending:group_1")
    assert not links.is_pending_directory_id("dir_1")
    # The is_* flags are prefix checks; the parsers are the strict ones.
    assert links.is_mirrored_directory_id("linkdir:broken")
    assert links.mirrored_directory_source_id("linkdir:broken") is None
    assert links.mirrored_group_owner_id("linkdir:broken") is None


def test_pending_directory_shape():
    entry = links.pending_directory("等待同步", "linkpending:g")
    assert entry == {"id": "linkpending:g", "name": "等待同步", "order": 0, "kind": "normal", "items": []}
    assert links.pending_directory("x", "id", 3)["order"] == 3


def test_link_profile_and_locality():
    assert links.link_profile({"profileId": ""}) == ""
    assert links.link_profile({}) == ""
    assert links.link_profile(None) == ""
    assert links.link_profile({"profileId": "abc"}) == "abc"
    assert links.link_is_local({"profileId": ""}) is True
    assert links.link_is_local({"profileId": "abc"}) is False


def test_clean_name_override():
    assert links.clean_name_override("  x  ") == "x"
    assert links.clean_name_override("   ") is None
    assert links.clean_name_override("") is None
    assert links.clean_name_override(None) is None


def test_describe_link():
    assert links.describe_link(None) == {"kind": "none"}
    same = links.describe_link({"profileId": "", "groupId": "g", "directoryId": "d"})
    assert same["kind"] == "local"
    assert same["groupId"] == "g"
    other = links.describe_link({"profileId": "p", "groupId": "g"})
    assert other["kind"] == "cross-profile"
    assert other["directoryId"] is None


# --------------------------------------------------------------------------- #
# 6.2 mirroring helpers
# --------------------------------------------------------------------------- #

def test_mirror_items_reprefixes_and_reorders():
    owner = links.link_owner_key("directory", "dir_x")
    items = [
        {"id": "item_1", "name": "A", "path": "C:/a.txt", "type": "file", "order": 7},
        {"id": "linkitem:d:x:y", "name": "already mirrored"},
        "not a dict",
    ]
    mirrored = links.mirror_items(items, owner)
    assert [m["id"] for m in mirrored] == ["linkitem:d:dir_x:item_1"]
    assert mirrored[0]["order"] == 0
    assert mirrored[0]["path"] == "C:/a.txt"


def test_mirror_directory_carries_notes_fields():
    source = {
        "id": "dir_n", "name": "笔记", "order": 0, "kind": "notes",
        "note": "hello", "noteShowLineNumbers": True,
        "items": [{"id": "item_1", "name": "A"}],
    }
    mirrored = links.mirror_directory(source, links.link_owner_key("group", "g1"), 2)
    assert mirrored["kind"] == "notes"
    assert mirrored["items"] == []
    assert mirrored["note"] == "hello"
    assert mirrored["noteShowLineNumbers"] is True
    assert mirrored["order"] == 2
    assert mirrored["name"] == "笔记"
    assert mirrored["id"] == "linkdir:g:g1:dir_n"


def test_mirror_directory_name_override():
    source = {"id": "dir_1", "name": "源", "order": 0, "kind": "normal", "items": []}
    assert links.mirror_directory(source, "g:g1", 0, "  改名  ")["name"] == "改名"
    assert links.mirror_directory(source, "g:g1", 0, "   ")["name"] == "源"


def test_mirror_group_directories_skips_links_and_pending():
    source = {
        "id": "g1",
        "directories": [
            {"id": "dir_a", "name": "A", "order": 1, "kind": "normal", "items": []},
            {"id": "dir_b", "name": "B", "order": 0, "kind": "normal", "items": []},
            {"id": "dir_link", "name": "L", "order": 2, "kind": "link", "items": []},
            {"id": "linkpending:g1", "name": "P", "order": 3, "kind": "normal", "items": []},
            {"id": "dir_all", "name": "S", "order": 4, "kind": "all", "items": []},
        ],
    }
    mirrored = links.mirror_group_directories(source, "g:g1")
    assert names(mirrored) == ["B", "A"]
    assert [entry["order"] for entry in mirrored] == [0, 1]
    assert all(links.is_mirrored_directory_id(entry["id"]) for entry in mirrored)


# --------------------------------------------------------------------------- #
# 6.3 directory link
# --------------------------------------------------------------------------- #

def test_link_directory_mirrors_items(tmp_path):
    project = new_project(tmp_path)
    group = source_group(project)
    source = source_directory(project, group)
    catalog.add_group(project, "收藏")

    entry = links.link_directory(project, "收藏", "工作", "项目库")
    assert entry["kind"] == "link"
    assert entry["link"] == {"profileId": "", "groupId": group["id"], "directoryId": source["id"]}
    assert entry["linkKind"] == "normal"
    assert "linkNameOverride" not in entry
    assert names(entry["items"]) == ["A", "B"]
    assert all(links.is_mirrored_item_id(item["id"]) for item in entry["items"])
    assert entry["items"][0]["id"] == links.linked_item_id(links.link_owner_key("directory", entry["id"]), source["items"][0]["id"])


def test_link_directory_name_override_is_written_twice(tmp_path):
    project = new_project(tmp_path)
    source_group(project)
    catalog.add_group(project, "收藏")

    entry = links.link_directory(project, "收藏", "工作", "项目库", name="  镜像库  ")
    assert entry["name"] == "镜像库"
    assert entry["linkNameOverride"] == "镜像库"


def test_link_directory_kind_all_gathers_siblings(tmp_path):
    project = new_project(tmp_path)
    catalog.add_group(project, "工作")
    group = project.resolve_group("工作")
    catalog.add_directory(project, group["id"], "汇总", kind="all")
    catalog.add_directory(project, group["id"], "一")
    catalog.add_item(project, group["id"], "一", "A", "C:/x/a.txt")
    catalog.add_directory(project, group["id"], "二")
    catalog.add_item(project, group["id"], "二", "B", "C:/x/b.txt")
    catalog.add_group(project, "收藏")

    entry = links.link_directory(project, "收藏", "工作", "汇总")
    assert entry["linkKind"] == "all"
    assert names(entry["items"]) == ["A", "B"]
    assert source_directory(project, group, "汇总")["items"] == []


def test_link_directory_rejects_a_link_as_source(tmp_path):
    project = new_project(tmp_path)
    source_group(project)
    catalog.add_group(project, "收藏")
    first = links.link_directory(project, "收藏", "工作", "项目库")

    with pytest.raises(ProjectError) as excinfo:
        links.link_directory(project, "收藏", "收藏", first["id"])
    assert "Cannot link directory" in str(excinfo.value)
    assert "normal, notes, all" in str(excinfo.value)


# --------------------------------------------------------------------------- #
# 6.4 group link
# --------------------------------------------------------------------------- #

def test_link_group_mirrors_subdirectories(tmp_path):
    project = new_project(tmp_path)
    group = source_group(project)

    entry = links.link_group(project, "工作")
    assert entry["link"] == {"profileId": "", "groupId": group["id"]}
    assert names(entry["directories"]) == ["常用", "项目库"]
    assert all(links.is_mirrored_directory_id(item["id"]) for item in entry["directories"])
    assert names(entry["directories"][1]["items"]) == ["A", "B"]
    assert entry["name"] == "工作"
    assert "linkNameOverride" not in entry
    assert project.groups[-1] is entry


def test_link_group_custom_name(tmp_path):
    project = new_project(tmp_path)
    source_group(project)

    entry = links.link_group(project, "工作", name="工作的镜像")
    assert entry["name"] == "工作的镜像"
    assert entry["linkNameOverride"] == "工作的镜像"


def test_link_group_without_directories_gets_a_pending(tmp_path):
    project = new_project(tmp_path)
    catalog.add_group(project, "空组")
    empty = project.resolve_group("空组")
    catalog.delete_directory(project, empty["directories"][0]["id"], empty["id"], force=True)

    entry = links.link_group(project, "空组")
    assert [item["id"] for item in entry["directories"]] == ["linkpending:" + entry["id"]]
    assert entry["directories"][0]["name"] == links.PENDING_EMPTY_DIRECTORY_NAME


# --------------------------------------------------------------------------- #
# 6.5 materialise reasons and project sync
# --------------------------------------------------------------------------- #

def test_materialise_directory_reason_codes(tmp_path):
    project = new_project(tmp_path)
    group = {"id": "g", "name": "G", "order": 0, "directories": []}
    assert links.materialise_directory(project, group, {"id": "d", "items": []}) == (False, "not-a-link")
    cross = {"id": "d", "items": [], "link": {"profileId": "p", "groupId": "g", "directoryId": "d"}}
    assert links.materialise_directory(project, group, cross) == (False, "cross-profile")
    missing = {"id": "d", "items": [], "link": {"profileId": "", "groupId": "nope", "directoryId": "d"}}
    assert links.materialise_directory(project, group, missing) == (False, "unresolved")


def test_materialise_group_reason_codes(tmp_path):
    project = new_project(tmp_path)
    assert links.materialise_group(project, {"id": "g", "directories": []}) == (False, "not-a-link")
    cross = {"id": "g", "directories": [], "link": {"profileId": "p", "groupId": "g"}}
    assert links.materialise_group(project, cross) == (False, "cross-profile")
    missing = {"id": "g", "directories": [], "link": {"profileId": "", "groupId": "nope"}}
    assert links.materialise_group(project, missing) == (False, "unresolved")


def test_apply_links_is_idempotent(tmp_path):
    project = new_project(tmp_path)
    source_group(project)
    catalog.add_group(project, "收藏")
    links.link_directory(project, "收藏", "工作", "项目库")
    links.link_group(project, "工作", name="镜像组")

    first = links.apply_links(project)
    assert first["changed"] is False
    assert first["updated"] == []
    assert first["unresolved"] == []
    assert links.apply_links(project)["changed"] is False


def test_apply_links_propagates_source_changes(tmp_path):
    project = new_project(tmp_path)
    group = source_group(project)
    catalog.add_group(project, "收藏")
    entry = links.link_directory(project, "收藏", "工作", "项目库")

    catalog.add_item(project, group["id"], "项目库", "C", "C:/x/c.txt")
    result = links.apply_links(project)
    assert result["changed"] is True
    assert result["updated"] == ["收藏 / 项目库"]
    assert names(entry["items"]) == ["A", "B", "C"]
    assert [item["order"] for item in entry["items"]] == [0, 1, 2]


def test_apply_links_keeps_local_items(tmp_path):
    project = new_project(tmp_path)
    source_group(project)
    catalog.add_group(project, "收藏")
    entry = links.link_directory(project, "收藏", "工作", "项目库")

    entry["items"].append({"id": "item_local", "name": "本地", "path": "C:/local.txt", "type": "file", "order": 99})
    links.apply_links(project)
    assert names(entry["items"]) == ["A", "B", "本地"]
    assert entry["items"][-1]["order"] == 2


def test_apply_links_reports_unresolved(tmp_path):
    project = new_project(tmp_path)
    source_group(project)
    catalog.add_group(project, "收藏")
    entry = links.link_directory(project, "收藏", "工作", "项目库")

    entry["link"]["directoryId"] = "dir_missing"
    result = links.apply_links(project)
    assert result["changed"] is False
    assert result["unresolved"] == ["收藏 / 项目库"]


def test_apply_links_ignores_cross_profile_links(tmp_path):
    project = new_project(tmp_path)
    source_group(project)
    catalog.add_group(project, "收藏")
    entry = links.link_directory(project, "收藏", "工作", "项目库")

    entry["link"]["profileId"] = "another-profile"
    result = links.apply_links(project)
    assert result["changed"] is False
    assert result["unresolved"] == []
    assert names(entry["items"]) == ["A", "B"]


def test_links_survive_save_and_load(tmp_path):
    project = new_project(tmp_path)
    group = source_group(project)
    catalog.add_group(project, "收藏")
    entry = links.link_directory(project, "收藏", "工作", "项目库", name="镜像库")
    project.save()

    reloaded = YueProject.load(project.path)
    target = [item for item in reloaded.resolve_group("收藏")["directories"] if item["id"] == entry["id"]][0]
    assert target["kind"] == "link"
    assert target["linkKind"] == "normal"
    assert target["linkNameOverride"] == "镜像库"
    assert target["link"]["groupId"] == group["id"]
    assert names(target["items"]) == ["A", "B"]


# --------------------------------------------------------------------------- #
# 6.6 item add --create
# --------------------------------------------------------------------------- #

def test_add_item_create_missing_builds_the_tree(tmp_path):
    project = new_project(tmp_path)
    item = catalog.add_item(project, "新组", "新目录", "名字", "C:/x/a.txt", create_missing=True)

    group = project.resolve_group("新组")
    assert "新目录" in names(group["directories"])
    directory = project.resolve_directory(group["id"], "新目录")[1]
    assert [entry["id"] for entry in directory["items"]] == [item["id"]]


def test_add_item_create_missing_reuses_default_directory(tmp_path):
    project = new_project(tmp_path)
    item = catalog.add_item(project, "新组", None, "名字", "C:/x/a.txt", create_missing=True)

    group = project.resolve_group("新组")
    assert names(group["directories"]) == [catalog.DEFAULT_DIRECTORY_NAME]
    assert [entry["id"] for entry in group["directories"][0]["items"]] == [item["id"]]


def test_add_item_without_create_still_fails(tmp_path):
    project = new_project(tmp_path)
    with pytest.raises(NotFound) as excinfo:
        catalog.add_item(project, "新组", "新目录", "名字", "C:/x/a.txt")
    assert "Pass --create" in str(excinfo.value)


def test_ensure_scope_reuses_an_existing_group(tmp_path):
    project = new_project(tmp_path)
    group = source_group(project)

    scoped_group, scoped_directory = catalog.ensure_scope(project, "工作", None)
    assert scoped_group["id"] == group["id"]
    assert scoped_directory["name"] == catalog.DEFAULT_DIRECTORY_NAME


# --------------------------------------------------------------------------- #
# 6.7 the CLI wiring
# --------------------------------------------------------------------------- #

def test_cli_directory_link_and_sync(tmp_path):
    config = tmp_path / "cfg.json"
    cli_json(["project", "init"], config)
    cli_json(["group", "add", "工作", "--directory", "项目库"], config)
    cli_json(["group", "add", "收藏"], config)
    cli_json(["item", "add", "C:/x/a.txt", "--group", "工作", "--directory", "项目库", "--name", "A"], config)

    _result, entry = cli_json(["directory", "link", "项目库", "--source-group", "工作", "--group", "收藏"], config)
    assert entry["kind"] == "link"
    assert names(entry["items"]) == ["A"]

    _result, payload = cli_json(["project", "sync"], config)
    assert payload["changed"] is False
    _result, report = cli_json(["project", "validate"], config)
    assert report["ok"] is True


def test_cli_group_link(tmp_path):
    config = tmp_path / "cfg.json"
    cli_json(["project", "init"], config)
    cli_json(["group", "add", "工作"], config)
    cli_json(["item", "add", "C:/x/a.txt", "--group", "工作"], config)

    _result, entry = cli_json(["group", "link", "工作", "--name", "工作镜像"], config)
    assert entry["linkNameOverride"] == "工作镜像"
    assert names(entry["directories"]) == ["常用"]
    assert names(entry["directories"][0]["items"]) == ["a"]


def test_cli_item_add_create(tmp_path):
    config = tmp_path / "cfg.json"
    cli_json(["project", "init"], config)

    _result, item = cli_json(["item", "add", "C:/x/a.txt", "--group", "新组", "--directory", "新目录", "--create"], config)
    assert item["name"] == "a"

    _result, groups = cli_json(["project", "get", "groups"], config)
    created = [group for group in groups if group["name"] == "新组"]
    assert len(created) == 1
    assert "新目录" in names(created[0]["directories"])


def test_cli_item_add_without_create_fails(tmp_path):
    from click.testing import CliRunner
    from cli_anything.yuelauncher.yuelauncher_cli import cli

    config = tmp_path / "cfg.json"
    cli_json(["project", "init"], config)
    result = CliRunner().invoke(cli, ["-p", str(config), "item", "add", "C:/x/a.txt", "--group", "不存在"])
    assert result.exit_code != 0


def test_cli_project_set_dot_path(tmp_path):
    config = tmp_path / "cfg.json"
    cli_json(["project", "init"], config)

    _result, payload = cli_json(["project", "set", "display.gridColumns", "6"], config)
    assert payload["path"] == "display.gridColumns"
    assert payload["value"] == 6
    assert payload["section"]["gridColumns"] == 6
    assert "viewMode" in payload["section"]

    _result, display = cli_json(["project", "get", "display"], config)
    assert display["gridColumns"] == 6


def test_cli_project_set_dot_path_needs_an_object(tmp_path):
    from click.testing import CliRunner
    from cli_anything.yuelauncher.yuelauncher_cli import cli

    config = tmp_path / "cfg.json"
    cli_json(["project", "init"], config)
    result = CliRunner().invoke(cli, ["-p", str(config), "project", "set", "theme.mode", json.dumps("light")])
    text = result.output + getattr(result, "stderr", "")
    assert result.exit_code != 0
    assert "not an object" in text


def test_cli_project_set_unknown_key_fails(tmp_path):
    from click.testing import CliRunner
    from cli_anything.yuelauncher.yuelauncher_cli import cli

    config = tmp_path / "cfg.json"
    cli_json(["project", "init"], config)
    result = CliRunner().invoke(cli, ["-p", str(config), "project", "set", "nope", "1"])
    assert result.exit_code != 0
