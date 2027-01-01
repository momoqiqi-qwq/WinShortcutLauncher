"""Build a small but realistic Yue Launcher config with the Python API.

Run from the agent-harness directory:

    python examples/build_dev_group.py [target.json]
"""

from __future__ import annotations

import sys
from pathlib import Path

from cli_anything.yuelauncher.core import catalog
from cli_anything.yuelauncher.core.project import YueProject


def build(target: Path) -> YueProject:
    project = YueProject.new(target)

    catalog.add_group(project, "开发")
    catalog.add_directory(project, "开发", "脚本")

    shortcuts = [
        ("记事本", r"C:\Windows\System32\notepad.exe"),
        ("计算器", r"C:\Windows\System32\calc.exe"),
        ("GitHub", "https://github.com"),
        ("回显测试", "cmd:echo hello"),
    ]
    for name, path in shortcuts:
        catalog.add_item(project, "开发", "脚本", name, path)

    catalog.sort_items(project, "脚本", "name")
    catalog.toggle_pin(project, "记事本", True)
    project.save()
    return project


def main() -> int:
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("yue-launcher-config.json")
    project = build(target)
    stats = project.stats()
    print("wrote", stats["path"])
    print("groups", stats["groups"], "directories", stats["directories"],
          "items", stats["items"], "pinned", stats["pinned"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
