# V265 — Link Drop 引导卡：打开扩展文件夹 + 写注册表「强制安装」

> 版本：0.1.265　日期：2026-11-22　对应 CHANGELOG：`## V265（最新）`

## 1. 这一版加了什么

上一版（V263）的引导卡只会「打开扩展页 / 复制路径 / 重新铺一份」。这一版补两件事：

1. **打开文件夹** —— 直接 explorer 打开扩展被铺到的目录，不用再去地址栏粘路径；「加载已解压的扩展程序」那个选择框要的正是这个目录。
2. **强制安装（写注册表）** —— 把扩展写进 Chrome 的 `ExtensionInstallForcelist`，理论上所有 profile、所有新装的 Chrome 都会自动带上它、并且用户卸不掉。

第二条是用户明确要的（「做新浏览器都会触发的注册表形式的那种」）。下面先说它到底行不行。

## 2. 实测：这台机器上注册表强制安装走不通（非商店源）

本会话 shell 是管理员（`isAdmin=True`，`AWAQWQ\yile`），所以能写 HKLM，实验是真的跑过而不是猜的。

| 步骤 | 做法 | 结果 |
| --- | --- | --- |
| 1 | HKLM `ExtensionInstallForcelist` 追加 `4 = mofhfl…;https://yue-link-drop.pages.dev/updates.xml`（HTTPS，非 http 回环） | 写入成功 |
| 2 | 全新 profile `%TEMP%\cr-https`，Chrome 157.0.8103.79 启动 | `extDirExists=False` —— 扩展目录压根没生成 |
| 3 | `--enable-logging --v=1` 抓更新请求 | 日志里只有原有的 3 条商店条目在请求 `clients2.google.com/service/update2/crx`；**我们那条 `mofhfl…` 一次请求都没发** |
| 4 | 清理 | 注册表恢复为 `1,2,3`（remaining=1,2,3） |

结论：**非商店的 forcelist 条目在未纳管的机器上会被策略层直接丢弃**，连一条 `[BLOCKED]` 记录都不写、不走网络。所以「写注册表 → 自动装」这条路，只有当 update_url 指向**商店地址**时才真生效。

这也是为什么卡片上写的是「已写入 · 未生效」而不是「已生效」：注册表确实写进去了（用户要的那个形式有了），但 Chrome 不认。

## 3. 界面：引导卡现在的样子

扩展没连上（`snapshot.clients === 0`）时才显示，连上就自动消失。结构：

- 标题：🧩 浏览器扩展还没连上
- 一句说明：Chrome 只在机器被企业纳管时才允许策略强装商店之外的扩展
- 三步：打开扩展页 → 打开开发者模式 → 加载已解压的扩展程序
- 目录（等宽、可整段选中）
- 四个按钮，2×2：`打开扩展页` / `复制路径` / `打开文件夹` / `重新铺一份`
- 分隔线下列「强制安装（写注册表）」：
  - 徽章三态：`已生效`（绿）/ `已写入 · 未生效`（黄）/ `未写入`（灰）
  - 一段解释（纳管/商店的前置条件）
  - 机器级写入失败时，红底一行 `机器级没写成：<原因>`
  - 值块：`<扩展 id>;<update_url>`（等宽、可整段选中）
  - 两个按钮：`写入策略` / `重新写入`、`移除策略`

## 4. 三条命令

| 命令 | 作用 | 返回 |
| --- | --- | --- |
| `link_drop_extension_open_folder` | `explorer.exe` 打开已铺好的扩展目录（没铺过就先铺一份） | `StageResult` |
| `link_drop_extension_policy_status` | 读 HKCU + HKLM 的 forcelist，找出属于本扩展的那条 | `PolicyStatus` |
| `link_drop_extension_policy_apply` | 先写 HKCU（普通权限必成功），再试 HKLM；失败原因放进 `machineError` | `PolicyStatus` |
| `link_drop_extension_policy_remove` | 两处都删掉本扩展的条目 | `PolicyStatus` |

`PolicyStatus` 字段（serde camelCase）：`extensionId` / `entry` / `updateUrl` / `userValueName` / `machineValueName` / `applied` / `takesEffect` / `note` / `machineError`。

`takesEffect` 的判定：`updateUrl` 以 `https://clients2.google.com` 开头才算 `true`，否则一律 `false` 并在 `note` 里说明原因。

## 5. 注册表长什么样

```
HKCU\Software\Policies\Google\Chrome\ExtensionInstallForcelist
HKLM\SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist

名称：1..200 里第一个空位（如 "4"）
类型：REG_SZ
值：  mofhflbfonjfncfijeaoocfdgmkakbji;https://yue-link-drop.pages.dev/updates.xml
```

条目的身份靠**值前缀**认（`starts_with(EXTENSION_ID)`），所以不管之前写在第几个槽位，重新写入会复用同一条而不是越写越多。

## 6. 想让注册表真生效，只有这两条

1. **上 Chrome 商店**，把扩展 id 换成商店分配的那一个，`update_url` 用 `https://clients2.google.com/service/update2/crx`。这时 forcelist 才被接受，且用户卸不掉。
2. **把机器纳管**（域控 / CBCM 云管理，`CloudManagementEnrollmentToken`）。纳管后策略被信任，自托管源也认。

不满足上面任一条时，**用引导卡的三步手动加载**是最省事的（当前默认推荐）。

## 7. 已知边界

- HKLM 写入需要管理员；应用平时是 Low IL 启动的（`[integrity] startup level=Low`），所以 `policy_apply` 的 HKLM 那步通常失败 → 只有 HKCU 那条生效，卡片会显示「已写入 · 未生效」+ 红字原因。这是预期行为，不是 bug。
- 写/删策略都不会重启 Chrome；已经开着的浏览器要**完全退出再启动**才会重读策略。
- 移除策略只删本扩展那一条，不动别人的（原有 3 条商店条目原样保留）。
- 扩展本体仍是 v0.2.1，这一版没动扩展代码。

## 8. 验收清单

1. `npm run typecheck` 通过；`cargo check` 通过。
2. 关掉扩展连接 → 面板出现引导卡，四个按钮 2×2、警告行有底框可读、值块可整段选中。
3. 点「打开文件夹」→ 资源管理器停在 `%LOCALAPPDATA%Low\com.yue.launcher\link-drop-extension`。
4. 点「写入策略」→ 徽章变黄「已写入 · 未生效」，`reg query HKCU\...\ExtensionInstallForcelist` 能看到那条值。
5. 点「移除策略」→ 徽章回灰「未写入」，注册表里那条消失。
