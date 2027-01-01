# Test Plan — cli-anything-yue-launcher

Software: **Yue Launcher** (Tauri v2 Windows shortcut launcher, repo version 0.1.277)
Harness: `cli_anything/yuelauncher/`
Target file: the app's own persisted config JSON (`yue-launcher-config.json` shape —
19 top-level keys, written by the GUI through `invoke('save_config')`).

The CLI never re-implements the GUI. It edits the same JSON the GUI loads, and it
shells out to the real Windows shell / the real `Yue Launcher.exe` for launch
actions. Tests are split on exactly that boundary.

---

## 1. Test suites

| Suite | File | Scope | Backend needed |
| --- | --- | --- | --- |
| Unit | `tests/test_core.py` | data layer: project I/O, id generation, catalog CRUD, resolution rules, export, session | no |
| E2E | `tests/test_full_e2e.py` | the installed/source CLI as a subprocess against real files on disk, plus real shell launches | yes (Windows shell) |
| Plugin | `tests/test_plugin.py` | the extension collector: source lookup, manifest summary, file hashes, drift, status, health, and the CLI wiring | no |
| Links | `tests/test_links.py` | mirrored links: id syntax, mirroring helpers, directory/group links, materialise reason codes, `apply_links`, `item add --create`, dot-path `project set`, and the CLI wiring | no |

Run:

```bash
# source tree
python -m pytest cli_anything/yuelauncher/tests/test_core.py -v
python -m pytest cli_anything/yuelauncher/tests/test_full_e2e.py -v -s
python -m pytest cli_anything/yuelauncher/tests/test_plugin.py -v
python -m pytest cli_anything/yuelauncher/tests/test_links.py -v

# as installed package (CI)
CLI_ANYTHING_FORCE_INSTALLED=1 python -m pytest cli_anything/yuelauncher/tests/ -v -s
```

`test_full_e2e.py` resolves the CLI through `_resolve_cli("cli-anything-yue-launcher")`:
`shutil.which` first, `python -m cli_anything.yuelauncher` fallback, and it fails loudly
when `CLI_ANYTHING_FORCE_INSTALLED=1` is set and the console script is missing.

---

## 2. Unit test inventory (`test_core.py`) — 42 tests

### 2.1 project layer (`core/project.py`)

| # | Test | Asserts |
| --- | --- | --- |
| 1 | `test_make_id_shape` | `make_id('dir')` matches `^dir_[0-9a-z]+_[0-9a-z]{8}$` — same shape as the GUI's `src/lib/id.ts` `makeId` |
| 2 | `test_default_config_keys` | `default_config()` carries all 19 config keys |
| 3 | `test_default_config_two_groups` | default skeleton has `系统工具` + `我的快捷方式`, each with one `常用` normal directory, theme `dark-soft` |
| 4 | `test_new_creates_file` | `YueProject.new(path)` writes the file and `load` reads it back |
| 5 | `test_load_missing_without_create` | loading a missing path raises `ProjectError` |
| 6 | `test_load_create_flag` | `load(path, create=True)` materializes defaults |
| 7 | `test_load_rejects_bad_json` | malformed JSON raises `ProjectError` naming the path |
| 8 | `test_normalize_fills_defaults` | a config with only `groups` + `theme` is normalized: all 19 keys present, defaults applied |
| 9 | `test_save_is_atomic_and_utf8` | saved file is valid UTF-8 JSON, indent 2, and Chinese names survive round-trip |
| 10 | `test_save_preserves_unknown_keys` | unknown top-level keys written by a newer GUI version are not dropped |
| 11 | `test_resolve_path_explicit` | explicit path wins |
| 12 | `test_resolve_path_env` | `YUE_LAUNCHER_CONFIG` env var used when no explicit path |
| 13 | `test_resolve_path_cwd_default` | falls back to `./yue-launcher-config.json` |

### 2.2 resolution (`resolve_group / resolve_directory / resolve_item`)

