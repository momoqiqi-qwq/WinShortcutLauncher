# V217 图片预览缩放手势适配

双击图片卡片后，图片会在启动器内打开全屏预览。预览层本来已经监听普通滚轮并按光标位置缩放，但触控板双指捏合在 Chromium 中会产生带 `ctrlKey` 的 `wheel` 事件，而全局界面缩放监听位于 `window` 捕获阶段，会先把事件拦截掉。

V217 让 `.image-viewer` 目标从全局 `Ctrl + 滚轮` 界面缩放中让行。这样：

- 双击图片进入预览后，触控板双指捏合和 `Ctrl + 滚轮` 只改变预览图片倍率；
- 缩放仍以指针位置为锚点，沿用预览层的 1×–8× 范围；
- 图片卡片原有的 `Ctrl + 滚轮` 缩放不变；
- 普通界面区域的 `Ctrl + 滚轮` 仍然缩放主界面或设置界面。

相关代码：

- `src/hooks/useCtrlWheelZoom.ts`
- `src/hooks/__tests__/useCtrlWheelZoomTarget.test.ts`
