# V269 · Link Drop 落地三处隐患

> 版本：启动器 0.1.269 / 扩展 0.2.3
> 主题：V268「发送时选落点」上线后复查出来的三个真 bug，全部有复现证据。

## 1. 卡片 id 撞车（已复现）

**症状**：同一条链接先后发到两个不同子目录，两个目录里的卡片 id 一模一样。

**根因**：Rust 的 `merge()` 按 url 合并收件箱条目 —— 同一条链接在收件箱里永远只有一行、一个 id；落地卡片 id 又只由它派生（`'link-' + entry.id`）。

**复现**（vitest，`landLinkDropItems`）：

```
先落 d1 → d1 = ["link-a1"]
再落 d2 → d2 = ["link-a1"]      // 撞车
```

**修法**：`toShortcutItem()` 的 id 再加一段随机后缀（`link-<entryId>-<base36>`）。同目录内的去重仍旧由 url 归一化负责，不依赖 id。

## 2. 重试额度被快照烧光

**症状**：一过性失败（配置还没读出来、IndexedDB 正忙）也会永久停在「待落地」，只试了三次就再也不动。

**根因**：老 hook 是「items 数组一变就重试、失败 +1、三次停手」，而 `link_drop_set_targets` **自己也会推一次全量快照** —— 每次推目录树都白扣一次额度，实测能在半秒内烧光三次。

**修法**：新增 `src/lib/linkDropRetry.ts`，失败后按 **1.5s → 5s → 15s → 45s** 退避，5 次才放弃；等待期间由 `useLinkDropLanding` 里的 `tick` 定时器自己唤醒，不靠新快照推动；最后一次失败明确提示「试了 5 次都落不了地：<原因>」。纯函数 `landingRetryDelay(attempts)` 有单测（`src/lib/__tests__/linkDropRetry.test.ts`）。

## 3. 推目录树失败被当成「推过了」

`setTargets()` 原来把 invoke 失败也返回 `0`，与「推成功但一个配置都没有」不可区分；`publishLinkDropTargets()` 又先记签名再发送 —— 一次失败的推送会让之后同内容的重推被跳过。
现在失败返回 `-1`，只有真正送到才更新 `lastSignature`。

## 4. 空链接兜底

`landLinkDropItems` 直接拒绝纯空白 url（记 failed，原因「链接是空的」），不再往目录里塞 path 为空白串的卡片。

## 5. 扩展队列别丢落点（0.2.3）

**症状**：同一条链接先「只发到收件箱」、再选目录发一次（离线时），第二次被当成重复丢掉，选好的落点没了。

**根因**：`enqueue()` 的去重键是 `sourceType|url`，不含落点。

**修法**：键改成 `sourceType|url|配置|父目录|子目录`；`enqueue()` 返回「这次真正进队列几条」，`SendResult` 新增 `duplicate`；当前页与书签页分开报「已发出 / 已入队 / 重复」，重复不再显示成「发送失败，检查连接」。

### 探针实测（`tmp/probe-queue.mjs`，headless Chrome 157 + 零依赖 mock hub）

```
hub 起来 → 抽屉里选 主工作台/开发/工具 → 杀掉 hub → 点子目录（离线）
queue after targeted send = 1
再发同一条「只发到收件箱」
queue after inbox-only     = 2        // v0.2.2 这里会是 1（落点被吞）
hub 回来 → 自动重连 → flushQueue 补发
frame: [{url: …scriptcat…, target: "工具", queued: true},
        {url: …scriptcat…, target: null,   queued: true}]
queue after reconnect = 0
```

## 验收清单

- [x] `npm run typecheck`（启动器）干净
- [x] `npm run test` → 84 文件 / 639 例通过（新增 4 例：重试节奏 2 + 落地回归 2）
- [x] 扩展 `tsc --noEmit` 干净、`pnpm build` 通过、`manifest.json` 实测 `0.2.3`
- [x] 离线队列探针（上表）两帧都带对落点、queue 归零
- [x] release 构建 + 便捷版同步（见交付说明）

## 已知边界（没做的）

- 落地失败 5 次后不会自动复活：要再落一次，把那条链接重新发一遍（Rust `merge` 会清掉 `landed_at` 重试）。
- 扩展「自动发送」开关走的是「只进收件箱」，不套用记住的落点 —— 避免后台静默往目录里塞卡片。需要落地就手动点一次发送。
