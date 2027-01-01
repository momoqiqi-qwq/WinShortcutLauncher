"""Yue Launcher CLI — Click command groups plus a REPL that is the default entry.

Command groups follow the logical domains of the app:
  project   the config document itself (init / info / check / diff / path)
  group     sidebar groups
  directory directories inside a group
  item      the shortcuts
  launch    run a target through the real Windows shell
  export    dump config / markdown / html / single group
  app       the GUI executable and the backend bridge

Every command supports --json so an agent can act on structured data instead of
scraping human-readable text.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

import click

from . import __version__
from .core import catalog
from .core import export as export_mod
from .core import links as links_mod
from .core import plugin as plugin_mod
from .core import session
from .core.project import (
    CONFIG_KEYS,
    DEFAULT_CONFIG_NAME,
    DIRECTORY_KINDS,
    ITEM_TYPES,
    SORT_MODES,
    NotFound,
    ProjectError,
    YueProject,
)
from .utils import yuelauncher_backend as backend

try:
    from .utils.repl_skin import ReplSkin
except Exception:  # pragma: no cover - skin is vendored, but never block the CLI
    ReplSkin = None  # type: ignore

SOFTWARE = "yue-launcher"
VERSION = __version__


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #

def _emit(payload: Any, as_json: bool, human: str) -> None:
    if as_json:
        click.echo(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        click.echo(human)


def _load(ctx: click.Context) -> YueProject:
    path = ctx.obj.get("project") if ctx.obj else None
    resolved = YueProject.resolve_path(path)
    return YueProject.load(resolved)


def _save(project: YueProject, ctx: click.Context) -> Path:
    target = project.save()
    if ctx.obj is not None:
        ctx.obj["project"] = str(target)
    session.remember_project(target)
    return target


def _skin() -> Any:
    if ReplSkin is None:
        return None
    return ReplSkin(SOFTWARE, VERSION)


# --------------------------------------------------------------------------- #
# root group
# --------------------------------------------------------------------------- #

@click.group(invoke_without_command=True, context_settings={"help_option_names": ["-h", "--help"]})
@click.option("--project", "-p", "project", default=None,
              help="Path to the config JSON. Defaults to $YUE_LAUNCHER_CONFIG, then ./" + DEFAULT_CONFIG_NAME + ".")
@click.option("--json", "as_json", is_flag=True, help="Machine-readable output.")
@click.version_option(VERSION, "-V", "--version", prog_name="yue-launcher")
@click.pass_context
def cli(ctx: click.Context, project: Optional[str], as_json: bool) -> None:
    """Yue Launcher CLI — inspect and edit the launcher config, and launch its targets."""
    ctx.ensure_object(dict)
    ctx.obj["project"] = project
    ctx.obj["json"] = as_json
    if ctx.invoked_subcommand is None:
        ctx.invoke(repl, project_path=project)


def _is_json(ctx: click.Context) -> bool:
    return bool(ctx.obj and ctx.obj.get("json"))


# --------------------------------------------------------------------------- #
# project
# --------------------------------------------------------------------------- #

@cli.group()
def project() -> None:
    """The config document: create, inspect, validate, compare."""


@project.command("init")
@click.option("--force", is_flag=True, help="Overwrite an existing file.")
@click.pass_context
def project_init(ctx: click.Context, force: bool) -> None:
    """Create a fresh config file with the shipped defaults."""
    target = YueProject.resolve_path(ctx.obj.get("project"))
    if target.exists() and not force:
        raise click.ClickException(
            "File already exists: " + str(target) + " (pass --force to overwrite)"
        )
    created = YueProject.new(target)
    created.save()
    session.remember_project(target)
    _emit({"created": str(target), "groups": len(created.groups)},
          _is_json(ctx), "Created " + str(target) + " with " + str(len(created.groups)) + " groups")


@project.command("info")
@click.pass_context
def project_info(ctx: click.Context) -> None:
    """Show path, theme and counts."""
    proj = _load(ctx)
    stats = proj.stats()
    lines = [
        "path        " + str(stats["path"]),
        "theme       " + str(stats["theme"]),
        "groups      " + str(stats["groups"]),
        "directories " + str(stats["directories"]),
        "items       " + str(stats["items"]),
        "pinned      " + str(stats["pinned"]),
    ]
    if stats["items_by_type"]:
        lines.append("by type     " + ", ".join(k + "=" + str(v) for k, v in stats["items_by_type"].items()))
    _emit(stats, _is_json(ctx), chr(10).join(lines))


@project.command("path")
@click.pass_context
def project_path(ctx: click.Context) -> None:
    """Print the resolved config path and whether it exists."""
    target = YueProject.resolve_path(ctx.obj.get("project"))
    payload = {"path": str(target), "exists": target.exists()}
    _emit(payload, _is_json(ctx), str(target) + ("" if target.exists() else "  (missing)"))


@project.command("check")
@click.option("--prune", is_flag=True, help="Delete items whose target no longer exists.")
@click.pass_context
def project_check(ctx: click.Context, prune: bool) -> None:
    """List items pointing at missing files/folders."""
    proj = _load(ctx)
    missing = catalog.check_paths(proj)
    if prune and missing:
        ids = [entry["id"] for entry in missing]
        catalog.delete_items(proj, ids)
        _save(proj, ctx)
    payload = {"missing": len(missing), "items": missing, "pruned": bool(prune and missing)}
    if _is_json(ctx):
        _emit(payload, True, "")
        return
    if not missing:
        click.echo("All file and folder targets exist.")
        return
    for entry in missing:
        click.echo("  " + entry["name"] + "  [" + entry["type"] + "]  " + entry["path"])
    click.echo("")
    click.echo(str(len(missing)) + " missing target(s)" + (" — removed" if prune else ""))


@project.command("keys")
@click.pass_context
def project_keys(ctx: click.Context) -> None:
    """List the config's top-level keys."""
    proj = _load(ctx)
    present = [key for key in CONFIG_KEYS if key in proj.data]
    payload = {"keys": present, "all": list(CONFIG_KEYS)}
    _emit(payload, _is_json(ctx), chr(10).join(present))


@project.command("get")
@click.argument("key")
@click.pass_context
def project_get(ctx: click.Context, key: str) -> None:
    """Print one top-level config value (theme, display, behavior, ...)."""
    proj = _load(ctx)
    if key not in proj.data:
        raise click.ClickException(
            "Unknown key '" + key + "'. Known: " + ", ".join(CONFIG_KEYS)
        )
    value = proj.data[key]
    _emit(value, _is_json(ctx), json.dumps(value, ensure_ascii=False, indent=2))


