# V179 · 字体大小可调 / 设置分类光标 / 分类宽度可拖拽

## 一、字体大小（设置 → 字体 → 字体大小）

以前字号散落在各个设置页里，想要整体放大只能一项项改。V179 新增一张「字体大小」卡：

| 滑杆 | 范围 | 写入字段 | 影响 |
| --- | --- | --- | --- |
| 整体字号 | 80%–150%（步进 5%） | `display.fontScale` | 等比放大上面所有字号 |
| 项目名称 | 10–20 | `display.fontSize` | 主界面项目卡片文字 |
| 左侧子目录 | 11–22 | `display.sidebarFontSize` | 左栏子目录/条目 |
| 顶部父目录 | 10–22 | `display.topTabFontSize` | 顶部标签 |
| 右键菜单 | 12–20 | `display.menuFontSize` | 右键菜单项 |
| 设置界面 | 9–20 | `display.settingsFontSize` | 设置面板自身文字 |
| 便签正文 | 10–32 | `notes.fontSize` | 便签编辑器 |

要点：

- 「整体字号」只乘字号，不动卡片、侧栏、面板尺寸，拉到 150% 也不会把布局撑变形。
- 设置界面的实际倍率是 `整体字号 × (设置界面字号 / 12)`，并封顶 2 倍，避免 150% + 20px 把标题撑到 55px。
- 字号走 `normalizers.normalizeFontScale()` 归一化（0.8–1.5、两位小数、坏值回落默认），旧配置缺字段自动补默认值，不需要迁移。
- 「恢复默认」只还原字号，不改已选字体与生效区域。
- 设置搜索新增 7 条字号条目（含「字号 / 字体大小 / 字太小」），整体字号与设置界面字号能在搜索结果里直接拖滑杆。

## 二、设置分类光标动画

参考 `E:\E-Develop-Project\时间管理软件` 的 `src/selectionGlow.js`：

- 选中态不再由按钮自己上色，而是由一个绝对定位的高亮块（`.settings-nav-cursor`）滑动表现。
- 位移 `460ms cubic-bezier(.34,1.56,.64,1)`（轻微回弹），尺寸 `340ms cubic-bezier(.22,.8,.22,1)`（平滑），两条动画分开跑，切换分类能看出方向感。
- 关闭设置面板时把最后位置记进模块级 Map，3 秒内重新打开时从上一格滑回，而不是直接闪现。
- 开启「减少动效」时直接落位。
- 实现：`src/components/Settings/useSettingsNavCursor.ts`，用 `offsetLeft/offsetTop/offsetWidth/offsetHeight` 定位（与 zoom 缩放天然对齐），`ResizeObserver` 跟随面板尺寸变化。

## 三、设置分类宽度可拖拽

- 分类栏右缘新增手柄 `.settings-nav-resizer`：常态是一道淡色竖线，悬停变亮，`col-resize` 光标。
- 左右自由拖动，宽度 110–360px，同时按面板可用宽度收上限（内容区至少留 260px）。
- 松手写入 `localStorage['yue-launcher-settings-nav-width']`，下次打开保持；没存过就走 CSS 默认 150px（改默认值不会被旧存档钉死）。
- 双击手柄恢复默认。**注意**：`pointerdown` 里 `preventDefault()` 之后浏览器不再派发 `dblclick`，所以复位是在 `pointerdown` 里按 `event.detail >= 2` 判定的；`onDoubleClick` 只作兜底。
- 面板有 `zoom: var(--settings-ui-scale)`，`clientX` 是屏幕像素而 grid 列宽是未缩放像素，拖拽位移按 `nav.getBoundingClientRect().width / nav.offsetWidth` 换算。
- 窄屏（≤760px，分类改横排）时手柄自动隐藏。

## 四、改动文件

| 文件 | 改动 |
| --- | --- |
| `src/types.ts` | `DisplaySettings` 增加 `fontScale`、`settingsFontSize` |
| `src/stores/appStore/defaults.ts` | 默认 `fontScale: 1`、`settingsFontSize: 12` |
| `src/stores/appStore/normalizers.ts` | `normalizeFontScale()` + 两个字段归一化 |
| `src/App.tsx` | 计算缩放并写入 `--menu-font-size` / `--sidebar-font-size` / `--top-tab-font-size` / `--settings-text-scale` |
| `src/components/ContentArea/ItemCard.tsx` | 项目名称字号乘 `fontScale`，memo 依赖补字段 |
| `src/components/ContentArea/NoteEditor/useNoteEditorController.ts` | 便签字号乘 `fontScale` |
| `src/components/Settings/FontSettingsSection.tsx` | 新增「字体大小」卡与「恢复默认」 |
| `src/components/Settings/useSettingsNavCursor.ts` | 新增，分类光标动画 |
| `src/components/Settings/useSettingsNavResize.ts` | 新增，分类宽度拖拽与持久化 |
| `src/components/Settings/SettingsPanel.tsx` | 接入两个 hook、渲染光标与手柄、搜索快捷滑杆 |
| `src/components/Settings/Settings.css` | 光标、手柄、`--settings-nav-width`、`--settings-text-scale` 字号覆写 |
| `src/lib/settingsSearchIndex.ts` | 7 条字号搜索条目 + 快捷滑杆类型 |

## 五、验证

- `npm run typecheck`、`npm run test`（51 文件 / 290 用例）、`npm run build` 全过。
- 真机（Windows，WebView2）验证：分类光标切换顺滑、拖宽后布局不挤压、宽度在重启后保持、双击手柄复位为 150px。
