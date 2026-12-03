# V268 · Link Drop 发送时选落点（配置 → 父目录 → 子目录）

> 一句话：扩展里点「发送到 Link Hub」不再直接丢进收件箱，而是先问「放到哪」，选完那一刻启动器直接在那个子目录里长出一张卡片。

## 这一版加了什么

| 能力 | 位置 | 说明 |
| --- | --- | --- |
| 落点抽屉 | link-drop/src/components/TargetSheet.tsx | 三步：配置 → 父目录 → 子目录；面包屑可回跳；底部常驻「只发到收件箱（不落地）」 |
| 记住上次 | link-drop/src/lib/targets.ts | storage key linkdrop.target，下次打开直接停在子目录步 |
| 落点随报文走 | link-drop/src/lib/socket.ts → background.ts | sendItems(items, target)，每条 item 带 target，离线入队也带 |
| 落点树实时 | src/lib/linkDropTargets.ts | 切配置 / 改分组 → 600ms 防抖重报 → JSON 签名去重后才发包 |
| 落地成卡片 | src/hooks/useLinkDropLanding.ts + src/lib/linkDropLanding.ts | 归一化去重 → addItems() 长卡片 → markLanded() 打徽章 |
| 后端协议 | src-tauri/src/link_hub.rs | link-drop.targets 请求/应答、link_drop_set_targets、link_drop_mark_landed |

## 数据形状（WS 报文）

扩展 → 启动器：

    { "type": "link-drop.targets", "id": "ld_xxx" }

启动器 → 扩展：

    { "type": "link-drop.targets.ok", "id": "ld_xxx", "profiles": [
      { "id": "p1", "name": "主工作台", "groups": [
        { "id": "g1", "name": "开发", "directories": [ { "id": "d1", "name": "工具", "count": 4 } ] }
      ]}
    ]}

发送（带落点）：

    { "type": "link-drop.items", "items": [
      { "url": "…", "title": "…", "target": {
          "profileId": "p1", "profileName": "主工作台",
          "groupId": "g1", "groupName": "开发",
          "directoryId": "d1", "directoryName": "工具" } }
    ]}

Hello 应答多回 "targets": true，扩展据此判断对面是否支持选落点（旧版启动器没有这个字段就不会弹抽屉的第二步）。

## 落地的判定顺序

1. 收件箱里 target 非空且 landedAt 为空 → 交给落地器。
2. normalizeLinkUrl() 归一化：去 hash、去结尾斜杠、去 www.、去默认端口，**保留 query**。
3. 目标目录已有同 URL → 记 duplicates（跳过，不重复长卡）。
4. 目录不存在 / 档案不存在 → 记 failed（不静默吞掉）。
5. 成功 → addItems() 长卡片 → markLanded() 打「已落地 · 配置 / 父 / 子」徽章；收件箱那条不删，留痕。
6. 单条最多重试 3 次，running Set 防重入。

跨配置落地走「读存档 → 只改那份的 groups → 写回」，写盘失败会把刚算成功的 landed 全部撤回并整体记 failed——不给假成功。

## 实测证据（2026-11-22）

- **环境**：本机 Chrome 157 已不认 --load-extension（无论 headless 还是 headed，扩展都不出现），改用 CDP 命令 Extensions.loadUnpacked 装载 .output/chrome-mv3，扩展 id 派生为 gmohcponiidnbbhlfdnbdpnildfnhiag。接收端是零依赖 mock hub（link-drop/tmp/mock-hub.mjs，端口 8792——8790 被正在运行的旧版启动器占着）。
- **抓到两条 link-drop.items**：
  - 选完落点那条：target:{profileId:"p1",profileName:"主工作台",groupId:"g1",groupName:"开发",directoryId:"d1",directoryName:"工具"} → hub 回 ack accepted:1。
  - 「只发到收件箱」那条：**没有 target 字段**。
- **记住上次**：第二次点发送，抽屉直接停在「哪个子目录」，面包屑是 主工作台 › 开发 › 选子目录。
- **截图**：tmp\linkdrop-v267\01-current.png … 07-inbox-only.png（380×700 @2x）。

## 已知边界

- 抽屉里的条数（count）是启动器上报那一刻的快照，不是实时数据库。
- 「记住上次」按 id 认，改名不会失效；但目标目录被删掉时，抽屉会退回收件箱模式（没有落点可用），不报错。
- mock hub 只验证了「扩展 → 启动器」这一段；启动器内部的落地由单测覆盖（src/lib/__tests__/linkDropLanding.test.ts，7 例）与 Rust 单测（link_hub::tests）。

## 验收清单

- [x] npm run typecheck 通过
- [x] npx vitest run src/lib/__tests__/linkDropLanding.test.ts 7 例全绿
- [x] npx tsc --noEmit（扩展）通过
- [x] pnpm build（扩展）通过
- [x] headless Chrome + mock hub 抓到带 target 的报文（见上）
- [ ] release 构建 + 便捷版同步