@project.command("set")
@click.argument("key")
@click.argument("value")
@click.option("--merge", is_flag=True)
@click.pass_context
def project_set(ctx: click.Context, key: str, value: str, merge: bool) -> None:
    """Set a config value; "theme.mode" edits one leaf and keeps the rest."""
    proj = _load(ctx)
    head, _, rest = key.partition(".")
    if head not in CONFIG_KEYS:
        raise click.ClickException("Unknown key '" + head + "'. Known: " + ", ".join(CONFIG_KEYS))
    parsed: Any
    try:
        parsed = json.loads(value)
    except json.JSONDecodeError:
        parsed = value
    if not rest and not merge:
        proj.data[head] = parsed
        _save(proj, ctx)
        _emit({head: parsed}, _is_json(ctx),
              head + " = " + json.dumps(parsed, ensure_ascii=False))
        return
    node = proj.data.get(head)
    if node is None:
        node = {}
        proj.data[head] = node
    if not isinstance(node, dict):
        raise click.ClickException(
            "Key '" + head + "' holds a " + type(node).__name__
            + ", not an object; set '" + head + "' without a dot path to replace it")
    if not rest:
        node.update(parsed if isinstance(parsed, dict) else {head: parsed})
        _save(proj, ctx)
        _emit({head: node}, _is_json(ctx),
              head + " = " + json.dumps(node, ensure_ascii=False))
        return
    segments = rest.split(".")
    cursor: Dict[str, Any] = node
    for segment in segments[:-1]:
        nxt = cursor.get(segment)
        if nxt is None:
            nxt = {}
            cursor[segment] = nxt
        elif not isinstance(nxt, dict):
            raise click.ClickException(
                "Cannot descend into '" + segment + "' of '" + key + "': it holds a "
                + type(nxt).__name__ + ", not an object")
        cursor = nxt
    cursor[segments[-1]] = parsed
    _save(proj, ctx)
    _emit({"path": key, "value": parsed, "section": proj.data[head]},
          _is_json(ctx), key + " = " + json.dumps(parsed, ensure_ascii=False))


@project.command("sync")
@click.pass_context
def project_sync(ctx: click.Context) -> None:
    """Re-materialise linked groups and directories from their sources."""
    proj = _load(ctx)
    result = links_mod.apply_links(proj)
    if result["changed"]:
        _save(proj, ctx)
    human = ("Refreshed " + str(len(result["updated"])) + " link(s), "
             + str(len(result["unresolved"])) + " unresolved")
    for label in result["updated"]:
        human += chr(10) + "  ~ " + label
    for label in result["unresolved"]:
        human += chr(10) + "  ? " + label
    _emit(result, _is_json(ctx), human)


@project.command("validate")
@click.pass_context
def project_validate(ctx: click.Context) -> None:
    """Check the document for structural problems the GUI would choke on."""
    proj = _load(ctx)
    problems: List[str] = []
    seen_ids: Dict[str, str] = {}
    for group in proj.groups:
        if not group["directories"]:
            problems.append("group '" + group["name"] + "' has no directories")
        for directory in group["directories"]:
            if directory.get("kind") not in DIRECTORY_KINDS:
                problems.append("directory '" + directory["name"] + "' has unknown kind")
            if directory.get("kind", "normal") not in ("normal", "link") and directory["items"]:
                problems.append("non-normal directory '" + directory["name"] + "' holds items")
            for item in directory["items"]:
                if item["id"] in seen_ids:
                    problems.append("duplicate id " + item["id"])
                seen_ids[item["id"]] = item["name"]
                if item["type"] not in ITEM_TYPES:
                    problems.append("item '" + item["name"] + "' has unknown type")
    payload = {"ok": not problems, "problems": problems}
    _emit(payload, _is_json(ctx),
          "OK" if not problems else chr(10).join("- " + p for p in problems))


# --------------------------------------------------------------------------- #
# group
# --------------------------------------------------------------------------- #

@cli.group()
def group() -> None:
    """Sidebar groups."""


@group.command("list")
@click.option("--items/--no-items", default=False, help="Include items in the listing.")
@click.pass_context
def group_list(ctx: click.Context, items: bool) -> None:
    """List groups with their directories."""
    proj = _load(ctx)
    tree = catalog.list_tree(proj, include_items=items)
    if _is_json(ctx):
        _emit(tree, True, "")
        return
    for entry in tree:
        click.echo(entry["name"] + "  (" + entry["id"] + ")")
        for directory in entry["directories"]:
            click.echo("  - " + directory["name"] + " [" + directory["kind"] + "] " + str(directory["count"]))
            if items:
                for item in directory.get("items", []):
                    click.echo("      * " + item["name"] + "  " + item["path"])


@group.command("add")
@click.argument("name")
@click.option("--directory", "directory_name", default="常用", help="Name of the first directory.")
@click.pass_context
def group_add(ctx: click.Context, name: str, directory_name: str) -> None:
    """Add a group (it always starts with one directory)."""
    proj = _load(ctx)
    created = catalog.add_group(proj, name, directory_name)
    _save(proj, ctx)
    _emit(created, _is_json(ctx), "Added group '" + created["name"] + "' (" + created["id"] + ")")


@group.command("rename")
@click.argument("ref")
@click.argument("new_name")
@click.pass_context
def group_rename(ctx: click.Context, ref: str, new_name: str) -> None:
    """Rename a group by id or name."""
    proj = _load(ctx)
    updated = catalog.rename_group(proj, ref, new_name)
    _save(proj, ctx)
    _emit(updated, _is_json(ctx), "Renamed to '" + updated["name"] + "'")


@group.command("delete")
@click.argument("ref")
@click.option("--force", is_flag=True, help="Delete even if it still holds items.")
@click.pass_context
def group_delete(ctx: click.Context, ref: str, force: bool) -> None:
    """Delete a group."""
    proj = _load(ctx)
    result = catalog.delete_group(proj, ref, force=force)
    _save(proj, ctx)
    _emit(result, _is_json(ctx), "Deleted group '" + result["name"] + "' (" + str(result["items"]) + " items)")


@group.command("move")
@click.argument("ref")
@click.argument("position", type=int)
@click.pass_context
def group_move(ctx: click.Context, ref: str, position: int) -> None:
    """Move a group to a 0-based position."""
    proj = _load(ctx)
    moved = catalog.move_group(proj, ref, position)
    _save(proj, ctx)
    _emit(moved, _is_json(ctx), "Moved '" + moved["name"] + "' to position " + str(moved["order"]))


@group.command("merge")
@click.argument("source")
@click.argument("target")
@click.pass_context
def group_merge(ctx: click.Context, source: str, target: str) -> None:
    """Merge one group's directories into another and drop the empty source."""
    proj = _load(ctx)
    result = catalog.merge_group(proj, source, target)
    _save(proj, ctx)
    _emit(result, _is_json(ctx),
          "Merged '" + result["merged"] + "' into '" + result["into"] + "' (" + str(result["directories"]) + " directories)")