| # | Test | Asserts |
| --- | --- | --- |
| 14 | `test_resolve_group_by_id_and_name` | id match, exact name match, case-insensitive match |
| 15 | `test_resolve_group_default_first` | `None` returns `groups[0]` |
| 16 | `test_resolve_group_ambiguous` | two same-name groups → `NotFound` telling the user to use the id |
| 17 | `test_resolve_group_partial_unique` | substring hit that is unique resolves |
| 18 | `test_resolve_group_partial_ambiguous` | substring hit that is not unique → `NotFound` |
| 19 | `test_resolve_directory_without_group_searches_all` | **regression**: `resolve_directory(None, '脚本')` finds a directory that lives in the second group, not `groups[0]` |
| 20 | `test_resolve_directory_cross_group_ambiguous` | same directory name in two groups → `NotFound` mentioning `--group` |
| 21 | `test_resolve_directory_scoped_by_group` | explicit group narrows the search; a name absent from that group raises |
| 22 | `test_resolve_directory_empty_group` | group without directories → `NotFound` with the `directory add` hint |
| 23 | `test_resolve_item_by_id_name_and_partial` | id, exact name, unique substring |
| 24 | `test_resolve_item_ambiguous` | duplicate item names → `NotFound` with ids |
| 25 | `test_resolve_item_scope` | passing group/dir restricts the pool |
| 26 | `test_stats_counts` | groups/directories/items/items_by_type/pinned counts |

### 2.3 catalog: groups & directories

| # | Test | Asserts |
| --- | --- | --- |
| 27 | `test_add_group_seeds_directory` | new group gets one `常用` directory, order = len(groups) |
| 28 | `test_rename_group` / `test_delete_group_requires_force` | delete of a non-empty group without `force` raises; with `force` removes and reindexes |
| 29 | `test_move_group_reorders` | moving to position 0 puts the group first and reindexes orders |
| 30 | `test_merge_group_regenerates_ids` | merged directories get fresh `dir_` ids (no collisions with the target group) |
| 31 | `test_add_directory_order_and_kind` | `order = len(directories)`, `kind` honored |
| 32 | `test_delete_directory_guards` | refuses on non-empty directory and on last directory in a group without `force` |
| 33 | `test_move_directory_between_groups` | removed from source (reindexed), inserted at position in target |
| 34 | `test_set_directory_note` | sets `kind='notes'` and stores the note |

### 2.4 catalog: items

| # | Test | Asserts |
| --- | --- | --- |
| 35 | `test_infer_type` | `https://…`→url, `shell:…`/`cmd:…`→command, existing dir→folder, other→file |
| 36 | `test_infer_type_explicit_wins` | explicit type overrides inference; unknown type raises |
| 37 | `test_add_item_defaults` | `id/name/path/type/order` filled, name falls back to the file stem |
| 38 | `test_add_item_duplicate_guard` | same normalized path + type raises unless `allow_duplicate` |
| 39 | `test_add_item_rejects_non_normal_directory` | `kind='notes'` directory refuses items |
| 40 | `test_update_delete_reorder` | patch merge, bulk delete returns count and reindexes, reorder puts listed ids first |
| 41 | `test_move_item_between_directories` | item leaves source, lands at requested position in a normal target |
| 42 | `test_sort_items_modes` | `name`/`type`/`recent`/`frequent` orderings; unknown mode raises |
| 43 | `test_toggle_pin` | `pinned=None` flips, explicit value sets |
| 44 | `test_find_items_and_check_paths` | substring search over name/path/type; `check_paths` reports only missing file/folder targets (urls/commands skipped) |

### 2.5 export & session

| # | Test | Asserts |
| --- | --- | --- |
| 45 | `test_export_config_roundtrip` | exported JSON reloads to an identical config |
| 46 | `test_export_group_and_import_group` | group export is a single-group doc; import regenerates group/dir/item ids and can rename |
| 47 | `test_to_markdown_contains_tree` | markdown lists group → directory → item with type and path |
| 48 | `test_to_html_is_standalone` | HTML has `<!DOCTYPE html>`, no external asset URLs, escapes item names |
| 49 | `test_session_roundtrip` | remember/read project path and selection, isolated by `YUE_LAUNCHER_HOME` |

### 2.6 backend

| # | Test | Asserts |
| --- | --- | --- |
| 50 | `test_backend_describe` | `describe_backend()` reports whether the exe was found without raising |
| 51 | `test_launch_dry_run` | `launch_target(..., dry_run=True)` returns the planned action and touches nothing |
| 52 | `test_launch_missing_target` | missing file/folder path raises `BackendError` with the path |
| 53 | `test_launch_text_item_rejected` | `type='text'` items have no launch action |

---

## 3. E2E scenarios (`test_full_e2e.py`) — 14 tests

Every scenario drives the CLI as a subprocess with `--json` where the contract requires
machine-readable output, and verifies the resulting file on disk (not only the exit code).

