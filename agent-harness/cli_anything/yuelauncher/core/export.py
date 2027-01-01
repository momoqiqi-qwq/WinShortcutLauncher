"""Export helpers: whole-config export, group export, and Markdown/HTML listings.

These write plain files a human can read; nothing here mutates the config.
"""

from __future__ import annotations

import html
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from .project import YueProject, locked_save_json


def export_config(project: YueProject, target: Path, pretty: bool = True) -> Path:
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    if pretty:
        locked_save_json(target, project.data)
    else:
        target.write_text(json.dumps(project.data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return target


def export_group(project: YueProject, group_ref: str, target: Path) -> Dict[str, Any]:
    group = project.resolve_group(group_ref)
    payload = {
        "format": "yue-launcher-group",
        "version": 1,
        "group": group,
    }
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"path": str(target), "group": group["name"], "directories": len(group["directories"])}


def import_group(project: YueProject, source: Path, rename: Optional[str] = None) -> Dict[str, Any]:
    source = Path(source)
    if not source.exists():
        raise FileNotFoundError(str(source))
    payload = json.loads(source.read_text(encoding="utf-8"))
    group = payload.get("group") if isinstance(payload, dict) else None
    if not isinstance(group, dict):
        raise ValueError("Not a yue-launcher-group export: missing top-level 'group' object")
    from .project import make_id, normalize_group

    incoming = normalize_group(group, len(project.groups))
    incoming["id"] = make_id("group")
    if rename:
        incoming["name"] = rename
    for directory in incoming["directories"]:
        directory["id"] = make_id("dir")
        for item in directory["items"]:
            item["id"] = make_id("item")
    project.groups.append(incoming)
    for index, entry in enumerate(project.groups):
        entry["order"] = index
    return {"group": incoming["name"], "directories": len(incoming["directories"]),
            "items": sum(len(d["items"]) for d in incoming["directories"])}


def to_markdown(project: YueProject, title: Optional[str] = None) -> str:
    lines: List[str] = []
    lines.append("# " + (title or "Yue Launcher 快捷方式清单"))
    lines.append("")
    for group in project.groups:
        lines.append("## " + group["name"])
        lines.append("")
        for directory in group["directories"]:
            kind = directory.get("kind", "normal")
            lines.append("### " + directory["name"] + (" (" + kind + ")" if kind != "normal" else ""))
            lines.append("")
            if not directory["items"]:
                lines.append("_（空）_")
                lines.append("")
                continue
            for item in directory["items"]:
                pin = " *" if item.get("pinned") else ""
                lines.append("- **" + item["name"] + "**" + pin + " — `" + item["type"] + "` — " + item["path"])
            lines.append("")
    return chr(10).join(lines).rstrip() + chr(10)


def to_html(project: YueProject, title: Optional[str] = None) -> str:
    esc = html.escape
    parts: List[str] = [
        "<!doctype html>",
        "<html lang='zh-CN'><head><meta charset='utf-8'>",
        "<title>" + esc(title or "Yue Launcher 快捷方式清单") + "</title>",
        "<style>",
        "body{font:15px/1.6 -apple-system,'Segoe UI',sans-serif;max-width:960px;margin:40px auto;padding:0 20px;background:#14161a;color:#e6e8eb}",
        "h1{font-size:26px;margin:0 0 24px}h2{margin:32px 0 8px;color:#c9a227}h3{margin:18px 0 6px;font-size:15px;color:#9aa4b2;font-weight:600}",
        "ul{list-style:none;padding:0;margin:0}li{padding:6px 0;border-bottom:1px solid #23262d;display:flex;gap:12px;align-items:baseline}",
        ".t{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#6b7684;min-width:64px}",
        ".p{color:#8b95a3;font-size:13px;word-break:break-all}.pin{color:#c9a227}",
        "footer{margin-top:40px;color:#5d6673;font-size:12px}",
        "</style></head><body>",
        "<h1>" + esc(title or "Yue Launcher 快捷方式清单") + "</h1>",
    ]
    for group in project.groups:
        parts.append("<h2>" + esc(group["name"]) + "</h2>")
        for directory in group["directories"]:
            kind = directory.get("kind", "normal")
            heading = directory["name"] + (" · " + kind if kind != "normal" else "")
            parts.append("<h3>" + esc(heading) + "</h3>")
            if not directory["items"]:
                parts.append("<p class='p'>（空）</p>")
                continue
            parts.append("<ul>")
            for item in directory["items"]:
                parts.append(
                    "<li><span class='t'>" + esc(item["type"]) + "</span><span>"
                    + ("<span class='pin'>* </span>" if item.get("pinned") else "")
                    + esc(item["name"]) + "</span><span class='p'>" + esc(item["path"]) + "</span></li>"
                )
            parts.append("</ul>")
    parts.append("<footer>由 cli-anything-yuelauncher 生成 · " + esc(str(project.path or "")) + "</footer>")
    parts.append("</body></html>")
    return chr(10).join(parts)


def write_text(target: Path, text: str) -> Path:
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8", newline=chr(10))
    return target