@group.command("link")
@click.argument("source")
@click.option("--name", default=None, help="Rename the linked group locally.")
@click.pass_context
def group_link(ctx: click.Context, source: str, name: Optional[str]) -> None:
    """Create a linked parent group that mirrors another group of this config."""
    proj = _load(ctx)
    try:
        entry = links_mod.link_group(proj, source, name=name)
    except (NotFound, ProjectError) as exc:
        raise click.ClickException(str(exc))
    _save(proj, ctx)
    count = len(entry.get("directories") or [])
    _emit(entry, _is_json(ctx),
          "Linked group '" + entry["name"] + "' (" + str(count) + " directories)")


# --------------------------------------------------------------------------- #
# directory
# --------------------------------------------------------------------------- #

@cli.group()
def directory() -> None:
    """Directories inside a group."""


@directory.command("add")
@click.argument("name")
@click.option("--group", "group_ref", default=None, help="Target group (defaults to the first).")
@click.option("--kind", type=click.Choice(DIRECTORY_KINDS), default="normal")
@click.pass_context
def directory_add(ctx: click.Context, name: str, group_ref: Optional[str], kind: str) -> None:
    """Add a directory to a group."""
    proj = _load(ctx)
    created = catalog.add_directory(proj, group_ref, name, kind)
    _save(proj, ctx)
    _emit(created, _is_json(ctx), "Added directory '" + created["name"] + "' (" + created["id"] + ")")


@directory.command("list")
@click.option("--group", "group_ref", default=None)
@click.pass_context
def directory_list(ctx: click.Context, group_ref: Optional[str]) -> None:
    """List the directories of one group."""
    proj = _load(ctx)
    target = proj.resolve_group(group_ref)
    rows = [{"id": d["id"], "name": d["name"], "kind": d.get("kind", "normal"), "count": len(d["items"])}
            for d in target["directories"]]
    if _is_json(ctx):
        _emit({"group": target["name"], "directories": rows}, True, "")
        return
    click.echo(target["name"])
    for row in rows:
        click.echo("  " + row["name"] + "  [" + row["kind"] + "]  " + str(row["count"]) + " items  " + row["id"])


@directory.command("rename")
@click.argument("ref")
@click.argument("new_name")
@click.option("--group", "group_ref", default=None)
@click.pass_context
def directory_rename(ctx: click.Context, ref: str, new_name: str, group_ref: Optional[str]) -> None:
    """Rename a directory."""
    proj = _load(ctx)
    updated = catalog.rename_directory(proj, ref, new_name, group_ref)
    _save(proj, ctx)
    _emit(updated, _is_json(ctx), "Renamed to '" + updated["name"] + "'")


@directory.command("delete")
@click.argument("ref")
@click.option("--group", "group_ref", default=None)
@click.option("--force", is_flag=True)
@click.pass_context
def directory_delete(ctx: click.Context, ref: str, group_ref: Optional[str], force: bool) -> None:
    """Delete a directory."""
    proj = _load(ctx)
    result = catalog.delete_directory(proj, ref, group_ref, force=force)
    _save(proj, ctx)
    _emit(result, _is_json(ctx), "Deleted directory '" + result["name"] + "'")


@directory.command("move")
@click.argument("ref")
@click.argument("target_group")
@click.option("--position", type=int, default=None)
@click.pass_context
def directory_move(ctx: click.Context, ref: str, target_group: str, position: Optional[int]) -> None:
    """Move a directory into another group."""
    proj = _load(ctx)
    moved = catalog.move_directory(proj, ref, target_group, position)
    _save(proj, ctx)
    _emit(moved, _is_json(ctx), "Moved '" + moved["name"] + "'")


@directory.command("note")
@click.argument("ref")
@click.argument("text")
@click.option("--group", "group_ref", default=None)
@click.pass_context
def directory_note(ctx: click.Context, ref: str, text: str, group_ref: Optional[str]) -> None:
    """Set a notes directory's text (marks it kind='notes')."""
    proj = _load(ctx)
    updated = catalog.set_directory_note(proj, ref, text, group_ref)
    _save(proj, ctx)
    _emit(updated, _is_json(ctx), "Note saved to '" + updated["name"] + "'")


@directory.command("link")
@click.argument("source")
@click.option("--source-group", "source_group_ref", default=None, help="Group that owns the source directory.")
@click.option("--group", "group_ref", default=None, help="Group that receives the link (defaults to the first).")
@click.option("--name", default=None, help="Rename the linked directory locally.")
@click.pass_context
def directory_link(ctx: click.Context, source: str, source_group_ref: Optional[str],
                   group_ref: Optional[str], name: Optional[str]) -> None:
    """Create a linked directory that mirrors a directory of this config."""
    proj = _load(ctx)
    try:
        entry = links_mod.link_directory(proj, group_ref, source_group_ref, source, name=name)
    except (NotFound, ProjectError) as exc:
        raise click.ClickException(str(exc))
    _save(proj, ctx)
    count = len(entry.get("items") or [])
    _emit(entry, _is_json(ctx),
          "Linked directory '" + entry["name"] + "' (" + str(count) + " items)")


# --------------------------------------------------------------------------- #
# item
# --------------------------------------------------------------------------- #

@cli.group()
def item() -> None:
    """Shortcuts: add, update, move, sort, search."""


@item.command("list")
@click.option("--group", "group_ref", default=None)
@click.option("--directory", "dir_ref", default=None)
@click.pass_context
def item_list(ctx: click.Context, group_ref: Optional[str], dir_ref: Optional[str]) -> None:
    """List items in one directory (or everywhere when no scope is given)."""
    proj = _load(ctx)
    if group_ref or dir_ref:
        grp, dirn = proj.resolve_directory(group_ref, dir_ref)
        rows = [{"id": i["id"], "name": i["name"], "type": i["type"], "path": i["path"]}
                for i in dirn["items"]]
        scope = grp["name"] + " / " + dirn["name"]
    else:
        rows = [{"id": i["id"], "name": i["name"], "type": i["type"], "path": i["path"],
                 "group": g["name"], "directory": d["name"]}
                for g, d, i in proj.iter_items()]
        scope = "all"
    if _is_json(ctx):
        _emit({"scope": scope, "items": rows}, True, "")
        return
    click.echo(scope + "  (" + str(len(rows)) + ")")
    for row in rows:
        click.echo("  " + row["name"] + "  [" + row["type"] + "]  " + row["path"])


