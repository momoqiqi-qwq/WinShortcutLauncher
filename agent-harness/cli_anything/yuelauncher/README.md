# cli-anything-yue-launcher

An agent-native command line for **Yue Launcher** (Yue launcher / WinShortcutLauncher),
the Tauri shortcut launcher for Windows.

The CLI edits the launcher's real config document (`yue-launcher-config.json`) directly,
so an agent can build, sort, audit and export a whole shortcut library without opening
a window. Only launching a shortcut and starting the app touch the real Windows shell.

## Install

```bash
pip install -e agent-harness          # from the repo root
cli-anything-yue-launcher --help
```

Requires Python 3.10+ and `click`. No GUI, no Tauri build, no WebView2.

## Where the config lives

Resolution order for `--project` / `-p`:

1. `-p/--project <path>`
2. `$YUE_LAUNCHER_CONFIG`
3. `./yue-launcher-config.json`

The file is the same JSON the GUI writes through `save_config`
(`src-tauri/src/commands.rs:819`) and exports from Settings → Data. 19 top-level keys,
`groups` holding `directories` holding `items`.

## Command groups

| Group | What it does |
| --- | --- |
| `project` | `init` / `info` / `path` / `keys` / `get` / `set` / `sync` / `validate` / `check` |
| `group` | `list` / `add` / `rename` / `delete` / `move` / `merge` / `link` |
| `directory` | `add` / `list` / `rename` / `delete` / `move` / `note` / `link` |
| `item` | `add` / `add-many` / `list` / `show` / `update` / `delete` / `move` / `reorder` / `sort` / `pin` / `find` |
| `launch` | `item` / `directory` |
| `export` | `config` / `group` / `import-group` / `markdown` / `html` |
| `app` | `info` / `start` |
| `plugin` | `list` / `info` / `status` / `manifest` / `files` / `diff` / `paths` / `policy` / `chrome` / `health` |
| `repl` | interactive session |

Every command accepts `--json` for machine-readable output, and the global flags may be
written before or after the subcommand (`project init -p cfg.json --json` works).

## Examples

```bash
# new config with the same skeleton the GUI creates
cli-anything-yue-launcher project init -p ./yue-launcher-config.json

# build a group
cli-anything-yue-launcher group add 开发 -p ./yue-launcher-config.json
cli-anything-yue-launcher directory add 脚本 --group 开发 -p ./yue-launcher-config.json

# add shortcuts; the type is inferred (exe → file, https → url, cmd: → command)
cli-anything-yue-launcher item add C:/Windows/System32/notepad.exe --name 记事本 --group 开发 --directory 脚本
cli-anything-yue-launcher item add https://github.com --name GitHub --group 开发 --directory 脚本
cli-anything-yue-launcher item add "cmd:echo hi" --name 回声 --group 开发 --directory 脚本

# build the group and directory the item needs, in one command
cli-anything-yue-launcher item add C:/tools/x.exe --group 新组 --directory 新目录 --create

# mirror another group / directory into this config, then re-sync every link
cli-anything-yue-launcher group link 开发 --name 开发的镜像
cli-anything-yue-launcher directory link 脚本 --source-group 开发 --group 收藏
cli-anything-yue-launcher project sync

# edit one nested settings field without dropping its siblings
cli-anything-yue-launcher project set display.gridColumns 6

# audit, sort, pin
cli-anything-yue-launcher project check -p ./yue-launcher-config.json
cli-anything-yue-launcher item sort --directory 脚本 --mode type
cli-anything-yue-launcher item pin 记事本

# what would a launch do, without launching
cli-anything-yue-launcher launch item 记事本 --dry-run --json

# hand a whole directory to the shell, for real
cli-anything-yue-launcher launch directory --group 开发 --directory 脚本

# export a readable snapshot
cli-anything-yue-launcher export markdown ./清单.md
cli-anything-yue-launcher export html ./清单.html
```

## The REPL

`cli-anything-yue-launcher repl -p <config>` (or run the CLI with no subcommand).
Short verbs: `info`, `tree`, `items`, `find`, `add`, `rm`, `open`, `newgroup`,
`newdir`, `check`, `export`, `pwd`, `help`, `quit`.

## Plugins (the link-drop extension)

The launcher ships one browser plugin: **Yue Link Drop**, a Manifest V3 Chrome extension
whose source lives in `src-tauri/link-drop-extension` and that the app unpacks to
`%USERPROFILE%\AppData\LocalLow\com.yue.launcher\link-drop-extension`. `plugin` collects
the facts about it — which files ship, which are staged, whether the staged copy is stale,
whether Chrome is installed, what the enterprise policy would do. It never stages, never
writes the registry and never opens Chrome; that stays in the GUI.

```bash
plugin list                      # the plugin registry: one block per plugin
plugin info [name] --files       # everything, including every file and its sha256
plugin status                    # the fields the GUI's ExtensionStatus carries
plugin manifest [name] --raw     # the manifest the app would stage
plugin diff                      # source vs. staged: added / stale / changed
plugin paths                     # source, staging base, data-dir candidates
plugin chrome                    # Chrome path, build time, profiles
plugin policy                    # ExtensionInstallForcelist state, read-only
plugin health [name]             # required checks decide the exit code
```

`plugin health` exits 1 when a required check fails (no source, nothing staged, version
drift, file drift), so it works as a gate in a script. `chrome` and `policy` are advisory:
they explain a limitation instead of failing a run.

Directory resolution mirrors `src-tauri/src/extension_install.rs`: the explicit flag, then
`$YUE_LAUNCHER_EXTENSION_SRC`, then walking up from the working directory for
`src-tauri/link-drop-extension`. The staging base is `$YUE_LAUNCHER_DATA_DIR` when set,
otherwise the same three candidates the Rust side tries. `--no-create` keeps the whole
command read-only.

## Rules the CLI keeps

- **Never writes what the GUI cannot read back.** Every save goes through
  `normalize_config`, ids keep the GUI's `<prefix>_<base36 ms>_<8 chars>` shape, and
  `order` is reindexed to 0..n-1 after every structural change.
- **Unknown keys survive.** A config written by a newer GUI build is not trimmed down
  to what this CLI knows about.
- **Concurrent-safe saves.** Writes take an OS file lock (`msvcrt.locking` /
  `fcntl`), truncate inside the lock, and are UTF-8 with 2-space indent.
- **Launching is real.** `launch` hands the target to `os.startfile` (ShellExecuteW)
  or `cmd.exe /c`. A missing target is a loud error, not a silent skip.
- **Fail loudly.** Ambiguous names list the candidates and tell the agent to use an id.

## Environment

| Variable | Meaning |
| --- | --- |
| `YUE_LAUNCHER_CONFIG` | default config path when `-p` is omitted |
| `YUE_LAUNCHER_EXE` | explicit path to `Yue Launcher.exe` for `app start` |
| `YUE_LAUNCHER_HOME` | where the REPL remembers the last project |
| `YUE_LAUNCHER_EXTENSION_SRC` | extension source tree for `plugin *` |
| `YUE_LAUNCHER_DATA_DIR` | staging base for `plugin *`, overrides auto-detect |
