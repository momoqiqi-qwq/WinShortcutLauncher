"""Directory links: mirror a directory or a whole group somewhere else.

Port of src/lib/directoryLinks.ts. A link never reads the other config at
runtime: the source content is materialised (mirrored) into the groups of the
config being edited. Mirrored ids carry a prefix (linkdir: / linkitem:) so an
entry can never collide with the source id, and so the fact that an entry came
from a link survives later syncs. Entries added inside a link by hand are kept:
a sync only ever replaces the entries that carry the mirror prefix.

The GUI runs the same mirror on load (applyLinkSources), so what this module
writes is what the GUI writes for the same source content.
"""

from __future__ import annotations

import json
from typing import Any, Dict, List, Optional, Tuple

from .project import ProjectError, YueProject, make_id

LINKED_DIRECTORY_PREFIX = "linkdir:"
LINKED_ITEM_PREFIX = "linkitem:"
LINK_PENDING_PREFIX = "linkpending:"

LINKABLE_DIRECTORY_KINDS = ("normal", "notes", "all", "startMenu", "mapped", "html")
LINK_SOURCE_KINDS_WITHOUT_ITEMS = ("notes", "startMenu", "mapped", "html")
HTML_APPEARANCE_KEYS = ("htmlCards", "htmlOrder", "htmlNames", "htmlColors", "htmlHidden", "htmlView")

PENDING_GROUP_DIRECTORY_NAME = "等待同步"
PENDING_EMPTY_DIRECTORY_NAME = "空父目录"


def _snapshot(value: Any) -> str:
    return json.dumps(value, sort_keys=True, ensure_ascii=False, default=str)


def link_owner_key(scope: str, identifier: Any) -> str:
    """Owner segment of a mirror id: g:<groupId> or d:<directoryId>."""
    return ("g:" if scope == "group" else "d:") + str(identifier)


def linked_directory_id(owner_key: str, source_id: Any) -> str:
    return LINKED_DIRECTORY_PREFIX + owner_key + ":" + str(source_id)


def linked_item_id(owner_key: str, source_id: Any) -> str:
    return LINKED_ITEM_PREFIX + owner_key + ":" + str(source_id)


def _parse(id_value: Any, prefix: str) -> Optional[Tuple[str, str, str]]:
    if not isinstance(id_value, str) or not id_value.startswith(prefix):
        return None
    parts = id_value[len(prefix):].split(":")
    if len(parts) != 3 or parts[0] not in ("g", "d"):
        return None
    return parts[0], parts[1], parts[2]


def is_mirrored_directory_id(value: Any) -> bool:
    return isinstance(value, str) and value.startswith(LINKED_DIRECTORY_PREFIX)


def is_mirrored_item_id(value: Any) -> bool:
    return isinstance(value, str) and value.startswith(LINKED_ITEM_PREFIX)


def is_pending_directory_id(value: Any) -> bool:
    return isinstance(value, str) and value.startswith(LINK_PENDING_PREFIX)


def mirrored_directory_source_id(value: Any) -> Optional[str]:
    """Source directory id inside a linkdir:g:<group>:<dir> mirror id."""
    parsed = _parse(value, LINKED_DIRECTORY_PREFIX)
    return parsed[2] if parsed else None


def mirrored_group_owner_id(value: Any) -> Optional[str]:
    """Group id of the link that owns a mirrored directory."""
    parsed = _parse(value, LINKED_DIRECTORY_PREFIX)
    return parsed[1] if parsed and parsed[0] == "g" else None


def link_profile(reference: Any) -> str:
    """profileId of a link reference; "" means the config being edited."""
    if not isinstance(reference, dict):
        return ""
    profile = reference.get("profileId")
    return "" if profile is None else str(profile)


def link_is_local(reference: Any) -> bool:
    return link_profile(reference) == ""


def clean_name_override(value: Any) -> Optional[str]:
    if not isinstance(value, str):
        return None
    text = value.strip()
    return text or None