@item.command("add")
@click.argument("path")
@click.option("--name", default=None, help="Display name (defaults to the file stem).")
@click.option("--type", "item_type", type=click.Choice(ITEM_TYPES), default=None)
@click.option("--group", "group_ref", default=None)
@click.option("--directory", "dir_ref", default=None)
@click.option("--allow-duplicate", is_flag=True)
@click.option("--create", "create_missing", is_flag=True, help="Create the group/directory if it does not exist.")
@click.option("--pin", is_flag=True)
@click.pass_context
def item_add(ctx: click.Context, path: str, name: Optional[str], item_type: Optional[str],
             group_ref: Optional[str], dir_ref: Optional[str],
             allow_duplicate: bool, create_missing: bool, pin: bool) -> None:
    """Add one shortcut to a directory."""
    proj = _load(ctx)
    extra = {"pinned": True} if pin else None
    created = catalog.add_item(proj, group_ref, dir_ref, name or "", path, item_type,
                               allow_duplicate=allow_duplicate, create_missing=create_missing,
                               extra=extra)
    _save(proj, ctx)
    _emit(created, _is_json(ctx),
          "Added '" + created["name"] + "' (" + created["type"] + ") -> " + created["path"])


@item.command("add-many")
@click.argument("paths", nargs=-1, required=True)
@click.option("--group", "group_ref", default=None)
@click.option("--directory", "dir_ref", default=None)
@click.option("--allow-duplicate", is_flag=True)
@click.option("--create", "create_missing", is_flag=True, help="Create the group/directory if it does not exist.")
@click.pass_context
def item_add_many(ctx: click.Context, paths, group_ref: Optional[str],
                  dir_ref: Optional[str], allow_duplicate: bool, create_missing: bool) -> None:
    """Add several shortcuts in one pass; duplicates are reported, not fatal."""
    proj = _load(ctx)
    added, skipped = [], []
    for raw in paths:
        try:
            created = catalog.add_item(proj, group_ref, dir_ref, "", raw, None,
                                       allow_duplicate=allow_duplicate)
            added.append({"id": created["id"], "name": created["name"], "path": created["path"]})
        except ProjectError as exc:
            skipped.append({"path": raw, "reason": str(exc)})
    if added:
        _save(proj, ctx)
    payload = {"added": added, "skipped": skipped}
    _emit(payload, _is_json(ctx),
          "Added " + str(len(added)) + ", skipped " + str(len(skipped)))


@item.command("show")
@click.argument("ref")
@click.option("--group", "group_ref", default=None)
@click.option("--directory", "dir_ref", default=None)
@click.pass_context
def item_show(ctx: click.Context, ref: str, group_ref: Optional[str], dir_ref: Optional[str]) -> None:
    """Print one item's full record."""
    proj = _load(ctx)
    grp, dirn, found = proj.resolve_item(ref, group_ref, dir_ref)
    payload = dict(found)
    payload["_group"] = grp["name"]
    payload["_directory"] = dirn["name"]
    _emit(payload, _is_json(ctx), json.dumps(found, ensure_ascii=False, indent=2))


@item.command("update")
@click.argument("ref")
@click.option("--name", default=None)
@click.option("--path", "new_path", default=None)
@click.option("--type", "new_type", type=click.Choice(ITEM_TYPES), default=None)
@click.option("--icon", default=None)
@click.option("--color", default=None)
@click.option("--label-lines", type=int, default=None)
@click.option("--group", "group_ref", default=None)
@click.option("--directory", "dir_ref", default=None)
@click.pass_context
def item_update(ctx: click.Context, ref: str, name: Optional[str], new_path: Optional[str],
                new_type: Optional[str], icon: Optional[str], color: Optional[str],
                label_lines: Optional[int], group_ref: Optional[str], dir_ref: Optional[str]) -> None:
    """Change fields of one item."""
    proj = _load(ctx)
    updated = catalog.update_item(
        proj, ref, group_ref, dir_ref,
        name=name, path=new_path, type=new_type, icon=icon, color=color, labelLines=label_lines,
    )
    _save(proj, ctx)
    _emit(updated, _is_json(ctx), "Updated '" + updated["name"] + "'")


@item.command("delete")
@click.argument("refs", nargs=-1, required=True)
@click.option("--group", "group_ref", default=None)
@click.option("--directory", "dir_ref", default=None)
@click.pass_context
def item_delete(ctx: click.Context, refs, group_ref: Optional[str], dir_ref: Optional[str]) -> None:
    """Delete one or more items by id or name."""
    proj = _load(ctx)
    result = catalog.delete_items(proj, list(refs), group_ref, dir_ref)
    _save(proj, ctx)
    _emit(result, _is_json(ctx), "Deleted " + str(result["deleted"]) + " item(s)")


@item.command("move")
@click.argument("ref")
@click.option("--to-group", "target_group", default=None)
@click.option("--to-directory", "target_dir", default=None)
@click.option("--position", type=int, default=None)
@click.option("--group", "source_group", default=None)
@click.option("--directory", "source_dir", default=None)
@click.pass_context
def item_move(ctx: click.Context, ref: str, target_group: Optional[str], target_dir: Optional[str],
              position: Optional[int], source_group: Optional[str], source_dir: Optional[str]) -> None:
    """Move an item to another directory."""
    proj = _load(ctx)
    moved = catalog.move_item(proj, ref, target_group, target_dir, position, source_group, source_dir)
    _save(proj, ctx)
    _emit(moved, _is_json(ctx), "Moved '" + moved["name"] + "'")


@item.command("reorder")
@click.option("--directory", "dir_ref", required=True)
@click.option("--group", "group_ref", default=None)
@click.argument("ids", nargs=-1, required=True)
@click.pass_context
def item_reorder(ctx: click.Context, dir_ref: str, group_ref: Optional[str], ids) -> None:
    """Set the explicit order of a directory's items."""
    proj = _load(ctx)
    result = catalog.reorder_items(proj, dir_ref, list(ids), group_ref)
    _save(proj, ctx)
    _emit(result, _is_json(ctx), "Reordered " + result["directory"])


@item.command("sort")
@click.option("--directory", "dir_ref", required=True)
@click.option("--mode", type=click.Choice(SORT_MODES), required=True)
@click.option("--group", "group_ref", default=None)
@click.pass_context
def item_sort(ctx: click.Context, dir_ref: str, mode: str, group_ref: Optional[str]) -> None:
    """Sort a directory by name / type / recent / frequent."""
    proj = _load(ctx)
    result = catalog.sort_items(proj, dir_ref, mode, group_ref)
    _save(proj, ctx)
    _emit(result, _is_json(ctx), "Sorted " + result["directory"] + " by " + mode)


@item.command("pin")
@click.argument("ref")
@click.option("--off", is_flag=True, help="Unpin instead of pin.")
@click.pass_context
def item_pin(ctx: click.Context, ref: str, off: bool) -> None:
    """Pin or unpin an item."""
    proj = _load(ctx)
    updated = catalog.toggle_pin(proj, ref, pinned=False if off else True)
    _save(proj, ctx)
    _emit(updated, _is_json(ctx),
          ("Unpinned " if off else "Pinned ") + updated["name"])


