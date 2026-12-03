# V260 — 接入「Yue Link Drop」收件箱

配套扩展：`E:\E-Develop-Project\link-drop`（Chrome MV3，名字 **Yue Link Drop**，版本 0.2.1）。
本次把启动器一侧的**接收端 + 收件箱面板**做出来，从此扩展点「发送」就能把浏览器里的标签页 / 书签推进启动器。

## 1. 协议（启动器 = 服务端，扩展 = 客户端）

- 端点：`ws://127.0.0.1:8790`（只监听回环，不对外）。端口被占用时服务每 5 秒重试，**不影响启动**，错误只显示在面板状态行。联调 / 自动化测试可以用环境变量 `YUE_LINK_DROP_PORT=18790` 换端口，别去抢正在运行那份实例的 8790（v0.1.262 起）。
- 传输：标准 WebSocket（RFC 6455），纯 `std` 实现 —— 没有引入 `tokio-tungstenite` 之类的依赖。支持 126 / 127 扩展长度、客户端掩码、分片合并、闭合帧。`Sec-WebSocket-Accept` 用自实现的 sha1 + base64 计算。

| 方向 | 帧 | 说明 |
| --- | --- | --- |
| 扩展 → 启动器 | `{"type":"link-drop.hello","client":"yue-link-drop/0.2.1"}` | 连上就发，启动器回 `hello.ok` |
| 启动器 → 扩展 | `{"type":"link-drop.hello.ok","server":"yue-launcher","version":"0.1.260","port":8790}` | 扩展据此判断对面是不是启动器 |
| 扩展 → 启动器 | `{"type":"link-drop.items","id":"<批次id>","items":[{...}]}` | 一次一批；`id` 用于对齐 ack |
| 启动器 → 扩展 | `{"type":"link-drop.ack","id":"<批次id>","accepted":2}` | **扩展只有收到 ack 才会从队列里删条目**，所以这批 ack 是「断线队列」能自愈的关键 |
| 扩展 → 启动器 | `{"type":"link-drop.ping"}` | 心跳，启动器回 `pong` |

`items[]` 的字段（扩展侧 camelCase，启动器一一对应）：

```json
{
  "url": "https://example.com/a",
  "title": "页面标题",
  "favicon": "https://example.com/favicon.ico",
  "sourceType": "tab",            // tab | bookmark
  "bookmarkPath": "书签栏 / 设计",   // 只有书签带
  "capturedAt": "2026-11-21T11:22:33.000Z"
}
```

未知字段（`version`、`sentAt`、`id` 等）一律忽略，扩展以后加字段不会把启动器弄崩。

## 2. 合并与落盘

- 去重键是 **url**：同一批重发、或者过两天又发一遍同一个链接，列表里仍然只有一条 —— 只是刷新标题 / favicon / 来源，并把它重新标成**未读**。
- 上限 **500 条**，超出丢最老的。
- 落盘位置是一条**候选链**，按顺序试到第一个能写进去的：
  1. `%APPDATA%\com.yue.launcher\link-drop.json`（Roaming，正常权限下最先用）
  2. `%USERPROFILE%\AppData\LocalLow\com.yue.launcher\link-drop.json` ← **实际落点**
  3. 启动器 exe 同目录（绿色便携场景）
  4. `%LOCALAPPDATA%\YueLauncher\link-drop.json`
  5. `%TEMP%\link-drop.json`（最后兜底）
- 为什么不直接写 Roaming：启动器按设计把自己降到 **Low IL** 运行（`[integrity] startup level=Low rid=0x1000`），Low 进程写 Roaming 被拒（实测 `os error 5`）。LocalLow 才是低完整性进程的合法写入区，所以实际落在第 2 个。
- 启动时先找「已经存在文件」的那个候选（`resolve_store_path`），重启后接着上次的数据，不会因为落点变了就清空。
- 写法是「先写 `<名字>.tmp` 再 rename」，断电不会留下半个文件；rename 失败退化为直接写。

## 3. 界面

- 顶栏在「文件中转站」右边多了一个 **Inbox** 图标，有未读时右上角挂 8px 圆点。和别的顶栏按钮一样可以在「设置 → 显示 → 顶栏按钮」里**排序 / 隐藏**（`WindowControlId` 新增 `linkDrop`，旧配置自动补位，不需要迁移）。
- 面板从右侧滑出（`min(420px, 86vw)`、z-index 9000、Esc 关闭、系统开了「减少动态效果」就不做动画）：
  - 状态行三态：`监听 8790 · 扩展已连接` / `等扩展连入` / 端口被占时的具体错误。
  - 工具栏：`全部已读`、`清空`。
  - 列表项：favicon → 标题 → 域名 + `标签页`/`书签` 徽标 + 时间；hover 出现 `打开` / `复制` / `删除`。`打开` 走既有的 `launch_item`，跟中转站、图片预览同一套浏览器/配置选择逻辑。
  - 空态直接给出该填的地址：`ws://127.0.0.1:8790`。

