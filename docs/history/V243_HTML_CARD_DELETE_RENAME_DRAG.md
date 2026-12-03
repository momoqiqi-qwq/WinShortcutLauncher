# V243 HTML 卡片：删除、就地改名、拖动性能

三件事一起做：卡片能删（送回收站）、双击标题直接改显示名、拖动换位与拖边框不再一帧一帧重建预览。

## 能力

| 入口 | 行为 |
| --- | --- |
| 右键 → 删除页面 | 送入回收站（可恢复），只删该 HTML 根目录里的 `.html` / `.htm`；顺带清掉这张卡的改名 / 颜色 / 隐藏 / 尺寸 / 排序占位 |
| 双击卡片标题 | 标题原地变输入框（自动全选）；回车保存、Esc 放弃、点到别处也保存；空串等于恢复真实文件名 |
| 拖动换位 / 拖边框 | 缩放走 rAF 合并，拖动期间冻结预览尺寸，非拖动卡片暂停画预览 |

## 细节

### 删除

- 后端 `trash_html_page(path, page_path)`：先 `resolve_root`，再依次校验「存在」「是 .html/.htm」「在根目录内」，最后复用 `folder_mirror::remove_entries` 的 PowerShell 回收站通道。
- 前端确认框写明路径与「可从回收站恢复」，成功后 `forgetHtmlPageConfig` + `refreshHtmlFolder`。
- 清理配置是为了避免同名页面（尤其 `index.html`）再出现时继承上一张卡的显示名 / 颜色 / 隐藏状态。

### 就地改名

- 只写 `Directory.htmlNames[绝对路径]`，不动磁盘文件名 —— 与右键「重命名卡片」同一条链路。
- 「单击启动」模式下点标题会先压一个系统双击窗口（≥200ms）再打开；双击进改名时取消这次延迟打开，所以不会开着浏览器又弹输入框。
- 改名期间这张卡的 dnd 拖拽被禁用，输入框里的 pointerdown 也不传给卡片。

### 拖动性能

- 拖边框：`pointermove` 只记最后一帧的尺寸，`requestAnimationFrame` 里合并成一次 `setLiveSizes`；松手前补一次 flush 保证落盘的是最终尺寸。
- 拖边框时预览按「按下手柄那一刻的尺寸」排版，外框跟着鼠标变而 iframe 宽高与缩放不动，省掉每帧一次整页重排；同帧关掉整墙的 transition。
- 拖动换位：非拖动卡片的 `iframe` 用 `visibility: hidden` 暂停绘制，同色成组框（ResizeObserver 逐帧量坐标）与缩放期间一律不挂载。

## 验证

- `npx tsc --noEmit` 通过；`npm test` 509 用例 / 72 文件全绿（新增 `src/stores/appStore/__tests__/htmlPageDelete.test.ts` 2 例）。
- `npm run build` 通过（含 prebuild 的 verify-source-fixes）。
- `cargo check` 通过（仅既有 `confidence` / `arboard` warning）。
- `npm run tauri:build` release 8m56s，产物 `src-tauri/target/release/shortcut-launcher.exe` 188,477,440 字节 v0.1.243，NSIS `Yue launcher_0.1.243_x64-setup.exe`。
- 便捷版同步：`C:\Users\yile\DeskBox\DeskBox\Yue Launcher.exe` 从 0.1.242（188,448,768 字节）更新到 0.1.243，SHA256 与源一致（前缀 5248308046228d81），旧版备份 `.workbuddy/portable-backup/Yue Launcher_0.1.242.exe`；`.old-0.1.241` 仍被占用未清掉，下次同步自动处理。运行中的窗口还是旧版，重开生效。