@item.command("find")
@click.argument("query")
@click.option("--limit", type=int, default=50)
@click.pass_context
def item_find(ctx: click.Context, query: str, limit: int) -> None:
    """Search names and paths across every directory."""
    proj = _load(ctx)
    hits = catalog.find_items(proj, query, limit)
    if _is_json(ctx):
        _emit({"query": query, "hits": hits}, True, "")
        return
    if not hits:
        click.echo("No match for '" + query + "'")
        return
    for hit in hits:
        click.echo("  " + hit["name"] + "  [" + hit["type"] + "]  " + hit["group"] + " / "
                   + hit["directory"] + "  " + hit["path"])


# --------------------------------------------------------------------------- #
# launch
# --------------------------------------------------------------------------- #

@cli.group()
def launch() -> None:
    """Run a shortcut through the real Windows shell."""


@launch.command("item")
@click.argument("ref")
@click.option("--group", "group_ref", default=None)
@click.option("--directory", "dir_ref", default=None)
@click.option("--dry-run", is_flag=True, help="Report what would happen without opening anything.")
@click.pass_context
def launch_item(ctx: click.Context, ref: str, group_ref: Optional[str],
                dir_ref: Optional[str], dry_run: bool) -> None:
    """Open one shortcut's target."""
    proj = _load(ctx)
    grp, dirn, found = proj.resolve_item(ref, group_ref, dir_ref)
    try:
        result = backend.launch_target(found["type"], found["path"], dry_run=dry_run)
    except backend.BackendError as exc:
        raise click.ClickException(str(exc))
    result["item"] = found["name"]
    _emit(result, _is_json(ctx), ("[dry-run] " if dry_run else "Launched ") + found["name"])


@launch.command("directory")
@click.option("--group", "group_ref", default=None)
@click.option("--directory", "dir_ref", default=None)
@click.option("--limit", type=int, default=0, help="Cap how many items launch (0 = all).")
@click.option("--dry-run", is_flag=True)
@click.pass_context
def launch_directory(ctx: click.Context, group_ref: Optional[str], dir_ref: Optional[str],
                     limit: int, dry_run: bool) -> None:
    """Launch every item of one directory in order."""
    proj = _load(ctx)
    grp, dirn = proj.resolve_directory(group_ref, dir_ref)
    targets = dirn["items"] if not limit else dirn["items"][:limit]
    done, failed = [], []
    for entry in targets:
        try:
            backend.launch_target(entry["type"], entry["path"], dry_run=dry_run)
            done.append(entry["name"])
        except backend.BackendError as exc:
            failed.append({"name": entry["name"], "reason": str(exc)})
    payload = {"directory": dirn["name"], "launched": done, "failed": failed, "dry_run": dry_run}
    _emit(payload, _is_json(ctx),
          "Launched " + str(len(done)) + " of " + str(len(targets)) + " in " + dirn["name"])


# --------------------------------------------------------------------------- #
# export
# --------------------------------------------------------------------------- #

@cli.group()
def export() -> None:
    """Write the config or a readable listing to disk."""

@export.command("config")
@click.argument("target")
@click.option("--compact", is_flag=True, help="Minified JSON.")
@click.pass_context
def export_config(ctx: click.Context, target: str, compact: bool) -> None:
    """Copy the config JSON to another path."""
    proj = _load(ctx)
    written = export_mod.export_config(proj, Path(target), pretty=not compact)
    _emit({"written": str(written)}, _is_json(ctx), "Wrote " + str(written))


@export.command("group")
@click.argument("ref")
@click.argument("target")
@click.pass_context
def export_group(ctx: click.Context, ref: str, target: str) -> None:
    """Export one group as a portable JSON file."""
    proj = _load(ctx)
    result = export_mod.export_group(proj, ref, Path(target))
    _emit(result, _is_json(ctx), "Exported '" + result["group"] + "' to " + result["path"])


@export.command("import-group")
@click.argument("source")
@click.option("--rename", default=None)
@click.pass_context
def export_import_group(ctx: click.Context, source: str, rename: Optional[str]) -> None:
    """Append a previously exported group."""
    proj = _load(ctx)
    result = export_mod.import_group(proj, Path(source), rename)
    _save(proj, ctx)
    _emit(result, _is_json(ctx),
          "Imported '" + result["group"] + "' (" + str(result["items"]) + " items)")


@export.command("markdown")
@click.argument("target")
@click.option("--title", default=None)
@click.pass_context
def export_markdown(ctx: click.Context, target: str, title: Optional[str]) -> None:
    """Write a Markdown listing of every group and shortcut."""
    proj = _load(ctx)
    written = export_mod.write_text(Path(target), export_mod.to_markdown(proj, title))
    _emit({"written": str(written)}, _is_json(ctx), "Wrote " + str(written))


@export.command("html")
@click.argument("target")
@click.option("--title", default=None)
@click.pass_context
def export_html(ctx: click.Context, target: str, title: Optional[str]) -> None:
    """Write a self-contained HTML listing."""
    proj = _load(ctx)
    written = export_mod.write_text(Path(target), export_mod.to_html(proj, title))
    _emit({"written": str(written)}, _is_json(ctx), "Wrote " + str(written))


# --------------------------------------------------------------------------- #
# app
# --------------------------------------------------------------------------- #

@cli.group()
def app() -> None:
    """The GUI executable and the backend bridge."""


@app.command("info")
@click.pass_context
def app_info(ctx: click.Context) -> None:
    """Report where the real backend lives."""
    info = backend.describe_backend()
    _emit(info, _is_json(ctx),
          "platform   " + info["platform"] + chr(10)
          + "app        " + str(info["app_executable"]) + chr(10)
          + "shell      " + info["shell"])


@app.command("start")
@click.argument("args", nargs=-1)
@click.pass_context
def app_start(ctx: click.Context, args) -> None:
    """Start the Yue Launcher GUI."""
    try:
        result = backend.launch_app(list(args) or None)
    except backend.BackendError as exc:
        raise click.ClickException(str(exc))
    _emit(result, _is_json(ctx), "Started " + result["started"])


# --------------------------------------------------------------------------- #
# plugin
# --------------------------------------------------------------------------- #

def _plugin_call(func, *args, **kwargs):
    """Run a core.plugin loader and turn its PluginError into a Click message."""
    try:
        return func(*args, **kwargs)
    except plugin_mod.PluginError as exc:
        raise click.ClickException(str(exc))


def _plain(value) -> str:
    """Text for a value that the JSON side may hand over as str or mapping."""
    if isinstance(value, str):
        return value
    return json.dumps(value, ensure_ascii=False)


@cli.group()
def plugin() -> None:
    """The plugins this launcher ships: the link-drop Chrome extension."""


