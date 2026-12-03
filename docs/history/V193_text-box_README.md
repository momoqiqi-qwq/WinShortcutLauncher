# V193 文本框卡片

## 用法

1. 在桌面空白处右键 → **添加文本框**，当前子目录里会出现一块 260 × 140 的文本卡片。
2. **双击卡片**直接改字；`Esc` 放弃这次修改，点开别处或 `Ctrl + Enter` 保存。
3. 拖卡片**边框或四角**改大小，八个方向都可拖；左侧/上侧拖动时被拖的那条边跟着光标走，松手才落盘。
4. 右键卡片 → **编辑文本**：改正文、字号（12–48）、对齐（左/中/右）；名称留空时自动取正文第一行。
5. 文本框和普通项目一样参与排序、复制、剪切、创建副本、复制到目录、移动到目录、删除、上色。

开始菜单、映射文件夹和 HTML 目录里不提供「添加文本框」，因为这些目录的内容来自真实文件，配置里没有地方保存文本框。

## 实现要点

| 位置 | 改动 |
| --- | --- |
| `src/lib/textBox.ts` | 文本框数据模型、尺寸/字号夹紧、默认值、名称推导、新建工厂 |
| `src/types.ts` | `ShortcutType` 增加 `'text'`；`ShortcutItem.textBox`；`AreaContextMenuItemId` 增加 `'addText'` |
| `src/stores/appStore/normalizers.ts` | `normalizeTextBox`；有 `textBox` 时推断为 `text`，路径清空、图标不取 |
| `src/components/ContentArea/ItemCard.tsx` | 行内编辑（contentEditable）、尺寸拖拽复用图片卡片八向手柄、文本卡样式类 |
| `src/components/ContentArea/ItemCard.css` | `.text-card` / `.text-card-body` / 编辑态 / 空文本占位 |
| `src/components/ContextMenu/AreaContextMenu.tsx` | 「添加文本框」菜单项 |
| `src/components/ContextMenu/ItemContextMenu.tsx` | 右键「编辑文本」；编辑弹窗支持正文、字号、对齐；文本框不显示图标/启动相关项 |
| `src/lib/itemClickActions.ts` | 复制内容改为正文，标签「文本内容」 |
| `src/lib/launchShortcut.ts` / `refreshShortcutIcon.ts` | 文本框不走启动、不取图标 |
| `src/lib/experienceSettings.ts` + 设置页 | 区域右键菜单可隐藏「添加文本框」 |

## 尺寸与持久化

- 默认 260 × 140，最小 120 × 72，最大 1200 × 1200；拖拽过程中只改本地临时尺寸，`pointerup` 时 `updateItem` 落盘。
- 旧配置里缺失或损坏的 `textBox` 由 normalizer 收敛：正文上限 20000 字，字号 12–48，对齐只认 left/center/right。
