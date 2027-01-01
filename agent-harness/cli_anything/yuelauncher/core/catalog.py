"""Group / directory / item operations on a YueProject.

Every mutation keeps the same invariants the GUI keeps:
- order fields are contiguous from 0 after any insert or delete (reindex);
- a new group always carries one "常用" directory
  (src/stores/appStore/slices/navigationSlice.ts:779-789);
- only directories whose kind is "normal" accept items
  (copyItemsToDirectory guard, itemSlice.ts:215-231);
- duplicate detection is by (type, normalized path) inside a directory, the same
  rule the drop handler applies when promptRenameDroppedWebsite is off.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from .project import (
    DIRECTORY_KINDS,
    ITEM_TYPES,
    SORT_MODES,
    NotFound,
    ProjectError,
    YueProject,
    make_id,
)

DEFAULT_DIRECTORY_NAME = "常用"
DEFAULT_GROUP_NAME = "我的快捷方式"


def reindex(entries: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    for index, entry in enumerate(entries):
        entry["order"] = index
    return entries


def normalize_key(path: str) -> str:
    """Comparison key for duplicate detection: case- and slash-insensitive."""
    text = (path or "").strip().replace("\\", "/").rstrip("/")
    return text.lower()


# --------------------------------------------------------------------------- #
# groups
# --------------------------------------------------------------------------- #

def add_group(project: YueProject, name: str, directory_name: str = DEFAULT_DIRECTORY_NAME) -> Dict[str, Any]:
    if not name or not name.strip():
        raise ProjectError("Group name cannot be empty")
    group = {
        "id": make_id("group"),
        "name": name.strip(),
        "order": len(project.groups),
        "directories": [
            {"id": make_id("dir"), "name": directory_name, "order": 0, "kind": "normal", "items": []}
        ],
    }
    project.groups.append(group)
    reindex(project.groups)
    return group


def rename_group(project: YueProject, ref: str, new_name: str) -> Dict[str, Any]:
    if not new_name or not new_name.strip():
        raise ProjectError("New group name cannot be empty")
    group = project.resolve_group(ref)
    group["name"] = new_name.strip()
    return group


def delete_group(project: YueProject, ref: str, force: bool = False) -> Dict[str, Any]:
    group = project.resolve_group(ref)
    item_count = sum(len(d["items"]) for d in group["directories"])
    if item_count and not force:
        raise ProjectError(
            "Group '" + group["name"] + "' still holds " + str(item_count)
            + " item(s). Pass --force to delete it with its contents."
        )
    project.groups.remove(group)
    reindex(project.groups)
    return {"deleted": group["id"], "name": group["name"], "items": item_count}


def move_group(project: YueProject, ref: str, position: int) -> Dict[str, Any]:
    group = project.resolve_group(ref)
    project.groups.remove(group)
    position = max(0, min(position, len(project.groups)))
    project.groups.insert(position, group)
    reindex(project.groups)
    return group


def merge_group(project: YueProject, source_ref: str, target_ref: str) -> Dict[str, Any]:
    """Move every directory of one group into another, then drop the empty source.

    Directory ids are regenerated, matching mergeGroup in
    src/stores/appStore/slices/navigationSlice.ts:790-809.
    """
    source = project.resolve_group(source_ref)
    target = project.resolve_group(target_ref)
    if source is target:
        raise ProjectError("Cannot merge a group into itself")
    moved = 0
    for directory in source["directories"]:
        directory["id"] = make_id("dir")
        directory["order"] = len(target["directories"])
        target["directories"].append(directory)
        moved += 1
    project.groups.remove(source)
    reindex(project.groups)
    reindex(target["directories"])
    return {"merged": source["name"], "into": target["name"], "directories": moved}


# --------------------------------------------------------------------------- #
# directories
# --------------------------------------------------------------------------- #

def add_directory(project: YueProject, group_ref: str, name: str, kind: str = "normal") -> Dict[str, Any]:
    if kind not in DIRECTORY_KINDS:
        raise ProjectError(
            "Unknown directory kind '" + kind + "'. Use one of: " + ", ".join(DIRECTORY_KINDS)
        )
    group = project.resolve_group(group_ref)
    directory = {
        "id": make_id("dir"),
        "name": name.strip() or "未命名目录",
        "order": len(group["directories"]),
        "kind": kind,
        "items": [],
    }
    if kind == "notes":
        directory["note"] = ""
    group["directories"].append(directory)
    reindex(group["directories"])
    return directory


def rename_directory(project: YueProject, dir_ref: str, new_name: str, group_ref: Optional[str] = None) -> Dict[str, Any]:
    if not new_name or not new_name.strip():
        raise ProjectError("New directory name cannot be empty")
    group, directory = project.resolve_directory(group_ref, dir_ref)
    directory["name"] = new_name.strip()
    return directory


def delete_directory(
    project: YueProject, dir_ref: str, group_ref: Optional[str] = None, force: bool = False
) -> Dict[str, Any]:
    group, directory = project.resolve_directory(group_ref, dir_ref)
    if directory["items"] and not force:
        raise ProjectError(
            "Directory '" + directory["name"] + "' still holds " + str(len(directory["items"]))
            + " item(s). Pass --force to delete it with its contents."
        )
    if len(group["directories"]) == 1 and not force:
        raise ProjectError(
            "Group '" + group["name"] + "' would be left without any directory. Pass --force to allow it."
        )
    count = len(directory["items"])
    group["directories"].remove(directory)
    reindex(group["directories"])
    return {"deleted": directory["id"], "name": directory["name"], "items": count}


def move_directory(
    project: YueProject, dir_ref: str, target_group_ref: str, position: Optional[int] = None
) -> Dict[str, Any]:
    group, directory = project.resolve_directory(None, dir_ref)
    target = project.resolve_group(target_group_ref)
    group["directories"].remove(directory)
    reindex(group["directories"])
    position = len(target["directories"]) if position is None else max(0, min(position, len(target["directories"])))
    target["directories"].insert(position, directory)
    reindex(target["directories"])
    return directory


def set_directory_note(project: YueProject, dir_ref: str, note: str, group_ref: Optional[str] = None) -> Dict[str, Any]:
    group, directory = project.resolve_directory(group_ref, dir_ref)
    directory["kind"] = "notes"
    directory["note"] = note
    return directory


# --------------------------------------------------------------------------- #
# items
# --------------------------------------------------------------------------- #

def infer_type(path: str, explicit: Optional[str] = None) -> str:
    if explicit:
        if explicit not in ITEM_TYPES:
            raise ProjectError("Unknown item type '" + explicit + "'. Use one of: " + ", ".join(ITEM_TYPES))
        return explicit
    lowered = (path or "").strip().lower()
    if lowered.startswith(("http://", "https://")):
        return "url"
    if lowered.startswith(("shell:", "cmd:", "pwsh:", "command:")):
        return "command"
    try:
        if Path(path).is_dir():
            return "folder"
    except OSError:
        pass
    return "file"


def ensure_scope(
    project: YueProject,
    group_ref: Optional[str],
    dir_ref: Optional[str],
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """Create whatever group/directory a missing item target needs.

    Used by `item add --create`. A named group that does not exist is created
    with the default directory that add_group makes, and a named directory that
    does not exist is added to the resolved group. With no --directory the first
    directory of the group receives the item, which is exactly what
    resolve_directory returns when the tree already exists.
    """
    wanted_group = (group_ref or "").strip()
    if wanted_group:
        try:
            group = project.resolve_group(wanted_group)
        except NotFound:
            group = add_group(project, wanted_group)
    elif project.groups:
        group = project.resolve_group(None)
    else:
        group = add_group(project, DEFAULT_GROUP_NAME)
    wanted_dir = (dir_ref or "").strip()
    if not wanted_dir:
        directories = group.get("directories") or []
        if directories:
            return group, directories[0]
        return group, add_directory(project, group["id"], DEFAULT_DIRECTORY_NAME)
    try:
        return group, project.resolve_directory(group["id"], wanted_dir)[1]
    except NotFound:
        return group, add_directory(project, group["id"], wanted_dir)

def add_item(
    project: YueProject,
    group_ref: Optional[str],
    dir_ref: Optional[str],
    name: str,
    path: str,
    item_type: Optional[str] = None,
    allow_duplicate: bool = False,
    extra: Optional[Dict[str, Any]] = None,
    create_missing: bool = False,
) -> Dict[str, Any]:
    try:
        group, directory = project.resolve_directory(group_ref, dir_ref)
    except NotFound as exc:
        if not create_missing:
            raise NotFound(
                str(exc)
                + " Pass --create to create the missing group/directory."
            ) from None
        group, directory = ensure_scope(project, group_ref, dir_ref)
    kind = directory.get("kind", "normal")
    if kind != "normal":
        raise ProjectError(
            "Directory '" + directory["name"] + "' is kind='" + kind
            + "'; only normal directories hold items. Pick another directory."
        )
    if not path or not path.strip():
        raise ProjectError("Item path cannot be empty")
    resolved_type = infer_type(path, item_type)
    key = normalize_key(path)
    if not allow_duplicate:
        for existing in directory["items"]:
            if normalize_key(existing["path"]) == key and existing["type"] == resolved_type:
                raise ProjectError(
                    "Item already present in this directory: '" + existing["name"]
                    + "' (" + existing["id"] + "). Pass --allow-duplicate to add it anyway."
                )
    item: Dict[str, Any] = {
        "id": make_id("item"),
        "name": (name or "").strip() or Path(path).stem or path.strip(),
        "path": path.strip(),
        "type": resolved_type,
        "order": len(directory["items"]),
    }
    if extra:
        for field, value in extra.items():
            if value is not None:
                item[field] = value
    directory["items"].append(item)
    reindex(directory["items"])
    return item


def update_item(
    project: YueProject,
    ref: str,
    group_ref: Optional[str] = None,
    dir_ref: Optional[str] = None,
    **fields: Any,
) -> Dict[str, Any]:
    group, directory, item = project.resolve_item(ref, group_ref, dir_ref)
    for field, value in fields.items():
        if value is None:
            continue
        if field == "type" and value not in ITEM_TYPES:
            raise ProjectError("Unknown item type '" + str(value) + "'")
        item[field] = value
    return item


def delete_items(
    project: YueProject,
    refs: List[str],
    group_ref: Optional[str] = None,
    dir_ref: Optional[str] = None,
) -> Dict[str, Any]:
    removed: List[Dict[str, Any]] = []
    touched: List[Dict[str, Any]] = []
    for ref in refs:
        group, directory, item = project.resolve_item(ref, group_ref, dir_ref)
        directory["items"].remove(item)
        removed.append({"id": item["id"], "name": item["name"], "directory": directory["name"]})
        if directory not in touched:
            touched.append(directory)
    for directory in touched:
        reindex(directory["items"])
    return {"deleted": len(removed), "items": removed}


def move_item(
    project: YueProject,
    ref: str,
    target_group_ref: Optional[str],
    target_dir_ref: Optional[str],
    position: Optional[int] = None,
    source_group_ref: Optional[str] = None,
    source_dir_ref: Optional[str] = None,
) -> Dict[str, Any]:
    group, directory, item = project.resolve_item(ref, source_group_ref, source_dir_ref)
    target_group, target_dir = project.resolve_directory(target_group_ref, target_dir_ref)
    kind = target_dir.get("kind", "normal")
    if kind != "normal":
        raise ProjectError("Target directory '" + target_dir["name"] + "' is kind='" + kind + "'; items live only in normal directories")
    directory["items"].remove(item)
    reindex(directory["items"])
    position = len(target_dir["items"]) if position is None else max(0, min(position, len(target_dir["items"])))
    target_dir["items"].insert(position, item)
    reindex(target_dir["items"])
    return item


def reorder_items(
    project: YueProject, dir_ref: str, ids: List[str], group_ref: Optional[str] = None
) -> Dict[str, Any]:
    group, directory = project.resolve_directory(group_ref, dir_ref)
    by_id = {item["id"]: item for item in directory["items"]}
    unknown = [entry for entry in ids if entry not in by_id]
    if unknown:
        raise ProjectError("Unknown item id(s) for this directory: " + ", ".join(unknown))
    ordered = [by_id[entry] for entry in ids]
    ordered.extend(item for item in directory["items"] if item["id"] not in set(ids))
    directory["items"] = reindex(ordered)
    return {"directory": directory["name"], "items": len(directory["items"])}


def sort_items(project: YueProject, dir_ref: str, mode: str, group_ref: Optional[str] = None) -> Dict[str, Any]:
    if mode not in SORT_MODES:
        raise ProjectError("Unknown sort mode '" + mode + "'. Use one of: " + ", ".join(SORT_MODES))
    group, directory = project.resolve_directory(group_ref, dir_ref)
    items = directory["items"]
    if mode == "name":
        items.sort(key=lambda entry: entry["name"].lower())
    elif mode == "type":
        items.sort(key=lambda entry: (entry["type"], entry["name"].lower()))
    elif mode == "recent":
        items.sort(key=lambda entry: entry.get("lastLaunchedAt") or 0, reverse=True)
    elif mode == "frequent":
        items.sort(key=lambda entry: entry.get("launchCount") or 0, reverse=True)
    reindex(items)
    return {"directory": directory["name"], "mode": mode, "items": len(items)}


def toggle_pin(project: YueProject, ref: str, pinned: Optional[bool] = None) -> Dict[str, Any]:
    group, directory, item = project.resolve_item(ref)
    item["pinned"] = (not item.get("pinned")) if pinned is None else bool(pinned)
    return item


# --------------------------------------------------------------------------- #
# query
# --------------------------------------------------------------------------- #

def list_tree(project: YueProject, include_items: bool = True) -> List[Dict[str, Any]]:
    tree: List[Dict[str, Any]] = []
    for group in project.groups:
        group_entry: Dict[str, Any] = {
            "id": group["id"],
            "name": group["name"],
            "order": group["order"],
            "directories": [],
        }
        for directory in group["directories"]:
            dir_entry: Dict[str, Any] = {
                "id": directory["id"],
                "name": directory["name"],
                "kind": directory.get("kind", "normal"),
                "count": len(directory["items"]),
            }
            if include_items:
                dir_entry["items"] = [
                    {
                        "id": item["id"],
                        "name": item["name"],
                        "type": item["type"],
                        "path": item["path"],
                        "pinned": bool(item.get("pinned")),
                    }
                    for item in directory["items"]
                ]
            group_entry["directories"].append(dir_entry)
        tree.append(group_entry)
    return tree


def find_items(project: YueProject, query: str, limit: int = 50) -> List[Dict[str, Any]]:
    lowered = (query or "").lower()
    hits: List[Dict[str, Any]] = []
    for group, directory, item in project.iter_items():
        haystack = " ".join([item["name"], item["path"], item["type"]])
        if lowered in haystack.lower():
            hits.append(
                {
                    "id": item["id"],
                    "name": item["name"],
                    "type": item["type"],
                    "path": item["path"],
                    "group": group["name"],
                    "directory": directory["name"],
                }
            )
            if len(hits) >= limit:
                break
    return hits


def check_paths(project: YueProject) -> List[Dict[str, Any]]:
    """Report items whose target no longer exists — the GUI shows these as missing."""
    report: List[Dict[str, Any]] = []
    for group, directory, item in project.iter_items():
        if item["type"] in ("url", "command", "text"):
            continue
        path = item["path"]
        exists = os.path.exists(path) if path else False
        if not exists:
            report.append(
                {
                    "id": item["id"],
                    "name": item["name"],
                    "path": path,
                    "type": item["type"],
                    "group": group["name"],
                    "directory": directory["name"],
                }
            )
    return report