@plugin.command("list")
@click.option("--source", default=None, help="Extension source tree to read.")
@click.option("--base", default=None, help="Directory the launcher unpacks into.")
@click.option("--no-create", "no_create", is_flag=True, help="Create nothing on disk.")
@click.pass_context
def plugin_list_cmd(ctx: click.Context, source: Optional[str], base: Optional[str],
                    no_create: bool) -> None:
    """One block per plugin shipped with this launcher."""
    rows = _plugin_call(plugin_mod.plugin_list, source=source, base=base,
                        initialise=not no_create)
    lines: List[str] = []
    for row in rows:
        lines.append(
            str(row["name"]) + "  (" + str(row["displayName"]) + ")"
            + chr(10) + "  kind    " + str(row["kind"])
            + chr(10) + "  source  " + str(row["sourceVersion"]) + "  " + str(row["sourcePath"])
            + chr(10) + "  staged  " + str(row["stagedVersion"]) + "  " + str(row["stagedPath"])
            + chr(10) + "  files   " + str(row["fileCount"]) + " staged, needs refresh="
            + str(row["needsRefresh"]).lower()
        )
    _emit(rows, _is_json(ctx), chr(10).join(lines) if lines else "No plugins known.")


@plugin.command("info")
@click.argument("name", required=False, default="link-drop")
@click.option("--source", default=None)
@click.option("--base", default=None)
@click.option("--files", "with_files", is_flag=True, help="Include every file with its sha256.")
@click.option("--no-create", "no_create", is_flag=True)
@click.pass_context
def plugin_info_cmd(ctx: click.Context, name: str, source: Optional[str],
                    base: Optional[str], with_files: bool, no_create: bool) -> None:
    """Everything known about one plugin, in one block."""
    info = _plugin_call(plugin_mod.plugin_info, name, source=source, base=base,
                        initialise=not no_create, files=with_files)
    diff = info["diff"]
    lines = [
        str(info["displayName"]) + "  (" + str(info["name"]) + ")",
        "kind      " + str(info["kind"]) + "  manifest v" + str(info["manifestVersion"]),
        "purpose   " + str(info["purpose"]),
        "source    " + str(info["sourceVersion"]) + "  " + str(info["sourcePath"]),
        "staged    " + str(info["stagedVersion"]) + "  " + str(info["stagedPath"]),
        "refresh   " + ("needs re-staging" if info["needsRefresh"] else "up to date"),
        "files     " + str(info["files"]["source"]) + " source / "
        + str(info["files"]["staged"]) + " staged, "
        + str(info["files"]["stagedBytes"]) + " bytes",
        "drift     +" + str(len(diff.get("added") or []))
        + "  -" + str(len(diff.get("stale") or []))
        + "  ~" + str(len(diff.get("changed") or []))
        + "  in sync=" + str(diff.get("inSync")).lower(),
        "chrome    " + ("installed" if info["chromeInstalled"] else "not found"),
        "policy    applied=" + str(info["policyApplied"]).lower()
        + "  takes effect=" + str(info["policyTakesEffect"]).lower(),
    ]
    _emit(info, _is_json(ctx), chr(10).join(lines))


@plugin.command("status")
@click.option("--source", default=None)
@click.option("--base", default=None)
@click.option("--no-create", "no_create", is_flag=True)
@click.pass_context
def plugin_status_cmd(ctx: click.Context, source: Optional[str], base: Optional[str],
                      no_create: bool) -> None:
    """The extension status the GUI shows, field for field."""
    status = _plugin_call(plugin_mod.extension_status, source=source, base=base,
                          initialise=not no_create)
    chrome = status["chrome"]
    policy = status["policy"]
    lines = [
        "extension     " + str(status["extensionId"]),
        "updateUrl     " + str(status["updateUrl"]),
        "bundled       " + str(status["bundledVersion"]) + "  " + str(status["sourcePath"]),
        "staged        " + str(status["stagedVersion"]) + "  " + str(status["stagedPath"]),
        "needsRefresh  " + str(status["needsRefresh"]).lower(),
        "baseDir       " + str(status["baseDir"]),
        "stagedFiles   " + str(status["stagedFiles"]) + "  " + str(status["stagedBytes"]) + " bytes",
        "chrome        " + (str(chrome.get("path")) if chrome.get("installed") else "not found"),
        "policy        applied=" + str(policy.get("applied")).lower()
        + "  takes effect=" + str(policy.get("takesEffect")).lower(),
        "blocked       " + str(status["policyBlockedReason"]),
    ]
    _emit(status, _is_json(ctx), chr(10).join(lines))


@plugin.command("manifest")
@click.option("--source", default=None)
@click.option("--raw", is_flag=True, help="Print the file as read, not the summary.")
@click.pass_context
def plugin_manifest_cmd(ctx: click.Context, source: Optional[str], raw: bool) -> None:
    """The manifest.json the launcher would stage."""
    src = _plugin_call(plugin_mod.source_dir, source)
    if src is None:
        raise click.ClickException(
            "No extension source found: looked for src-tauri/link-drop-extension; "
            "pass --source or set " + plugin_mod.SOURCE_ENV + "."
        )
    data = plugin_mod.read_manifest(src)
    if data is None:
        raise click.ClickException("No readable manifest.json under " + str(src))
    if raw:
        _emit(data, _is_json(ctx), json.dumps(data, ensure_ascii=False, indent=2))
        return
    summary = plugin_mod.summarize_manifest(data)
    action = summary.get("action") or {}
    lines = [
        "path         " + str(Path(src) / "manifest.json"),
        "name         " + str(summary["name"]) + "  (" + str(summary["shortName"]) + ")",
        "version      " + str(summary["version"]) + "  manifest v" + str(summary["manifestVersion"]),
        "description  " + str(summary["description"]),
        "permissions  " + ", ".join(summary["permissions"]),
        "host         " + (", ".join(summary["hostPermissions"]) or "none"),
        "worker       " + str(summary["backgroundWorker"]),
        "sidePanel    " + str(summary["sidePanel"]),
        "popup        " + str(action.get("popup")) + "  (" + str(action.get("title")) + ")",
        "icons        " + str(summary["icons"]),
        "contentSets  " + str(summary["contentScripts"]),
        "updateUrl    " + str(summary["updateUrl"]),
        "hasKey       " + str(summary["hasKey"]).lower(),
    ]
    _emit(summary, _is_json(ctx), chr(10).join(lines))


@plugin.command("files")
@click.option("--source", default=None)
@click.option("--base", default=None)
@click.option("--no-create", "no_create", is_flag=True)
@click.pass_context
def plugin_files_cmd(ctx: click.Context, source: Optional[str], base: Optional[str],
                     no_create: bool) -> None:
    """List the shipped files and the staged copy, with sizes and hashes."""
    status = _plugin_call(plugin_mod.extension_status, source=source, base=base,
                          initialise=not no_create)
    src = Path(status["sourcePath"]) if status["sourcePath"] else None
    dst = Path(status["stagedDir"]) if status["stagedPath"] else None
    payload = {
        "sourcePath": status["sourcePath"],
        "stagedPath": status["stagedPath"],
        "sourceFiles": plugin_mod.list_tree(src),
        "stagedFiles": plugin_mod.list_tree(dst),
    }
    lines: List[str] = []
    for label, entries in (("source", payload["sourceFiles"]), ("staged", payload["stagedFiles"])):
        lines.append(label + "  " + str(len(entries)) + " file(s)")
        for entry in entries:
            lines.append("  " + str(entry["path"]).ljust(32) + " " + str(entry["bytes"]))
    _emit(payload, _is_json(ctx), chr(10).join(lines) if lines else "No files.")