def is_linkable_directory_source(directory: Any) -> bool:
    """Mirror, pending and link directories cannot be used as a link source."""
    if not isinstance(directory, dict):
        return False
    if is_mirrored_directory_id(directory.get("id")):
        return False
    if is_pending_directory_id(directory.get("id")):
        return False
    kind = directory.get("kind") or "normal"
    return kind in LINKABLE_DIRECTORY_KINDS


def pending_directory(name: str, identifier: str, order: int = 0) -> Dict[str, Any]:
    return {"id": identifier, "name": name, "order": order, "kind": "normal", "items": []}


def mirror_items(items: Any, owner_key: str) -> List[Dict[str, Any]]:
    mirrored: List[Dict[str, Any]] = []
    for item in items or []:
        if not isinstance(item, dict) or is_mirrored_item_id(item.get("id")):
            continue
        copy = dict(item)
        copy["id"] = linked_item_id(owner_key, item.get("id"))
        copy["order"] = len(mirrored)
        mirrored.append(copy)
    return mirrored


def mirror_directory(
    source: Dict[str, Any],
    owner_key: str,
    order: int,
    name_override: Optional[str] = None,
) -> Dict[str, Any]:
    """One source directory rendered as a mirrored directory entry."""
    kind = source.get("kind") or "normal"
    is_notes = kind == "notes"
    directory: Dict[str, Any] = {
        "id": linked_directory_id(owner_key, source.get("id")),
        "name": (clean_name_override(name_override)
                 or source.get("name") or "未命名目录"),
        "order": order,
        "kind": "notes" if is_notes else "normal",
        "items": [] if is_notes else mirror_items(source.get("items"), owner_key),
    }
    if is_notes:
        directory["note"] = source.get("note") or ""
        if isinstance(source.get("noteShowLineNumbers"), bool):
            directory["noteShowLineNumbers"] = source["noteShowLineNumbers"]
    if isinstance(source.get("display"), dict):
        directory["display"] = dict(source["display"])
    if source.get("color"):
        directory["color"] = source["color"]
    return directory


def mirror_group_directories(
    source: Dict[str, Any],
    owner_key: str,
    name_overrides: Optional[Dict[str, str]] = None,
) -> List[Dict[str, Any]]:
    """Subdirectories of a linked group: normal and notes only, source order."""
    candidates = [d for d in (source.get("directories") or [])
                  if is_linkable_directory_source(d)]
    candidates = [d for d in candidates
                  if (d.get("kind") or "normal") in ("notes", "normal")]
    candidates.sort(key=lambda d: d.get("order", 0))
    overrides = name_overrides or {}
    return [mirror_directory(d, owner_key, index, overrides.get(d.get("id")))
            for index, d in enumerate(candidates)]


