---
name: cli-anything-yue-launcher
description: Drive Yue Launcher (WinShortcutLauncher) shortcut configs from the terminal — build groups/directories/items, sort, pin, audit broken paths, export listings, and launch shortcuts through the real Windows shell. Use when the user wants to edit or inspect yue-launcher-config.json, bulk-add shortcuts, clean up dead links, or script the launcher. Also reports the bundled link-drop Chrome extension: staged copy, version drift, file drift, Chrome install and enterprise-policy status.
---

# cli-anything-yue-launcher

An agent-native CLI for **Yue Launcher**. It edits the launcher's real config document
directly, so no GUI, Tauri build or WebView2 is needed to build a shortcut library.

## Install

```bash
pip install -e agent-harness
cli-anything-yue-launcher --help
```

Python 3.10+ and `click`. If the console script is not on PATH, use
`python -m cli_anything.yuelauncher`.

## Locating the config

`-p/--project <path>` → `$YUE_LAUNCHER_CONFIG` → `./yue-launcher-config.json`.

The file is the same JSON the GUI writes (`src-tauri/src/commands.rs:819` `save_config`)
and exports from Settings → Data. Structure: `groups[] → directories[] → items[]`,
19 top-level keys.

## Always pass --json when scripting

Every command supports `--json` and prints one JSON document. Global flags may appear
before or after the subcommand.

```bash
cli-anything-yue-launcher --json project info -p cfg.json
cli-anything-yue-launcher project info -p cfg.json --json   # same thing
```

## Look before you change

```bash
project info        # counts, theme, items_by_type, pinned
group list --items  # the whole tree
item list --group 开发 --directory 脚本
item show <ref>     # every field of one item
project check       # items whose target no longer exists
```

References resolve by id, then exact name, then unique substring. Ambiguity is an error
listing the candidates — pass the id or narrow with `--group`.

## Build

```bash
project init -p cfg.json                          # GUI-identical default skeleton
group add 开发
directory add 脚本 --group 开发
item add C:/Windows/System32/notepad.exe --name 记事本 --group 开发 --directory 脚本
item add https://github.com --name GitHub --group 开发 --directory 脚本
item add "cmd:echo hi" --name 回声 --group 开发 --directory 脚本
item add-many a.exe b.lnk c.url --group 开发 --directory 脚本
item add C:/tools/x.exe --group 新组 --directory 新目录 --create   # creates the missing pair
```

Type inference: `http(s)://` → `url`; `shell:`/`cmd:`/`pwsh:`/`command:` → `command`;
existing directory → `folder`; anything else → `file`. Override with `--type`.

`--create` (on `item add` and `item add-many`) builds whatever is missing in the path:
a group gets its default `常用` directory, then the named directory is added under it.
Without `--create` a missing group or directory is an error that tells you to add it first.

## Reorganise

```bash
item sort --directory 脚本 --mode name|type|recent|frequent
item move 记事本 --to-group 开发 --to-directory 工具 --position 0
item reorder --directory 脚本 <id> <id> ...
item pin 记事本 / item pin 记事本 --off
group merge 旧组 新组
directory note 笔记 "第一行"
project set display.gridColumns 6                 # dot path: edit one nested field, keep the rest
project set browserRouter.mode "--merge"          # --merge is the same thing for a whole object
```

## Mirrored links

The GUI can attach a link to another group or directory. A link is materialised, not
read at runtime: the source content is copied into this config with `linkdir:` /
`linkitem:` ids, and items you add inside the link stay put across a re-sync.

```bash
group link 开发 --name 开发的镜像                    # mirror a whole group
directory link 脚本 --source-group 开发 --group 收藏  # mirror one directory
project sync                                        # re-materialise every link (idempotent)
```

`--name` is stored as `linkNameOverride`, so the GUI keeps your label on its next sync.
A source must be a normal/notes/all/startMenu/mapped/html directory, not another link.
`project sync` reports `changed`, `updated` and `unresolved`; it exits 0 either way.

## Launch

```bash
launch item 记事本 --dry-run --json    # what would happen, no side effects
launch item 记事本                     # real ShellExecute
launch directory --group 开发 --directory 脚本
app start                              # start the GUI
```

`launch` is the only command that touches the shell. A missing target is a hard error;
`launch directory` reports per-item failures in `failed[]` instead of stopping.

## Export

```bash
export config snapshot.json     # copy the config
export group 开发 group.json     # one group, portable
export import-group group.json --rename 导入组   # ids regenerated
export markdown 清单.md
export html 清单.html
```

## Plugins

One plugin ships with the launcher: **Yue Link Drop** (Chrome MV3). Collect it read-only:

```bash
plugin list                # registry
plugin info --files        # everything + per-file sha256
plugin status              # the GUI ExtensionStatus fields, unchanged
plugin manifest [--raw]    # manifest the app would stage
plugin diff                # source vs. staged copy
plugin paths               # source / staging base / data-dir candidates
plugin chrome              # is Chrome installed, where, which profiles
plugin policy              # ExtensionInstallForcelist state (never written)
plugin health              # required checks gate the exit code
```

`plugin health` exits 1 on a failed required check (`source`, `staged`, `version`,
`files`); `chrome` and `policy` are advisory. Nothing here stages files, writes the
registry or starts Chrome — that stays in the GUI.

## Rules the CLI enforces

- Saves are locked (`msvcrt.locking`/`fcntl`), UTF-8, 2-space indent, truncated inside the lock.
- Unknown top-level keys survive — a newer GUI config is not trimmed.
- Ids keep the GUI shape `<prefix>_<base36 ms>_<8 chars>`; `order` is reindexed 0..n-1.
- Items only live in `kind='normal'` directories; notes/mapped/link/html directories reject them.
- `group delete` / `directory delete` need `--force` when contents would be lost.

## REPL

`cli-anything-yue-launcher repl -p cfg.json`, or run with no subcommand.
Verbs: `info` `tree` `items` `find` `add` `rm` `open` `newgroup` `newdir` `check` `export` `pwd` `help` `quit`.

## Environment

| Variable | Meaning |
| --- | --- |
| `YUE_LAUNCHER_CONFIG` | default config path |
| `YUE_LAUNCHER_EXE` | path to `Yue Launcher.exe` for `app start` |
| `YUE_LAUNCHER_HOME` | where the REPL remembers the last project |
| `YUE_LAUNCHER_EXTENSION_SRC` | extension source tree for `plugin *` |
| `YUE_LAUNCHER_DATA_DIR` | staging base for `plugin *`, overrides auto-detect |
