# V216 — 文本框：单击复制正文，双击改字

## 之前的问题

文本框卡片（v193 加的 `type: 'text'` 卡片）只有一条固定规则：**双击改字**。单击则完全交给
全局「左键启动方式」和项目自己的「单击动作 / 双击动作」设置去解析：

- 全局是「双击启动」时，单击解析成 `none` —— 点一下什么都不发生；
- 全局是「单击启动」时，单击解析成 `open`，而文本框的 `open` 被实现成「进编辑」——
  于是单击和双击都是改字，想拿走这段字只能手动选中复制。

结果就是：一块用来放标签 / 备注的文本卡片，最常用的动作（把这段字复制走）反而没有快捷方式。

## 现在的规则

| 手势 | 行为 |
| --- | --- |
| 单击 | 复制正文（整段文字）到剪贴板 |
| 双击 | 进入行内编辑（原有行为） |
| 拖出点击容差 / 按住到长按时间 | 拖动排序（原有行为） |
| 拖边框或四角 | 改卡片大小（原有行为） |

单击复制**不受**「左键启动方式」「单击动作 / 双击动作」影响 —— 和双击改字一样，文本框的这两个
手势是卡片自己定的语义，不去读那几项设置。

### 为什么单击要等一个双击窗口

双击的第一下本质上就是一次单击。如果单击立刻复制，双击就会变成「先复制一次、再跳进编辑」，
剪贴板被无意义地覆盖。所以文本框的单击走 `scheduleSingleAction('copy-path')`：

1. 按下 → 抬起（没拖动）时只**排队**，延迟 `系统双击时间 + 28ms`（夹在 220–1050ms）；
2. 这期间如果来了一次 `dblclick`，`handleDoubleClick` 里的 `cancelPendingSingleAction()`
   把排队的那次取消，只进编辑；
3. 没有第二下，排队到点就执行复制。

这套机制和 v129「单击复制 A、双击复制 B」是同一套，文本框只是复用了它，
「复制正文」走的是 `copy-path` 这一路 —— 因为 `getItemCopyPayload` 对 `type: 'text'`
的项目就是取 `item.textBox.text`，标签也叫「文本内容」。

### 拖动排序为什么没坏

文本框现在被当成「有单击动作」的卡片（`singleClickHasAction = isTextBox || singleClickAction !== 'none'`）。
这意味着 `pointerdown` 不再立刻交给 dnd-kit，而是：

- 指针挪出点击容差（`behavior.itemDragTolerance`）→ 立刻接入排序拖拽；
- 或者按住到 `behavior.itemDragLongPressMs` → 接入排序拖拽；
- 原地按下抬起 → 走上面的复制。

## 改动的文件

| 文件 | 改了什么 |
| --- | --- |
| `src/components/ContentArea/ItemCard.tsx` | `handlePointerUp` 增加文本框分支（排队复制正文）；`singleClickHasAction` 计入文本框；空文本时给专用提示；卡片提示文案 |
| `src/components/ContentArea/ItemCard.css` | 文本框卡片光标 `pointer` → `copy`（编辑态仍是 `text`） |
| `src/components/ContextMenu/AreaContextMenu.tsx` | 「添加文本框」的 title 补上单击复制 |
| `src/components/ContextMenu/ItemContextMenu.tsx` | 文本框编辑面板提示补上单击复制 |
| `src/components/Settings/ContextMenuSettingsSection.tsx` | 右键菜单设置里 addText 的说明补上单击复制 |
| `src/lib/textBox.ts` | 头注释更新为「单击复制 / 双击改字」 |

## 验证

1. 全局「左键启动方式」= 双击：单击文本框 → 弹「已复制文本内容：…」，剪贴板是正文；
2. 全局「左键启动方式」= 单击：同上，单击不再进编辑；
3. 双击同一个文本框 → 进编辑、光标在末尾，剪贴板**没有**被覆盖；
4. 编辑中 `Esc` 放弃、点开别处 / `Ctrl+Enter` 保存 —— 与 v193 一致；
5. 多选模式（`Ctrl + 右键`）下单击仍然是「选中 / 取消选中」，不触发复制；
6. 拖动排序、拖边框改大小、右键菜单全部照旧。
