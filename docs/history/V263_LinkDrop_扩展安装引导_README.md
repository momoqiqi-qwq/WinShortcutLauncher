# V263 · Link Drop 扩展安装引导

> 一句话：**自托管 crx 不可能被 Chrome 策略静默装上**（`chrome://policy` 里是 `[BLOCKED]`），
> 所以启动器不再假装能一键装，改成「把扩展铺到本地 + 打开扩展页 + 三步提示」，用户点三下就好。

## 1. 证据：策略路线为什么死了

实测位置：`HKLM\Software\Policies\Google\Chrome\ExtensionInstallForcelist`，写入值 `90` =
`mofhflbfonjfncfijeaoocfdgmkakbji;https://yue-link-drop.pages.dev/updates.xml`（HTTPS 已上线、
`updates.xml` 返回 200 / `application/xml`），然后用 CDP 打开 `chrome://policy` 读文本，得到：

- 该条目显示为 `[BLOCKED]mofhfl...;https://yue-link-drop.pages.dev/updates.xml`，状态「错误, 警告, 冲突」；
- 错误：「ExtensionInstallForcelist[3] 出错了：扩展程序 ID 无效。」；
- 警告原文：「系统检测到，此计算机不是由企业管理，因此政策只能自动安装 Chrome 应用商店中的扩展程序。
  对应的 Chrome 应用商店更新网址为“https://clients2.google.com/service/update2/crx”。」

结论：Chrome 157 在**非企业纳管**机器上只允许策略安装 **CWS（商店）来源**的扩展。
跟 HTTPS、`Content-Type: application/x-chrome-extension` 都无关——之前「只接受 HTTPS」的判断是错的。

另外两条老路同样失效（临时 profile 探测 35–61 s，扩展目录与 `Secure Preferences` 都没痕迹）：

| 路线 | 做法 | 结果 |
| --- | --- | --- |
| 外置扩展注册表 | `HKCU\Software\Google\Chrome\Extensions\<id>` 写 `path` + `version` | 不装 |
| 命令行强载 | `chrome.exe --load-extension=<unpacked>` | 不装（Chrome 137+ 已封） |

## 2. 启动器现在做什么

1. 扩展文件**编进 exe**：`src-tauri/build.rs` 的 `write_bundled_extension()` 把
   `src-tauri/link-drop-extension/`（18 个文件，v0.2.1，**无 `update_url`**）生成成
   `include_bytes!` 表（`OUT_DIR/bundled_extension.rs`），便携版单独搬走 exe 也还能铺；
2. 运行时铺到可写目录，顺序为
   `%USERPROFILE%\AppData\LocalLow\com.yue.launcher\link-drop-extension` →
   `app_local_data_dir` → `%TEMP%\com.yue.launcher\link-drop-extension`
   （Low IL 下 Roaming 读得到写不进，所以优先 LocalLow）；
3. 收件箱里 `clients === 0`（一个扩展都没连上）时，面板工具栏下面出现引导卡：
   一句「为什么不能真一键」+ 三步 + 要选的文件夹路径 + 三个按钮；
4. 扩展连上 8790 后 `clients > 0`，卡片自动消失。

## 3. 用户要做的三步

1. 点卡片上的「打开扩展页」（= 启动器用 `chrome.exe chrome://extensions` 打开；shell 不认这个协议，必须显式传参），
   或自己在 Chrome 地址栏输入 `chrome://extensions`；
2. 右上角打开「开发者模式」；
3. 点「加载已解压的扩展程序」，选卡片上那段路径（「复制路径」按钮可直接落到剪贴板）。

面板状态行随即从「等待扩展」变成「已连接」，点扩展图标就能把当前标签页 / 书签发过来。

## 4. 新增命令（`src-tauri/src/extension_install.rs`）

| 命令 | 返回 | 说明 |
| --- | --- | --- |
| `link_drop_extension_status` | `ExtensionStatus` | id、更新地址、本地路径、包内版本、Chrome 是否装了、被策略挡的原因 |
| `link_drop_extension_prepare` | `{ path, version, files }` | 铺文件（覆盖旧版）；扩展升版后调用它 |
| `link_drop_extension_open_page` | `String` | 起 `chrome.exe chrome://extensions` |

`ExtensionStatus` 字段：`extensionId / updateUrl / stagedPath / stagedVersion / bundledVersion /
needsRefresh / chromeInstalled / policyBlockedReason`（serde `camelCase`，前端同名）。

Chrome 可执行文件路径：`reg query HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe /ve`，
读不到就兜底 `C:\Program Files\Google\Chrome\Application\chrome.exe`；两者都没有时「打开扩展页」按钮置灰。

## 5. 扩展升版后怎么更新本地那份

改完扩展 → `pnpm build` → 把 `.output/chrome-mv3/` 覆盖到 `src-tauri/link-drop-extension/` →
重新构建启动器。启动器启动/打开面板时若发现 `bundledVersion != stagedVersion` 会自动重铺；
用户也可以在卡片上点「重新铺一份」。**注意**：Chrome 里「加载已解压」的那份不会自动更新，
要在 `chrome://extensions` 里点该扩展的刷新图标（或移除后重新加载）。

## 6. 还有两条「真一键」的路（需要账号）

| 路线 | 代价 | 备注 |
| --- | --- | --- |
| 上架 Chrome 应用商店（unlisted 即可） | $5 开发者账号 + 审核；扩展里不能带 `update_url` | 商店 URL 才允许策略强装，这是唯一能真正做到「所有 profile 自动有」的路 |
| 把机器纳入 CBCM（Chrome 企业云管理） | 免费 Cloud Identity + 注册令牌 | 机器会显示「由贵单位管理」，个人机不建议 |

## 7. 已知边界

- 用户手动移除扩展后，「加载已解压」的那份**不会自己回来**（策略装才会），面板会重新出现引导卡；
- 只绑回环 `127.0.0.1`，**无鉴权**，同机任意进程都能发；想换端口用 `YUE_LINK_DROP_PORT`；
- 引导卡只在 `clients === 0` 时出现——扩展连上了就不打扰。