## 4. 怎么自己验一遍

1. 启动启动器 → 顶栏点 Inbox → 状态行应显示「监听 8790 · 等扩展连入」。
2. Chrome 里打开扩展 `Yue Link Drop` → 设置页 `WS 地址` 保持默认 `ws://127.0.0.1:8790` → 面板应变成「扩展已连接」。
3. 在任意页面点扩展的「发送当前标签页」，或在书签页整组发送。
4. 启动器 Inbox 里应出现条目、顶栏图标亮起未读点；点条目能用你默认的浏览器打开。

协议层可以用 Node 直接模拟（Node ≥ 22 自带 WebSocket）：

```js
const ws = new WebSocket('ws://127.0.0.1:8790');
ws.onopen = () => {
  ws.send(JSON.stringify({ type: 'link-drop.hello', client: 'node-probe' }));
  ws.send(JSON.stringify({
    type: 'link-drop.items', id: 'p1',
    items: [{ url: 'https://example.com/a', title: 'A', sourceType: 'tab', capturedAt: new Date().toISOString() }]
  }));
};
ws.onmessage = (e) => console.log(e.data);
```

## 5. 代码位置

| 文件 | 作用 |
| --- | --- |
| `src-tauri/src/link_hub.rs` | WS 服务 + 合并 + 落盘 + 5 个命令（自实现 sha1 / base64 / 帧编解码） |
| `src-tauri/src/lib.rs:11,426,508-512` | `mod link_hub;` / `start(app.handle().clone())` / 命令注册 |
| `src/lib/linkDrop.ts` | 前端 store（`useSyncExternalStore`）+ `invoke` 封装 + `listen('link-drop:state')` |
| `src/components/LinkDrop/` | `LinkDrop.tsx` 壳 + `LinkDropPanel.tsx` 面板 + `LinkDropPanel.css` |
| `src/components/DeferredPanels.tsx` | `DeferredLinkDrop` 懒加载 |
| `src/hooks/useOverlayRouter.ts` | `linkDropOpen` / `openLinkDrop` / `closeLinkDrop` / 关闭链顺序 |
| `src/components/TopBar/TopBar.tsx` | Inbox 按钮 + 未读点 |
| `src/types.ts:16`、`src/stores/appStore/defaults.ts`、`src/components/Settings/DisplaySettings.tsx` | 顶栏按钮 id / 默认顺序 / 标签文案 |

## 6. 已知边界

- **没有鉴权**：只绑 `127.0.0.1`，同一台机器上的任何程序都能连上来推链接（跟绝大多数本地剪贴板桥一致）。要更严可以后续加 `token` 握手字段，扩展侧已支持传 token。
- **不做 https 页面跳转拦截**，也不监听剪贴板 —— 只处理扩展显式发来的批次。
- 面板里没有「搜索 / 标签 / 分组」，收到什么显示什么；500 条上限外的老条目直接丢。

## 7. v0.1.262 的三处加固

- **关闭握手走完再断**：扩展发 CLOSE 后，服务端先回 close 帧，再把读超时压到 200ms、最多等 600ms 读到客户端 FIN 才断开。以前写完 close 立刻断 TCP，客户端（Chrome 的 WebSocket、Node 的 undici 都一样）会拿到 `1006 abnormal`，扩展据此误判掉线、白跑一次重连。
  - 复现 / 验收用 `tmp/raw-ws-check.mjs <port>`（纯 `net` + 手写帧，不依赖浏览器）：正常应是 `sending CLOSE(1000)` → `FRAME opcode=0x8 len=2` → `EOF from server` → `hadError=false`。
  - `tmp/linkdrop-e2e.mjs [ws://127.0.0.1:PORT]` 的 `ok` 项应为 `true`（以前结尾必带一条 `FAIL WebSocket 报错`）。
- **落盘「可写优先」**：启动器可能以 Low IL 运行，此时 `%APPDATA%\com.yue.launcher\link-drop.json` 读得到、写不进（`拒绝访问 os error 5`）。旧逻辑只看文件是否存在 → 启动读 Roaming 的旧数据、保存落到 `%USERPROFILE%\AppData\LocalLow\...`，用户看到的是「收件箱像是空的 / 新条目没进来」。现在 `path_is_writable()` 先探写权限，顺序为「已有且可写 → 第一个可写 → 第一个候选」。
- **端口可用 `YUE_LINK_DROP_PORT` 覆盖**：只影响服务端绑定，扩展侧仍然连 8790（除非你在扩展设置里改地址）。
- 验证记录（debug 版，Low IL，端口 18790）：`[integrity] startup level=Low` → 读回 LocalLow 的 3 条 → 探针推 3 条 → `[link-drop] saved 3 items -> ...\LocalLow\com.yue.launcher\link-drop.json`，Roaming 文件 mtime 未变（没再出现两边分叉）。
