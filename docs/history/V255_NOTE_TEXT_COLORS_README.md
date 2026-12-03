# V255 — 便签文字颜色 & 分界线菜单修复

## 做了什么

1. **便签里给文字上色**：选中一段文字 → 右键 → 「文字颜色」→ 点色块。9 个预设色 + 「清除颜色」。没选文字直接右键， رنگ 作用在光标所在的那一整行。
2. **修「插入分界线」**：贴右边缘 / 毛玻璃主题下面板点了没反应、菜单飞到屏幕外的毛病。

## 上色是怎么做的（为什么不是 contenteditable）

便签正文一直是单个受控 `<textarea>`（`src/components/ContentArea/NoteEditor/NoteEditor.tsx`）。换成 contenteditable 会丢掉输入法、撤销栈、行号槽对齐、`+区号自动补国旗` 那套基于 selectionStart 的逻辑。

所以改成**双层**：

- 下层 `.notes-color-layer`：`aria-hidden` 的只读副本，把文字按颜色区间切成若干 `<span>`，有颜色的段加 `style="color:..."`。
- 上层原 `textarea`：文字设成 `color: transparent`，只留 `caret-color`、`::selection`、占位符。
- 两层用同一组 CSS 变量（`--note-padding` / `--note-font-size` / `--note-line-height`），`syncColorLayer()` 每次渲染把下层的 `padding-right` 补上滚动条宽度、`transform` 对齐 `scrollLeft/scrollTop`。

数据模型：`NoteColorRun { start, end, color }`，存在 localStorage 的 `yue-note-colors-v1` 下，键是目录 id。

## 编辑时区间怎么跟

`diffNoteEdits(previous, next)` 用前后缀求最小 diff（position / removed / inserted），`adjustNoteColorRunsForEdit` 三种情况：

- 改动点完全在区间之后 → 整体平移；
- 改动点落在区间内 → 区间变长 / 裁短；
- 区间被删空 → 丢弃。

因为走的是「文本 diff」而不是「知道用户点了哪个键」，所以自动补国旗（在 `+` 前插一个旗子 emoji）造成的位移也一起被平移，不会串色。

## 分界线菜单为什么坏、怎么修的

坏因：二级菜单原来渲染在「插入分界线」这一个 `.menu-item` 内部，并且用 `position: fixed` 定位。只要任一祖先带 `backdrop-filter` / `transform` / `contain`（几个毛玻璃主题都有 `backdrop-filter`），`fixed` 的包含块就从视口换成了那个祖先，`left/top` 被二次偏移 —— 于是菜单要么看不见，要么点到的是空气。

修法两条：

1. 二级菜单改成 `createPortal(..., document.body)`，脱离祖先的包含块。
2. 定位抽成纯函数 `computeSubmenuPlacement(anchor, size, viewport)`：
   - 右侧放不下 → `side: left` 向左翻；
   - 下方放不下 → 上翻；
   - 高度不够 → 返回 `maxHeight`，面板自己滚。

抽成纯函数是为了能断言；组件里只剩「量 rect → 调函数 → 写 style」。

## 文件

| 文件 | 作用 |
| --- | --- |
| `src/lib/noteTextColors.ts` | 颜色区间模型、归一化、覆盖式上色、编辑平移、切段 |
| `src/lib/noteSubmenuPlacement.ts` | 二级菜单定位 |
| `src/lib/__tests__/noteTextColors.test.ts` | 15 条区间 / 平移 / 切段单测 |
| `src/components/ContextMenu/NoteContextMenu.tsx` | portal 二级菜单 + 颜色子菜单 |
| `src/components/ContentArea/NoteEditor/useNoteEditorController.ts` | 区间状态、持久化、`syncColorLayer`、`resolveColorTarget` |
| `src/components/ContentArea/NoteEditor/NoteEditor.tsx` | 颜色层 + textarea 双层结构 |
| `src/components/ContentArea/ContentArea.css` | `.notes-text-stack` 等样式 |

## 验证

- `npx tsc --noEmit` 通过；`npx vitest run` 79 文件 / 579 条全绿。
- CDP 真浏览器（`tmp/harness/`）：右键菜单四项、色板 9 色、点色后 store 写入 `#5aa9ff [35,38)`、在区间前插字平移 +2、区间内插字变长；行号开启时颜色层与 textarea 的 `font-size/line-height` 完全一致（15px / 25.5px）。
- 贴右边缘右键：主菜单夹在视口内（x=615,w=210 → 825 < 884），二级菜单向左翻（x=339），点选项正常插入分隔线并关闭菜单。