@plugin.command("diff")
@click.option("--source", default=None)
@click.option("--base", default=None)
@click.option("--no-create", "no_create", is_flag=True)
@click.pass_context
def plugin_diff_cmd(ctx: click.Context, source: Optional[str], base: Optional[str],
                    no_create: bool) -> None:
    """What in the shipped copy differs from the copy on disk."""
    status = _plugin_call(plugin_mod.extension_status, source=source, base=base,
                          initialise=not no_create)
    diff = status["diff"]
    lines = [
        "source     " + str(diff["sourcePath"]) + "  (" + str(diff["sourceFiles"]) + " files)",
        "staged     " + str(diff["stagedPath"]) + "  (" + str(diff["stagedFiles"]) + " files)",
        "identical  " + str(diff["identical"]),
        "inSync     " + str(diff["inSync"]).lower(),
    ]
    for label, key in (("missing on disk", "added"),
                       ("stale on disk", "stale"),
                       ("different content", "changed")):
        items = diff[key]
        if items:
            lines.append(label + ":")
            for item in items:
                lines.append("  " + str(item))
    _emit(diff, _is_json(ctx), chr(10).join(lines))


@plugin.command("paths")
@click.option("--source", default=None)
@click.option("--base", default=None)
@click.option("--no-create", "no_create", is_flag=True)
@click.pass_context
def plugin_paths_cmd(ctx: click.Context, source: Optional[str], base: Optional[str],
                     no_create: bool) -> None:
    """Where the source, the staging directory and the data directories are."""
    src = _plugin_call(plugin_mod.source_dir, source)
    base_dir = Path(base).expanduser() if base else _plugin_call(
        plugin_mod.resolve_base_dir, not no_create)
    staged = _plugin_call(plugin_mod.staged_dir, base_dir)
    candidates = [
        {
            "path": str(candidate),
            "exists": candidate.is_dir(),
            "writable": plugin_mod.dir_is_writable(candidate),
        }
        for candidate in plugin_mod.data_dir_candidates()
    ]
    payload = {
        "sourcePath": str(src) if src else None,
        "baseDir": str(base_dir),
        "stagedDir": str(staged),
        "stagedPresent": (staged / "manifest.json").is_file(),
        "dataDirCandidates": candidates,
        "sourceEnv": plugin_mod.SOURCE_ENV,
        "dataDirEnv": plugin_mod.DATA_DIR_ENV,
    }
    lines = [
        "source      " + str(payload["sourcePath"]),
        "base        " + payload["baseDir"],
        "staged      " + payload["stagedDir"]
        + ("  (present)" if payload["stagedPresent"] else "  (not staged yet)"),
        "env         " + payload["sourceEnv"] + " / " + payload["dataDirEnv"],
        "candidates:",
    ]
    for row in candidates:
        lines.append("  " + row["path"]
                     + "  exists=" + str(row["exists"]).lower()
                     + " writable=" + str(row["writable"]).lower())
    _emit(payload, _is_json(ctx), chr(10).join(lines))


@plugin.command("policy")
@click.pass_context
def plugin_policy_cmd(ctx: click.Context) -> None:
    """The Chrome enterprise policy that would force-install the extension."""
    policy = _plugin_call(plugin_mod.policy_status)
    lines = [
        "extension    " + str(policy["extensionId"]),
        "entry        " + str(policy["entry"]),
        "updateUrl    " + str(policy["updateUrl"]),
        "user key     " + str(policy["userKey"]) + "  value=" + str(policy["userValueName"]),
        "machine key  " + str(policy["machineKey"]) + "  value=" + str(policy["machineValueName"]),
        "applied      " + str(policy["applied"]).lower(),
        "takesEffect  " + str(policy["takesEffect"]).lower(),
        "nextSlot     " + str(policy["nextFreeSlot"]),
        "prereq       " + str(policy["applyPrerequisite"]),
    ]
    if policy.get("machineError"):
        lines.append("machineErr   " + str(policy["machineError"]))
    lines.append("note         " + str(policy["note"]))
    _emit(policy, _is_json(ctx), chr(10).join(lines))


@plugin.command("chrome")
@click.pass_context
def plugin_chrome_cmd(ctx: click.Context) -> None:
    """Whether Chrome is installed and where its profiles live."""
    chrome = _plugin_call(plugin_mod.chrome_info)
    profiles = chrome.get("profiles") or []
    lines = [
        "installed  " + str(chrome["installed"]).lower(),
        "path       " + str(chrome["path"]),
        "bytes      " + str(chrome["bytes"]),
        "modified   " + str(chrome["modified"]),
        "dataDir    " + str(chrome.get("userDataDir")),
        "profiles   " + str(len(profiles)),
    ]
    for profile in profiles:
        lines.append("  " + _plain(profile))
    _emit(chrome, _is_json(ctx), chr(10).join(lines))


@plugin.command("health")
@click.argument("name", required=False, default="link-drop")
@click.option("--source", default=None)
@click.option("--base", default=None)
@click.option("--no-create", "no_create", is_flag=True)
@click.pass_context
def plugin_health_cmd(ctx: click.Context, name: str, source: Optional[str],
                      base: Optional[str], no_create: bool) -> None:
    """Check the pieces the extension needs; exits non-zero when one is missing."""
    report = _plugin_call(plugin_mod.health, name, source=source, base=base,
                          initialise=not no_create)
    lines: List[str] = []
    for check in report["checks"]:
        lines.append(
            ("ok    " if check["ok"] else "FAIL  ")
            + str(check["level"]).ljust(9) + str(check["check"]).ljust(8)
            + " " + str(check["detail"])
        )
    lines.append("")
    lines.append("ok " + str(report["ok"]).lower())
    if report["failed"]:
        lines.append("failed: " + ", ".join(report["failed"]))
    lines.append("run: " + str(report["harness"]))
    _emit(report, _is_json(ctx), chr(10).join(lines))
    if not report["ok"]:
        ctx.exit(1)


# --------------------------------------------------------------------------- #
# REPL
# --------------------------------------------------------------------------- #