def _find_group(project: YueProject, group_id: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(group_id, str) or not group_id:
        return None
    for group in project.groups:
        if group.get("id") == group_id:
            return group
    return None


def _find_directory(group: Optional[Dict[str, Any]], directory_id: Any) -> Optional[Dict[str, Any]]:
    if group is None or not isinstance(directory_id, str):
        return None
    for directory in group.get("directories") or []:
        if directory.get("id") == directory_id:
            return directory
    return None


def _source_items(source_directory: Dict[str, Any], siblings: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Items a link mirrors. kind=all means every normal subdirectory."""
    kind = source_directory.get("kind") or "normal"
    if kind != "all":
        return source_directory.get("items") or []
    items: List[Dict[str, Any]] = []
    for directory in sorted(siblings, key=lambda d: d.get("order", 0)):
        if (directory.get("kind") or "normal") != "normal":
            continue
        if directory.get("id") == source_directory.get("id"):
            continue
        if is_mirrored_directory_id(directory.get("id")) or is_pending_directory_id(directory.get("id")):
            continue
        items.extend(directory.get("items") or [])
    return items


def materialise_directory(
    project: YueProject,
    group: Dict[str, Any],
    directory: Dict[str, Any],
) -> Tuple[bool, str]:
    """Refresh one link directory in place; returns (changed, reason)."""
    reference = directory.get("link")
    if not isinstance(reference, dict):
        return False, "not-a-link"
    if not link_is_local(reference):
        return False, "cross-profile"
    source_group = _find_group(project, reference.get("groupId"))
    source_directory = _find_directory(source_group, reference.get("directoryId"))
    if source_directory is None:
        return False, "unresolved"
    siblings = source_group.get("directories") or []
    before = _snapshot(directory)
    previous_kind = directory.get("linkKind")
    previous_html_path = directory.get("htmlPath")
    kind = source_directory.get("kind") or "normal"
    is_notes = kind == "notes"
    owner = link_owner_key("directory", directory.get("id"))
    if kind in LINK_SOURCE_KINDS_WITHOUT_ITEMS:
        mirrored: List[Dict[str, Any]] = []
    else:
        mirrored = mirror_items(_source_items(source_directory, siblings), owner)
    locals_ = [item for item in (directory.get("items") or [])
               if not is_mirrored_item_id(item.get("id"))]
    merged = mirrored + locals_
    for index, item in enumerate(merged):
        item["order"] = index
    directory["items"] = merged
    if is_notes:
        directory["note"] = source_directory.get("note") or ""
        if isinstance(source_directory.get("noteShowLineNumbers"), bool):
            directory["noteShowLineNumbers"] = source_directory["noteShowLineNumbers"]
        else:
            directory.pop("noteShowLineNumbers", None)
    else:
        directory.pop("note", None)
        directory.pop("noteShowLineNumbers", None)
    if kind == "mapped":
        directory["mappedPath"] = source_directory.get("mappedPath") or ""
    else:
        directory.pop("mappedPath", None)
    keep_html = (previous_kind == "html" and kind == "html"
                 and (previous_html_path or "") == (source_directory.get("htmlPath") or ""))
    if kind == "html":
        directory["htmlPath"] = source_directory.get("htmlPath") or ""
        if not keep_html:
            for key in HTML_APPEARANCE_KEYS:
                if key in source_directory:
                    directory[key] = source_directory[key]
                else:
                    directory.pop(key, None)
    else:
        directory.pop("htmlPath", None)
        for key in HTML_APPEARANCE_KEYS:
            directory.pop(key, None)
    directory["linkKind"] = kind if kind != "link" else "normal"
    directory["name"] = (clean_name_override(directory.get("linkNameOverride"))
                         or source_directory.get("name")
                         or directory.get("name") or "未命名目录")
    return _snapshot(directory) != before, "ok"


def materialise_group(project: YueProject, group: Dict[str, Any]) -> Tuple[bool, str]:
    """Refresh one linked group (its mirrored subdirectories); (changed, reason)."""
    reference = group.get("link")
    if not isinstance(reference, dict):
        return False, "not-a-link"
    if not link_is_local(reference):
        return False, "cross-profile"
    source = _find_group(project, reference.get("groupId"))
    if source is None:
        return False, "unresolved"
    before = _snapshot(group)
    owner = link_owner_key("group", group.get("id"))
    current = group.get("directories") or []
    overrides: Dict[str, str] = {}
    for directory in current:
        source_id = mirrored_directory_source_id(directory.get("id"))
        override = clean_name_override(directory.get("linkNameOverride"))
        if source_id and override and source_id not in overrides:
            overrides[source_id] = override
    mirrored = mirror_group_directories(source, owner, overrides)
    for directory in mirrored:
        source_id = mirrored_directory_source_id(directory.get("id"))
        if source_id and source_id in overrides:
            directory["linkNameOverride"] = overrides[source_id]
    locals_ = [d for d in current
               if not is_mirrored_directory_id(d.get("id"))
               and not is_pending_directory_id(d.get("id"))]
    merged = mirrored + locals_
    for index, directory in enumerate(merged):
        directory["order"] = index
    if not merged:
        merged = [pending_directory(PENDING_EMPTY_DIRECTORY_NAME,
                                    LINK_PENDING_PREFIX + str(group.get("id")))]
    group["directories"] = merged
    group["name"] = (clean_name_override(group.get("linkNameOverride"))
                     or source.get("name") or group.get("name") or "未命名父目录")
    return _snapshot(group) != before, "ok"


def apply_links(project: YueProject) -> Dict[str, Any]:
    """Recompute every link in this config. Returns changed/updated/unresolved."""
    changed = False
    updated: List[str] = []
    unresolved: List[str] = []
    for group in project.groups:
        if not isinstance(group.get("link"), dict):
            continue
        group_changed, reason = materialise_group(project, group)
        label = group.get("name") or str(group.get("id"))
        if reason == "unresolved":
            unresolved.append(label)
        elif group_changed:
            changed = True
            updated.append(label)
    for group in project.groups:
        for directory in group.get("directories") or []:
            if not isinstance(directory.get("link"), dict):
                continue
            directory_changed, reason = materialise_directory(project, group, directory)
            if reason != "ok":
                if reason == "unresolved":
                    unresolved.append((group.get("name") or "") + " / "
                                       + (directory.get("name") or ""))
                continue
            if directory_changed:
                changed = True
                updated.append((group.get("name") or "") + " / "
                                + (directory.get("name") or ""))
    return {"changed": changed, "updated": updated, "unresolved": unresolved}


def link_directory(
    project: YueProject,
    group_ref: Optional[str],
    source_group_ref: Optional[str],
    source_dir_ref: Optional[str],
    name: Optional[str] = None,
) -> Dict[str, Any]:
    """Add a link directory to group_ref pointing at a directory in this config."""
    target_group = project.resolve_group(group_ref)
    source_group = project.resolve_group(source_group_ref)
    _, source_directory = project.resolve_directory(source_group.get("id"), source_dir_ref)
    if not is_linkable_directory_source(source_directory):
        raise ProjectError(
            "Cannot link directory " + repr(source_directory.get("name"))
            + " (kind=" + str(source_directory.get("kind")) + "); a link source must be"
            " one of: " + ", ".join(LINKABLE_DIRECTORY_KINDS)
        )
    entry: Dict[str, Any] = {
        "id": make_id("dir"),
        "name": source_directory.get("name") or "未命名目录",
        "order": len(target_group.get("directories") or []),
        "kind": "link",
        "link": {
            "profileId": "",
            "groupId": source_group.get("id"),
            "directoryId": source_directory.get("id"),
        },
        "items": [],
    }
    override = clean_name_override(name)
    if override:
        entry["name"] = override
        entry["linkNameOverride"] = override
    target_group.setdefault("directories", []).append(entry)
    materialise_directory(project, target_group, entry)
    return entry


def link_group(
    project: YueProject,
    source_group_ref: Optional[str],
    name: Optional[str] = None,
) -> Dict[str, Any]:
    """Add a link group that mirrors another group of this same config."""
    source = project.resolve_group(source_group_ref)
    group_id = make_id("group")
    entry: Dict[str, Any] = {
        "id": group_id,
        "name": source.get("name") or "未命名父目录",
        "order": len(project.groups),
        "link": {"profileId": "", "groupId": source.get("id")},
        "directories": [pending_directory(PENDING_GROUP_DIRECTORY_NAME,
                                          LINK_PENDING_PREFIX + group_id)],
    }
    override = clean_name_override(name)
    if override:
        entry["name"] = override
        entry["linkNameOverride"] = override
    project.groups.append(entry)
    materialise_group(project, entry)
    return entry


def describe_link(reference: Any) -> Dict[str, Any]:
    """Human-facing summary of a link reference."""
    if not isinstance(reference, dict):
        return {"kind": "none"}
    profile = link_profile(reference)
    return {
        "kind": "local" if profile == "" else "cross-profile",
        "profileId": profile,
        "groupId": reference.get("groupId"),
        "directoryId": reference.get("directoryId"),
        "sourceLabel": reference.get("sourceLabel"),
    }

