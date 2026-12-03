# V189 配置行上色 + 相邻同色成组框

## 这一版加了什么

「配置文件」面板（`ConfigProfilesMenu`）的每一行，手柄右边多了一个颜色圆点：

- 点开是 **8 个预设色**（琥珀 / 青绿 / 天蓝 / 紫色 / 玫红 / 珊瑚 / 石墨 / 大红）、
  **跟随主题**、**自定义…** 三个动作。
- 自定义走跟子目录 / 项目一模一样的 `uiPrompt` + `isHexColor` 校验：
  支持 `#RGB` / `#RGBA` / `#RRGGBB` / `#RRGGBBAA`，输错会 `uiAlert` 提示，
  **留空表示跟随主题**（等价于取消上色）。
- `⋯` 行菜单里也有一项「给这个配置上色 / 更换颜色」，跟圆点打开的是同一个色板。
- 上了色的行：左边浮出一条 3px 色条，边框与底色朝该色偏移；当前正在使用的那行
  也照样用自己的颜色（不再一律被主题强调色盖住）。

### 相邻同色自动成组框

同一套规则（`src/lib/colorFrames.ts` 的 `resolveColorFrameClusters`）：
按显示顺序找出「颜色相同且相邻」的行，数量 ≥ 2 才成组；颜色比较忽略大小写。

为什么没直接复用 `components/ColorClusterFrames.tsx`：那个通用组件是按
`element.offsetTop` **分行**切段的（给横向网格 / 左侧竖排 tab 用）。配置文件列表
是一列竖排行，按行切段会让相邻两行各自一个框、中间露出一道接缝。所以
`components/TopBar/ProfileColorClusterFrames.tsx` 改成**一组只画一个矩形**：
量出整组覆盖的包围盒（min/max of `offsetLeft/offsetTop/宽高`，pad 3，左/上夹到 ≥ 0）。

- 框 `pointer-events: none`，不吃点击 / 右键，也不挡拖动排序。
- 拖动排序期间 `suppressed` → 框淡出，松手重测，避免框停在旧位置。
- `ResizeObserver` + 首帧后 `setTimeout(0)` 补测一次（字体/图标尺寸稳定前量到的
  高度会偏小）。

## 数据怎么存

`ConfigProfileMeta` 新增可选 `color?: string`（`src/lib/configProfiles.ts`），
IndexedDB 库 `yue-launcher-config-profiles` 的 `profiles` store 里多一个字段，
不需要升 DB 版本（可选字段）。

写入走新函数：

```ts
setConfigProfileColor(id: string, color?: string): Promise<ConfigProfileMeta>
```

- 传空 → `delete next.color`（恢复跟随主题）。
- **不动 `updatedAt`**：上色不算内容变更，否则光换个颜色就会被当成「这个配置刚编辑过」。
- 界面侧是乐观更新：先改 state 立刻变色，写库失败再 `listConfigProfiles()` 读回真实
  状态 + `uiAlert` 提示（和 V187 拖动排序的回滚方式一致）。

## 几个细节

- 行网格从 `18px minmax(0,1fr) auto 30px` 变成 `18px 16px minmax(0,1fr) auto 30px`，
  多的那一列就是颜色圆点。
- 色板是行内绝对定位弹出层（`left: 22px`）；靠列表底部三行时加 `.flip-up` 朝上弹，
  否则会被 `overflow-y: auto` 的列表裁掉。打开色板的行加 `.color-open` 抬 z-index，
  免得被下一行盖住。
- Esc 的层级：先关色板 → 再关 `⋯` 行菜单 → 再关面板。
- 拖动开始时同时收起行菜单和色板。
- 面板底部说明文字补了一句上色 / 成组框的用法。
