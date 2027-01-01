# YUELAUNCHER.md — project analysis and harness SOP

Phase 1 of the CLI-Anything method: what the backend is, where the data model lives,
which GUI actions map to which data mutations, and what the CLI therefore has to do.

## 1. What the application is

**Yue Launcher** (repo name `tauri-shortcut-launcher`, product name `Yue launcher`,
package `yue-launcher`) is a Windows desktop shortcut launcher built with Tauri v2.

- Frontend: React 18 + zustand + Tailwind + Vite (`src/`)
- Backend: Rust (`src-tauri/src/`, 35 modules) with WebView2
- Distribution: NSIS installer + a bare portable exe (`Yue Launcher.exe`)

The user keeps groups of directories of shortcut items — files, folders, URLs,
shell commands and plain text cards — with per-item icons, colours, click behaviour,
image cards and note pages.

## 2. The data model

**All persisted state is one JSON document.** There is no database.

| Fact | Evidence |
| --- | --- |
| The frontend serialises the whole store and hands it to a Tauri command | `src/hooks/useAutoSave.ts:64` `const config = useAppStore.getState().exportConfig();`, then `:67` `await invoke('save_config', { config: serialized, path });` |
| Rust writes exactly those bytes to the path it is given | `src-tauri/src/commands.rs:819` `pub async fn save_config(config: String, path: String)`; `:824` `pub async fn load_config(path: String)` |
| Settings → Data exports the same shape | `src/components/Settings/DataSettingsSection.tsx:41-42`, `JSON.stringify(exportConfig(), null, 2)`, default name `yue-launcher-config.json` |
| The GUI has no hard-coded config path | grep over `src/**/*.ts` for `configPath|config\.json|APP_CONFIG` returns 0 hits — the path always comes from `autoSave.directory` + `autoSave.fileName` |

### Shape

```
AppConfig (19 keys)
├── groups: Group[]            ← the tree the sidebar shows
│   └── directories: Directory[]
│       └── items: ShortcutItem[]
├── theme: string              ('dark-soft' by default)
├── display, behavior, browserRouter, multiAccount, windowState,
    autoSave, githubBackup, globalSearch, transferStation,
    imageBrowser, notes, rainbow, experience, shortcuts, commandUsage
├── transferItems: TransferItem[]
└── imageBrowserItems: ImageBrowserItem[]
```

Key enums (`src/types.ts`):

- `ShortcutType = 'file' | 'folder' | 'url' | 'command' | 'text'` (`src/types.ts:2`)
- `DirectoryKind = 'normal' | 'all' | 'notes' | 'startMenu' | 'mapped' | 'link' | 'html'` (`src/types.ts:5`)
- `SortMode = 'custom' | 'name' | 'type' | 'recent' | 'frequent'` (`src/types.ts:4`)

`ShortcutItem` (`src/types.ts:162`) requires `id, name, path, type, order`; everything else
(`icon`, `labelLines`, `pinned`, `launchCount`, `lastLaunchedAt`, `browserRoute`,
`singleClickAction`, `doubleClickAction`, `multiAccountBatch`, `color`, `imageSize`,
`imageFit`, `imageZoom`, `imageCrop`, `textBox`, `folderFrame`) is optional and preserved
untouched by the CLI.

## 3. GUI action → data mutation

| GUI action | Mutation |
| --- | --- |
| New group | push `{id: makeId('group'), name, order: len, directories: [常用]}` (`navigationSlice.ts:779-789`) |
| New directory | push `{id: makeId('dir'), name, order: len, kind, items: []}` (`navigationSlice.ts:506-529`) |
| Add items | append then `reindex` (`itemSlice.ts:140-153`) |
| Edit item | shallow merge (`itemSlice.ts:203-211`) |
| Delete items | filter then `reindex`, returns count (`itemSlice.ts:186-202`) |
| Sort directory | `withItemSortMode(mode)` (`itemSlice.ts:161-172`) |
| Merge groups | move directories, regenerate `dir` ids, reindex (`navigationSlice.ts:790-809`) |

Id format (`src/lib/id.ts:1-3`):
```ts
`${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
```
The CLI reproduces this exactly (`core/project.py` `make_id`), so a GUI session can load
CLI-written data without noticing a difference.

Defaults the CLI must reproduce for `project init`: `cloneConfig()` in
`src/stores/appStore/defaults.ts:286-308` — two groups (`系统工具`, `我的快捷方式`), each
with one `常用` directory, `theme: 'dark-soft'`, and the 19 keys filled.

## 4. What the CLI does and does not do

The CLI **is** the data layer: it reads and writes the config document directly, with the
same normalisation rules the GUI applies on import (`configSlice.ts:38-80`).

The CLI **is not** the GUI. It never renders, never opens a WebView, never touches
`localStorage`. Two things still need the real backend:

1. **Launching a shortcut** — `os.startfile` (ShellExecuteW) or `cmd.exe /c`.
   `utils/yuelauncher_backend.py` `launch_target`; a missing file/folder target is a
   `BackendError` carrying the fix command, never a silent skip.
2. **Starting the app** — `app start`, which finds `Yue Launcher.exe`
   (`$YUE_LAUNCHER_EXE`, then `PATH`, then the DeskBox / Program Files locations).

This satisfies the CLI-Anything #1 rule: no behaviour is re-implemented in Python. The
config format is the application's own format; the shell is the real shell.

## 5. Commands (state model)

```
project  init | info | path | keys | get | set | validate | check
group    list | add | rename | delete | move | merge
directory add | list | rename | delete | move | note
item     add | add-many | list | show | update | delete | move | reorder | sort | pin | find
launch   item | directory
export   config | group | import-group | markdown | html
app      info | start
repl
```

Every command supports `--json`. Global flags (`-p/--project`, `--json`) are hoisted so
they work before or after the subcommand.

## 6. Save semantics

`core/project.py` `locked_save_json`:

1. open the file `r+` (create if missing)
2. take an OS lock — `msvcrt.locking` on Windows, `fcntl.flock` elsewhere
3. `seek(0)` + `truncate()` inside the lock, write UTF-8 with 2-space indent
4. release the lock

This mirrors the GUI's own debounced writer and keeps a concurrent CLI + GUI from
producing a half-written config.

## 7. Validation invariants (`project validate`)

- every id unique across the document
- every `order` equals its index (groups, directories, items)
- every `kind` in `DirectoryKind`, every `type` in `ShortcutType`
- no items inside non-`normal` directories
- no empty groups

## 8. Testing

`tests/test_core.py` — 57 unit tests over synthetic configs (no backend).
`tests/test_full_e2e.py` — 16 end-to-end tests driving the console script in a subprocess,
including one real ShellExecute call on a temp `.txt` and one REPL round trip.

```bash
python -m pytest cli_anything/yuelauncher/tests -q
```