| # | Scenario | Simulates | Command chain | Verified |
| --- | --- | --- | --- | --- |
| E1 | `test_help_and_version` | first contact | `--help`, `--version`, every group `--help` | exit 0, all 8 command groups listed, no traceback |
| E2 | `test_init_and_info_json` | fresh machine | `project init -p F`, `--json project info` | file exists, JSON parses, 2 groups / 2 directories / 0 items |
| E3 | `test_init_refuses_overwrite` | accidental wipe | `project init` twice | second call exits non-zero, original bytes unchanged |
| E4 | `test_build_catalog` | building a launcher layout | `group add`, `directory add`, `item add` ×3 | GUI-shaped JSON: `id` prefixes, `order` contiguous from 0, `kind` present |
| E5 | `test_type_inference_e2e` | dropping mixed targets | `item add` with an exe, a URL, a folder, a `shell:` command | `type` = file/url/folder/command in the written file |
| E6 | `test_json_contract` | agent consumption | `--json group list --items`, `--json item find` | valid JSON on stdout only, no banner text, stable keys |
| E7 | `test_global_flag_hoisting` | **regression**: `-p` after the subcommand | `project info -p F --json` | works without `No such option` |
| E8 | `test_sort_across_groups` | **regression**: `--directory` without `--group` | `item sort --directory 脚本 --mode name` | resolves the directory in the non-first group |
| E9 | `test_move_and_reorder` | reorganising | `item move`, `item reorder`, `directory move` | orders contiguous, item present in exactly one directory |
| E10 | `test_launch_dry_run_e2e` | inspecting before acting | `launch item X --dry-run --json` | JSON has `action`/`path`/`dry_run: true`, nothing spawned |
| E11 | `test_launch_real_file` | real backend | create a real `.txt`, `launch item` | the OS association path is exercised; exit 0 (skipped if no association) |
| E12 | `test_export_markdown_and_html` | reporting | `export markdown`, `export html` | files exist, non-trivial size, HTML has DOCTYPE, markdown has every item name |
| E13 | `test_validate_and_check` | pre-flight | `project validate`, `project check` | validate catches an injected duplicate id; check reports a deleted file |
| E14 | `test_repl_smoke` | interactive use | feed `info`/`tree`/`help`/`quit` on stdin | banner printed once, prompt returned, clean exit |

### Real-workflow scenario (the one that matters)

`test_full_workflow_dev_group` — a realistic agent session:

1. `project init` into a temp config;
2. `group add 开发` → `directory add 脚本 --group 开发`;
3. add four items (an exe, a folder, a URL, a `shell:` command);
4. `item sort --directory 脚本 --mode type`;
5. `item pin <id>` and confirm `project info --json` counts `pinned: 1`;
6. `item move` one item into another directory;
7. `project check` after deleting one target file → exactly one missing entry;
8. `export config` and reload → byte-identical config semantics;
9. `launch directory --dry-run --json` → one action per launchable item.

Verified by reading the final JSON file, not by trusting command output.

---

## 4. Output validation method

The harness writes a **plain JSON document**, so validation is structural rather than
media-based. Each E2E assertion checks at least one of:

- **file exists and parses** — `json.loads` on the config, not just "exit code 0";
- **GUI compatibility invariants** — every `id` matches the `<prefix>_<base36>_<8>` shape
  used by `src/lib/id.ts`; `order` is contiguous from 0 within each list; `kind` is one of
  the seven `DirectoryKind` values; every item `type` is one of the five `ShortcutType`
  values; the 19 top-level keys are present after a save;
- **no data loss** — unknown keys from a newer GUI version survive a CLI edit;
- **the real backend actually ran** — `launch` tests either spawn the real OS handler
  (dry-run off) or assert the resolved action (dry-run on); nothing is faked in Python.

---

## 5. Known gaps

- **Launch of `Yue Launcher.exe` itself** is not asserted end-to-end: the app is a GUI and
  starting it during tests would pop a window. `app info` reports the resolved path and
  `launch_app` is exercised only when `YUE_LAUNCHER_EXE` is set explicitly.
- **Icon / OCR / image-card fields** are preserved verbatim but not generated — they are
  produced by the GUI's Rust side and would need a real app run.
- **Concurrency** is covered by the file-lock implementation (`locked_save_json`) but not
  stress-tested with parallel processes; a single-process lock test is included instead.