REPL_HELP = {
    "info": "show project stats",
    "tree": "list groups and directories",
    "items [group] [dir]": "list items",
    "find <text>": "search names and paths",
    "add <path> [name]": "add a shortcut",
    "rm <item>": "delete a shortcut",
    "open <item>": "launch a shortcut",
    "newgroup <name>": "create a group",
    "newdir <name> [group]": "create a directory",
    "check": "report missing targets",
    "export <file.md|.html>": "write a listing",
    "pwd": "show the config path",
    "help": "this list",
    "quit": "leave",
}


def _repl_help() -> None:
    skin = _skin()
    if skin is not None:
        skin.help(REPL_HELP)
        return
    for name, text in REPL_HELP.items():
        click.echo("  " + name.ljust(28) + text)


@cli.command("repl")
@click.option("--project", "project_path", default=None)
@click.pass_context
def repl(ctx: click.Context, project_path: Optional[str]) -> None:
    """Interactive shell (also the default when no command is given)."""
    ctx.ensure_object(dict)
    path = project_path or ctx.obj.get("project") or (str(session.remembered_project()) if session.remembered_project() else None)
    resolved = YueProject.resolve_path(path)
    if not resolved.exists():
        raise click.ClickException(
            "Config file not found: " + str(resolved) + chr(10)
            + "Create one with: yue-launcher project init --project <path>"
        )
    proj = YueProject.load(resolved)
    session.remember_project(resolved)

    skin = _skin()
    if skin is not None:
        skin.print_banner()
        skin.info("project: " + str(resolved))
        skin.info("items:   " + str(proj.stats()["items"]))
    else:
        click.echo("yue-launcher " + VERSION + " — " + str(resolved))
    click.echo("Type 'help' for commands, 'quit' to leave.")

    while True:
        try:
            raw = input("yue> ").strip()
        except (EOFError, KeyboardInterrupt):
            click.echo("")
            break
        if not raw:
            continue
        parts = raw.split()
        verb, args = parts[0].lower(), parts[1:]
        try:
            if verb in ("quit", "exit", "q"):
                break
            if verb in ("help", "?"):
                _repl_help()
            elif verb == "pwd":
                click.echo(str(resolved))
            elif verb == "info":
                stats = proj.stats()
                for key, value in stats.items():
                    click.echo("  " + key.ljust(14) + str(value))
            elif verb == "tree":
                for entry in catalog.list_tree(proj, include_items=False):
                    click.echo(entry["name"])
                    for directory in entry["directories"]:
                        click.echo("  - " + directory["name"] + " [" + directory["kind"] + "] " + str(directory["count"]))
            elif verb == "items":
                group_ref = args[0] if args else None
                dir_ref = args[1] if len(args) > 1 else None
                grp, dirn = proj.resolve_directory(group_ref, dir_ref)
                click.echo(grp["name"] + " / " + dirn["name"])
                for entry in dirn["items"]:
                    click.echo("  " + entry["name"] + "  [" + entry["type"] + "]  " + entry["path"])
            elif verb == "find":
                if not args:
                    click.echo("usage: find <text>")
                    continue
                hits = catalog.find_items(proj, " ".join(args))
                for hit in hits:
                    click.echo("  " + hit["name"] + "  " + hit["group"] + " / " + hit["directory"])
                if not hits:
                    click.echo("no match")
            elif verb == "add":
                if not args:
                    click.echo("usage: add <path> [name]")
                    continue
                name = args[1] if len(args) > 1 else ""
                created = catalog.add_item(proj, None, None, name, args[0])
                proj.save()
                click.echo("added " + created["name"])
            elif verb in ("rm", "delete"):
                if not args:
                    click.echo("usage: rm <item>")
                    continue
                result = catalog.delete_items(proj, args)
                proj.save()
                click.echo("deleted " + str(result["deleted"]))
            elif verb == "open":
                if not args:
                    click.echo("usage: open <item>")
                    continue
                _, _, found = proj.resolve_item(args[0])
                backend.launch_target(found["type"], found["path"])
                click.echo("launched " + found["name"])
            elif verb == "newgroup":
                if not args:
                    click.echo("usage: newgroup <name>")
                    continue
                created = catalog.add_group(proj, " ".join(args))
                proj.save()
                click.echo("created group " + created["name"])
            elif verb == "newdir":
                if not args:
                    click.echo("usage: newdir <name> [group]")
                    continue
                group_ref = args[1] if len(args) > 1 else None
                created = catalog.add_directory(proj, group_ref, args[0])
                proj.save()
                click.echo("created directory " + created["name"])
            elif verb == "check":
                missing = catalog.check_paths(proj)
                click.echo("missing: " + str(len(missing)))
                for entry in missing:
                    click.echo("  " + entry["name"] + "  " + entry["path"])
            elif verb == "export":
                if not args:
                    click.echo("usage: export <file>")
                    continue
                target = Path(args[0])
                if target.suffix.lower() in (".md", ".markdown"):
                    export_mod.write_text(target, export_mod.to_markdown(proj))
                elif target.suffix.lower() in (".html", ".htm"):
                    export_mod.write_text(target, export_mod.to_html(proj))
                else:
                    export_mod.export_config(proj, target)
                click.echo("wrote " + str(target))
            else:
                click.echo("unknown command '" + verb + "' — type 'help'")
        except (ProjectError, backend.BackendError) as exc:
            click.echo("error: " + str(exc))
        except FileNotFoundError as exc:
            click.echo("error: file not found: " + str(exc))

    if skin is not None:
        skin.print_goodbye()
    else:
        click.echo("bye")


GLOBAL_FLAGS_WITH_VALUE = ("-p", "--project")
GLOBAL_FLAGS = ("--json",)


def _normalize_argv(argv: List[str]) -> List[str]:
    """Hoist global flags to the front so they work after the subcommand too.

    Click does not inherit a group's options into its subcommands, so
    `yue-launcher item list -p cfg.json` would otherwise be rejected. Accepting
    the flag anywhere costs one pass over argv and removes a whole class of
    user error for agents that append flags at the end.
    """
    hoisted: List[str] = []
    rest: List[str] = []
    index = 0
    total = len(argv)
    while index < total:
        token = argv[index]
        if token in GLOBAL_FLAGS_WITH_VALUE:
            if index + 1 < total:
                hoisted.extend([token, argv[index + 1]])
                index += 2
                continue
            index += 1
            continue
        if any(token.startswith(flag + "=") for flag in GLOBAL_FLAGS_WITH_VALUE):
            hoisted.append(token)
            index += 1
            continue
        if token in GLOBAL_FLAGS:
            hoisted.append(token)
            index += 1
            continue
        rest.append(token)
        index += 1
    return hoisted + rest


def main() -> None:
    try:
        cli.main(args=_normalize_argv(sys.argv[1:]), prog_name="yue-launcher",
                 standalone_mode=True)
    except NotFound as exc:
        raise click.ClickException(str(exc))
    except ProjectError as exc:
        raise click.ClickException(str(exc))


if __name__ == "__main__":
    main()
