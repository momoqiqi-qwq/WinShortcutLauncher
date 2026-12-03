# V204 图片预览框选：只看框内那一块

## 这一版加了什么

双击图片卡片打开预览后，右上角工具条里多了一个 **框选** 按钮（虚线方框图标），
位置在「适应窗口」后面、和「取字」同一段：

1. 点一下 → 进入框选模式。舞台四周浮出一圈虚线，光标变成十字。
2. 在图上拖一个矩形 → 松手，画面**只剩框内那一块**，并且**等比放大铺满舞台**。
   框外的内容完全藏起来（不是压暗，是真的不画）。
3. 想回全图：再点同一个按钮（这时它写着 **退出框选**），或按 Esc。

框选和双击缩放不冲突：双击放大到 2.4×（或滚轮放到 8×）之后照样能框，框出来的
就是放大状态下你圈住的那一小块 —— 想看清某个角落的细节，先双击放大、再框它，
比一路滚轮放大再慢慢拖省事。

## 为什么是「框内铺满」而不是「框内原尺寸」

「只看框选的内容」有两种做法：把框内那块原样挪到中间，或者让它铺满整个可视区域。
前者框小了就是中间一个小方块、四周一大片黑，字小得还是看不清；后者才真正解决
「我想看清这块」的诉求，所以按 **等比 contain** 铺满：倍率 = `min(舞台宽/框宽, 舞台高/框高)`，
**绝不拉伸**（只在框特别扁的时候左右留边，但比例永远正确）。

## 怎么实现的

### 裁剪：`clip-path: inset(...)`，不是改尺寸

框选几何全部由 `src/lib/imageViewerGesture.ts` 的 `focusGeometry` 算出来：

```ts
focusGeometry({ stage, display, focus }) // → { fit, width, height, offsetX, offsetY, clip } | null
```

- `width/height`：框在画布上的实际像素尺寸；
- `fit`：让框内那块铺满舞台的倍率；
- `offsetX/offsetY`：把**框心**挪到**画布中心**需要的位移（按 1× 算，实际要乘当前倍率）；
- `clip`：`inset(top% right% bottom% left%)`，直接贴在画布元素上。

用 `clip-path` 百分比的好处是：它跟着元素的 transform 一起缩放，**不用动 DOM 尺寸、
不用 canvas 重绘、不用重新算热区坐标**，纯 GPU 合成。框外的阴影/圆角也一并被裁掉
（CSS 里 `.image-viewer__canvas.is-focused .image-viewer__img` 把 box-shadow 和圆角关掉）。

> 量不到尺寸时（图还没加载完、舞台是 0×0）`focusGeometry` 返回 `null`，界面就按普通
> 预览画，不会出现「点一下图没了」。

### 位移分解：`pan + offset * zoom`

真实 transform 是：

```
translate3d(pan.x + offsetX * zoom, pan.y + offsetY * zoom, 0) scale(zoom * fit)
```

`pan` 是用户拖出来的位移，`offset*zoom` 是「框心居中」那部分。这么拆的关键收益是：
**滚轮锚点公式一个字都不用改**。原来的公式 `nextPan = anchor - (anchor - pan) * ratio`
成立的前提是「内容点的位置 = pan + zoom × 局部坐标」；框心居中那项是常数偏移，
`zoom` 一变它跟着变，而公式里的 `(offsetX + p)` 是定值，推下来还是同一个式子。
滚轮在框选视图里依然跟手，缩放时鼠标底下那个像素不动。

### 平移极限只看框内

普通预览的 `clampPan` 是「画布 × 倍率 − 舞台」再**加 72px 余量**（允许把图拖出边，
方便看贴着边缘的内容）。框选视图不能这么干 —— 框外根本没画出来，多拖 72px 只会看到
一片空白，焦点内容反而滑出画面。所以框选视图单独走 `focusPanLimits`：

```ts
limit = max(0, (框宽 * fit * zoom - 舞台宽) / 2)
```

框内刚好铺满时极限是 0（拖不动，符合直觉）；放大之后能拖的范围就是「框内比舞台大出多少」。

### 一进一出的收尾

- 进入框选视图：`zoom = 1`、`pan = 0`（框内正好铺满就是 1×）、**退出取字**并清空选字。
- 退出：同样回到 1× / 原点，也就是「整张图适屏」的原样。
- 换图（←/→ 翻页）：框选状态一并清掉，不会带着上一张的框去看下一张。
- 窗口尺寸变了：`ResizeObserver` 重算几何，并把现有 pan 夹进新的极限里。
- Esc 分层退：先退出框选视图 → 再取消正在进行的框选 → 再清选字 → 最后才关预览。

### 框选与取字为什么互斥

取字的热区是**整张图**的百分比坐标，框选视图里图被裁成一块又放大了，热区位置全错；
两套拖拽语义（拖框选字 vs 拖框裁剪）叠在一起也必然打架。所以进框选就关取字，
反过来点「取字」时也不会保留框选视图。

### 误点保护

拖出来的框小于 `FRAME_MIN_PX`（10px，按图片实际显示尺寸算）时不算数：留在框选模式里
弹一句「框选范围太小了，再拖一次」，不会把画面切成一条缝让人以为坏了。

## 相关文件

| 文件 | 改动 |
| --- | --- |
| `src/lib/imageViewerGesture.ts` | 新增 `Size` / `FocusGeometry` / `focusGeometry` / `focusPanLimits` / `FRAME_MIN_PX` / `frameRectIsUseful`；`stageCursor` 增加 `framing` |
| `src/components/ImageViewer/ImageViewer.tsx` | 框选状态机（`framing` / `frameRect` / `focus` / `focusView`）、`frame` 拖拽模式、`applyFocus` / `exitFocus`、ResizeObserver 重算、工具条按钮、底栏提示 |
| `src/components/ImageViewer/ImageViewer.css` | `.image-viewer__stage.is-framing`（虚线提示）、`.image-viewer__frame`（亮框 + 框外压暗）、`.image-viewer__canvas.is-focused` |
| `src/lib/__tests__/imageViewerGesture.test.ts` | 新增 10 条用例：等比铺满、框心居中、裁剪切边、越界收口、1× 时无平移余地、放大后的上限、误点门槛 |

全量 `npm run test`：58 个测试文件 / 374 条用例全绿；`npm run build` 通过。
