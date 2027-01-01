# 更新日志

所有版本的重要改动都记录在此文件中，最新版本在最前面。

---

## V307（最新）— 合并本地与 GitHub 提交，完成同步

- 保留本地与 GitHub 两边的提交历史，合并分叉分支并完成仓库同步。
- 同步当前本地最新代码与版本信息，确保公开仓库内容完整。

## V306（最新）— 一次补存所有配置中的图片

- 首次升级时同时检查工作区、已保存的配置、链接目录和图片浏览器。相同来源只读取一次，副本按内容去重。原图失效的条目保留原路径，普通文件快捷方式不变。
- 配置和工作区在同一事务内更新，保留原有名称、位置、缩放、框选及历史版本。新图片默认自动保存副本，手动关闭后不会因重启再次补存。

---

## V305 — 补存现有图片并固定独立副本

- 为当前仍可访问的图片卡片补存 Yue 独立副本，卡片改为引用副本，已经失效的原路径保留不改。
- 新添加、拖入、转为图片卡片或更换的图片继续默认保存独立副本，编译后同步更新便捷版。

---

## V304 — 添加图片时自动保留独立副本

- 通过「添加图片」、拖入、转为图片卡片或更换图片时，默认自动保存副本。卡片使用副本并保留显示名称，移动或删除原图后仍可查看。图片浏览器也使用副本预览，拖出和移动仍操作原文件。
- 「设置 → 图片预览 → 添加图片」可关闭自动保存。已有项目保持原样。保存失败时提示并保留原路径，批量添加的其他图片不受影响。

---

## V303 — 混排补位、按画面选择和分场景右键菜单

- 带图片、文本框和文件夹框的页面可从搜索栏直接切换本页自动填充。HTML 预览也支持补位，保留每张卡片的尺寸和原有顺序。相同尺寸复用搜索起点，尺寸变化时只重新测量变化的卡片。
- Shift 连选按实际摆位计算，方向键按卡片所在方向移动，搜索后 Ctrl+A 和右键全选只选中匹配结果。
- 空白区、父子目录和项目菜单按对象类型与可行操作显示，修正聚合页添加目标、链接入口隐藏设置和无操作分区。小窗口内主菜单独立滚动，子菜单根据可用空间调整位置。

---

## V302 — 在内容区右键切换自动填充空位

- 右键内容区空白处，在「查看方式」中切换当前目录的「自动填充空位」，或用「统一-查看方式」调整全局默认。可单独恢复填充跟随全局，保留本目录的其他显示设置。
- 新配置及缺少该选项的旧配置默认启用。保留已有的全局、目录开关和自定义排序。窗口变窄时，超宽卡片按可用宽度显示。
- 按卡片底边增量记录空位，减少混排大量图片、文字框和快捷方式时的重复计算。

---

## V301 — 按对象类别整理右键菜单

- 父目录、子目录、内容区空白和项目卡片的右键菜单增加对象标题与分区标题，按剪贴板、结构、专用来源、外观、整理和危险操作分组。
- 项目卡片菜单按文本、图片卡片、文件夹框、开始菜单项目、映射文件项目等类别显示对应标签；文本项目不再重复出现“编辑文本”。
- HTML 页面卡片右键菜单补齐打开、卡片管理、复制和危险操作分区，侧栏空白与内容区空白继续保持各自的菜单职责。

---

## V300 — 改善小窗口放大后的子菜单定位

- 当项目右键菜单左右两侧都不足以展开子菜单时，打开时先向空间较多的一侧预留位置。文字显示、颜色和目录选择面板的宽度随可用空间调整。

---

## V299 — 修复项目右键菜单超出窗口

- 项目右键菜单较长时可在窗口内滚动，底部的复制、移动和删除操作不再超出窗口。菜单高度跟随主界面缩放。
- 文字显示、颜色和目录子菜单按当前行的位置展开，主菜单滚动后收起旧子菜单。

---

## V298 — 加快大目录排序、批量移动、全局搜索和图片预览

- 中文名称排序复用比较器。父目录、子目录和项目拖动按 ID 一次重排，忽略过期或重复的列表，避免覆盖刚添加的内容。
- 多选移动一次更新全部选中项，目标丢失时保留原项目。剪切后编辑再粘贴会保留新内容。单项编辑、启动和删除保留未改动的目录。
- 全局搜索复用同一查询中重复字段的分数。输入后立即按回车或方向键使用最新结果，中文输入法选词时不触发启动。
- 图片卡片和文件夹框接近屏幕时再读取，文件夹框每次追加 200 条。放大预览按路径合并授权请求，最多同时补载 4 张，关闭或切换后停止派发；同图多张卡片保留各自的框选位置。

---

## V297— 减少空闲预加载，补齐右键菜单关闭操作

- 启动后仅在窗口可见且空闲时预加载设置和全局搜索，其余面板在首次使用时加载。
- 项目、目录和空白处的右键菜单响应“关闭浮层”快捷键（默认 Esc）。编辑项目、添加网址或选择程序时保留未提交的表单。
- 独立贴边条改用 pagehide 清理事件监听，页面进入往返缓存时保留监听，避免恢复后失效。

---

## V296 — 启动窗口与设置面板性能优化

- 独立贴边条改用原生 DOM，打开该窗口时不再加载 React，监听就绪后再同步外观。
- 设置按分类加载，等目标控件挂载后再恢复滚动位置和定位搜索结果。
- 默认使用主窗口边缘时不再创建隐藏的独立窗口。右键菜单、多账号、便签编辑器和 HTML 画廊改为首次使用时加载。
- 大目录和搜索结果共用图标可见性观察器，限制内存缓存容量，并在调整并发数后按新上限调度。
- 合并拼音全拼和首字母计算，复用查询文本，减少空搜索和无颜色框时的重复遍历。

---

## V295 — 更新前备份与损坏恢复

- 内置更新启动安装程序前，按目标版本将所有配置及当前工作区原子写入本地备份，验证成功才允许继续。
- 新版第一次打开时只修复结构损坏或丢失的配置记录，不覆盖可用的新内容；修复与已处理标记在同一事务内提交。
- 新配置默认启用本地自动备份。未选路径时按配置隔离保存，原有明确关闭的设置与 GitHub 备份设置不变。

## V294— 文本框内显示、编辑彩色国旗

- 双击卡片或从右键打开「编辑文本」时，即使用了自选字体或粘贴了指定字体的富文本，地区旗帜也使用随包字体，旁边的字体不变。
- 网页复制的国旗小图如带有准确的国旗 emoji 替代文字，会转为可选、可编辑的原始文字。不保存图片或链接，不改国家名和运营商名。

---

## V293— 备份自修复与混合卡片布局

- 自动保存以实际备份文件内容为准；文件被移动、删除或外部修改后，下一次自动保存会恢复当前配置。前端不再缓存多份完整配置文本来决定跳过写入。
- 混合尺寸卡片改用按纵向边界扫描的活动矩形集合，保留原有最靠上、最靠左规则，减少重复扫描和排序。

---

## V292 — 配置备份可靠性与大目录性能

- 切换配置后自动保存重新绑定工作区会话；并发导出与自动保存按路径顺序写入，写入失败不会阻断后续请求。
- 本地配置文件使用同目录临时文件完整写入后原子替换，避免把旧备份截断；保存进行中收到修改会排队补存。
- 大量同尺寸卡片使用等尺寸快速布局，保留原先的左上优先规则；全局搜索只保留设置指定数量的最优匹配，保留结果排序规则。
- 全功能构建保持原样；新增显式 Cargo 特性 lite-ocr，可在独立工作区构建不嵌入 132 MiB 高精度模型的版本，图片取字仍使用标准离线 PP-OCR，并显示实际引擎。未删除任何模型、未安装或替换当前运行程序。

---

## V291 — 防止重启后配置互相覆盖

- 配置菜单、全局搜索和链接定位共用同一条切换流程。旧配置存档、目标正文和当前配置标识一起提交。保存失败会取消切换，刷新只重新读取列表。
- 首次打开时检查旧工作区归属，无法确认的内容另存为“旧工作区副本”。图标缓存限制总量，工作区独立保存。切换前发起的链接同步不能覆盖新工作区。
- 每份配置保留最近 5 次变更前的存档。通过“多配置 → … → 历史版本 → 恢复为副本”可找回旧内容。

---

## V290 — 文本框里的链接可 Ctrl+点击直接打开

- 文本框卡片里的链接（http/https）现在支持 Ctrl+点击直接打开：走和网址项目相同的启动通道，默认浏览器或打开方式里配置的浏览器，并沿用启动后的最小化/隐藏设置。
- 普通左键单击文本框仍是复制正文、双击仍是改字；Ctrl+点击没落在链接上时保持原来的行为。链接仍按富文本白名单渲染，`javascript:` 等危险协议不会打开。
- 相关代码：`src/lib/textLink.ts`、`src/components/ContentArea/ItemCard.tsx`、`src/lib/launchShortcut.ts`；`src/lib/__tests__/textLink.test.ts` 覆盖手势与协议判定。

---

## V289 — 失效图片卡片可直接删除

- 图片无法访问或加载失败时，在「重新定位」旁增加「删除」。只移除当前卡片，不删除磁盘上的原图或独立副本，沿用「删除项目时确认」设置。
- 小卡片自动缩为图标按钮。多选模式、只读镜像和文件夹框不显示此删除入口。

---

## V288 — 文件移走后可重新定位，图片可另存独立副本

- 图片卡片加载失败时可重试或重新定位。找回同一张图会保留名称、位置、尺寸、缩放和框选；「更换图片」仍会重置缩放和框选。
- 本地文件和文件夹打不开时可重新选择目标，不用删掉原项目。取消或选择无效目标不会改写原路径，重新定位后不会自动运行新文件。
- 图片卡片右键可选择「保存独立副本」，把卡片改为引用应用数据目录里的图片。原文件不动，此后修改或清理原文件不影响该副本。已经丢失且没有副本的文件仍需从其他位置找回。

---

## V287 — 往链接目录里加项目，会同步写进被链接的源目录

- 之前链接是单向的：源里加东西链接里立刻有，但往链接里加的东西只留在本地（同步时当 `locals` 保留），源那边永远看不到。现在**两个方向都通** —— 在链接目录里新建快捷方式、导入文件、拖网页 / 拖图片、收 Link Drop、多账号生成、中转站投递，落点都会写进源子目录。
- 新增 `src/lib/linkItemForward.ts`：
  - `resolveLinkWriteTarget()` 认出两种链接形态 —— 链接子目录本体（`kind='link'`，取 `directory.link`）和链接父目录里镜像出来的子目录（id 形如 `linkdir:g:<owner>:<src>`，取 `group.link` + 源子目录 id）；自指链接直接放过，避免来回打架。
  - 源在**当前配置** → 一次 `setState` 写进源目录，紧接着就地跑一遍 `applyLinkSources` 把镜像重算，卡片立刻出现（不等 60ms 去抖）；同时 `syncDirectoryLinks()` 兜住跨配置的其它链接。
  - 源在**其他配置** → `getConfigProfileConfig` → 追加 → `saveConfigProfileConfig` 写回（不切配置、不动当前工作区），写完 `invalidateLinkSourceCache` + 同步。多次添加用一条 promise 队列串起来，避免并发读改写丢一次。
- 写入成功后**不在链接目录里留本地副本**：镜像同步会把它带进来，留一份就是双卡。
- 兜底：源目录被删、源不是普通目录（notes / html / mapped / startMenu / all）、源本身是镜像子目录、配置不存在 —— 一律退回「只加在链接目录本地」并提示一次「链接源写不进去，这次只加在链接目录里」，点下去的东西不会凭空消失。
- `itemSlice.addItems` 先走转发，未接管才执行原来的本地追加；`src/lib/__tests__/linkItemForward.test.ts` 覆盖同配置 / 父目录镜像 / 不可写源 / 普通目录 / 跨配置五条路径。
- 四处版本号同步到 0.1.287。

---

## V286 — 设置里新增「自动填充空位」，大小不一的卡片不再留大洞

- 「设置 → 界面 → 文字与项目布局」新增**自动填充空位**开关，同一套开关在「当前子目录独立设置」里也有，可以只给某个子目录开。
- 打开后内容区不再按行硬排：先量出每张卡片的真实宽高（图片卡片、文字框、文件夹框都能拖大小），再用 `packCardRects` 按「显示顺序、能放下就往前塞」算坐标 —— 高卡片下方、行尾那些放不下任何项目的大块空白，会被后面的小卡片补上。
- 只改变**视觉摆放位置**：`order`、自定义排序、编号一个字节都不动，关掉开关立刻恢复原来的 flex 排法。
- 拖动排序、拖卡片边缘改大小、整组拖动期间暂停重摆，避免卡片在手底下跳位置；停手后自动补摆一次。
- 开了自动填充时自动关掉「同色组内补位」（两套定位会互相覆盖），成组框、组拖动、落点指示条照旧可用。
- 设置搜索里搜「自动填充 / 空位 / 空白 / 紧凑 / 排列 / 布局」都能直接找到，并可在搜索结果行里内联开关。

---

## V285 — 图片卡片能换图、能改名：右键菜单多了「更换图片…」「重命名图片」

- `src/components/ContextMenu/ItemContextMenu.tsx` 新增 `changeImagePath()`：`open({ multiple: false, directory: false, title: '更换图片', defaultPath, filters: [{ name: '图片', extensions: IMAGE_CARD_EXTENSIONS }] })` 选一张图，`defaultPath` 取当前图片所在目录（`Math.max(currentPath.lastIndexOf('\\'), currentPath.lastIndexOf('/'))` 截出来）；选中后先 `await allowImagePreview(nextPath)` 放行 asset 协议，再 `updateItem(currentItem.id, { path: nextPath, imageCrop: undefined, imageZoom: undefined })`。卡片尺寸、名称、位置一点不动；框选和缩放跟着清掉，因为旧裁剪对新图没有意义。
- 新增 `renameImageCard()`：`uiPrompt('图片名称', currentItem.name, '重命名图片卡片')` → `updateItem(currentItem.id, { name })`。只改启动器里显示的文字，**不重命名磁盘上的真实图片文件**（与 `DirectoryContextMenu` 的「只改显示名称」同一口径）。
- 两个菜单项都只在 `isImageCard` 时渲染，位置在「放大预览 / 提取文字」之后、「打开」之前；`title` 写明后果（卡片尺寸名称不动 / 不碰真实文件名），图标复用现成的 `ImagePlus` / `Pencil`。
- import 行补 `IMAGE_CARD_EXTENSIONS`、`allowImagePreview`（`src/lib/imageCard.ts` 的 `:17` 与 `:151`）。
- 四处版本号同步到 0.1.285。

## V284 — 拖动弹出多加一道「拖过界面一半」：指针越过中线再靠近，面板才滑出来

- 贴边隐藏面板的「拖动提前显示」原来只看距离——指针离隐藏位置 220 px 以内就弹；现在多一道条件：指针必须先越过屏幕中线、进到贴着隐藏边的那半边，再满足 220 px 接近判定，两道都过才弹。
- 中线按垂直于隐藏边的那根轴量：面板藏在左/右边看 x，藏在上/下边看 y；隐藏边自己那根轴上没有「一半」可言，不参与判断。
- 新增 `crossed_midline(edge, rect, x, y)`（`src-tauri/src/edge_dock_native.rs`），复用现成的 `Edge` 与 `SimpleRect`，不引入新结构。
- 其余四道判定（左键按住并移动过 12 px、拖动源窗口几何没变、指针已离开源窗口、离面板 220 px 以内）与「松手后自动收起」逻辑原样保留；关掉「拖动文件或网页时提前显示面板」时行为完全不变。
- 设置页那段说明文案同步改写，讲清「先拖过界面一半才算走近」。
- 四处版本号同步到 0.1.284。

## V283 — 把图片拖进窗口直接变图片卡片：PNG/JPG 不再弹「添加快捷项目」对话框

- `src/hooks/useWebsiteDropController.ts` 的 `handleDropPaths`（:409）在便签 / HTML / 镜像三个特例分支之后、网址与普通文件进 `DropImportDialog` 之前插入图片分流：`const imagePaths = imageTarget ? paths.filter((path) => isImageFilePath(path.trim())) : []`，命中就用 `createFastShortcutItemsFromPaths(imagePaths).map((item) => ({ ...item, ...imageCardPatch() }))` 建项目并 `useAppStore.getState().addItems(imageTarget.groupId, imageTarget.directoryId, imageItems)`，随后异步 `hydrateShortcutItemsFromPaths(...)` 补真实文件名与图标。
- 改前 PNG/JPG 被当普通文件 push 进 `filePaths`，弹「添加快捷项目」对话框，还得手动右键「转为图片卡片」；现在落手即生成 240×180 缩略图卡片（`imageCardPatch()` 见 `src/lib/imageCard.ts:101`，`imageSize` 取 `defaultImageCardSize()`）。
- 混合拖入（图片 + 其它文件）只消化图片：`const restPaths = imagePaths.length ? paths.filter((path) => !isImageFilePath(path.trim())) : paths`，剩余文件继续走原逻辑；末尾 `if (!restPaths.length) return;` 避免弹空对话框。
- 图标落点 `consumeIconDrop` 仍在 `handleDropPaths` 之前调用，把图片当图标用的既有路径不受影响；便签 / HTML 文件夹 / 开始菜单镜像 / `.url` / `.website` 分支与 `DropImportDialog` 流程原样保留。
- 图片资产放行由卡片自己调 `allowImagePreview`（`src/components/ContentArea/ItemCard.tsx:273`），拖入流程不需要额外处理。
- 四处版本号同步到 0.1.283。
## V282 — Link Drop 收件箱打开不再卡：内容没变的快照不再唤醒订阅者，列表也不再整层做进场动画

- `src/lib/linkDrop.ts` 的 `publish(next)` 先比内容：新增 `sameItems(a, b)` / `sameSnapshot(a, b)`，逐字段比 `running` / `port` / `clients` / `unread` / `storePath` / `connectedAt` / `targetProfiles` / `lastError`，再逐条比每个 item 的 `id` / `url` / `title` / `favicon` / `read` / `receivedAt` / `landedAt` / `sourceLabel` / `target?.directoryId`，全同就直接 return。改前 Rust 每次数据变化都整份 `app.emit(STATE_EVENT, self.snapshot())`（`src-tauri/src/link_hub.rs:239`，500 条全量深拷贝 + 序列化），而客户端数重算、重复 refresh 这类事件里内容一个字都没变，每发一次就让顶栏、面板、落地钩子各重渲染一轮。
- 新增单字段订阅 `useLinkDropUnread(): number` 与 `useLinkDropItems(): LinkDropItem[]`。`src/components/TopBar/TopBar.tsx:21` 改为导入 `useLinkDropUnread`，`:425-426` 改成 `const linkDropUnread = useLinkDropUnread();` —— 顶栏只为一个小红点，原来订阅整份快照，连带 dnd-kit sensors 和分组排序 memo 一起重建。
- `src/components/LinkDrop/LinkDropPanel.css`：删掉面板上的 `backdrop-filter: blur(var(--panel-blur, 12px))`，底色从 `color-mix(… 96% …)` 提到 98%。满高固定面板 + `translate3d` 进场动画期间 WebView2 每帧都要重算整块背景模糊，是打开掉帧的头号原因。
- 同文件 `:27-29` 的 `.link-drop-panel > *` 收窄为 `.link-drop-panel > :not(.link-drop-list)`（`reduce-motion` 那条同步改），进场动画不再把装最多 500 行的 `.link-drop-list` 当作一整层做 opacity + translateX 合成。
- `src/components/LinkDrop/LinkDropPanel.tsx`：列表行抽成模块级 `const LinkDropRow = memo(...)`，`openItem` / `copyItem` / `removeRow` 全部 `useCallback`，未变的行不再跟着重渲染；扩展探测（`extensionStatus` → 必要时 `extensionPrepare` 把扩展文件铺到磁盘 → 再 `extensionStatus`）与 `policyStatus`（读 `ExtensionInstallForcelist` 注册表）从「打开时同步 await」挪进 `whenIdle()`，优先 `requestIdleCallback(…, { timeout: 700 })`，退化 `setTimeout(60)`，进场动画不再和磁盘 IO / 注册表读抢主线程。
- 0.1.281 已被滑块改动（`src/index.css:583-640`）占用，本次 link drop 修复顺延到 0.1.282。
- 四处版本号同步到 0.1.282。
## V281 — 滑块滑动更跟手：蓝色填充画到 track 上，两端变真圆头

- 蓝色进度色带从 `input[type=range]` 自身挪到 `::-webkit-slider-runnable-track` 上（`src/index.css:615-635`）。改前色带画在 24px 高的 input 上，只能吃到约 0.87px 的圆角收缩，两端看起来是直角（实测左端内缩 −0.33px，等于干脆没裁到）；track 自带 `border-radius: 999px`，9px 高的色带现在被裁成真正的半圆头（实测在 3.2px 高度处内缩 2.67px，与 4.5px 半径半圆的理论值 2.66px 吻合）。
- 填充断点改按 thumb 圆心轨迹换算：新增 `--range-thumb-size: 19px` 与 `--range-fill-edge: calc((var(--range-thumb-size) / 2) + ((100% - var(--range-thumb-size)) * var(--range-ratio, 0)))`。改前按 input 全宽百分比算，而圆点圆心只从 9.5px 走到 width − 9.5px，交界与圆点最多错开约 10%，拖动时像填充追不上圆点；现在两者偏差 ≤1px（多为 0），填充与圆点左缘间隙 0.33px，没有断口。
- `src/hooks/useThemedFormControls.ts` 的 `updateRangeProgress` 追加写 `--range-ratio`（progress / 100），并监听 pointerdown / pointerup / pointercancel（capture）给滑块加删 `dataset.rangeDragging`。
- 新增 `@property --range-progress` 与 `@property --range-ratio`（`src/index.css:583-593`）——自定义属性注册成 `<percentage>` / `<number>` 之后才能补间；track 上 `transition: --range-progress 150ms cubic-bezier(.32,0,.21,1)`，点轨道跳值时填充是滑过去而不是瞬移。
- 拖动中走 `input[type="range"][data-range-dragging]::-webkit-slider-runnable-track { transition: none }`（`src/index.css:637-640`），避免补间让填充落后于手指。
- thumb 重做成 19×19、`margin-top: -6px`、3px `var(--panel)` 描边环 + accent 双环 box-shadow；hover `scale(1.08)`、按下 `scale(1.14)`、focus-visible 3px 环、disabled `opacity .45 / saturate(.45)`；`prefers-reduced-motion` 与 `.settings-reduce-motion` 下关掉补间。
- 覆盖范围：SettingsPanel 的「项目名称每行换行字数」（就是截图里那个 12 字）、字体缩放、设置页字号三个滑块共用同一套样式；Firefox 侧 `::-moz-*` 段未动（本身已是圆头药丸），ImageBrowserPanel 的独立覆盖未动。
- 实测方法：headless Edge（`--force-device-scale-factor=3`）渲染改前/改后两版对照页，Pillow 量像素，产物在 `tmp/slider-check/`（`harness.html`、`harness-old.html`、`measure.py`、`compare.png`）。
- 四处版本号同步到 0.1.281。

---

## V280 — 收掉 staticlib/cdylib，release 构建不再堆 626 MB 的 .lib

- `src-tauri/Cargo.toml:10` 的 `crate-type` 由 `["staticlib", "cdylib", "rlib"]` 改为 `["rlib"]`。`staticlib` / `cdylib` 只有 iOS / Android 移动端链接才用得到，Windows 桌面每次 `tauri build` 都会额外产出一份 626 MB 的 `shortcut_launcher_lib.lib` 落到 `target/release/build/shortcut-launcher/<hash>/out/`，而 cargo 从不清理旧的 hash 目录——实测攒了 222 个，合计 83.7 GB（占 `target/release` 101.8 GB 的八成，`src-tauri/target` 合计 139.8 GB）。
- 只留 `rlib` 后构建行为不变：`src-tauri/src/main.rs` 调的是 `shortcut_launcher_lib::ensure_medium_integrity_before_run()` 与 `run()` 的 Rust 静态链接路径，不依赖任何 C ABI 产物。
- 清掉 `target/release/build/shortcut-launcher` 下除最新一份以外的全部旧 hash 目录（保留一份给增量编译），回收约 82 GB。`target/release/bundle`（安装包产物）与 `target/release/shortcut-launcher.exe` 未动。
- 四处版本号同步到 0.1.280。

## V279 — 命令行补齐 GUI 有、CLI 缺的三件事：建树、改嵌套设置、链接

- `item add` / `item add-many` 新增 `--create`：缺失的父目录（group）或子目录（directory）自动建出来——组先建并自带「常用」再按名字加目录，一条命令就能建出三层。不带 `--create` 时报错文案末尾提示改用 `--create`（`core/catalog.py` 新增 `DEFAULT_GROUP_NAME = "我的捷径"` 之外的分支：`ensure_scope()` 负责解析或新建）。
- `project set` 支持点路径：`project set display.gridColumns 6` 只改这一个嵌套字段，同键其它字段（`viewMode` 等）原样保留；不带点仍是整键覆盖，对象键可加 `--merge`。键里存的不是对象时报 `Key '<head>' holds a <type>, not an object; set '<head>' without a dot path to replace it`。
- 新增 `core/links.py`：把 `src/lib/directoryLinks.ts` 的链接语义移植到 CLI。链接不是运行时去读另一份配置，而是把源内容物化成镜像（id 带 `linkdir:` / `linkitem:` 前缀），手工加进链接的条目在 re-sync 后仍然保留。
- 新增 `group link` / `directory link` / `project sync`：`--name` 同时写 `linkNameOverride`，GUI 下次同步会保留这个标签；源必须是 normal/notes/all/startMenu/mapped/html 目录，不能是另一个链接；`project sync` 输出 `changed` / `updated` / `unresolved`，幂等且总是 exit 0。
- 修 `project validate`：`kind="link"` 的目录天生持有镜像条目，原来那条「非 normal 目录不许有 items」会把任何链接误报成 `non-normal directory '<name>' holds items`；现在只对 normal/link 之外的 kind 报错。
- 测试：新增 `tests/test_links.py` 38 条（镜像 id 语法、镜像辅助、目录/组链接、物化原因码、`apply_links`、`--create`、点路径、CLI 接线），全套从 119 增到 157 passed。文档：`README.md` / `skills/SKILL.md` 补 `--create`、点路径与 Mirrored links 段，`tests/TEST.md` 加 Links 行；四处版本号同步到 0.1.279。

## V278 — CLI 能收集「插件」（link-drop 浏览器扩展）的信息

- `agent-harness` 新增 `core/plugin.py`：把 `src-tauri/src/extension_install.rs` 的状态判定用 Python 复刻成只读采集器——源目录（`src-tauri/link-drop-extension`）、已铺开副本（`%USERPROFILE%\AppData\LocalLow\com.yue.launcher\link-drop-extension`）、Chrome 是否安装、`ExtensionInstallForcelist` 企业策略现状。
- 新增 `plugin` 命令组 10 个子命令：`list` / `info`（`--files` 带每个文件 sha256）/ `status`（GUI `ExtensionStatus` 的字段原样）/ `manifest`（`--raw` 出不摘取的 JSON）/ `files` / `diff`（源 vs 已铺开：新增、多余、内容不同）/ `paths` / `chrome` / `policy` / `health`，全部支持 `--json`。
- `plugin health` 按依赖顺序走六项检查：`source` / `staged` / `version` / `files` 是 required，`chrome` / `policy` 是 advisory；required 不过就 `exit 1`，可直接当脚本闸门用。
- 目录搜索顺序与 Rust 一致：`--source` → `$YUE_LAUNCHER_EXTENSION_SRC` → 从工作目录逐级向上找 `src-tauri/link-drop-extension`；铺开目录用 `$YUE_LAUNCHER_DATA_DIR` 覆盖，`--no-create` 全程只读。CLI 不铺副本、不写注册表、不起 Chrome，写入仍然只在 GUI 里做。
- 实测本机：源 0.2.1 与已铺开 0.2.1 一致，18 个文件 / 517786 字节，`diff` 全同，Chrome 已装、6 个 profile，策略未写（未纳管机器丢非商店条目），`health` 四项 required 全过。
- 测试：新增 `tests/test_plugin.py` 46 条（在临时目录里造假的扩展树，不碰真实机器），全套从 73 增到 119 passed。
- 文档：`README.md` / `skills/SKILL.md` 加 `plugin` 段与两个环境变量，`tests/TEST.md` 更新用例表。四处版本号同步到 0.1.278。

## V277 — 给 Yue Launcher 加一套 agent 可用的命令行（agent-harness）

- 新增 `agent-harness/`：按 CLI-Anything 方法论生成的 Python 包 `cli-anything-yue-launcher`，命令行名 `yue-launcher`，可直接读写启动器那份 JSON 配置，不用开 GUI。
- 命令组：`project`（init / info / path / check / keys / get / set / validate）、`group`、`directory`、`item`（add / add-many / show / update / delete / move / reorder / sort / pin / find）、`launch`（item / directory，带 `--dry-run`）、`export`（config / group / import-group / markdown / html）、`app`、`repl`。全局 `--project/-p`、`--json` 可写在子命令之后。
- 配置定位顺序：`-p` → `$YUE_LAUNCHER_CONFIG` → 当前目录 `yue-launcher-config.json`；写盘走 Windows 文件锁 + 锁内 truncate + UTF-8 两空格缩进，未知键原样保留，新版本 GUI 写的字段不会被 CLI 抹掉。
- 类型自动推断：`http(s)://` → url，`shell:/cmd:/pwsh:/command:` → command，目录 → folder，其余 → file；id 与前端 `src/lib/id.ts:1-3` 的 `makeId` 同构（`<prefix>_<base36 ms>_<8 chars>`）。
- `launch` 真走 Windows ShellExecute（`os.startfile`，命令走 `cmd.exe /c` 且不弹窗），目标不存在直接报错；`text` 类型没有启动动作。
- 测试：`agent-harness/cli_anything/yuelauncher/tests/` 下 57 个单元测试 + 16 个端到端测试，`CLI_ANYTHING_FORCE_INSTALLED=1` 时全部走已安装的 console script，实测 73 passed。
- 文档：`agent-harness/YUELAUNCHER.md`（项目分析 + SOP）、`cli_anything/yuelauncher/README.md`、`skills/SKILL.md`、`tests/TEST.md`、`examples/`。四处版本号同步到 0.1.277。

## V276 — 全局搜索可以在「列表 / 宫格」两种视图之间切换

- 输入框右上角多一个视图按钮（和「全配置」「便签正文」同一排），点一下在列表与宫格之间切换：按钮上显示的是**切过去的那个视图**，图标同步换（列表时显示宫格图标，宫格里显示列表图标），当前状态用 `aria-pressed` 表达。
- 宫格视图：结果铺成多行多列的格子，`repeat(auto-fill, minmax(146px, 1fr))` 自动分列，图标在上、名字在下（最多两行），父目录 / 子目录收成一行小字，长路径在格子里隐藏以保证整齐；「打开 / 执行」「复制」「转跳」三个按钮收到名字下面居中，尺寸缩一号。窄屏那段两列布局会被宫格规则盖掉，不会挤出第二列。
- 选择会记住：写进跟「全配置」「便签正文」同一份 localStorage（`resultView: 'list' | 'grid'`），关面板、重启程序都保持；旧配置里没有这个键就读成列表，手改成别的值也回列表。
- 只改排版，不动搜索、排序、执行与定位逻辑；列表视图与 V275 完全一致。
- 改动落点：`src/lib/globalSearchScope.ts` 加视图字段与归一化、`GlobalSearchModal.tsx` 加切换按钮与 `is-grid` 容器类、`GlobalSearchModal.css` 末尾加宫格样式段、`GlobalSearch.tsx` 接状态与落盘。四处版本号同步到 0.1.276。

- 每条项目类结果（项目 / 父目录 / 子目录 / 便签）右侧多两个小按钮，排在原来的「打开 / 执行」前面：
  - **复制**：项目复制路径（文本框项目复制正文）、便签复制正文、父目录 / 子目录没有可复制的路径就复制名字。复制完按钮短暂变成对勾，面板不关，可以连着复制好几条。
  - **转跳**：一步跳到这条结果所在的位置 —— 配置 → 父目录 → 子目录 → 项目。跨配置的条目会先切到那个配置再定位；不管设置里 Enter 动作配成「打开」还是「定位」，这个按钮都只做定位。
- 设置项、命令、主题、字体这类没有树位置的条目不出这两个按钮，避免点了没反应。
- 新增 `src/lib/commandPalette.ts` 的 `getPaletteEntryCopyText` / `canCopyPaletteEntry` / `canLocatePaletteEntry`；`GlobalSearchModal.tsx` 加按钮与复制反馈，`GlobalSearch.tsx` 接 `copyEntry`（走 `writeTextToClipboard`）和 `locateEntry`（复用 `ensureProfileActive` + `locate`）。按钮样式在 `GlobalSearchModal.css`。四处版本号同步到 0.1.275。

- 新增第四种卡片形态「文件夹框」：`type` 为 folder 的项目，卡片不再只画一个文件夹图标，而是把文件夹里的东西直接摊在框里（标题条 + 可滚动列表）。没设过这个字段的项目一切照旧，布局不受影响。
- 两种列法：只看子文件夹（默认，当作进入下一层的入口）/ 文件加子文件夹一起列。右键菜单可以在两种之间切，也可以还原成普通图标卡片。
- 尺寸照图片卡片、文本框那套：拖边框或四角改大小，落盘到项目自己的 `folderFrame` 字段；框里子项点一下就用系统默认方式打开（走 `launch_item`，不记启动次数、不弹提示）。
- 数据读取复用后端已有的 `list_mapped_folder`（一层扫描、带 `isDir`），所以这次不用重新编译 Rust。
- 脏数据兜底：`normalizeShortcutItem` 会清洗 `folderFrame`——模式只认两个值，尺寸夹在 120–1200 px，非文件夹项目直接丢掉这个字段。
- 新增 `src/lib/folderFrame.ts`（默认 220×260、最小 120×120、最大 1200×1200、列表上限 200 条），`ItemCard.tsx` / `ItemCard.css` / `ItemContextMenu.tsx` 各加一段文件夹框的实现。四处版本号同步到 0.1.274。

## V273 — 仓库整理：补齐 .gitignore、清掉根目录历史垃圾

- `.gitignore` 追加 `tmp/`、`.dsh-vision-router/`、`.workbuddy-ai/` 三条，本地调试与 AI 助手临时目录不再往 `git status` 里灌噪声。
- 删除根目录 8 个历史构建日志（`build.log`、`build-v136.log` 等）、一个误留的 `.dat`，以及 4 个乱码名的一次性 `.bat`（内容都只是 `call build.bat`）。`build.bat`、`build-dev.bat` 是仓库跟踪的构建入口，保留。
- 本次把 V216–V272 积压的 113 个文件改动（+7072/−960）一次性提交，并合并远端 17 个 README 文档提交。四处版本号同步到 0.1.273。

## V272 — 相邻同色组合自动填满大图旁的空位

- 开启同色成组框后，新加入的卡片会优先填进组内已有的空位。宽度和高度都放得下时才补位，放不下则按原有规则排列。
- 调整窗口大小、卡片尺寸或间距后自动重算。整组外框覆盖补位后的成员。

## V271 — 从浏览器拖网页 / HTML / 文件过来时，贴边隐藏的面板提前自己滑出来（可关）

- **问题**：面板贴边隐藏后只剩几像素的触发条；从浏览器拖一条链接、一张图、一个 HTML 文件过来时，得先把指针精确塞进那条缝里，面板才肯出来 —— 而且这一步依赖「自动回弹」开关，回弹一关，悬停触发条根本不弹，拖放的落点等于作废。
- **做法：两条通路，都跟悬停解耦**（`src-tauri/src/edge_dock_native.rs`）
  - **提前显示（主通路）**：主循环每轮读一次左键状态和指针位置。按住左键、移动超过 12 px、**拖动源窗口的几何没有变化**（拖窗口会让窗口跟着走，OLE 拖放不会）、**指针已经离开源窗口**（排除「在浏览器页面里拖图片换标签」这类原地拖动）、且指针离隐藏位置 220 px 以内 —— 四个条件同时成立，就按触发条悬停那条一模一样的动画路径把面板滑出来（`DRAG_APPROACH_PX`、`DragProbe`）。
  - **落点兜底**：OLE 的 `DragEnter`（`src-tauri/src/native_browser_drop.rs`）里也调一次 `reveal_for_external_drag()`，兜住「指针直接落进触发条 / 面板位置」的情况。
- **拖动期间不会被「离开就收起」打断**：新增 `drag_revealed` 参与 `OpenedByStrip` 的收起判断，指针还停在浏览器那边时面板一直挂着；松手且指针不在面板上，就把它改回正常可收起的姿态，让既有的离开逻辑动画收回（不会一直挂在外面等用户碰它一次）。
- **不再依赖「自动回弹」**：`AutoHidden` 臂的展开条件从「回弹开关 && 指针压在可见像素上」扩成「… || 拖动提前显示」，所以回弹关掉时拖进来依然会弹。
- **设置开关**：行为设置「拖动文件或网页时提前显示面板」（`revealPanelOnExternalDrag` → Rust 字段 `revealOnExternalDrag`，默认开启）。关掉后两条通路都不动作，退回原来的悬停触发条行为。位置：设置 → 拖动（`src/components/Settings/DragSettingsSection.tsx`）。
- 涉及文件：`src-tauri/src/edge_dock_native.rs`、`src-tauri/src/native_browser_drop.rs`、`src/hooks/useStableEdgeDock.ts`、`src/types.ts`、`src/stores/appStore/defaults.ts`、`src/stores/appStore/normalizers.ts`、`src/App.tsx`、`src/components/Settings/DragSettingsSection.tsx`。版本号四处同步到 0.1.271。

## V270 — 右键直接把图片文件变成图片卡片（图片格式专属），并支持还原

- **问题**：图片卡片（v188）一直只有一条入口 —— 在空白处右键「添加图片」重新选一次文件。已经在列表里的图片项目（拖进来、或早年当普通文件加进来的）看着就是「图标 + 名字」，没有任何办法把它变成铺满图片的卡片，除非删了再加。这次把入口补到项目右键菜单上。
- **新菜单项：变成图片卡片**（`src/components/ContextMenu/ItemContextMenu.tsx`）：右键命中条件就是**图片格式的文件项目** —— `type === 'file'` 且路径扩展名落在 `IMAGE_CARD_EXTENSIONS`（png / apng / jpg / jpeg / jfif / webp / gif / bmp / avif / svg / ico）里，且还不是图片卡片。点一下 `updateItem` 落 `imageSize: {240,180}` + `imageFit: 'cover'`，卡片立刻从「图标 + 名字」变成图片本身铺满，之后照旧拖边框/四角改大小、悬停 Ctrl + 滚轮缩放（v198 那套手势不用改一行）。网址项目、文件夹项目、非图片格式的文件一律不出现这个按钮；开始菜单 / 映射文件夹里的条目也不出现 —— 镜像目录的条目是真实文件，配置里没地方存 `imageSize`，加了也存不下来。
- **配套的还原项：还原成图标卡片**：图片卡片右键可以直接退回普通卡片，四个字段（`imageSize` / `imageFit` / `imageZoom` / `imageCrop`）一起清掉。只清 `imageSize` 的话会留下孤立的缩放倍数和框选矩形，下次再变回图片卡片就会把上一次的放大倍数（甚至别张图上的框选）带回来。
- **逻辑放库不放在组件里**（`src/lib/imageCard.ts`）：新增 `canBecomeImageCard(item)`、`imageCardPatch()`、`iconCardPatch()`。`imageCardPatch()` 跟空白处「添加图片」用的是同一组值（默认尺寸 + 裁切铺满），所以两条入口做出来的卡片手感完全一样；判断用扩展名，不读盘、不开文件。
- **测试**：新增 `src/lib/__tests__/imageCardConvert.test.ts`（6 例：能变的、已经是卡片不再给入口的、exe/txt/空路径/网址/文件夹这些非图片一律 false、null 不炸、两个补丁的字段集合）。
- 涉及文件：`src/lib/imageCard.ts`、`src/components/ContextMenu/ItemContextMenu.tsx`、`src/lib/__tests__/imageCardConvert.test.ts`（新）。版本号四处同步到 0.1.270。

## V269 — Link Drop 落地三处隐患：卡片 id 撞车、重试额度被快照烧光、队列丢落点

- **卡片 id 撞车（真 bug，已复现）**：落地卡片的 id 原来是 `'link-' + 收件箱条目 id`，而 Rust 的 `merge()` 按 url 合并收件箱条目 —— 同一条链接先后发到两个不同子目录时，收件箱里始终是同一行、同一个 id，于是两个目录各长出一张 id 完全相同的卡片。实测：先落 `d1` 再落 `d2`，`d1 = ["link-a1"]`、`d2 = ["link-a1"]`。现在 id 后面加一段随机后缀（`src/lib/linkDropLanding.ts` 的 `toShortcutItem`），同一目录内的去重仍由 url 归一化负责，互不影响。
- **重试额度被快照烧光**：老 hook 是「items 一变就重试、失败 +1、三次停手」，但 `link_drop_set_targets` 自己也会推一次全量快照，等于每次推目录树都白扣一次额度，一过性失败（配置还没读出来、IndexedDB 正忙）能在半秒内把三次烧完、然后永久卡在「待落地」。现在新增 `src/lib/linkDropRetry.ts`：失败后按 1.5s → 5s → 15s → 45s 退避，5 次才放弃，等待期间用 `setTimeout` 自己唤醒（`src/hooks/useLinkDropLanding.ts` 里的 `tick`），不靠新快照推动；最后一条失败会明确提示「试了 5 次都落不了地：<原因>」。
- **推目录树失败被当成「推过了」**：`setTargets()` 原来把 invoke 失败也返回 0（与「推成功但一个配置都没有」不可区分），`publishLinkDropTargets()` 于是先记签名再发送 —— 一次失败的推送会让后续同内容重推被跳过。现在失败返回 -1，只有真正送到才记录签名。
- **空链接兜底**：`landLinkDropItems` 现在直接拒绝纯空白的 url（记 failed，原因「链接是空的」），不再往目录里塞一张 path 为空白串的卡片。
- **扩展 0.2.3 · 队列别丢落点**：离线队列的去重键从 `sourceType|url` 改成 `sourceType|url|配置|父目录|子目录` —— 否则同一条链接先「只进收件箱」、再选目录发一次时，第二次会被当成重复直接丢掉，选好的落点跟着没了。`enqueue()` 改成返回「这次真正进队列几条」，「已入队 N 条」不再把整个队列长度当成这一批的数量；重复被丢弃时提示「已经在队列里了，没有重复入队」，不再说成「发送失败，检查连接」（书签页同样处理，并按「已发出 / 已入队 / 重复」分开报数）。
- **测试**：新增 `src/lib/__tests__/linkDropRetry.test.ts`（2 例）与 `linkDropLanding.test.ts` 两条回归（同 url 两目录 id 不同、空链接不落地），全套 84 文件 / 639 例通过；`npm run typecheck`、扩展 `tsc --noEmit` 均干净。
- 涉及文件：`src/lib/linkDropLanding.ts`、`src/lib/linkDropRetry.ts`（新）、`src/hooks/useLinkDropLanding.ts`、`src/lib/linkDrop.ts`、`src/lib/linkDropTargets.ts`、`src/lib/__tests__/linkDropLanding.test.ts`、`src/lib/__tests__/linkDropRetry.test.ts`（新）；扩展 `src/lib/types.ts`、`src/entrypoints/background.ts`、`src/views/CurrentView.tsx`、`src/views/BookmarksView.tsx`。版本号四处同步到 0.1.269，扩展 0.2.3。

## V268 — Link Drop 发送时选落点：配置 → 父目录 → 子目录，直接落地成卡片

- **发送前先问落点**：扩展里点「发送到 Link Hub」先弹底部抽屉（`src/components/TargetSheet.tsx`），三步走完才真正发送：选配置档案 → 选父目录 → 选子目录。面包屑可回跳（`主工作台 › 开发 › 选子目录`），右下角永远留一条「只发到收件箱（不落地）」——不想归类的人一步都不用走。
- **落点跟着启动器实时变**：切配置、加分组、改名、删目录之后 600ms 内自动重新上报（`src/lib/linkDropTargets.ts`：先 `subscribe` store 的 `state.groups` 变化做防抖触发，再 `JSON` 签名去重，没变就不发包）。扩展侧 `ld:targets` 现取现用，1.8s 超时回空数组让用户能用「只发收件箱」继续。
- **落地是「在目标子目录里长卡片」而不是再点一次**：收件箱里带 `target` 的条目由 `src/hooks/useLinkDropLanding.ts` 消化——`landLinkDropItems()` 把 url 归一化（去 hash、去尾斜杠、去 `www.`、去默认端口，保留 query）后与该目录已有条目比对，重复就跳过并提示，成功则 `addItems()` 直接长卡片，然后 `markLanded()` 把收件箱那条打上「已落地」徽章（不删，留痕）。单条最多重试 3 次，`running` Set 防重入。
- **跨配置也能落**（`src/lib/linkDropLanding.ts`）：目标不是当前配置时，读存档 → 只改那一份的 groups → 写回；写盘失败就把刚算成功的 landed 全部撤回、整体记 failed，不给假成功。
- **Rust 侧**（`src-tauri/src/link_hub.rs`）：新增 `link-drop.targets` 请求/应答与 `link_drop_set_targets` / `link_drop_mark_landed` 两个命令；`LinkDropItem` 加 `target` 与 `landed_at`；`merge()` 收到带 target 的同 url 条目时覆盖落点并清零 landed_at（重选落点后要能重新落地）；Hello 应答多回 `targets: true`，扩展据此判断对面是否支持选落点。
- **实测证据**：headless Chrome（`Extensions.loadUnpacked` 装载，本机 Chrome 157 已不认 `--load-extension`）+ 零依赖 mock hub，抓到两条 `link-drop.items`——选完落点那条带 `target:{profileId:'p1',profileName:'主工作台',groupId:'g1',groupName:'开发',directoryId:'d1',directoryName:'工具'}`；「只发到收件箱」那条没有 target。再点一次时抽屉直接停在子目录那一步（记住上次选择）。
- **扩展 0.2.2**：`TargetSheet` / `targets.ts` 记住上次落点、`socket.sendItems(items, target)` 与后台 `send(items, target)` 都把 target 一路带到 WS 报文里。
## V267 — 顶栏功能按钮可右键隐藏：当前配置 / 所有配置

- **右键菜单**：右上角每个功能按钮现在右键就弹出小菜单（`src/components/TopBar/WindowControlMenu.tsx` + `.css`），三个动作：在当前配置隐藏 / 在所有配置隐藏 / 打开显示设置。定位沿用顶栏三个下拉面板那套「视口 CSS 像素 → 顶栏布局像素」的换算（`.topbar` 里 `left/top` 是布局像素，`.app-main-layer` 带 zoom），UI 缩放到 0.8 或 1.2 时菜单仍贴着鼠标、不跑偏；菜单先量自身宽高再收进窗口（edge 6）。键盘 ↑↓ / Home / End 轮转，Esc 关闭，点外面关闭；右键另一个按钮时由对方直接开新菜单（不先关再开，省一次闪）。按钮 `title` 从「拖动可调整位置」改成「拖动调整位置，右键隐藏」——不写出来没人会发现这个入口。
- **当前配置 vs 所有配置**：`display.windowControlHidden` 本来就是每份配置各存一份（IndexedDB 里每份 AppConfig 自带 display），所以「当前配置」= 直接 `updateDisplay` + 立刻把当前配置存档写一遍（`saveConfigProfileConfig(activeId, exportConfig())`，否则切走再切回来会回弹）；「所有配置」= 后者 + `hideWindowControlInOtherConfigProfiles()`（`src/lib/windowControlVisibility.ts`）遍历 `listConfigProfiles()`，逐份「读整份 AppConfig → 只改 `display.windowControlHidden` → 写回」，其它键一个都不碰。单份读/写失败只记 failed 继续下一份，结束后按实际写进去几份给提示（`N 个配置写入失败` 而不是假装全成功）。
- **不让最后一件按钮也被藏掉**：`canHideWindowControl()` 要求可见按钮数 > 1 才允许隐藏。只剩一个时右键直接提示「顶栏至少要留一个按钮，不然就没入口打开设置了」，不弹菜单 —— 否则设置齿轮和唯一入口一起消失，只能手改配置文件才救得回来。
- **设置页同步**：「设置 → 界面 → 右上角功能按钮」下面那句说明补上右键入口，并把两个作用域的区别写清楚。
- 涉及文件：`src/components/TopBar/TopBar.tsx`、`src/components/TopBar/WindowControlMenu.tsx`、`src/components/TopBar/WindowControlMenu.css`、`src/lib/windowControlVisibility.ts`、`src/lib/__tests__/windowControlVisibility.test.ts`、`src/components/Settings/DisplaySettings.tsx`。版本号四处同步到 0.1.267。

## V266 — 性能与代码效率：卡片墙惰性绘制、自动保存只认配置切片、写页面轮询退避

- **卡片墙跳过视口外的绘制**：`src/components/ContentArea/ItemCard.css` 的 `.item-card` 加 `content-visibility: auto` + `contain-intrinsic-size: auto var(--item-card-width,98px) auto var(--item-card-min-height,102px)`。整目录一次渲染几十上百张卡（图标 + 两行标签 + 徽章 + 彩色框），可视区外那些以前照样参与绘制；现在浏览器在卡片接近视口前只保留占位盒，滚动条长度和布局位置不变（占位尺寸取自卡片自己那两个 CSS 变量，所以改图标尺寸/卡片宽度不会让占位对不上）。卡片本身就是 `position: relative`（`ItemCard.css:150`），绝对定位的徽章/多选框仍以它为包含块，绘制包含不会改变它们的位置。
- **自动保存不再被纯界面操作唤醒**：`src/hooks/useAutoSave.ts` 的 `useAppStore.subscribe` 加了 `touchesPersistedConfig(state, prevState)` 守卫，只认 `exportConfig()` 那 19 个键的引用变化。以前选中/取消选中一个图标、进多选模式、点导航项都会重置 700ms 定时器，然后跑一次 `exportConfig()`（内含 `normalizeGroups()` 全量归一化）+ 整份配置 `JSON.stringify(…, null, 2)`，最后才被 `skipIfUnchanged` 判定「没变」丢掉 —— 一次白做的全量序列化。退出前的 `saveBeforePageExit` 仍然无条件保存，所以不会因此丢配置。
- **写页面（HTML 目录）轮询退避**：`src/components/ContentArea/HtmlGallery/HtmlGallery.tsx` 原来固定 `setInterval(…, 2000)`，每次 `check()` 要过一遍 IPC + `read_dir` + 逐项 stat，页面挂在屏幕上不动也照跑。改成自调度的 `setTimeout`：连续 15 次（约 30 秒）没发现目录变化就退到 10 秒一次；目录真变了、或者 `focus` / `visibilitychange` / 用户手动刷新（都走 `checkSignatureRef.current()`）立刻回到 2 秒并补一次检查。「复制进去自己长出来」的体感保留 —— 刚复制完那半分钟就是 2 秒一档。
- **没做的部分（有意）**：拼音表（`src/lib/pinyinSyllables.ts`，84KB）拆包只在 gzip 后才有意义、收益不确定；列表虚拟化要动 dnd-kit 的 rect 计算与框选，风险远大于 `content-visibility` 已经拿到的收益；Rust 侧 44 个同步命令多数只是读注册表/配置，改 `async` 的收益小于回归风险。
- 涉及文件：`src/components/ContentArea/ItemCard.css`、`src/hooks/useAutoSave.ts`、`src/components/ContentArea/HtmlGallery/HtmlGallery.tsx`。版本号四处同步到 0.1.266。

## V265 — Link Drop 引导卡：一键打开扩展文件夹 + 写入/移除「强制安装」策略

- **打开文件夹**：新增 `link_drop_extension_open_folder`，直接 `explorer.exe <已解压目录>` 弹到资源管理器；目录还没铺过就先铺一份。以前用户得自己按路径一层层点进 `AppData\LocalLow\com.yue.launcher\link-drop-extension`，「加载已解压的扩展程序」那个对话框里找路径很别扭。
- **强制安装（写注册表）**：新增 `link_drop_extension_policy_status` / `_apply` / `_remove` 三条命令，往 Chrome 企业策略 `ExtensionInstallForcelist` 写一条 `<扩展id>;<更新地址>`。用户级（`HKCU\Software\Policies\Google\Chrome\ExtensionInstallForcelist`）**不需要管理员**就一定写得进去；机器级（`HKLM\...`）顺手也试一次，低完整性进程写不进时把 `reg add` 的原始报错带回前端，卡片里红字显示「机器级没写成」，不影响用户级。值名自动找没被占用的槽位（1–200），已经写过就复用原来那个，不会越写越多条。
- **实测结论（本轮真跑过，不是推测）**：以管理员身份把 `9 = mofhfl…;https://yue-link-drop.pages.dev/updates.xml` 写进 HKLM，再用全新 `--user-data-dir` 起 Chrome 157 → `[check] extDirExists=False`；`--enable-logging --v=1` 的日志里只有本机原有的 3 条商店条目在发 `clients2.google.com/service/update2/crx` 请求，**我们那条连一次请求都没有**（被策略层直接丢掉，连 `chrome://policy` 的 `[BLOCKED]` 都只是它的外在表现）。→ 所以接口返回 `takesEffect`：只有当更新地址前缀是 `https://clients2.google.com`（即扩展上了商店）才为 `true`，卡片据此显示绿色「已生效」或黄色「已写入 · 未生效」，绝不让按钮假装成功。
- **卡片长这样**：三步引导下面加一条分隔线 + 一个小节「强制安装（写注册表）」，右上角徽章显示 `未写入` / `已写入 · 未生效` / `已生效`，下面一句话结论 + 实际写进去的那串值（可整段选中）+ 两个按钮「写入策略｜重新写入」「移除策略」。移除是幂等的，两级键都会清。四个按钮改成 2×2 网格（不再 3+1 折行），机器级写入失败的提示从裸文字改成浅红底框，深色底下才看得清。
- 涉及文件：`src-tauri/src/extension_install.rs`（`link_drop_extension_open_folder`、`reg_values` / `find_entry` / `free_slot` / `reg_write` / `reg_delete`、`PolicyStatus`、三条策略命令）、`src-tauri/src/lib.rs`（四条命令注册）、`src/lib/linkDrop.ts`（`extensionOpenFolder` / `policyStatus` / `policyApply` / `policyRemove` + `LinkDropPolicyStatus`）、`src/components/LinkDrop/LinkDropPanel.tsx`（打开文件夹按钮、策略小节、两个 handler）、`src/components/LinkDrop/LinkDropPanel.css`（`.link-drop-policy*`）。版本号四处同步到 0.1.265。

## V264 — 设置页「右上角功能按钮」的预览变成顶栏的镜子：开关一动就收放

- **以前那块预览是写死的**：9 个字符（`⌕ ⇅ ▤ A-Z ＋ ⚙ 📌 － ×`）摆在一行，下面 13 个开关怎么点它都不动。而顶栏实际有 **13 个**真实按钮、还能拖动排序 —— 预览既少数了 4 个，也从不反映「关掉」这件事，等于一张图。
- **现在是实时镜像**：新增 `src/components/Settings/WindowControlPreview.tsx`，按 `windowControlOrder`（顶栏同一份顺序）渲染 13 个 lucide 图标，形状（圆 / 方 / 横条 / 四宫格）、大小、间距继续由 `--window-control-size` / `--window-control-gap` 驱动 —— 滑杆一动预览也跟着变。顶栏拖动排序后，设置页这边同样复现。
- **动画是「挤过来」而不是「瞬间重排」**：关掉的按钮**不卸载**，只把 `data-visible` 置 `false`，CSS 把宽 / 高 / `margin-right` 一起收到 0 并淡出缩到 0.3（`260ms cubic-bezier(.22,1,.36,1)`）；旁边的按钮平滑补位，看起来就是被挤过去。间距特意用 `margin-right` 而不是容器 `gap` —— `gap` 不会随 0 宽元素消失，会在中间留下一个个空洞。
- **顺序规则抽成共用实现**：新增 `src/lib/windowControls.ts`，`resolveWindowControlOrder(order)` 逐字搬自 `TopBar.tsx` 原来的 `normalizeControlOrder`（去重、丢掉未知 id、缺失按钮插在「默认顺序里它前面最近的那个已存在按钮」之后），`WINDOW_CONTROL_ENTRIES` 把 13 个按钮的文案收在一处。顶栏、设置页的开关列表、实时预览现在读同一份，不会再各说各话。
- **四宫格宽度写死成 3 格**：`pad` 形状下容器 `max-width = 3 × (size + gap) + 2 × inset + 2px`，一行稳定 3 个；收起按钮后剩下的自动补位，换行位置不跳。
- 测试：`src/lib/__tests__/windowControls.test.ts` 10 条（默认补全、拖动顺序、未知/重复 id、不改进参、返回新数组）；`src/components/Settings/__tests__/windowControlPreview.test.ts` 7 条（13 个按钮齐全、关掉的仍在 DOM 且 `data-visible="false"`、全部关掉时也保留 13 个、标题带「（已关闭）」、跟随存储顺序、形状/尺寸/间距透传）。
- 涉及文件：新增 `src/lib/windowControls.ts`、`src/components/Settings/WindowControlPreview.tsx`、两份测试；改 `src/components/Settings/DisplaySettings.tsx`（静态预览 → 组件，开关列表读 `WINDOW_CONTROL_ENTRIES`）、`src/components/Settings/Settings.css`（`.window-control-preview` 整块重写）、`src/components/TopBar/TopBar.tsx`（改用 `resolveWindowControlOrder`）。版本号四处同步到 0.1.264，`package-lock.json` 顺带补齐落后的 0.1.261。

## V263 — Link Drop 面板里的「扩展没连上」引导：把扩展铺到本地 + 一键打开扩展页

- **为什么不是「一键装」**：上一轮实测把 Chrome 的策略路线走死了。往 `HKLM\Software\Policies\Google\Chrome\ExtensionInstallForcelist` 写 `<扩展id>;https://yue-link-drop.pages.dev/updates.xml` 后，`chrome://policy` 里这条显示成 **`[BLOCKED]`**，警告原文是「系统检测到，此计算机不是由企业管理，因此政策只能自动安装 Chrome 应用商店中的扩展程序」。也就是说：**自托管 crx 在这台机器上永远不会被策略装上**，跟 HTTPS、Content-Type 都没关系。外置扩展注册表（`HKCU\...\Chrome\Extensions`）和 `--load-extension` 两条老路同样失效（Chrome 137+ 已封）。所以启动器改成「把该点的三下省成两下」，不再假装能静默装。
- **扩展直接编进 exe**：`src-tauri/build.rs` 把 `src-tauri/link-drop-extension/`（18 个文件，v0.2.1，无 `update_url`）生成成 `include_bytes!` 表编进二进制——**便携版把 exe 单独搬到别处也还能把扩展铺出来**，不依赖旁边的 resources 目录。运行时写到 `%USERPROFILE%\AppData\LocalLow\com.yue.launcher\link-drop-extension`（Low IL 下也能写；目录不可写时依次退到 app local data、temp）。扩展升版后启动器会自己覆盖，`needsRefresh` 控制是否要重铺。
- **面板引导卡**：收件箱里一个扩展都没连上（`clients === 0`）时，工具栏下面出现一张卡：为什么不能真一键 → 三步（打开扩展页 / 开开发者模式 / 加载已解压的扩展程序）→ 要选的那个文件夹路径（可整段选中）→ 三个按钮「打开扩展页」「复制路径」「重新铺一份」。扩展一连上、卡片自己消失，不用手动关。
- **新增三条命令**：`link_drop_extension_status`（返回 id / 更新地址 / 本地路径 / 包内版本 / Chrome 是否装了 / 被策略挡的原因）、`link_drop_extension_prepare`（铺文件，返回路径+版本+文件数）、`link_drop_extension_open_page`（直接起 `chrome.exe chrome://extensions`——shell 不认这个协议，必须显式传参）。Chrome 路径从 `App Paths\chrome.exe` 读，兜底 `C:\Program Files\Google\Chrome\Application\chrome.exe`。
- 涉及文件：新增 `src-tauri/src/extension_install.rs`、`src/components/LinkDrop/LinkDropPanel.css`（`.link-drop-setup*`）；改 `src-tauri/src/lib.rs`（模块声明 + 三条命令注册）、`src-tauri/tauri.conf.json`（bundle resources）、`src/lib/linkDrop.ts`（三个 invoke 包装 + 类型）、`src/components/LinkDrop/LinkDropPanel.tsx`（状态 + 自动铺 + 引导卡）。版本号四处同步到 0.1.263。

## V262 — Link Drop 收件端加固：关闭握手、端口可覆盖、落盘可写优先

- **关闭连接不再被判成异常**：扩展（或任何客户端）发 CLOSE 时，服务端以前写完 close 帧立刻断 TCP，客户端拿到的关闭码是 `1006 abnormal`（Chrome 会当成掉线，扩展便触发一次多余的重连）。现在写完 close 帧后把读超时压到 200ms、最多再等 600ms 读到客户端 FIN 才断开，原始 TCP 客户端实测：`+322ms sending CLOSE(1000)` → `+323ms FRAME opcode=0x8` → `+325ms EOF`，`hadError=false`。
- **端口可用 `YUE_LINK_DROP_PORT` 覆盖**：默认仍是 8790。以前 8790 被另一份实例（比如正在用的便携版）占住时，服务端 `bind` 失败就放弃监听，联调时探针会打到「另一个进程」上却看不出来。现在测试可以指到 18790；顺带也让「主程序 + 便携版同时开」时能手动错开端口。
- **落盘改成「可写优先」**：启动器有时会把自己降到 Low IL 运行，此时 `%APPDATA%` 里的 `link-drop.json` **读得到、写不进**（`拒绝访问 os error 5`）。原来选落点只看「文件是否存在」，于是每次启动都读到旧数据、每次保存又落到 LocalLow，看起来就像「收件箱老是空的 / 新条目丢了」。现在 `resolve_store_path` 先用 `path_is_writable()` 探一次写权限：已有且可写 > 第一个可写 > 第一个候选，保存时仍然逐个候选兜底。
- 涉及文件：`src-tauri/src/link_hub.rs`（`configured_port` / `path_is_writable` / `resolve_store_path` / close 分支），版本号四处同步到 0.1.262。
## V261 — 修好成组大框「右边没有边」：右边界被 overflow 裁掉

- v259 把子目录并成一个大框之后，框的右边界会**越过侧栏可视右缘 1px**，1.5px 的描边被 `overflow` 裁掉，右边看上去就是「没有边」，填充和发光还顶到了最边上。
- 原因是几何本身对不齐：`.sidebar-tabs` 的 `padding-right` 只有 2px，而成组框外扩 `pad = 3`。条目本来就顶在 padding box 右缘（`offsetLeft + offsetWidth` = `clientWidth - 2`），再外扩 3 就变成 `clientWidth + 1` —— 量出来容器 `clientWidth = 201`、条目右缘 199、框右边界 202，正好多 1px。左边因为 `clampInside` 已经夹到 0，右/下当初按「溢出属于滚动内容」故意没夹，单列并框之后这个不对齐就藏不住了。
- 修法：`src/lib/colorFrames.ts` 新增 `clampClusterSegmentsToWidth(segments, maxRight)`，只收紧右边界（`width = min(left + width, maxRight) - left`），不动 `left/top/height` —— 竖向溢出仍然归滚动内容，不夹。`src/components/ColorClusterFrames.tsx` 在并框之后调用它，传入容器的 `clientWidth`；**真的能横向滚动的容器不夹**（`scrollWidth > clientWidth + 1` 时原样保留），免得框和元素错位。
- 顺带覆盖到内容区项目卡片与 HTML 画廊：它们用同一个组件，末列贴边时同样的 1px 裁边一并修好，不用各改一遍。
- 测试：`src/lib/__tests__/colorFrames.test.ts` 加 5 条（裁掉溢出、够宽时不动、只改右边、无效上限原样返回、不改入参）。
- 版本号六处同步到 0.1.261；`package-lock.json` 顺带补齐落后的 0.1.259。

---

## V260 — 接入「Yue Link Drop」收件箱：浏览器标签页 / 书签一键落到启动器

- 启动器现在自己起一个**本地 WebSocket 服务**（`ws://127.0.0.1:8790`，纯标准库实现，没有新增任何 crate）。Chrome 扩展「Yue Link Drop」握手后把当前标签页或整组书签推进来，启动器这边落成一张收件箱列表：favicon + 标题 + 域名 + 「标签页 / 书签」来源徽标 + 路径（如「书签栏 / 设计」）+ 接收时间。
- **顶栏新增 Inbox 图标**（在「文件中转站」右边），有未读时右上角挂一个 8px 圆点；和搜索 / 中转站 / 图片预览一样可以在「设置 → 显示 → 顶栏按钮」里排序、隐藏（`WindowControlId` 加 `linkDrop`，旧存档自动补位，不用迁移）。
- 收件箱面板从右侧滑出（`min(420px, 86vw)`，Esc 关闭，reduce-motion 下不动画）：状态行三态显示「监听 8790 · 扩展已连接」/「等扩展连入」/ 端口被占的具体错误；工具栏有「全部已读」「清空」；每行 hover 出现「打开 / 复制 / 删除」，点打开直接走既有的 `launch_item`（跟中转站、图片预览同一套浏览器选择逻辑）。
- **协议**（扩展侧字段一一对应）：`link-drop.hello` → 回 `link-drop.hello.ok {server:'yue-launcher',version,port}`；`link-drop.items {id, items:[{url,title,favicon,sourceType,bookmarkPath,capturedAt}]}` → 合并后回 `link-drop.ack {id,accepted}`，扩展靠这个 ack 决定能不能把队列删掉；`link-drop.ping` → `pong`。未知字段（`version`/`sentAt`）直接忽略。
- 去重按 **url**：重复发同一批不会把列表撑成两份，只会刷新标题 / favicon / 来源并把该条重新标成未读。最多存 500 条，超了丢最老的。
- 落盘走**候选链**：`%APPDATA%\com.yue.launcher\link-drop.json` → `%USERPROFILE%\AppData\LocalLow\com.yue.launcher\link-drop.json` → exe 同目录 → `%LOCALAPPDATA%\YueLauncher\` → `%TEMP%`，逐个试到能写为止。
- 为什么需要这条链：启动器按设计以 **Low IL** 运行（`[integrity] startup level=Low`），写 Roaming 直接被拒（`os error 5`，实测复现），LocalLow 才是低完整性进程的合法写入区，所以实际落在 LocalLow。启动时先找「已存在文件」的候选（`resolve_store_path`），重启后接着上次数据，不会因为落点变化清空。写盘仍是「先 `.tmp` 再 rename」，rename 失败退化为直接写。
- 闭合帧按协议回一个 close 再断开（以前直接断 TCP，客户端会看到 1006）。
- 端口被占用**不影响启动**：服务每 5 秒重试绑定，错误只写进面板状态行。读超时 / 读到半帧就当连接已坏、直接断开让扩展重连，不在错位的帧边界上继续读。
- 改动点：新增 `src-tauri/src/link_hub.rs`（自实现 sha1 + base64 算 `Sec-WebSocket-Accept`，含握手、掩码解析、126/127 扩展长度、分片合并）、`src/lib/linkDrop.ts`、`src/components/LinkDrop/LinkDrop.tsx` / `LinkDropPanel.tsx` / `LinkDropPanel.css`；改 `src-tauri/src/lib.rs:11,426,508-512`、`src/components/DeferredPanels.tsx`、`src/hooks/useOverlayRouter.ts`、`src/App.tsx`、`src/components/TopBar/TopBar.tsx`、`src/types.ts:16`、`src/stores/appStore/defaults.ts`、`src/components/Settings/DisplaySettings.tsx`。
- 测试：`cargo test link_hub` 3 条（sha1 已知向量、握手 accept 已知向量、真 TcpStream 端到端：握手 → hello → 发两条 → ack → 重发去重 → 落盘 → 已读/删除/清空）；`npm run typecheck` 通过。
- 版本号四处同步到 0.1.260。

---

## V259 — 子目录的成组框改成「一个大框框住整组」

- 左侧子目录列表默认是 **1 列**，每一项自己占一行；成组框按 `offsetTop` 逐行拆段的画法在这种布局里等于**每个子目录各圈一圈**，紧贴在它自己的彩色框外面，看上去就是「每个都套了两层发光框」。现在同一列里纵向叠着的框段会并成一个覆盖整组的大框（`mergeColumnClusterSegments`），三个同色子目录 = 三个各自 1 层的彩色框 + 外面 1 个大框。
- 规则按「左边界与宽度一致 = 同一列」判断，所以网格布局不受影响：2 列里一行两项、下一行一项的组宽度不同，仍然按行拆段；整行跨满的组（比如 2×2 全占）会并成一个框，本来就更像一块。
- 同一处修复顺带覆盖内容区项目卡片与 HTML 画廊：单列网格里同色卡片也不再一人一圈。v189 给「配置文件」列表单独写的那份「一组只画一个矩形」现在是通用能力（那份独立实现保留，不改行为）。
- 改动点：`src/lib/colorFrames.ts`（`ColorClusterSegmentRect` / `mergeColumnClusterSegments`）、`src/components/ColorClusterFrames.tsx`（量完段后并框）；新增 6 条单测。
- 版本号六处同步到 0.1.259。

---

## V258 — 把链接源修复与角标配色一起发出去

- 本次是**合并发版**：V256（跨配置链接不再误报「已过期的链接源」）和 V257（「链接」角标跟随底色 + 橙字）之前只改了源码、没出过产物，0.1.258 把它们一起打包。
- 构建前校验 `scripts/verify-source-fixes.mjs:173` 的规则放宽：原来要求字面 `useAppStore.setState({ groups: result.groups })`，现在链接同步写回 store 的变量名是 `nextGroups`（要先合并 sourceLabel 快照），规则改成「`applyLinkSources` 之后必须把 groups 写回 store」，语义不变。
- 版本号六处同步到 0.1.258（顺带补齐 package-lock.json / Cargo.lock 落后的 0.1.256）。

---

## V257 — 链接父目录角标改成「跟随底色 + 橙色字」

- 顶栏组标签右上角的「链接」小角标不再是一块高对比实心色（粉/白块），底色改成**跟它所属的那枚组标签完全一致**：普通态、自定义色、选中态、Shift 多选态都自动跟随，标签换色角标跟着换。
- 「链接」两个字改成**橙色**（`--link-badge-color`，默认 #ff8a3d），并去掉原来那圈 `box-shadow: 0 0 0 1.5px var(--panel)` 描边 —— 那圈描边正是把角标从标签上"切"出来、看起来像贴纸的原因。
- 删掉"选中时变白底、文字转 accent"的两条覆盖规则，选中态也不再有第二个色块。
- 改动点：`src/components/TopBar/TopBar.css:113-141`。

---

## V256 — 跨配置链接不再被误报「已过期的链接源」

- 右键菜单里「链接自：」以前对**跨配置**链接一律显示「AI › 已过期的链接源」。原因是源在另一个配置档案里，界面线程拿不到它的实时名字（读 IndexedDB 是异步的），旧代码只在**当前配置**的分组里找，找不到就下「已过期」的结论 —— 这是误报，链接其实一直是好的。
- 现在跨配置链接会显示真实来源：**「源配置 › 父目录 › 子目录」**，例如「AI › 工作 › 工具」。显示名来自 `link.sourceLabel` 快照，建立 / 更换链接源时写入。
- 老链接没有快照也不用重连：同步引擎拿到目标配置的分组后，会顺手把路径写回（`refreshLinkSourceLabels`），源改名后快照也跟着更新，名字没变则不换引用、不写盘。
- 「过期」现在只在**真的**过期时说：同配置链接的源父目录被删 → 「已过期的链接源」；源子目录被删 → 「工作 › （源子目录已不存在）」；有快照但父目录没了 → 「工作 › 工具（源已不存在）」；跨配置又没有任何快照 → 只写「AI › 链接源」，不再乱下结论。
- 单测：`describeLinkSource` 6 条 + `refreshLinkSourceLabels` 6 条 + 持久化 1 条，全量 79 文件 / 592 条绿。

---

## V255 — 便签可以选择文字改颜色，插入分界线贴边不再失联

- 便签里**选中一段文字 → 右键 → 文字颜色**，9 个预设色（红/橙/黄/绿/青/蓝/紫/粉/灰）加一个「清除颜色」；不选文字直接右键，给**光标所在那一整行**上色。
- 颜色按目录存在 localStorage（yue-note-colors-v1），重启还在；在文字前面打字、粘贴、自动补国旗插旗子、删字，彩色区间会跟着**自动平移和裁短**，删光了就自动丢掉，不会串色。
- 渲染用的是叠在 textarea 下层的一层彩色副本（.notes-text-stack / .notes-color-layer），字距、行高、换行、滚动位置跟原 textarea 逐像素对齐；光标、选区、输入法、撤销都还是原生 textarea 的行为，没有换成 contenteditable。
- **「插入分界线」修好了**：二级菜单原来是嵌在菜单项里用 position: fixed，遇到毛玻璃主题（祖先带 backdrop-filter）包含块被换掉、坐标二次偏移，表现就是「点了没反应 / 菜单飞出去」。现在改成独立 createPortal 挂到 body，位置交给纯函数 computeSubmenuPlacement 算：右边放不下就向左翻，底部放不下就上翻并压 max-height 自带滚动。
- 新增 src/lib/noteTextColors.ts（颜色区间归一化 / 覆盖式上色 / 编辑平移 / 切段渲染）、src/lib/noteSubmenuPlacement.ts（二级菜单定位）、src/lib/__tests__/noteTextColors.test.ts 15 条单测；全量 79 文件 / 579 条绿。

---

## V254 — 项目卡片也能 Shift / Ctrl 多选，文本框回车换行

- 内容区的项目卡片现在跟父目录 / 子目录用同一套选法：**Ctrl 点**追加或取消一张，**Shift 点**从上次点的那张连选到这张，连按 Shift 是以同一个起点重新量范围（跟资源管理器一致，不会越加越多）。
- 连选按**你当前看到的顺序**算，搜索过滤后的顺序也算数；换了目录或改了搜索词、旧起点不在列表里时，Shift 自动退化成只选这一张。
- 普通点击照旧启动项目，只是顺手记住这一张作为起点，卡片不会因此变蓝。
- 右键落在多选集合里保持整组不动，落在范围外才收敛到这一张。
- 文本框（双击改字时）**按回车终于能换行了**：卡片外挂着排序用的键盘传感器，它把 Enter / 空格当成「开始拖动这张卡」并吞掉了默认行为；现在编辑中的按键不再往上冒泡，Enter 是换行、Ctrl+Enter 才是保存、Esc 取消。
- 新增状态 `itemSelectionAnchor` / `itemViewOrder` 与三个动作（`selectItemRange` / `setItemSelectionAnchor` / `setItemViewOrder`），区间算法与目录多选共用 `src/lib/navSelection.ts` 的 `rangeIds`；内容区把显示顺序同步进 store，卡片组件的 memo 比较一行没动。
- 新增 `src/stores/appStore/__tests__/itemMultiSelect.test.ts` 10 条单测（78 文件 / 564 条全绿），版本同步到 0.1.254。

---

## V253 — 父目录和子目录都支持 Shift / Ctrl 多选

- 顶栏的父目录、侧栏的子目录现在都吃资源管理器那套选法：普通点照旧切过去，**Ctrl 点**追加或取消一项，**Shift 点**从上次点的那一项连选到这一项。
- 多选项画成第二档高亮（描边 + 淡底），当前显示的那一项还是原来的实心样式，两者一眼分得清；有自定义颜色的目录 / 父目录多选时用它自己的颜色，不会变成统一的强调色。
- 侧栏标题「子目录 N 列」后面会补一个「已选 N」，只在选了不止一个的时候出现。
- 右键点在多选范围内就保持整组不动，点在范围外才换成点的那一项 —— 跟资源管理器一致。
- 多选只是「选中集合」，当前显示的内容仍然是一个父目录 + 一个子目录，所以内容区渲染、搜索跳转、新建目录这些行为一个字节都没变；那些程序性切换（搜索定位、新建后激活等）会把多选自动收回单项。
- 删掉被选中的子目录 / 父目录时集合自动收敛，不留死 id；Ctrl 把最后一项也取消时至少留一项，导航不会出现「没有当前目录」。
- Shift 连选的起点恒是「上一次非 Shift 点的那项」，跟资源管理器一样：连按 Shift 点会以同一个起点重新量范围，而不是越加越多。
- 新增 `src/lib/navSelection.ts`（anchor 编码 / 区间切取 / Ctrl 切换三个纯函数）与 `src/stores/appStore/__tests__/navMultiSelect.test.ts` 13 条单测（77 文件 / 554 条全绿），版本同步到 0.1.253。

---

## V252 — 便签里敲 +86 自动出国旗

- 便签正文里敲完一个国际区号（`+86` / `+852` / `+1` …），区号前面自动补上对应国家/地区的国旗：`+86` → `🇨🇳+86`。号码本身一个字符都没动，区号仍然是能复制、能照着拨的那串。
- 区号有歧义时先等一等：`+1` 同时也是 `+1868`（特立尼达）这类 4 位区号的前缀，敲到空格/标点，或敲到不再歧义的那一位才补旗，不会先给你一面错的旗。
- 已经带旗的号码不会重复补；只有「刚敲下一个字符」才触发，粘贴整段文本不会被动改内容。
- 老便签想一次性补齐：便签右键 →「给号码加国旗」，正文里所有 `+区号` 一把补完（已带旗的跳过，不认的号段原样留着）。
- 「设置 → 便签 → 编辑器显示」多一个「输入国际区号时自动加国旗」开关，默认开；关掉之后敲区号回到原样。
- 区号表覆盖 230+ 个国家/地区，含 +852 香港、+853 澳门、+886 台湾，以及北美 `+1` 下的 4 位区号（`+1868` 特立尼达、`+1876` 牙买加等）。
- Windows 自带字体没有国旗字形（🇨🇳 会退化成「CN」两个字母），所以自带一份只含区域指示符的 Noto Color Emoji 子集（`src/assets/fonts/flags.woff2`，1.9 MB），用 `unicode-range: U+1F1E6-1F1FF` 只接管国旗，别的字符仍然走原来的 Inter / 微软雅黑。
- 新增 `src/lib/phoneFlag.ts` 与 12 条单测（76 文件 / 541 条全绿），同步项目版本与 npm / Cargo 锁文件版本至 0.1.252。

---

## V251 — 链接小字可以关了

- 「设置 → 导航 → 子目录侧栏显示」新增「链接父目录显示小字」开关，默认开；关掉之后顶栏的链接父目录标签跟普通组长得一模一样，不挂角标。
- 默认值对老配置按「开」处理 —— 升级后 V250 那个小字不会突然消失，想要干净界面的自己去关。
- 同步项目版本与 npm / Cargo 锁文件版本至 0.1.251。

---

## V250 — 链接父目录在顶栏挂上「链接」小字

- 顶栏的组标签里，凡是「链接父目录」（整个父目录从别的配置镜像过来的那种），右上角多一枚淡蓝小胶囊，写着「链接」，一眼分得出哪些组的内容其实来自别处。
- 小字用主题强调色，激活时反过来（白底彩字），压在标签边缘外侧，不占标签宽度，也不影响名字超长时的省略。
- 普通组标签一个像素都不动；拖动排序、双击改名、右键菜单、拖入高亮这些行为保持原样。
- 同步项目版本与 npm / Cargo 锁文件版本至 0.1.250。

---

## V249 — 添加图片的默认目录改成设置项

- 「设置 → 图片预览 → 添加图片」新增一块：默认目录可以直接填，也可以点「选择文件夹」从磁盘挑，旁边有「恢复默认」（回到 `E:\Pictures\Yue`）。
- 内容区右键「添加图片」和图片浏览器里的「添加图片」都读这个设置；目录填错、盘没挂上、或者干脆清空，对话框就退回系统默认位置，不会停在一个打不开的路径上。
- 老配置里没有这个字段，按 `E:\Pictures\Yue` 处理 —— 和 V248 行为一致，升级后位置不会突然变。
- 同步项目版本与 npm / Cargo 锁文件版本至 0.1.249。

---

## V248 — 选图片默认从 E:\Pictures\Yue 打开

- 内容区右键「添加图片」和图片浏览器里的「添加图片」按钮，文件对话框现在默认定位到 `E:\Pictures\Yue`，不再从文档目录或上次停留的位置找起。
- 目录不存在时（换机器、盘没挂上、文件夹改名）不传 `defaultPath`，退回系统默认位置 —— 塞一个死路径会让人对着一个打不开的对话框发呆。
- 同步项目版本与 npm / Cargo 锁文件版本至 0.1.248。

---

## V247 — 文本框粘贴时保住 Word / 网页 / Excel 的特殊字体

- 从 Word、浏览器、Excel 粘贴进文本框时，字体不再被抹平：写在 `<style>` 类规则里的字体（Word 的 `.MsoNormal`、网页的 `.c1`、Excel 的 `td.xl65`）会先内联到对应元素，再随内容一起带进来。
- 字体名里的 CSS 转义会解码（`\5B8B\4F53` → 宋体），Excel / WPS 的竖排别名 `@宋体` 会在解析前去掉 `@`——不去的话浏览器会把整条 `font-family` 直接丢掉。
- 未知标签（`section`、`mark`、`nobr` 等）带着字体样式时，改用 `span` 承接，不再连同样式一起丢。
- 样式复制统一走白名单 + 危险值过滤：`font` 简写、字号、颜色、加粗、斜体、字距、行高、缩进、对齐、阴影等照抄；`url()`、`expression()`、`javascript:`、`var()` 一律拒绝。
- 同步项目版本与 npm / Cargo 锁文件版本至 0.1.247。

---

## V246 — 侧栏与内容区的右键菜单彻底分开

- 侧栏空白处右键只剩目录结构相关：新建子目录（子菜单里含链接子目录…）、子目录列数、完整子目录名称。
- 内容区空白处右键只管项目与视图：粘贴项目、链接父目录…、添加文件/文件夹/图片/文本框/EXE/网址/系统功能、图标大小、查看方式、排序方式、统一-图标大小/查看方式/排序方式、刷新本页图标。
- 两处条目零交叉：侧栏不再冒出「添加 EXE」「图标大小」这类内容区操作，内容区也不再冒出「新建子目录」「子目录列数」这类侧栏设置。
- 在设置里隐藏某条菜单项时，只影响它所属的那一侧。
- 同步项目版本与 npm / Cargo 锁文件版本至 0.1.246。

---

## V245 — 文本框默认是空的

- 新建文本框不再预填「双击编辑文本」：正文默认为空，标题回落到「文本框」。
- 去掉空文本框卡片里的灰色占位提示，正文清空后卡片内部保持完全空白，不再出现这行字。
- 读旧配置时，只留着一句旧占位字、又没有富文本的文本框按空文本框处理，名字同步回落到「文本框」；用户自己写过的正文一律不动。
- 同步项目版本与 npm / Cargo 锁文件版本至 0.1.245。

---

## V244 — 拖动 HTML 卡片时保留其他卡片画面

- 移除排序期间主动隐藏其他 HTML 卡片预览的样式，拖动、换位和取消时继续显示实时页面。
- 复用未变化的预览组件，减少排序状态切换、调整其他卡片尺寸时的 React 重渲染；保留预览懒加载、缩放尺寸冻结、逐帧节流和拖动期间暂停成组框绘制。
- 同步项目版本与 npm / Cargo 锁文件版本至 0.1.244。

---

## V243 — HTML 卡片可删除、名字双击即改、拖动更顺

- 右键卡片新增「删除页面（送回收站）」：只删根目录里的 .html / .htm，走回收站可恢复；删完顺手清掉这张卡留下的改名、颜色、隐藏和尺寸配置。
- 双击卡片标题就地改名（回车保存、Esc 取消、点到别处也算保存），不用再开对话框；单击启动模式下点标题会等双击判定结束再打开，双击进入改名不会误开页面。
- 拖动换位 / 拖边框调大小时不再逐帧重建预览：缩放用 requestAnimationFrame 节流，拖动中冻结预览尺寸与缩放（只有外框变），拖动期间不渲染同色成组框、并暂时隐藏非拖动卡片的预览。

---

## V242 — 预设颜色按相近色系排列

- 共享色板按灰色、红橙、黄绿、青蓝、紫粉顺序排列，相近颜色在两列菜单中靠在一起。
- 默认色单独占一行，保留全部 21 种颜色和原有色值；父目录、子目录、项目及 HTML 卡片同步调整。

---

## V241 — 背景色预设扩充至 21 种

- 父目录、子目录、项目和 HTML 卡片的背景色从 7 种扩充至 21 种，新增朱红、酒红、金橙、柠黄、青柠、森林、湖青、碧蓝、宝蓝、靛蓝、淡紫、樱粉、蜜桃和银灰。
- 四处菜单共用预设色板，以两列显示更多颜色；保留默认色、自定义颜色和窗口边界适配。

---

## V240 — 修复同色项目发光框偶发消失

- 修复卡片首次挂载或切换目录时，同色发光框未建立测量监听、持续不显示的问题。
- 卡片替换、位置变化和拖动结束后重新测量，保持发光框与项目对齐。
- 同步修复侧栏和配置列表同类的首次挂载问题。

---

## V239 — HTML 项目卡片支持拖动换位

- 拖动 HTML 卡片标题或预览区域即可调整顺序，松手后自动保存，重新扫描和重启后继续保留。
- 搜索或隐藏部分卡片时只调整可见卡片的顺序，新增页面追加在后；链接 HTML 目录保留自己的排列。
- 边缘拖动继续调整卡片大小，换位时不会打开页面或拖动整个窗口。

---

## V238 — 链接特殊子目录与子目录栏菜单调整

- 链接子目录可选「全部」、便签、开始菜单、映射文件夹和 HTML 目录；保留对应的展示类型、路径和显示设置，支持换源及配置重新载入。
- 链接「全部」展示源父目录的项目，避免聚合目标父目录；继续排除链接与镜像作为来源，避免循环。
- 子目录栏空白处右键不再显示「链接父目录」，顶部父目录栏与内容区的原有入口保留。

---

## V237 — 文本框保留粘贴格式

- 文本框保存粘贴内容中的加粗、斜体、字号、颜色、段落、列表、链接和表格，失焦保存及重新打开后继续保留。
- 卡片双击编辑与右键编辑使用同一套富文本编辑方式；旧纯文本框仍可直接编辑，Esc 取消恢复原内容与格式。
- 过滤粘贴及导入格式中的脚本、事件、外部资源和危险链接，演示模式继续只显示遮罩文字。

---

## V236 — 颜色框整组拖动时其他项目实时补位

- 抓住颜色框边缘移动整组项目时，其他项目会实时让位、补上原位置，预览顺序与松手后的顺序一致。
- 插入位置按拖动前的卡片布局判断，支持卡片间隙、跨行和单列；拖动成员挡住鼠标时仍可识别目标。
- 松手确认排序，按 Esc、取消拖动或离开网格松手恢复原顺序，预览过程不写入项目配置。

---

## V235 — 预览重开取字、复制内容提醒与混排细字复核

- 修复同一图片关闭后再打开不重建文字层的问题；每次预览会重新准备 OCR，旧预览的异步结果不能写入新预览或清掉新任务的识别状态。
- Quicker 的「动作返回值」「剪贴板取回」两种复制方式均在预览层显示实际复制文字，提醒保留换行与空格；复制回退不会被旧选区覆盖。
- 保留顶部标题双击后拖动窗口的限定范围，图片、按钮及状态栏继续禁止移动窗口；本地取字继续使用 PP-OCRv6 Medium。
- 对重叠检测框中的混合字号，依据图像前景拆出小字，并用同一高精度模型在两档扩边下复核；消除不同检测结果对同一字符的重复，保留原行内真实重复字。
- 对字符间实际存在、上下隔离的细竖线恢复规范化分隔符；贯穿行外的界面线条不进入文字，已有 `I` 或分隔符的字符框不重复补字。
- 保留实际模型输出，不做词语特例替换或全局简繁转换；截断文字、图标等仍需人工核对，代码检查不代替 OCR 文字验收。

---

## V234（最新）— 全局搜索的「全配置」「便签正文」开关记住上次状态

- 全局搜索（Ctrl+K）输入框右上角那两个开关不再是「面板一开就归零」的一次性筛选：关掉面板再打开、切走再切回、甚至重启程序，都保持你上次留下的状态。
- 「全配置」保持开着时，面板一打开就**静默**把其它配置的条目读回来（沿用 2 分钟缓存），不会重复弹提示；确实只有一个配置时仍然自动关掉并落盘 —— 免得对着一个点了也没变化的开关发呆。
- 「便签正文」从面板内部状态改成受控开关（状态由 `GlobalSearch` 持有），重置逻辑里只剩输入框，两个筛选不再被开合清掉。
- 状态存在 localStorage 的 `yue-launcher-global-search-scope-v1`（新增 `src/lib/globalSearchScope.ts`）：只存两个布尔值，脏数据、被手改、存储被禁用一律读成「两个都关」，不影响搜索结果与索引缓存。
- 在面板里定位到别的配置（需要切换当前配置）后，如果「全配置」还开着，会重读一次条目池，不再继续用切换前的旧数据。
- 新增 `src/lib/__tests__/globalSearchScope.test.ts` 5 条（默认值、读写往返、坏 JSON、非布尔归一化、存储不可用）。

## V233 — Quicker 取字支持「剪贴板取回」，现成的识字动作能直接用

- 设置 → 取字引擎 → Quicker 里新增「结果怎么取回」：`剪贴板取回` / `动作返回值`。
- **剪贴板取回**：预览里双击图片后，程序先把这张图放进系统剪贴板，再调用你填的 Quicker 动作；动作跑完，把它复制到剪贴板里的文字读回来并复制好。动作库里现成的识字动作（从剪贴板取图、结果复制到剪贴板那种）不必改造就能用。
- **动作返回值**：沿用 V232 的做法 —— 动作把识别文本作为返回值带回，需要自己搭一个「接图片路径 → 识字 → 设为返回值」的包装动作。
- Rust 侧抽出 `post_action`，新增 `quicker_action` 命令（只要求动作 ok，不解析文本）；前端新增 `src/lib/clipboardImage.ts`（写图片进剪贴板、读回文本，格式不被接受时自动转 PNG 重试）。
- 两种模式都保留「失败自动回落本地 PP-OCRv6」。

## V232 — 取字引擎可选 Quicker 识字服务，失败自动回退本地

- 设置 → 图片预览 → 「取字引擎」不再是一行写死的说明，可以选：**PP-OCRv6 Medium（本地）** 或 **Quicker 识字服务**。默认仍是本地，行为不变。
- Quicker 这一档要填四项：HTTP 端口（默认 668）、是否安全连接（默认开，地址走 `127-0-0-1.lan.quicker.cc`）、访问令牌、动作 ID。旁边有「测试连接」—— 故意发一个空正文，`400` 说明服务通了且令牌有效，`401 / 404` 会把该去哪儿改直接写出来；不会动剪贴板、也不会真跑一次识字。
- 调用链新增 `src-tauri/src/quicker_ocr.rs`（命令 `quicker_ocr` / `quicker_ocr_probe`）：走 reqwest 直连本机 Quicker，绕开 WebView 跨域；正文只带文档认识的字段，超过 32KB 直接拒绝；**成败只看回包里的 `ok`**（HTTP 200 也可能是失败），超时、令牌、端口、正文过大各有对应提示。
- 预览层取字时如果选了 Quicker：识别结果**直接复制到剪贴板**并提示行数；连不上、动作没配好、超时 —— 一律自动落回本地 PP-OCRv6，不让你空手而归。
- 诚实的局限：Quicker 回的是纯文本、没有字符坐标，所以这一档**没有逐字热区**，不能像本地引擎那样拖选单个字。要逐字选就把引擎切回本地。
- 自动取字的 effect 加了「这张图已经试过」的闸（`ocrTriedRef`），避免 Quicker 那一档不写文字层时反复重跑。
- 配置项落进 `ImageBrowserSettings`（`ocrEngine` + `quickerOcr`），旧配置读盘时自动补默认值；配 `src/lib/__tests__/quickerOcr.test.ts` 14 条（配置夹取、地址拼装、请求正文、`ok:false` 判定、错误翻译）。

## V231 — 框选松手就定，单击一次直接落一个框

- **拖出来松手就定**（Quicker 截图 OCR 那种手感）：以前按下只定左上角，松手后框还跟着鼠标飘，得再点一下才落定。现在按住拖出一块、松开就定格，接着就能拖整块平移、拖边角改大小。
- **单击一次也有框**：在框选状态里只点一下不拖，直接在点击处落一个默认大小的框 —— 尺寸沿用上次那个框（改过就按改过的来），没有就用画布的三分之一；框心就是点的位置，贴边时整体往里推，不会有一半跑到画外。落完立刻可拖动/改边角，双击才写缩略图。
- 拿掉了「鼠标不按住也跟着走」的老逻辑：框只跟着按下去的那只手，误触不会再改掉已经框好的区域。
- 手势函数放进 `src/lib/imageViewerGesture.ts`：`frameAround(center, size)`（以点击点为心、夹在画内）、`defaultFrameSize(saved?)`（沿用上次尺寸或 1/3），配 4 条单测：居中落框、角上往内推、尺寸夹在 5%…100%、默认尺寸来源。
- 状态栏提示同步改写：「按住拖出框，松手即定 · 只点不拖 = 放一个默认大小的框 · 双击设为缩略图 · Esc 取消」。

## V230 — 双击确认就收工，再点框选是改位置，取消不改缩略图

- **双击确认后立刻退出框选状态**：以前双击完会停在「只看框内」，工具栏挂着「退出框选」得手点一下才回整图（图2 里那一步）。现在双击 = 写缩略图 + 收回框 + 回整张图 + 按钮回到「框选」，一步到位。
- **再点「框选」变成改位置**：如果这个项目已经有缩略图框，按钮会直接把**整图 + 已保存的那个框**摆出来，进入「调整位置」状态 —— 框内按住能整块拖走，拖边、拖角能改大小；不再从头画一个新的把旧的盖掉。
- **取消就是取消**：调整中按 Esc 或再点一次按钮，框回到磁盘上那份的位置（还没存过框就直接收起），项目数据一个字节都不动，缩略图仍是原来那块。状态栏和按钮 title 都写清了这一点。
- 想临时看一眼框内效果仍然可以：**Shift + 双击**进只看框内，Esc 退出；普通双击一律是「保存缩略图」。
- 手势计算抽到 `src/lib/imageViewerGesture.ts` 的纯函数里（`moveFrameRect` / `rectFromCrop` / `cropFromRect`，归一化坐标统一留 4 位小数），配 `src/lib/__tests__/imageViewerCropMove.test.ts` 8 条：贴边夹取、尺寸不变、NaN 不毁框、来回换算不掉精、越界框夹回图内。

## V229 — 放大预览里框一块，那个项目的卡片缩略图就固定显示这一块

- 图片卡片在**放大预览里框选**（点「框选」→ 拖出一块 → 双击确认）之后，这一块会写进项目数据（`item.imageCrop`，归一化 0..1 的 `{x,y,width,height}`），主界面那张卡的缩略图从此只画这一块，并按「刚好铺满卡片」放大 —— 这就是之前只靠 `cover` 撞出来的观感，现在变成可保存、可还原的一等设置。
- 缩略图布局算在 `layoutImageCrop()`（`src/lib/imageCard.ts`）里：先把框选那块等比放大到盖住卡片（cover 语义，绝不拉伸），再把框的中心对齐到卡片中心；卡片盒子用 `ResizeObserver` 实测，所以拖动手柄改大改小时裁切范围会跟着重算，不会跑偏。
- 框选只写**打开预览的那个项目**（预览入口新增 `itemId`），← / → 翻到同目录别的图片不会误改别人的缩略图；脏数据（NaN、零宽、越界）在 `clampImageCropRect()` 里被清洗掉，缩略图直接回到整张图，不会画出空白卡片。
- 右键菜单新增「**缩略图还原为整张图**」：清掉 `imageCrop` 就回到原来的铺法（卡片的宽高 `imageSize` 和缩放 `imageZoom` 都不动，互不干扰）。
- 顺手把四处版本号统一到 **0.1.229**；新增 `src/lib/__tests__/imageCardCrop.test.ts`（11 条）钉住矩形清洗与四个象限的像素布局。

---

## V228 — 新增演示模式：文字框与便签正文只显示前 3 位

- 「设置 → 界面」新增**演示模式**开关（设置搜索里可直接开关，快速设置里也有入口）。打开后，**文字框卡片正文**和**便签正文**在显示层只保留前 3 位，后面用 `…` 代替，投屏、录屏、截图时不再整段露出来。
- 遮罩只发生在渲染层：`item.textBox.text` 和 `directory.note` 的真实内容一个字节都不动，关掉开关立刻恢复全文。取前 3 位之前先把换行、制表符、连续空格压成一个空格，避免前 3 位全是空白导致屏幕上什么都看不到；按码点切，不会把 emoji 切成半个字符。
- 演示模式下**文字框不能双击改字**（双击给出提示，需要改字先关掉演示模式），避免把「前 3 位…」当成正文存回去；卡片提示文案同步改成「正文只显示前 3 位」。单击复制正文的行为不变。
- 演示模式下**便签变只读**：行号与「行号开/关」按钮隐藏，右上角状态位显示「演示模式 · 正文已隐藏」，输入、跳行、插入分隔线全部不落盘。
- 顺手把 `package.json` 的版本号补齐，四处版本号（`package.json` / `tauri.conf.json` / `Cargo.toml` / `README.md` 首行）统一到 **0.1.228**。

---

## V227 — 抓住成组框的边，就能把整组同色项目一起搬走

- 内容区「同色相邻成组框」的四条边现在是可以抓的把手：按住任意一条边拖动，框和框里的所有项目一起位移，松手后整组作为一个块落到目标卡片的前面或后面，组内顺序保持不变。
- 拖动时显示与框同色的插入指示条，落在哪一侧一眼可见；`Esc` 或松手在空白处即取消，项目回到原位。
- 卡片排成单列（窗口很窄）时按上下判断插入位置，多列时按左右判断。
- 只在「自定义排序 + 没有搜索词 + 普通子目录 + 非多选」时把手才生效 —— 其他情况下顺序本来就不由拖动决定，避免拖了没反应。
- 把手只占描边外侧那一条窄边，不侵入卡片内容：卡片自己的点击、双击启动、单卡拖动排序全部照旧。

---

## V226 — 右上角全局搜索新增「全配置」开关，一次搜遍所有配置的项目

- 全局搜索输入框右上角、结果数量右侧新增「全配置」按钮开关：打开后把**其他所有配置**里的父目录、子目录、便签和项目一起并入搜索结果，与当前配置的结果按同一套模糊 / 拼音 / 首字母规则排序。
- 跨配置命中的结果行显示该配置名的小标签（带该配置的颜色），一眼能看出这条项目来自哪个配置；本配置自己的结果保持原样、不加标签。
- 执行行为：项目按默认动作直接启动，不需要先切配置；需要「定位到项目」或跳到父目录 / 子目录 / 便签时，自动先把当前配置存盘、切到项目所属配置再定位，并给出切换提示。
- 设置 / 命令 / 主题 / 字体属于全局项，跨配置时不会重复出现；「便签正文」开关与「全配置」可以叠加使用。
- 配置数据按需从 IndexedDB 读取并缓存 2 分钟，打开开关不再每次都重读全部配置；读取失败时在结果区给出原因，不影响当前配置的正常搜索。
- 图片预览标题与顶部空白区域支持双击后按住拖动窗口；图片、工具按钮和状态栏继续禁止移动窗口。
- 图片文字每次复制后，在预览层内显示实际复制内容，保留换行、空格；提示不会被图片浮层遮挡。
- 图片取字统一升级为本地 PP-OCRv6 Medium 检测与识别，随程序内置配套模型和字符表，旧系统/PP-OCRv3 设置自动迁移；高精度推理失败时直接提示原因，不回退到旧引擎。
- 高精度模型支持按行宽度推理与逐字字框，图片只在本机处理，首次加载与大图识别需要较长时间。

---

## V224（最新）— OCR 中文分词空格与细字裁切修正（验收中）

- 系统 OCR 仅在原文词块精确对齐、同基线且紧邻时去除中文词间自动空格，保留英文、数字和实际宽间距。
- 内置 PP-OCR 改为按面积与周长等距扩展检测框，避免长行只横向扩框、上下笔画被切断。
- 本轮准确度验收尚未完成，源码测试通过不代表整图识别完全正确；验收前不替换日常便捷版。

---

## V223（最新）— 图片选字高亮按行对齐，支持 Ctrl+C 复制

- 移除固定字号的透明文字选区，改用 OCR 字框按行绘制蓝色高亮；同行上下边缘一致，普通字间距连成一条，相交片段不会重复着色。
- 各行使用自己的实际字高，并在相邻行字框重叠处划分边界，适配标题、小字、图片缩放与不同 DPI。
- `Ctrl+C` 复制选中文字，保留空格、标点和跨行换行；`Ctrl+A` 全选图片文字。预览期间主界面的项目复制、全选快捷键让行；无选区时保留剪贴板内容。

---

## V222（最新）— 修复竖图预览的选字横向错位

- 修正图片高度限制中的百分比，让图片布局盒子与实际显示的像素保持一致；竖图不再因 `object-fit` 两侧留白，把 OCR 字框横向拉宽到空白处。
- 文字层、框选与鼠标命中继续共用图片画布坐标，缩放和平移时保持对齐。

---

## V221（最新）— 托盘右键菜单最上方显示当前版本

- 托盘图标右键菜单的第一行现在固定显示当前版本（如 `Yue launcher v0.1.221`），灰色不可点击，只作版本标识。
- 版本号取自构建时的 `tauri.conf.json`（与 `package.json`、`Cargo.toml`、README 首行保持一致），升级版本后自动跟着变，不需要单独维护文案。
- 版本行下方加了一条分隔线，「显示主窗口 / 隐藏到托盘 / 重启 / 退出」的位置和行为完全不变。
- `scripts/verify-source-fixes.mjs` 增加对应断言，防止以后重构托盘菜单时把这行版本标识丢掉。

---

## V220（最新）— 每次启动的底部提醒显示版本号

- 每次打开应用时，底部启动提醒统一以当前版本号开头，格式为 `v0.1.220 · 提醒内容`；相同版本再次启动也会显示。
- 保留权限异常提醒的原文和显示时长，版本号与权限信息合并在同一条提醒里，避免启动提示互相覆盖。
- 版本号继续读取构建时的 `package.json`，以后升级自动更新显示内容。

---

## V219（最新）— 预览快捷键不再抢改界面缩放

- 图片预览打开期间，`Ctrl + +/-/0` 交给预览层处理，不再被全局界面缩放快捷键抢走。
- 即使键盘事件目标落在 `body`，也能根据当前预览浮层状态正确让行。

---

## V218（最新）— 双击放大图片后锁定界面

- 图片预览浮层整体阻断外层窗口拖动；双击放大后点击或拖动图片不会再带着移动 Yue Launcher 窗口。
- 保留图片预览内部的缩放、取字、框选和 `Alt+拖动平移` 行为。

---

## V217（最新）— 双击图片后的缩放手势适配

- 图片双击进入预览后，触控板捏合或 `Ctrl + 滚轮` 缩放手势交给图片预览处理，不再被全局界面缩放抢走。
- 保留主界面的 `Ctrl + 滚轮` 界面缩放行为；图片卡片与图片预览各自只缩放当前图片内容。

---

## V216（最新）— 文本框单击复制、双击改字

- 文本框卡片的行为定死了：**单击复制正文**（复制的是整段文字，不是卡片名称），**双击直接改字**，和「左键启动方式」「单击/双击动作」这些设置彻底解耦 —— 以前全局选「单击启动」时，点一下是进编辑，现在点一下就是拿到这段字。
- 单击复制会等满一个系统双击窗口再执行，所以双击不会「先复制一次、再跳进编辑」；双击的第一下也不会漏出一次复制。
- 文本框空着的时候单击不会静默：提示「文本框里还没有字：双击写成字之后就能单击复制」。
- 文本框卡片的光标改成复制手型（`cursor: copy`），进编辑后仍是文字光标；卡片提示、右键「添加文本框」与设置里的说明同步改成「单击复制正文、双击改字」。
- 拖动排序不受影响：指针挪出点击容差或按住到长按时间才算拖拽，原地单击只会复制。

---

## V215（最新）— 图标框支持拖入文件当图标

- 「编辑快捷项目」里的「图标」框支持把文件直接拖进来：图片（png/jpg/webp/gif/svg/ico/bmp…）拖进去即成为该项目的图标来源，exe/lnk/dll 拖进去则取它的程序图标。
- 图标框位置与尺寸不变，只是多了一行提示与实时缩略图预览；拖拽悬停时框会高亮，告诉你可以松手。
- 拖入仍然要先点「保存」才落库，和手动填图标的流程一致；拖到别处不影响正常的「拖入即建项目」。
- 拖拽落点在图标框内时，全局拖放控制器会让位，不会再顺手创建一个新项目。

---

## V214（最新）— 修复 OCR 光标与字形对齐

- 文字选择层改为按 OCR 逐字符框定位，I 形光标只出现在实际识别到的文字、字母和数字上。
- OCR 框外区域恢复普通箭头，不再因为整行透明覆盖层变成文字光标。
- 保留原生拖选与 Ctrl+C 行为，减少合并行框造成的偏移。

---

## V213（最新）— 框选专用界面与原生文字选择

- 点击「框选」进入专用框选状态时保留已有框，便于继续调整；框选过程不移动图片或窗口。
- 移除「提取文字」按钮，图片打开后自动识别文字。
- OCR 文字层改为可直接拖选的原生文本层，支持普通鼠标文字选择与 Ctrl+C，鼠标显示 I 形文本光标。

---

## V212（最新）— 修复图片预览上一张/下一张按钮点击

- 图片预览翻页按钮现在会阻断舞台拖动与双击手势，点击后稳定切换到相邻图片。
- 保留键盘左右方向键和循环翻页逻辑，避免按钮事件被预览层状态机吞掉。

---

## V211（最新）— 框选确认与调整时锁定窗口拖动

- 框选过程中不再触发启动器窗口拖动，图片预览也不会被误当成窗口拖拽区域。
- 单击第二个点即可固定右下角并退出绘制状态，保留框线供边缘和四角调整。
- 双击当前框直接确认并进入框内视图，兼容前面的单击确认，不会把双击第一下误当成新的起点。

---

## V210（最新）— 修正放大预览后的框选与逐字选取坐标

- 从框选视图或未确认的框选状态进入「取字」时，会先清理旧框和焦点视图，避免框选层吞掉文字层的鼠标事件。
- OCR 异步返回期间切换到框选或退出取字，不会再把界面强行切回取字模式。
- 丢弃零宽/零高 OCR 字符框，按图片宽高比判断英文双击选词的间距，并补充对应边界回归测试。

---

## V209（最新）— 修复窗口透明度设置的异常值与导入恢复问题

- 窗口透明度现在统一限制在 68%–100%，无效值、非有限值和越界值会在实时修改、配置导入及启动恢复时回退或收口到安全范围。
- 修复旧配置或外部配置写入异常透明度后，滑块显示与实际界面透明度不一致的问题。
- 保持透明度设置与贴边开关的兼容同步，不影响已有配置数据。

---

## V208（最新）— 全局搜索新增便签正文专用入口

- 全局搜索输入框右侧新增「便签正文」按钮，点击后只搜索便签内容，便于从长文本中快速找回笔记。
- 便签正文搜索改用完整内容建立索引，不再受原先 240 个字符预览截断影响；结果仍可直接定位到对应便签。

---

## V207 — 框选改成「点起点 → 鼠标跟着走 → 双击确认」，放大后不再手滑拖图

- **框选不用按住鼠标了**：点一下定左上角，之后鼠标移到哪右下角就跟到哪（框外实时压暗），到位置**双击**就把这块定下来、只显示框内。拖一整个文档那么远的时候中途松手不再前功尽弃。
- **放大后按住拖不再移动图片**：双击放大本来是为了看清一处，结果手一抖整张图跟着跑、还想点的字也飘走了。现在放大状态下按住拖动什么也不做（光标也不再是抓手）；真要平移请按 `Alt` 再拖，底栏文案里写了。
- 框画的规矩顺了一下：已经有了框之后再点击**不会**把起点挪走（右下角永远跟着光标，任何一下点击都在框角上），想重画就再点一次「框选」按钮 —— 它会清掉当前框并提示重新点起点，而不是退出框选；`Esc` 仍然是退出。
- 框太小（只点了一下没动）时双击不会把画面切成一条缝，只提示「框选范围太小了」并留在框选模式里。

---

## V206 — 托盘菜单加「重启」：换完版本不用再去任务管理器找进程

- **托盘右键菜单多了「重启」**，位置在「隐藏到托盘」和「退出」之间。点一下就是真的重启：先跑退出前的清理（托盘图标、窗口状态、资源表），再拉起一个新的自己，不用手动退出再双击。
- 用的是 Tauri 自带的 `AppHandle::restart()`：它在主线程上会先 `cleanup_before_exit()` 再 spawn 新进程并退出，所以窗口大小位置、托盘图标这些不会残留成两份；单实例插件也不会把新进程当成「第二个实例」挡掉。
- 设置不会丢：配置改动本来就是即时落盘的（前端 zustand `persist` + 后端 `save_config`），重启前不需要额外保存动作。

---

## V205 — 图片取字改成逐字可选：拖到哪选到哪，跨行自动带换行

- **选区从「一个矩形」换成「一对字符下标」**：以前拖动只会框一块矩形，再拿所有跟它重叠的词块拼字符串 —— 稍微歪一点就多选、跨行时换行还容易多一个少一个。现在照 PixPin 那套做法：Rust 侧用 CTC 时间步算出**每个字的左右边界**，前端把文字拼成一份 `plainText` 并给每个有框的字记住它在里面的全局下标，选中 = 一次 `slice`。跨行、空格、字间没框的标点全都自动正确，**选区层永远不拼字符串**。
- **拖动逐字选**：按下落在哪个字上就从哪个字开始，往哪拖选到哪；拖到字缝里会吸到最近的那个字（归一化坐标按宽高比换算距离），拖快一点也不会断在半空。反向拖（从右往左）结果一样。
- **双击选词、单击选整行**：英文按空隙切词，中文没有词边界就整行一块；单击仍是「不按住一行一行拖也能整行拿走」。`Ctrl+A` 全选、`Ctrl+C` 复制选中的（没选区就复制全部）。
- **高亮按行断开**：同一行里下标连续的字合并成一条底色，换行或跳过没框的字（空格）就断开 —— 不会把字缝涂成一片。只画底色不画文字，文字本来就在图上。
- **后端逐字框**：`ppocr` 的 CTC 解码多记一份「每个字落在第几帧」(`RecResult.char_steps`)，新增 `char_edges()` 按相邻字距算左右边界（`half = min(邻距, 行高)`，防斜排切太宽），`LineResult.chars` 带出逐字框；系统 OCR（WinRT）只给词框，按可见字数均分降级，**两个引擎都能逐字选**。
- 顺带删掉旧词级选区的四个函数（`wordAtPoint` / `lineAtPoint` / `rectOfBox` / `normalizeOcrWords` 等）：留着只会让两套坐标模型并存。
- 单测：`ocrSelection` 从 145 行整篇重写到 32 条（逐字归一化、行间只插一个换行、空格跳过、跨行 slice、按行断开、吸附距离、词/行边界、词框均分兜底），`imageViewerGesture` 删掉三个旧 describe 后 23 条；Rust 侧新增 12 条（CTC 时间步、左右边界、行高上限、不越界不重叠、逐字框落在裁剪框内）；前端全量 58 个测试文件 / 382 条用例全绿。

---

## V204 — 图片预览可以框选：只看框内那一块，再点一下回到全图

- **右上角多了「框选」按钮**：点一下进入框选模式（舞台出现一圈虚线提示、光标变十字），鼠标拖出一块，画面就只剩框内那一块 —— 框外内容全部藏起来，框内**等比放大铺满舞台**（`min(舞台宽/框宽, 舞台高/框高)`，绝不拉伸变形）。
- **再点同位置的「退出框选」**（或按 Esc）立刻回到整张图，1× 适屏原位。另外还多一条路：翻到下一张自动退出，不会带着上一个框去看别的图。
- **双击放大后照样能框**：框选坐标是按画布的 bounding box 归一化的，2.4× / 8× 下的框一样准 —— 想看清某个角落的细节，先双击放大、再框那一小块，比一路滚轮放大再拖省事。
- **框选视图里滚轮缩放、拖动平移都保留**，但能拖的范围只由「框内那块」决定（`focusPanLimits`）：放大后拖动是看框内的边角，不会像普通预览那样留 72px 余量把焦点内容滑出画面。
- **实现要点**：位移拆成「把框心挪到画布中心」的 `offsetX/offsetY`（乘倍率）和用户拖拽的 `pan`，真实 transform 是 `translate3d(pan + offset*zoom) scale(zoom*fit)`；裁剪用 canvas 上的 `clip-path: inset(...)` 百分比（跟着 transform 一起缩放，不用改 DOM 尺寸）。因为位移分解得干净，滚轮的锚点公式（`nextPan = anchor - (anchor - pan) * ratio`）在框选视图里**一字不改**也依然跟手。
- **进入框选视图就退出取字**：两套热区（OCR 词块百分比坐标 vs 框内裁剪）叠在一起只会互相挡；框太小的误点（< 10px）不算数，留在框选模式里提示重拖一次，不会把画面切成一条缝。
- `src/lib/imageViewerGesture.ts` 新增 `focusGeometry` / `focusPanLimits` / `frameRectIsUseful` / `Size` / `FocusGeometry`，`stageCursor` 增加 `framing` 通道；单测从 18 条补到 28 条（等比铺满、框心居中、裁剪切边、越界收口、放大后的平移极限、误点门槛），全量 58 个测试文件 / 374 条用例全绿。

---

## V203 — 图片预览不再「永远是抓手」：双击选词、滚轮连续缩放

- **光标跟着「现在按下拖动会发生什么」走**：1× 适屏时是普通箭头（上一版无条件 `cursor: grab`，看着像图被锁在拖拽模式里），放大后才是抓手，拖动过程中是 `grabbing`；取字模式下文字热区上是 I 形光标、其余位置是十字。
- **1× 时不再能拖动**：原来 `clampPan` 在适屏状态也留了 72px 余量，图明明整张在视野里却能被拖走一截 —— 这既是「只能拖动图片」的来源，也让光标不得不常驻抓手。现在 `isPannable(zoom)` 为假时平移直接钉死在原点。
- **双击选词**：取字模式下双击某个词 = 只选中该词（落在行内空白则退化成整行），不再兼做缩放 —— 选字时画面不会跟着跳、选好的词也不会飘走；非取字模式双击仍是 1× ↔ 2.4× 放大还原。
- **滚轮真正跟手**：`zoom` / `pan` 的真值改存 ref，滚轮从 ref 读当前倍率。上一版滚轮回调闭包里拿的是 state，同一帧内几格滚轮都基于同一个旧值计算，滚半天只放大一档，看着像「滚轮没反应」。同时把「一格 ×1.2」换成指数映射（一格约 1.16×），触控板的小幅滑动也能连续缩放，`deltaMode` 的行/页模式一并换算。
- 滚轮监听从舞台挪到整个预览层：图、文字热区、四周空白处滚哪儿都缩放，也不会顺带滚页面。
- 底栏提示改成随状态变化：未取字是「滚轮缩放 · 双击放大 · 点「取字」后可双击选词」，取字后是「双击选词 · 单击选整行 · 拖动框选」。
- 新增 `src/lib/imageViewerGesture.ts`（倍率钳制、滚轮换算、光标判定、点选命中的纯函数）与 16 条单测 `src/lib/__tests__/imageViewerGesture.test.ts`；全量 58 个测试文件 / 362 条用例全绿。

---

## V202 — 复制下来的项目能跨配置粘贴

- 以前「右键 → 复制项目」只在当前配置里有效：切到另一个配置（`importConfig`）时 `itemClipboard` 被一并清空，复制好的几个项目等于白复制。现在**切换配置（以及新建配置）会把项目剪贴板带过去**，在新配置的任意普通子目录右键 → 粘贴项目即可，粘出来的是带新 id 的副本。
- 走的是内部开关：`importConfig(config, { keepItemClipboard: true })`，只有配置切换 / 新建配置会传。**导入外部 JSON 配置、从 GitHub 备份恢复、数据恢复仍然清空剪贴板** —— 那些场景下拉着一份来路不明的剪贴板只会添乱。`resetAll` 也照旧清空。
- 剪切（Ctrl+X）跨配置**降级成复制**：源项目留在原配置里，跨配置没有「搬」的语义，硬搬就得同时改两份配置。所以切过去粘到的是副本、原配置原封不动；剪贴板模式也会在切换时立刻回落成 `copy`，不会让你在目标配置里看到「没有可移动的项目了」。
- 配置菜单底部那条剪贴板提示现在也认项目：有复制内容时显示「剪贴板：父目录「X」 · N 个项目」/「剪贴板：N 个项目」，并说明跨配置粘贴的入口（剪切时另有一句提示会按复制处理）。
- 新增 `v202CrossProfileClipboard.test.ts` 四条用例：复制跨配置粘贴得到新 id 副本、剪切跨配置降级为复制、导入外部配置仍清空、空剪贴板切换无副作用。`v167` 的剪切/复制用例一并回归，17 条全绿。

---

## V201 — 取字多了一条内置 PP-OCR 引擎，设置里能切

- 图片预览里的「取字」原来只能走 Windows 自带 OCR（`Windows.Media.Ocr`）。现在 `图片预览 → 取字引擎` 多了一个选项：切到**内置 PP-OCRv3**（RapidOCR 用的就是这套 `ch_PP-OCRv3_det` + `ch_PP-OCRv3_rec`），默认仍是系统引擎，不切就完全不受影响。
- 模型是**内嵌进 exe** 的（`include_bytes!`）：不联网、不装运行时、不额外带 dll，便捷版还是单文件。代价是体积：裸 exe 从 17.3MB 涨到 46.8MB（两个 ONNX 13MB + `tract` 的推理运行时）。
- 推理用 `tract-onnx`（纯 Rust 实现），没有引 onnxruntime 的 C++ 依赖 —— 换来的是构建干净、体积可控，代价是首次识别多花一秒左右建图。
- 识别链路：det 出文本框 → 二值化 + 连通域 → 按竖直重叠聚成行 → 行内按垂直投影切段 → rec 逐段识别 → CTC 解码 → 按段宽把整行文字分配回各段。所以框选能和系统引擎一样细到半句，不是只能整行复制。
- 两处手感修正：**行内水平间隙容忍度提到 2.2 倍行高**（英文单词间距原来会把 `Yue Launcher` 拆成两行、行序还错位）；**去掉按「center_y ÷ 行高」的二次排序**（中英文大小字混排时会跨行串位），改成直接用「自顶向下分行、行内自左向右」的顺序。
- 试过把超长行切块分别识别再拼接，中文字反而更糊（切块切断字、丢上下文），所以仍然整行等比压进 320 宽 —— 这是 PP-OCRv3 训练时的输入尺寸，压扁不算失真。
- 字符表不在模型文件里，而是存在 ONNX 的 metadata（key = `character`）里。写了个小解析器抠出来落成 `src-tauri/models/ppocr_keys.txt`：6623 行 + blank + 空格 = 6625 类，和 PaddleOCR 的 `CTCLabelDecode` 索引完全对齐。
- 新增 21 条 Rust 单测（`ppocr::postprocess` 的行聚类 / 切段 / 连通域、`ppocr::decode` 的 CTC 解码与按宽分配文字），`cargo test ppocr` 全绿。
- 设置项叫 `imageOcrEngine`（`builtin` / `system`），脏值一律归到 `system`，旧配置读进来就是默认行为。切换后下次点「取字」即生效，不用重启。

---

## V200 — 多账号批量生成可以给项目上色，也能按网址自动分色

- 「多账号中心 → 批量生成 → 生成位置与行为」新增**项目颜色**：一排色块（琥珀 / 青绿 / 天蓝 / 紫色 / 玫红 / 珊瑚 / 石墨，与右键菜单「颜色」同一套色值），点一下这一批生成出来的项目就统一染成该色；最左边虚线块是「跟随主题」，点它清掉颜色回到默认。
- 色块右边跟一个 hex 输入框：可以不写 `#`，`8b5cf6` / `#8B5CF6` / 三位简写 / 八位带透明度都认；只有认得出的写法才落盘，输到一半（比如 `#8b`）失焦不会把已有颜色清掉。
- 勾上**按网址自动换色**：一个站点一种颜色（按色板顺序轮换，超出长度循环），同一站点的全部账号共用这个颜色 —— 多个网址一起批量生成时，一眼就能看出哪几个账号属于同一个站点，相邻同色还会自动并成一组颜色框。勾上后上面选的单色不参与。
- 颜色跟着模板走：`把当前设置保存为模板` / `覆盖` 会一并存下 `itemColor` 与 `colorPerUrl`，应用模板时连颜色一起恢复。
- 落盘用的是项目原有的 `color` 字段（v147 那套），所以生成后照样能用右键「颜色」单独改、能按颜色成组，不是另开一套上色体系。没选颜色就不写这个字段，旧配置与旧模板读进来仍是「跟随主题」。
- 配置读取侧补了颜色校验（`normalizeMultiAccountSettings`）：脏值（`javascript:`、`red`、`#12`）清成空串，八位色保留，`colorPerUrl` 非布尔值一律当 false；新增 8 条单测（`src/lib/__tests__/multiAccountColor.test.ts`），全量 56 个测试文件 / 342 条用例全绿。

---

## V199 — 双击图片卡片在启动器里放大看图，还能框选复制图里的文字

- **双击图片项目 = 就地放大预览**：以前双击走系统看图程序，窗口一切走就找不到了；现在在启动器内开一层全屏预览（`z-index: 9500`），图片 `object-fit: contain` 铺满可用空间，背景是深色模糊层。想用系统程序看，从右键菜单「打开」走。
- 预览里的操作：**滚轮以鼠标位置为锚点缩放**（1×–8×，步进 1.2，1× 状态下不拦截滚轮，滚到哪放大到哪）；**拖动平移**（放大后才有意义，边界留 72px 余量，不会把图拖出屏幕）；**双击**在 1× 与 2.4× 之间切换；多张图片可按 **← / →** 翻页；**Esc** 关闭、**0** 复位、**+ / -** 缩放、**Ctrl+C** 复制。
- **取字（像微信那样框选）**：预览工具栏点「提取文字」→ 调系统自带 OCR（`Windows.Media.Ocr`，不打包任何模型，产物体积不变）→ 每个词都要回它的包围盒，叠成一层透明热区。
  - 拖一个框，**和框相交的词全部选中**（擦到边缘也算），和微信截图里「扫过一行」的手感一致；只点一下某个字则整行选中。
  - 选区高亮用的是主题强调色，`color-mix` 调的半透明底。
  - **Ctrl+C 或点「复制」**：有框选就复制框内的，没框选就复制全文；复制后提示「已复制 N 个字符」。
  - 中文边界直接拼接、英文单词之间补空格 —— 不会复制出「你 好 世 界」那种碎字。
- 大图先等比缩到长边 2600px 再送进 OCR（识别快得多），回给前端的词坐标是**缩过那张图**的像素，前端用返回的宽高归一化成百分比，所以框选位置在任意缩放下都对得上。
- Rust 侧新增 `ocr_image` 命令（`src-tauri/src/image_ocr.rs`）：本地路径 / `http(s)` / `data:` 三种来源都能读；`image` crate 解码成 BGRA 交给 WinRT，**alpha 恒写 255**，避免 OCR 把半透明像素算成灰色导致识别率下降；COM 用多线程套间（识别是同步等待异步结果，STA 下容易死锁）。整段跑在 `spawn_blocking` 里，不挡 UI。
- 图片卡片的右键菜单新增「放大预览 / 提取文字」；卡片提示文字改成「双击放大预览，可在预览里框选复制图中的文字；右键管理」。
- 预览打开时暂停贴边隐藏与网页拖入处理，全屏看图不会顺手把主窗口收起来。
- 新增 19 条选区几何单测（`src/lib/__tests__/ocrSelection.test.ts`：相交判定、行内排序、中英文拼接、坐标归一化）与 3 条 Rust 侧单测；全量 55 个测试文件 / 334 条用例全绿。

---

## V198（最新）— 图片卡片支持缩放手势，框不动只缩放里面的图片

- 鼠标悬停在图片卡片上，**Ctrl + 滚轮**（触控板双指捏合在 Chromium 里也就是带 `ctrlKey` 的 wheel）缩放框里的图片：往上滚放大、往下滚缩小，1.0× 到 6.0×，乘性步进 1.12，越放大步长手感越一致。
- 卡片的宽高（`imageSize`）完全不动 —— 框、排序位、邻居布局一个像素都不变，只有 `<img>` 自己 `transform: scale()`，超出部分仍被卡片原有的 `overflow: hidden` 裁掉。
- 缩放过程中卡片左上角浮出一个百分比小标签（1.1 秒后自动消失）；停手 220ms 才把倍数写进配置，连续滚不会每一下都写盘。
- 缩放值存进项目的新字段 `imageZoom`（只在图片卡片、且确实放大过时落盘；1 不写，旧配置不受影响）。读取时统一过 `clampImageCardZoom`，脏值回到 1，不会把卡片撑坏。
- 右键菜单新增「还原图片缩放（当前 xxx%）」：只在真的放大过时可点，一键回到 100%；卡片尺寸依旧不动。
- 全局「Ctrl + 滚轮缩放界面」给图片卡片让道：指针在图片卡片上时这次手势归卡片，界面 UI 比例不会被顺手改掉（`useCtrlWheelZoom` 里按 `.item-card.image-card` 判断）。
- 卡片提示文字同步改写，区分清楚「拖边框改卡片大小」和「Ctrl + 滚轮只缩图」两件事。
- 新增 5 条单元测试钉住倍数的夹取、边界（1× / 6× 封顶）、脏值兜底和乘性步进；全量 54 个测试文件 / 315 条用例全绿。

---

## V197 — 拖入网址时的中文标题几乎是立刻出现

- 翻译改成「两个服务赛跑」：Google 一发就跑，MyMemory 只等 700ms 补位；谁先给出结果就用谁，另一边立刻放弃、不再白等。以前是 Google 串行等满 3 秒、失败了才轮到 MyMemory，一条冷标题要 4 秒左右才出中文。
- 单次翻译的总等待从 3 秒压到 2 秒（`TRANSLATION_TOTAL`），单请求超时 1.5 秒。实测本机 Google 侧经常连不上（每次都在 1.5 秒被判超时），现在这条路最多只拖 700ms；连续两次不可达就把该服务暂时摘掉，MyMemory 直接起跑，实测 470–950ms 出结果。
- 拖动悬停阶段就预热标题：以前只有「拖的是纯网址、没有链接文字」才预取，拖带文字的链接反而不预热；现在两种都预热，松手时多半已经命中缓存。
- 翻译结果落盘到 `favicons\website_titles_translations.json`（只存成功的、按时间保留最新的），重启后热门站点标题不用再联网——以前只有内存缓存，关掉应用就清零。
- 标题缓存落盘改成后台线程写（临时文件 + rename），不再压在一次拖入的返回路径上。
- 新增两个单元测试钉住「翻译快照能跨重启读回」「超出上限时保留最新条目」；`--lib` 全量测试 39 passed / 1 failed，失败的是 `image_card::tests::trims_quotes_and_spaces`（往系统临时目录写测试文件被拒，与本次改动无关，改动前就是这样）。

---

## V196 — HTML 卡片可以隐藏，工具栏有「显示隐藏项目」开关

- HTML 子目录里右键任意卡片新增「隐藏这张卡片」：只把这张卡从卡片墙收起来，磁盘上的页面不动，扫描结果、卡片尺寸、改名、颜色全部原样保留；已隐藏的卡片在右键菜单里变成「取消隐藏」。
- 卡片墙工具栏新增「显示隐藏项目」开关（右侧带隐藏张数）：打开后被隐藏的卡片以虚线框 + 褪色 + 「已隐藏」徽标回到墙上，可以正常打开、右键取消隐藏；开关状态写在目录的 `htmlView.showHidden` 里，重启后延续上次的选择。
- 隐藏状态按页面绝对路径存在 `Directory.htmlHidden`，读取配置时做规范化（只认 `true`，脏值直接丢掉），旧配置不用迁移。
- 搜索、计数、相邻颜色组合与同色成组框都只按当前可见的卡片计算 —— 被隐藏的卡片不会把自己的颜色带给邻居。
- 卡片全被隐藏起来时，空状态会说明还有几张卡片收着，并直接给一个「显示隐藏项目」按钮，不用回头找工具栏。

---

## V195 — 修「在文件管理器中显示」定位不到文件

- 修了 HTML 目录里卡片右上角「在资源管理器里显示」点了以后落到「文档」文件夹、定位不到文件所在目录的问题（普通项目卡片的右键「打开所在文件夹」也是同一个毛病，一并修好）。
- 根因在 Rust 侧拼 explorer 参数：`/select,"C:\x y\index.html"` 交给 `Command::arg()` 后，标准库会再套一层引号并把内部引号转义成 `\"`，explorer 认不出 `/select` 前缀，就按「没有参数」处理、打开默认文件夹。改成 `raw_arg` 原样送进命令行，并去掉目录路径尾部的反斜杠（`"C:\dir\"` 的 `\"` 会被当成转义引号）。
- 「打开 HTML 文件夹」按钮走 `explorer_argument` 同一套拼法，两条路径不会再各修各的。
- 新增单元测试钉住「命令行只允许一层引号」，防止以后被改回 `arg()`。

---

## V194 — 单击启动模式下项目拖不动

- 修了「单击启动」模式下项目之间拖不动的问题：以前必须先按住不动等满长按时间（默认 220ms）才允许排序，直接按下就拖完全没有反应；现在只要指针拖出点击容差就立刻进入排序，和双击启动模式手感一致。
- 长按拖动仍然保留，按住再拖一样能用；只按不动松手依旧是单击启动/单击动作，不会被误判成拖拽。
- prebuild 守卫里补了两条断言，防止「拖出容差就接管排序」这层逻辑被后续改动悄悄改回去。

---

## V193 — 文本框卡片

- 空白处右键新增「添加文本框」：在当前子目录放一块文本卡片，双击卡片直接改字，Esc 放弃、Ctrl+Enter 或点开别处保存。
- 文本框和图片卡片一样带八向缩放手柄：拖边或四角改宽高，左侧/上侧拖动时被拖的那条边始终跟着光标，松手才落盘。
- 右键「编辑文本」可改内容、字号（12–48）和对齐方式；名称留空时自动取第一行文字，复制时按「复制文本内容」处理。
- 文本框参与排序、复制、剪切、副本、移动到目录这些原有项目操作；开始菜单/映射文件夹/HTML 目录里不提供添加（内容来自真实文件，配置里没有地方存）。

---

## V192 — 配置文件列表的多行显示

- 「配置文件」面板右上角新增「多行」开关（刷新按钮右边，开启时带强调色）：切到多行后名称不再截断、完整换行显示，来源、更新时间与创建时间各占一行，粘贴/使用按钮挪到单独一行，长配置名和导入来源都能看全。
- 单行紧凑布局保持原样；开关状态记在 localStorage，重启后延续上次的选择，切换布局时会自动收掉已展开的行菜单和色板，避免弹出层按旧行高错位。
- 多行模式下同色成组框、拖动排序、右键菜单和色板位置都跟随新的行高重新测量，原有交互不受影响。

---

## V191 — GitHub 配置备份

- 设置 → 数据新增 GitHub 备份配置：可连接私有仓库、保存加密令牌、手动备份、恢复历史版本并断开连接。
- 首次连接可按 `Backup-YueLauncher` 规则自动创建私有仓库；令牌仅以 Windows DPAPI 加密文件保存，不写入配置 JSON、日志或仓库地址。
- 备份内容使用版本化 `.yuebackup` 压缩包上传到 `.yue-launcher/backups/<device>/`，不覆盖本地自动保存和导入导出功能。

---

## V190 — 关机与退出时自动保存配置

- 自动保存支持在应用退出前再写入一次配置；开启后会在每次配置变更后及时更新文件，Windows 关机/注销时也能保留最近一次副本，减少关机前的配置丢失。
- 数据设置继续支持导入、导出、指定保存目录、保存文件名和定时保存。

---


## V189 — 配置行可以上色了，相邻同色自动圈成一组

- 「配置文件」面板每行左侧多了一个颜色圆点：点开就是 8 个预设色 + 「跟随主题」+「自定义…」。自定义支持 `#RGB` / `#RRGGBB` / `#RRGGBBAA`，格式不对会提示；留空等于跟随主题。色板在面板底部会自动朝上弹，不会被列表裁掉。
- 上色只改外观：行左边浮出一条色条，边框和底色朝这个色偏移；当前正在使用的那行也照样显示自己的颜色（不再一律用主题强调色）。
- 相邻同色的配置行自动圈成一个组框 —— 用跟父目录 / 子目录同一套规则（V138 / V156），但竖排列表**一组只画一个矩形**，不会在每行之间显出接缝。拖动排序时框先撤掉，松手再画。
- `⋯` 菜单里多了「给这个配置上色 / 更换颜色」，跟点圆点打开的是同一个色板。
- 颜色按 `color` 字段存进 IndexedDB，**不碰 `updatedAt`** —— 光改颜色不会被当成「这个配置刚编辑过」。挑色是乐观更新，写库失败会把界面回滚成库里的真实状态并提示。

---

## V188 — 右键菜单能「添加图片」了

- 空白处右键 → 「添加图片」，可以一次选好几张。这类项目不再画系统图标 + 名字，而是**直接把图片本身铺满卡片**，名字压在底部一层渐变上，一眼就知道是哪张图。
- 卡片能拖大小：鼠标移到卡片上，边框和四个角会浮出淡淡的手柄，拖边只改一个方向、拖角两个方向一起改，松手才落盘（拖的过程中不发 IPC，不卡）。
- 尺寸按项目存（`imageSize`），跟着项目跑：排序、拖到别的子目录、换配置都还在；范围 96×96 ~ 960×960，默认 240×180，越界自动夹回来。
- 图片预览走 asset 协议（新增 Rust 命令 `allow_image_preview`，只授权这一张图），不像图标那样把整张原图 base64 进内存 —— 放几 MB 的大图也不吃内存。
- 顺手把项目网格从 CSS Grid 换成 flex 换行：不然固定列宽下大卡片只会溢出来压住邻居。普通卡片宽度本来就是固定值，行内观感不变。
- 设置 → 右键菜单 → 空白处，多了「添加图片」这一项开关；开始菜单 / 映射文件夹这类镜像目录里仍然按普通文件添加（那里没有项目可存尺寸）。

---
## V187 — 配置文件能拖动排序了

- 「多配置」面板的每一行左侧多了一根拖动手柄：按住上下拖，配置就能自由换位置，拖到列表边缘还会自动滚动到看不见的行。
- 顺序会记进 IndexedDB（新增 `order` 字段），关掉面板、重启程序都保持你排的次序；以前没排过序的老记录照旧按创建时间排，升级第一眼看到的列表和原来一样，不会突然乱掉。
- 手柄独占一行最左边那一条，行内的「使用 / 粘贴 / ···」照旧点得动 —— 跟 Sidebar 子目录拖动是同一套 dnd-kit（`PointerSensor` 5px 阈值 + 键盘排序），点一下不会误判成拖动。
- 新建或导入的配置仍然落在列表最后一行；写库失败会弹提示并把顺序回滚成数据库里的真实顺序。

---

## V186 — 权限可以自己切：标准 ↔ 高权限

- 「自检 → Windows 权限 / 拖放兼容」现在能双向切换：标准权限下多一个「切换到高权限模式」按钮（弹 UAC 以管理员身份重启），高于 Medium 时变成「切回标准权限」（用桌面 Shell 的普通令牌重启，不弹 UAC）。
- 手动切到高权限后，启动保护不再把你自动降回 Medium —— 之前那套「高权就自动重启成普通权限」的逻辑会尊重这次选择，只在你没有主动要求提权时才生效。
- 已经是标准 Medium 时显示绿色卡片，不会多一个没用的入口；重启失败（UAC 被取消等）会当场把原因写在卡片下方并弹提示。
- 单个快捷项目右键「以管理员身份运行」照旧单独提权，不必为了个别项目让整个 Launcher 长期处在 High。

---

## V185 — 设置搜索框回到侧边栏里，跟着分类一起滚

- 分类侧边栏改成整体滚动：搜索框不再单独钉在顶部，往下滚分类时它跟着一起滚走，不会再一直占着最上面那一块。
- 分类列表自己不再开滚动条，滚动条只出现在侧边栏右缘；窄屏（分类横排）仍保留横向滚动的列表，搜索框照常在上面。
- 搜索、清空、筛选联动、选中光标动画、宽度拖拽都没有动。

---

## V184 — 「定位到源子目录」跨配置也能一步跳过去

- 链接子目录右键的「定位到源子目录」不再只在同配置里生效：源子目录在别的配置档案里时，确认后自动把那个配置载入工作区并直接定位过去，切走前会先把当前配置存盘，不会丢改动。
- 源子目录已经被删掉时不再只弹一句提示，而是落到它原来所在的父目录并说明情况；只有当源配置整个不存在（或源父目录没了）时才提示去换源 / 解除链接。
- 切换配置失败（比如读不到那个配置的数据）会给出具体原因，不再静默什么都不做。
- 右键菜单设置里这一项的说明同步更新，不再写「同配置时」。

---

## V183 — 链接子目录/父目录可以随便改名，源目录保持原名

- 链接子目录、链接父目录（以及链接父目录里镜像出来的子目录）现在都能重命名：改的只是启动器里显示的名字，源配置那边一个字都不动。
- 以前每次链路同步都按源目录把名字重写一遍，刚改完的名字下一轮同步就被顶回去；现在显示名单独记一份（`linkNameOverride` / `linkDirectoryNames`），同步只搬内容，不再覆盖名字。
- 链接实体右键新增「跟随源名称」：只在你改过名之后出现，点一下丢掉显示名，名字重新跟着源目录走；右键菜单设置里可单独关掉这一项。
- 源目录之后再改名也不影响已经起好名字的链接；没改过名的链接照旧跟随源名字。

---

## V181 — 修复设置搜索框悬浮遮挡侧边栏

- 设置侧边栏拆分为顶部搜索区和独立滚动的分类列表，搜索框正常占位，滚动分类时不再覆盖按钮。
- 移除搜索区的吸顶定位和独立背景、毛玻璃效果，统一沿用侧边栏背景；保留搜索、清空、选中动画和宽度拖拽。
- 窄屏下搜索区仍独立占位，下方分类横向滚动；分类筛选后同步校正选中高亮位置。

---

## V180 — 设置页左上角替换为赛丽月光启动器 Logo

- 移除设置页左上角的标题、布局状态、简洁模式、滚动保护标签及说明文字，替换为用户提供的赛丽月光启动器 Logo。
- Logo 去除外围黑色留白并使用透明背景，保持图案比例，适配设置主题与背景；保留标题栏拖动和关闭按钮。

---

## V179 — 字体大小可调 + 设置分类光标动画 + 分类宽度可拖拽

> 想法：以前的字号是一个个数字散在各处，想整体调大只能挨个改；设置分类的选中态是一块死板色块，切换时没有方向感；分类栏宽度写死 150px，遇到「窗口行为」「右键菜单」这种长名字只能靠省略号。这一版把这三件事一起解决。

### 字体大小（设置 → 字体 → 字体大小）

- 新增「整体字号」滑杆（80%–150%，步进 5%）：等比缩放父目录、子目录、项目名称、右键菜单、便签正文与设置界面文字；只乘字号，不动卡片、侧栏与面板尺寸，拉到最大也不会把布局撑变形。
- 分项滑杆可单独微调：项目名称、左侧子目录、顶部父目录、右键菜单、设置界面、便签正文，互不覆盖。
- 「恢复默认」一键还原全部字号，不改字体名称与生效区域。
- 设置搜索支持「字号 / 字体大小 / 字太小」；整体字号与设置界面字号可直接在搜索结果里拖滑杆。

### 设置分类光标

- 选中态改由一块滑动高亮（光标）表现：位移走轻微回弹曲线、尺寸走平滑曲线，参考时间管理器的 `selectionGlow`，切换分类能看出方向。
- 收起再打开设置时，光标从上次停留的那一格滑回当前分类（3 秒内记忆），不再直接闪现。
- 开启「减少动效」时直接落位，不做动画。

### 设置分类宽度

- 分类栏右缘新增拖拽手柄：左右自由调宽（110–360px，面板太窄时按可用宽度自动收上限），松手写入 localStorage，下次打开保持。
- 双击手柄恢复默认 150px；窄屏（≤760px，分类横排）时手柄自动隐藏。

### 其它

- 字号缩放统一走 `normalizers` 归一化（0.8–1.5、两位小数），旧配置缺字段时按默认值补齐，不需要迁移。

---

## V178 — 网址英文标题自动翻译为中文，完善标题提取与异步保护

- 浏览器拖入自带的英文标题和网络抓取的英文标题统一自动翻译为简体中文；已有中文标题保持原样，翻译失败保留原标题。
- 优先请求中文网页；空白或缺失的 title 标签使用 Open Graph / Twitter 标题兜底，兼容编码声明、分块读取并排除脚本、注释中的伪标题。
- 翻译增加超时、备用服务、成功缓存、失败短期缓存和并发去重；只向翻译服务发送标题文本，中文网络标题沿用本地持久化缓存。
- 命名弹窗、免弹窗添加及映射文件夹 / 开始菜单均接入；晚到的标题和图标不会覆盖用户手动修改的名称或图标。

---

## V177 — HTML 拖入落盘后直接显示卡片，特殊子目录改用名称上标

- 拖入 HTML 文件或页面文件夹后，先复制到目标 HTML 子目录绑定的磁盘文件夹，再刷新并自动进入该子目录展示新增卡片；原文件保留，重名自动编号。
- 修正高 DPI 下原生拖拽落点识别；HTML 子目录优先处理真实文件，避免被文件携带的网址误判成网站快捷方式。
- 拖入文件夹时自动启用子文件夹扫描；复制完成后的刷新会等待旧扫描并重扫，避免新增卡片漏显。
- 特殊子目录统一在名称右上角显示 HTML、链接、映射、开始菜单、便签或全部的小字，移除旧描边 / 强调条 / 标签形式，保留显示开关和自定义配色。
- 阻止文件夹复制到自身或其子目录，避免递归自复制。

---

## V175 — HTML 目录当成真项目用：单击能开、拖进来就复制、右键改名上色、加文件自动刷新

> 想法：v173 的卡片墙只能双击开、文件得自己去文件夹里放、每张卡片长得一模一样。这一版把它按「项目」来用：跟着全局的单击/双击设置走，文件拖到子目录上就落盘，右键能改名和上色（相邻组合同样生效），往文件夹里加页面也不用再点刷新。

### 用法

1. **单击 / 双击跟随设置**：卡片点击行为跟 设置 → 行为 → 左键启动方式 一致。选「单击」时点一下就打开（预览区也能点，事件不会被 iframe 吃掉）；选「双击」时保持双击打开。
2. **拖进来就复制**：把 `.html` / `.htm` 文件（或整个页面文件夹，连同它的 css/js/图片）拖到左侧的 HTML 子目录上，文件会被**复制**进那个目录，卡片立刻出现。原件留在原处；重名不覆盖，自动变成 `xxx (2).html`。
3. **右键菜单**：用默认浏览器打开、打开所在文件夹、重命名卡片、卡片颜色（默认 / 7 个预设 / 自定义）、恢复默认大小、复制名称、复制路径。
4. **相邻组合**：卡片颜色同样参与 设置 → 界面 → 彩色框 的「相邻颜色组合」与「同色相邻成组框」，规则与内容区项目卡片完全一致。
5. **自动刷新**：往文件夹里加 / 删 / 改页面后，卡片墙 2 秒内自己更新，不用再点右上角刷新；从资源管理器复制完切回窗口也会立刻比对一次。

### 实现要点

- **改名只改显示名**：存在 `Directory.htmlNames[绝对路径]`，**绝不重命名磁盘文件**；颜色存在 `Directory.htmlColors[绝对路径]`。两者都由 `normalizers.ts` 做白名单规范化（空名丢弃、非法色丢弃、上限 4000 条），坏配置不会写进 CSS。
- **点击判定**：`pointerdown` 记起点，`pointerup` 位移 ≤6px 才算点击；单击模式下用系统双击间隔挡掉「一次双击开两次」，卡片头部的小按钮与缩放手柄不参与判定。
- **自动刷新不用新依赖**：`html_folder_signature` 只 stat（页面清单 + mtime + 大小）算指纹，前端 2 秒轮询 + 窗口 focus / visibilitychange 时立即比对，指纹变了才 `refreshHtmlFolder`。没用文件系统 watcher，避免多线程生命周期和递归监听的坑。
- **拖入落点定位**：原生拖拽事件现在带上物理坐标（`useDragDrop` 透传 `position`），`resolvePointTarget` 只在真的压着某个子目录时才认目标，找不到就回落到当前子目录 —— 不会因为拖到空白处就顺手建目录。
- 新增 `copy_html_into_folder`：只复制不移动，同名自动加序号，文件夹整目录递归复制（深度上限 8，隐藏文件跳过）。

---

## V174 — 特殊子目录加区分边框，形式可切换、可关闭

> 想法：侧栏里「HTML 目录」「链接目录」和普通子目录长得一模一样，扫一眼分不出来。现在它们各有一套边框，形式能换（描边 / 角标 / 强调条），不想要就整个关掉。

### 用法

1. 设置 → 导航 → **子目录侧栏显示** 里新增两项：
   - **区分特殊子目录**：总开关，默认开。关掉后所有子目录回到统一样式；
   - **区分形式**：`描边`（HTML 实线、链接虚线）/ `角标`（右侧 `HTML` / `LINK` 小标签）/ `强调条`（左侧竖条，和开始菜单、映射文件夹同一套语言）。开关关着时这一项自动收起。
2. 只作用于 `html` 和 `link` 两种子目录；普通、全部、便签、开始菜单、映射文件夹的样式一律不变。

### 实现要点

- `ExperienceSettings` 新增 `showSpecialDirectoryMarkers: boolean`（默认 `true`）与 `specialDirectoryStyle: SpecialDirectoryStyle`（`'outline' | 'ribbon' | 'bar'`，默认 `'outline'`）；`normalizeExperience` 里做白名单回落，非法值回到 `outline`。
- 形式靠侧栏容器上的 `kind-style-<style>` 类切换（`Sidebar.tsx` 的 `.sidebar-tabs`），关掉时挂 `kind-style-off`；子目录本身沿用已有的 `side-tab-<kind>` 类，CSS 全部集中在 `Sidebar.css` 末尾。
- 颜色走 `--kind-accent: var(--directory-accent, var(--kind-color))` —— **用户给这个子目录上过色就用用户的色**，没上色才用类型色（HTML 橙 `#e0862c`、链接紫 `#8b5cf6`）。这样「形式」永远能区分，同时不盖掉自定义配色。
- 设置项复用抽到 `SettingsPrimitives.tsx` 的 `ChoiceCard`（原来在 `ExperienceSettingsSection.tsx` 里是局部组件，这次提出来两边共用）。
- 设置搜索新增「特殊子目录区分边框」条目（关键词：HTML 目录 / 链接目录 / 描边 / 角标 / 强调条）。

---
## V173 — 新增「HTML 目录」：文件夹里的网页变成可拖拽的预览卡片墙

> 想法：手头那一堆 `index.html` 每次都要翻资源管理器。新建一个 HTML 子目录、指一个文件夹，它就把里面所有网页铺成一墙卡片，每张卡片直接显示那个页面的**首页真实样子**，边框还能用鼠标拖着改大小。

### 用法

1. 父目录空白处右键 → 新建子目录 → **HTML 目录子目录**（已存在时用子目录右键「重新选择文件夹」换一个）；
2. 选一个文件夹，自动递归认出里面的 `.html` / `.htm`（跳过 `node_modules`、`dist`、`.git` 等目录，最多 4 层、800 个页面）；
3. 卡片里是**实时首页预览**（真 iframe，不是截图）；双击卡片在浏览器里打开；
4. 鼠标移到卡片边框会变成双向箭头，拖一下就能改这张卡片的大小 —— 尺寸按文件路径记住，下次进来还是你调好的样子；
5. 工具栏可切换「首页预览」开关（关掉只显示文件名，省性能）、一键把卡片恢复默认大小、打开文件夹、重新扫描、换文件夹。

### 前端

- 新子目录类型 `html`（`DirectoryKind`），目录配置新增 `htmlPath` / `htmlCards`（单卡尺寸）/ `htmlView`（目录级默认尺寸、预览开关、是否递归）；`normalizers.ts` 负责清洗（尺寸夹在 160×120 ~ 1600×1200，最多记 4000 张卡）。
- 新组件 `src/components/ContentArea/HtmlGallery/`：8 向缩放手柄 + `n/ew/ns/ne/nw/se/sw-resize` 光标，拖拽过程中只改本地 state（不每帧落盘），松手才写进配置。
- 预览用 **iframe + Tauri asset 协议**（`convertFileSrc` → `http://asset.localhost/...`），页面里的相对路径图片/CSS 天然能解析；iframe 用 `IntersectionObserver` 懒挂载（滚到眼前才挂），避免几十个页面同时开 WebView。
- 子目录右键新增：刷新 HTML 页面 / 打开 HTML 文件夹 / 重新选择文件夹 / 首页预览开关 / 卡片恢复默认大小（都能在设置-右键菜单里隐藏）。
- 侧栏计数、命令面板副标题、右键菜单注册表、设置项文案全部接上；HTML 子目录不参与粘贴/添加项目（内容来自文件夹）。

### 后端（`src-tauri/src/html_folder.rs`，新增）

- `validate_html_folder` / `list_html_folder` / `allow_html_preview` / `open_html_folder_location` 四条命令，全部 `async` + `blocking::offload`（扫盘不进主线程）。
- `allow_html_preview` 调 `app.asset_protocol_scope().allow_directory(root, true)` 递归放开作用域 —— 否则 iframe 里的 `asset.localhost` 请求会被协议层拒掉、卡片白屏。

---
## V172 — 新增「添加EXE」：光标指哪拾哪，直接把正在运行的程序加进来

> 想法：加个程序不该先翻三层文件夹。子目录右键 →「添加EXE」，把光标移到那个程序的窗口上点一下，它就进来了。

### 用法

1. 子目录空白处右键 → **添加EXE**；
2. 点「开始拾取」后主窗口收起，并有 3 秒倒计时给你把光标挪到目标程序上；
3. 在目标程序窗口上**点一下左键**（或按住从启动器拖过去再松开）= 确认；**Esc** 取消；
4. 主窗口自动回来，弹窗显示拾到的程序名 / exe 路径 / 窗口标题，确认后写入当前子目录。

### 后端（`src-tauri/src/exe_pick.rs`，新增）

- 新增 `start_exe_pick` / `stop_exe_pick` 两条命令，外加 `ExePickState`（当前代号 + 停止旗标）—— 被取消的旧探测线程即使晚到，结果也会因代号对不上而作废。
- 探测线程每 90ms 一轮：`GetCursorPos` → `WindowFromPoint` → `GetWindowThreadProcessId` → `OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION)` + `QueryFullProcessImageNameW` 取 exe 全路径，`GetWindowTextW` 顺带取窗口标题。
- 判定沿用 easy-espanso 的「先看到按下、再看到松开」口径，避免主窗口刚隐藏时残留的鼠标状态造成误判；Esc = 取消；120 秒无动作自动结束；启动后 700ms 内的探测不采信（窗口层级还在变）。
- 拾取期间只**读**窗口：不注入、不拦截，目标程序照常收到那一次点击；本进程自己的窗口被排除。
- 收放窗口用 `hide()` / `show()`，不走「隐藏到托盘」语义（不动 `MAIN_HIDDEN_TO_TRAY`，也不动窗口几何记忆），拾取结束后不会把窗口位置搅乱。
- 复用 `commands::process_executable_path`（可见性改为 `pub(crate)`）。

### 前端

- `src/lib/exePick.ts`（新增）：`startExePick()` 先挂 `exe-pick-end` 监听再 `invoke`，避免探测线程结束太快、事件比监听先到；150 秒兜底超时并顺手 `stop_exe_pick`。
- `AreaContextMenu.tsx`：新增菜单项「添加EXE」（`Crosshair` 图标，排在「添加文件夹」之后）+ 拾取窗口（操作说明 / 3 秒倒计时 / 结果确认 / 重新拾取）。原「添加文件」里的写入逻辑抽成 `addPaths(paths)` 复用，所以开始菜单子目录、映射文件夹子目录这两条特殊通道同样有效。
- `types.ts` / `experienceSettings.ts` / `ContextMenuSettingsSection.tsx`：`AreaContextMenuItemId` 增加 `addExe`，可在「设置 → 右键菜单」里隐藏或恢复（默认显示）。
- `ContextMenu.css`：新增 `.exe-pick-*` 样式（倒计时大字、拾取结果卡片、等宽路径）。
- 测试：`experienceSettings.test.ts` 的菜单 id 清单同步加入 `addExe`（全量 270 条通过）。

### 验证

- `node scripts/verify-source-fixes.mjs` 通过；`npx tsc --noEmit` 通过；`cargo check` 通过（19.59s，无 warning）；vitest 全量 270 条通过。

---

## V171 — 修复深色主题下下拉列表「白底浅字」：原生弹层改为跟随主题

> 反馈：「太白，修复」。截的是「新建链接父目录」的来源配置下拉——弹层是刺眼的纯白，文字却还是深色主题的浅灰，几乎读不出来。

### 原因

`<select>` 的展开列表由系统（WebView2）绘制，不吃组件的 CSS 背景。以前只在控件上写了文字色，弹层却还是系统的纯白底，于是深色主题里就成了「白底 + 浅色字」。全项目 39 处原生 `<select>` 都受这个问题影响，只是这次在弹窗里最扎眼。

### 修复

- `src/lib/themeColors.ts`：新增 `pickNativeColorScheme(background, fallback?)`，按主题底色的相对亮度（WCAG 公式）判定该用 `dark` 还是 `light`，无法解析时回落到 `light`。
- `src/stores/themeStore.ts`：切主题时把 `document.documentElement.style.colorScheme` 设成 `dark` / `light` —— 原生控件（下拉弹层、滚动条、日期选择器）从此跟随主题明暗。
- `src/themes/moreThemes.ts`：`installThemePreset()`（设置里点主题卡片）同样同步 `colorScheme`，点下去当场生效，不用等重渲染。
- `src/index.css`：兜底再给 `select option` / `select optgroup` 明确配色（`--panel-solid` 底 + `--text` 字），`option:checked` 用主题强调色混出高亮。即使某些 WebView2 版本忽略 `color-scheme`，弹层也不会再出现浅字压白底。
- 测试：`src/lib/__tests__/themeColors.test.ts` 新增两条，覆盖常见深色/浅色主题底色与无法解析时的回落（全量 270 条通过）。

---

## V170 — 开发规范新增「关闭进程 → 干净替换便捷版」流程

> 以前更新便捷版只做「改名换新」：旧进程继续活着，新版要等下次启动才生效。本人要的是「关掉再替换」，那就得先把在跑的实例全关干净，替换才是真覆盖，替换完立刻生效、不留 `.old-*` 残渣。这套流程现在写进 `AGENTS.md`，以后照做。

### 规范（`AGENTS.md`）

- 「构建后必须同步便捷版 → 注意点」新增一条：用户说「关闭，然后替换」「关掉再更新」时，走下面的干净替换流程，别只做「改名换新」。
- 新增小节 **干净替换流程（要求「关闭，然后替换」/ 想立刻生效时）**，五步全带可复制命令：
  1. `Get-CimInstance Win32_Process -Filter "Name='Yue Launcher.exe'"` 确认进程数与 `ExecutablePath`（必须是 DeskBox 那个文件，不是就先停下问本人）；
  2. 先 `CloseMainWindow()` 温和关闭，2 秒后对残留 `Stop-Process -Force`，最后断言进程数为 **0**；
  3. 进程清空后再跑 `sync-portable.py`——这次是真覆盖，不会产生 `.old-*`；
  4. 收尾两步检查：`VersionInfo.FileVersion` 是新版本 + DeskBox 下没有 `Yue Launcher.exe.old-*` 残留；
  5. 汇报口径：关了几个进程 → 替换前后版本 → 校验结果 → 有无残留 → 告诉本人「已经生效，重新双击就是新版」。
- 同时点明两种说法的区别：「改名换新」= **重启后生效**；「关闭后替换」= **当场生效**。

---

## V169 — 右键菜单新增「链接子目录 / 链接父目录」：跨配置镜像，源变内容就变

> 以前想让两个配置共享同一批快捷方式，只能复制一份，改了一边另一边不知道。现在右键就能建「链接」：链接指向另一个子目录（或整个父目录，哪怕它在**别的配置档案**里），源里增删改，链接里的内容自动跟过来。

### 1. 两种链接

- **链接子目录**（`kind: 'link'`）：把这个子目录的项目列表镜像过来。入口有两处 —— 空白处右键「新建子目录 → 链接子目录…」、父目录右键「链接子目录…」（建在当前父目录里）。
- **链接父目录**：把另一个父目录（含它下面所有普通 / 便签子目录）整个镜像过来，名称也跟随源。入口：父目录右键「链接父目录…」、空白处右键「链接父目录…」。
- 选择弹窗都是三层：**来源配置**（默认「当前配置」，可切到其它配置档案）→ **父目录** → **子目录**（仅链接子目录需要）。

### 2. 跨配置怎么做到的

- 链接不在渲染时去别的配置里现读，而是把源内容**物化（镜像）进当前配置的 `groups`**：切配置、重启、断网都看得见；侧边栏 / 标签页 / 内容区 / 启动项目沿用原有逻辑，渲染层没有任何特判。
- 镜像出的子目录和项目用派生 id（`linkdir:` / `linkitem:` 前缀），既不与源配置撞 id，也能判断「这条是镜像来的」—— 用户自己在链接里追加的项目不会被同步删掉，排在镜像项目后面。
- 来源解析：当前配置直接读内存（源一改链接立刻跟上）；其它配置读 IndexedDB 里已保存的副本（800ms TTL 缓存）。`syncDirectoryLinks()` 幂等 —— 源没变时返回 `changed: false`，不写 store，不会和自动保存形成回环。
- 触发时机：启动 / 切配置后同步一次、`groups` 变化后 60ms 去抖同步、窗口重新获得焦点、可见状态下每 2s 轮询（跨配置的弱实时）。

### 3. 菜单命令

- 父目录右键：`链接父目录…`、`链接子目录…`，链接生效期间另有 `立即同步链接`、`解除链接`。
- 子目录右键（链接子目录）：`立即同步链接`、`更换链接源…`、`定位到源子目录`、`解除链接`，并显示一行「链接自：{配置} › {父目录} › {子目录}（内容自动同步）」。
- 解除链接后，已镜像过来的子目录 / 项目**保留**为普通内容，只是不再跟随源。
- 以上命令都可在「设置 → 右键菜单」里逐项隐藏 / 恢复。

### 4. 兼容与校验

- `Directory` / `Group` 新增可选 `link` 字段，链接来源随配置一起保存（`exportConfig` / `importConfig` / 切配置都不丢）；残缺记录在 `normalizeDirectory` / `normalizeGroups` 里降级成普通子目录，不会留下坏链接。
- 新增 17 条测试：镜像 id 派生、便签正文镜像、系统目录跳过、不重复镜像、幂等、源增删改名、本地追加项保留、跨配置创建与更新、父目录整组镜像、解除后脱离、`normalizeGroups` 往返保真、残缺记录降级。
- 测试与新源码门禁一起进 `npm run verify`。

## V168 — 把 Ctrl+X 的边界情况补严：不留重复 id、不复活、不假成功

> V167 把剪切粘贴做出来了，这一版专门对付它的边角：剪切之后东西又被删了/又被挪了怎么办、父目录合并到底成没成、合并后选中指针会不会悬空。全部配了测试和源码门禁。

### 1. 剪切后删掉的项目，粘贴不再“复活”

- `pasteItemsToDirectory()` 的剪切分支原先只排除「已经在目标子目录里」的项，其余一律按快照搬过去 —— 于是「剪切 → 删掉 → 粘贴」会把删掉的项目从快照里重新写回磁盘配置。
- 现在只搬**此刻还真实存在**的项目（先收集全库现有 id 再过滤）。已经删掉的直接丢弃，返回 0，提示改成「没有可移动的项目了（可能已经都在「X」里，或在粘贴前被删掉了）」。

### 2. 父目录合并必须确认真的合并了

- `pasteGroupIntoGroupFromClipboard()` 之前只要调完 `mergeGroup()` 就返回目标 id，而 `mergeGroup()` 在「只剩一个父目录」「源/目标不存在」时会原样返回 —— 结果是弹了「已合并」但其实什么都没发生，剪贴板还被清掉。
- 现在比对合并前后的父目录数量，没少就返回 `null`、**不清剪贴板**，用户可以换个父目录再粘。

### 3. 合并后选中指针归位

- `mergeGroup()` 会把源父目录删掉、把它的子目录换成新 id。原先 `selectedNavTarget` 不做处理，可能停在一个已经不存在的 id 上，之后 Ctrl+X / Ctrl+V 就对着空 id 空转。
- 选中项指向被合并掉的父目录（或它里面的子目录）时，合并后指针落到目标父目录上。

### 4. 菜单与校验

- `GroupContextMenu` 的「父目录已经在这里」拦截只在**剪切**模式下生效 —— 复制一个父目录后在自己的菜单里粘贴，仍然能克隆出一份（这是原有能力，V167 误伤了）。
- 补 5 条边界测试（合计 13 条）：删除后不复活、剪完又手动挪走不会产生重复 id、合并后选中归位、粘到不存在的父目录被拒且剪贴板保留、「全部」子目录搬不进已有「全部」的父目录。
- `scripts/verify-source-fixes.mjs` 增加 11 条 v167/v168 断言（快捷键三段顺序、剪切动作齐全、菜单项齐全、不复活守卫、合并校验、选中归位），`src-tauri/build.rs` 同步加两条断言并把 `clipboardMode.ts` 纳入重编触发。

## V167 — 项目、子目录、父目录都支持 Ctrl+X 剪切粘贴（移动）

> 之前只有「复制 → 粘贴」：Ctrl+C 一份、Ctrl+V 再多一份副本，想把东西挪个位置只能靠右键菜单里的「移动到父目录」，父目录本身根本没有移动的办法。这次把 Ctrl+X 补齐，三种对象一条规则：**Ctrl+X 之后 Ctrl+V 是移动，Ctrl+C 之后 Ctrl+V 还是复制。**

### 1. 一套模式标记，三种对象共用

- 新增 `src/lib/clipboardMode.ts`：`ClipboardMode = 'copy' | 'cut'`。剪贴板里存的内容结构一点没变，只多带一个「这次是剪切还是复制」的标记。
- 项目走 `itemClipboardMode`（新状态，`src/stores/appStore/types.ts` 的 `ItemSlice`），子目录 / 父目录走 `navigationClipboard.mode`（`src/lib/navigationClipboard.ts`）。老剪贴板没有 `mode` 字段，一律按 `copy` 处理，所以升级不会改变已有行为。

### 2. 项目：剪切粘贴 = 移动

- `itemSlice` 新增 `cutItemsToClipboard(itemIds)`：和复制一样取快照，但标记 `itemClipboardMode: 'cut'`。
- `pasteItemsToDirectory()` 按模式分流：`cut` 时把项目**保留原 id** 搬到目标子目录（与既有的 `moveItemToDirectory` 一致，不会重置图标缓存/启动统计），并从原位置删掉；已经就在目标子目录里的那部分跳过。粘贴完剪贴板清空、模式回落 `copy`，不会一粘再粘。

### 3. 子目录：剪切粘贴 = 换父目录

- `navigationSlice` 新增 `cutDirectoryToClipboard(directoryId)`。剪贴板里的 `directory` 仍是快照，但**快照保留了原 id**，所以 `pasteDirectoryToGroup()` 在 `cut` 模式下直接按 id 找回真实子目录、交给既有的 `moveDirectoryToGroup()` 完成移动（空父目录自动补一个「常用」的逻辑一并复用），然后清掉剪贴板。粘回原来那个父目录时不动数据。

### 4. 父目录：剪切粘贴 = 合并到目标父目录

- 新增 `cutGroupToClipboard(groupId)` 与 `pasteGroupIntoGroupFromClipboard(targetGroupId)`：父目录没有「上级」可言，移动的唯一含义就是并进另一个父目录 —— 走既有的 `mergeGroup()`（子目录换新 id 搬过去、源父目录删除）。粘到自己身上、或只剩一个父目录时什么都不做。

### 5. 快捷键路由

- `src/hooks/useGlobalShortcutRouter.ts`：新增 Ctrl+X 分支，优先级与 Ctrl+C 完全一致 —— 先看选中的项目，再看侧栏选中的子目录，最后看父目录；每种都给出「已剪切…，切到目标后 Ctrl+V」的提示。
- Ctrl+V 在 `cut` 模式下把提示语从「已粘贴」改成**「已移动」**；父目录合并会先弹一次确认（会删掉原来的父目录，不能无声执行）。

### 6. 右键菜单

- `ItemContextMenu` 加「剪切项目」、`DirectoryContextMenu` 加「剪切子目录」、`GroupContextMenu` 加「剪切父目录」（父目录 / 子目录的剪切项跟随「复制」的显示开关，隐藏了复制就等于隐藏了剪切）。
- 粘贴项在剪切模式下说明自己会移动/合并：「粘贴父目录…（合并到此）」，粘贴完成后的通知也说「已把子目录移动到…」。

### 7. 测试

- 新增 `src/stores/appStore/__tests__/v167ClipboardCut.test.ts`（8 条）：项目剪切的移动语义与 id 保留、粘回原位不产生副本、复制的克隆语义未被破坏、子目录剪切换父目录 / 粘同组不动、父目录剪切合并 / 粘自己不动、复制子目录仍是新 id。

## V166 — 左侧子目录也用「同色相邻成组框」圈起来

> V156 只在内容区项目卡片上把同色相邻的几项圈成一组，左侧子目录虽然能各自上色，却没有这层「这是一组」的框。

### 1. 抽成通用组件，两处共用一套画法

- 新增 `src/components/ColorClusterFrames.tsx`：量与画的做法照搬 `ItemColorClusterFrames`，但去掉了对项目卡片的写死 —— 选择器（`itemSelector`）、读 id 的 data 属性（`dataKey`）、根/段 class、外扩像素、是否夹边全部由调用方给。
- `src/components/ContentArea/ItemColorClusterFrames.tsx` 退化成薄封装，只固定内容区的参数（`.item-card[data-item-id]`、`data-itemId`、外扩 5px、不夹边），行为与 v156 完全一致。

### 2. 侧栏接入

- `src/components/Sidebar/Sidebar.tsx`：用 `resolveColorFrameClusters()` 按显示顺序把「实际渲染色相同且相邻」的子目录并组（用相邻组合算完的 `frameColors`，所以组合模式下组内渐浅不会被硬框成一个色块），在 `.sidebar-tabs` 里插一层 `ColorClusterFrames`：`.side-tab[data-directory-id]`、外扩 4px、拖动排序时淡出。
- `src/components/Sidebar/Sidebar.css`：`.sidebar-tabs` 加 `position: relative` 当定位父级；新增 `.sidebar-color-clusters` / `.sidebar-color-cluster-segment`，圆角跟随「子目录圆角」（`--sidebar-item-radius + 4px`），方形模式 8px，带 `--reduce-motion` 开关。框 `pointer-events: none`，点击、右键、拖动排序照旧穿透。
- 因为 `.sidebar-tabs` 自己是滚动容器，框加 `clampInside`：左上外扩部分夹回 0，避免第一条框被裁掉一半。
- 开关沿用设置里既有的「同色相邻成组框」（`display.colorFrameClusterFrame`，默认开启，缺省即开），文案改为「左侧子目录和内容区项目」；`types.ts` 注释、设置搜索索引关键词（新增「侧栏」「左侧」「子目录成组」）一并对齐。

## V165 — 排序切回自定义时能还原原顺序

> 修「按名称排过一次，再切回自定义，顺序就再也回不来了」。

### 1. 根因：切换排序把 `order` 重写成了排序结果

- `sortDirectoryItems()` 里同时做了两件事：写 `display.sortMode`，以及用 `sortShortcutItemsForStorage()` 把 `items` 的 `order` 按名称/类型**重新编号**。
- 后果：`order` 就是用户的「自定义顺序」，被排一次就永久覆盖 —— 切回自定义时已经无据可依。
- 本机实证（读取 leveldb 历史快照对比）：`Lovely系列` 目录原本自定义顺序是 `LovelyCarve磁盘取证 → LovelyHawk_dev → …`，执行一次「按名称」后首项被换成 `LovelyHawk_dev`（文件夹优先），切回 `custom` 也没有还原。

### 2. 修法：排序只影响显示，另外留一份「自定义顺序」档

- `sortDirectoryItems()` 不再改写 `items` 的 `order`，也不再写目录级 `sortMode`（全局切换不再顺带给当前目录塞一个覆盖）。
- 新增 `display.sortItemsSavedOrder`（`string[] | null`，沿用 `sortGroupsSavedOrder` 的既有做法）：
  - 切**离**自定义排序时，把当前 `order` 的 id 序列存进去（已存过就保留最早那份，不被后续排序覆盖）；
  - 切**回**自定义排序时，按留档还原，留档之后新增的项目接在末尾，然后清空留档。
- 新增 `lib/sort.ts` 的 `orderIds()` / `restoreCustomOrder()`；删掉只被这条 bug 用到的 `sortShortcutItemsForStorage()`，避免以后又拿它重排 `order`。
- 顺带：`global` 作用域切换排序不再产生目录级 `sortMode` 覆盖（原来选「统一排序方式」会给当前目录留一个钉子，之后改全局都影响不到它）。

### 验证

- 新增 `src/stores/appStore/__tests__/v165SortOrderRestore.test.ts`（5 例）：切到按名称/按类型不改顺序、切走再切回原样恢复、`order` 被其它路径改过也能按留档还原、留档后新增项目接末尾、切排序不写目录级 `sortMode`。
- `npx tsc --noEmit` 通过；`npx vitest run` 44 个文件 / 234 例全绿；`scripts/verify-source-fixes.mjs` OK。

## V164 — 便捷版 exe 规范名统一为 `Yue Launcher.exe`

> 只改命名与文档，不改功能：`Launcher` 首字母大写，与安装包 / 开始菜单里的产品名对齐。

### 1. `AGENTS.md` 新增「exe 命名规则」

- 写死链路：构建产物裸名仍是 `shortcut-launcher.exe`，**同步到 DeskBox 时文件名是 `Yue Launcher.exe`**；备份名 `Yue Launcher_<版本>.exe`。
- 全文 7 处目标路径、备份路径、三步核对命令、替换脚本片段统一改成大写 `L`。
- 说明 Windows 大小写不敏感：改大小写**不影响**开始菜单 `.lnk` 的 `TargetPath` 与 `HKCU\...\Run` 注册表项，两者仍能解析。

### 2. 同步脚本与技能文档跟进

- `~/.workbuddy-ai/skills/yue-launcher-release-publish/scripts/sync-portable.py`：`DST_DEFAULT`、备份文件名、docstring 三处全改为 `Yue Launcher`。
- `yue-launcher-build-release` 技能文档：5 处便捷版路径说明同步为 `Yue Launcher.exe`。

### 3. 本机便捷版文件改名

- `C:\Users\yile\DeskBox\DeskBox\Yue launcher.exe` → `Yue Launcher.exe`（同一文件，仅改大小写；运行中的窗口不受影响）。

### 验证

- 四处版本号 + 两处 lock 版本全部 `0.1.164`。
- `sync-portable.py --dry-run` 能定位目标文件并读到旧版本号。
- 构建后便捷版同步到 v0.1.164，`Get-FileHash` 与构建产物一致。

## V163 — 网站自带图标优先：页面有专门图标就用专门的，不再被平台通用图标顶掉

> 修 `treapgogo.github.io/deepseek-whale-girl/` 这类「页面明明有自己的 logo，却显示 GitHub 图标」。

### 1. 新增 `page` 图标源并排在第一位（`src-tauri/src/website_metadata.rs`）

- 新增 `fetch_page_declared_icon`：抓一次页面 HTML，按优先级从 `<link rel="icon|shortcut icon">`、`apple-touch-icon`、`og:image` 中取图标地址（相对路径按页面 URL 解析，支持 `data:` 内联图标），都失败才继续 Quicker / favicon.im 等第三方来源。
- `favicon_provider_order` 的 `auto` 顺序改为 `page` → `quicker` → …；显式选了 `page` 就只抓页面，不会再让别的来源抢先。
- 页面级缓存键为 `page_<页面 URL 哈希>`（忽略 query），同一台主机下不同路径各有各的图标；域名级缓存在页面阶段不再短路，旧版本按域名猜的图标不会盖掉页面自带图标。
- 页面抓取失败会记入 `page_icon_misses`（10 分钟），期间不再重复抓同一个页面。

### 2. 托管平台保留完整子域（Rust `favicon_cache_domain` / 前端 `baseDomainFromHost`）

- `treapgogo.github.io` 以前被收敛成 `github.io`，按域名取图标自然只能拿到 GitHub 自己的。现在 `*.github.io`、`*.gitlab.io`、`*.gitee.io`、`*.netlify.app`、`*.vercel.app`、`*.pages.dev`、`*.readthedocs.io` 等「子域即站点」的托管后缀一律保留完整主机名。
- 普通站点仍收敛到主域（`www.example.com` → `example.com`），原有缓存共用逻辑不变。

### 3. 测速与设置

- 设置里的「favicon 源测速」保留完整网址：填 `treapgogo.github.io/deepseek-whale-girl/` 测的就是这个项目页，而不是 `github.io`；结果表新增「页面自带图标」一行。
- 图标来源下拉新增「页面自带图标」（直连组），说明文字改为「网站有专门图标时就是它」。
- 关闭「自动保存到本地」时，前端在线地址对 `page` 自动退回 Quicker（浏览器跨域读不到页面 HTML），不会生成空地址。

### 测试

- Rust 新增 8 个用例：托管平台保子域、页面图标候选排序、相对路径解析、页面缓存前缀、`auto` 顺序、标签属性解析、内联 `data:` 解码、抓取失败记忆。
- 前端新增 `hosted platform cache domains` 两个用例。

---

## V162 — 设置 / 搜索 / 中转站 / 图片浏览器按需加载，主包瘦身 38%；自动保存内容未变不再写盘

> 启动更轻，界面与功能不变。

### 1. 不在首屏的面板改为按需加载（`components/DeferredPanels.tsx`）

- 设置面板、全局搜索、中转站、图片浏览器、拖入导入对话框启动时都不可见，以前却全部打进主包。现在拆成独立 chunk：主 JS **788.8 KB → 489.5 KB**（gzip 231 → 153 KB），启动时要解析的脚本少了约 38%。
- 启动约 1.5 秒后在浏览器空闲时预加载这些面板，第一次打开基本感觉不到延迟；打开过一次后保持挂载，关闭动画、当前页签等行为与以前完全一致。
- 设置面板还会通过 `SETTINGS_TAB_EVENT` 接收"打开到某个页签 / 设置项"的请求（快捷设置菜单、命令面板、全局搜索）。面板代码尚未加载时先代收请求，等面板挂载、监听注册好后再原样重发，不会丢失。
- 这些面板的样式仍静态留在主 CSS（`components/deferredPanelStyles.ts`），并保持原来的先后顺序：打包出的主 CSS 与 V161 **逐字节相同**，主题覆盖规则和首次打开时的外观都不受影响。

### 2. 自动保存内容未变不再写盘（`hooks/useAutoSave.ts`）

- 以前每个间隔都把整份配置原样重写一遍，同步盘会因此反复上传。现在记住每个路径上次成功写入的内容，没变化就跳过；每次启动后的第一次自动保存仍会写。设置里的"立即保存"照常每次都写。

### 3. 其他

- 选中卡片后滚动定位改为按 `data-item-id` 直接查询，不再取出全部卡片逐个比对（`ShortcutGrid.tsx`）。
- `package-lock.json` 里停留在 0.1.146 的版本号同步为当前版本。

### 测试

- 新增 `v162AutoSaveSkip.test.ts`（3 个用例：未变跳过、变化后重写、手动保存始终写入）。
- `verify-source-fixes` 新增 3 条检查、1 条禁止项。

---

## V161 — 网站标题缓存不再持锁写盘、失败黑名单定期清理、clippy 清零

> 后端稳定性与代码整洁，界面与功能不变。

### 1. 标题缓存不再在锁里写盘（`website_metadata.rs`）

- 以前 `store_cached_titles` / `get_cached_title` 在持有 `title_cache()` 锁时直接 `fs::write` 整个缓存文件；磁盘慢（杀软扫描、网络盘、休眠硬盘）时，所有查标题的线程都要排队等这把锁。
- 现在锁内只改内存并拿一份快照，**放锁后再写盘**。写盘由单独的锁串行化，并带代号：旧快照永远不会覆盖新快照。
- 读到过期条目时只从内存删除，不再为此单独写一次盘；落盘时统一过滤过期 / 空标题条目，并把总数限制在 4000 条（保留最新）。

### 2. 抓标题失败黑名单定期清理

- 以前过期条目只有同一个网址再次被查询时才会删除，批量导入大量死链后会一直留在内存。现在每次记录失败时顺带清掉过期条目，并限制最多 512 条。

### 3. clippy 警告清零（25 → 0）

- 去掉无用导入和多余的 `mut`；手写的前缀剥离 / 区间判断 / 字符比较 / 重复迭代 / 定长分块 / 除零判断改为标准写法；`sort_by` 改 `sort_by_key`。
- 复杂元组类型提取为 `BrowserSpec` 类型别名。
- 确实需要保留的字段（前端传来但暂未使用的 `browser_id` / `profile_id`、旧库读出的整行字段）和 Tauri 命令的 8 个参数，显式标注 `allow` 并注明原因。
- 预热标题抓取不再写 `let _ = <JoinHandle>`，改为显式 `drop`。

### 测试

- 新增 3 个单元测试（缓存过期 / 容量裁剪、失败黑名单清理），`cargo test --lib` 14 个全部通过。
- `verify-source-fixes` 新增 2 条检查、1 条禁止项。

---

## V160 — 修复贴边隐藏用久后失效（出不来 / 不再隐藏 / 越界不回弹）

> 贴边状态机稳定性修复，设置项与界面不变。

### 现象

程序连续运行较久（或贴边隐藏较久）后，贴边功能会整体"失灵"：鼠标碰边缘窗口出不来、窗口不再自动贴边隐藏、拖出屏幕也不回弹。

### 根因

实机取证（运行 3 天的实例）：主窗口处于**最小化**状态，`GetWindowRect` 返回的是工作区左下角 176×30 的最小化小标题条，原本的位置贴在右边缘。

1. `edge_dock_native.rs` 完全没有处理最小化。Win+D / Win+M / 显示桌面 / 最小化按钮之后，状态机把小标题条当成窗口真实位置；`SetWindowPos` 和 `SW_SHOWNA` 都无法还原最小化窗口，于是"展开"无效；随后小标题条还被记成"上次正常位置"，之后每次"恢复"都恢复成小条。主窗口是工具窗口、不在任务栏，最小化后看起来就像消失了。
2. 进入"已隐藏"状态后从不再核对窗口真实位置。只要窗口被外部改变（从小标题条还原、显示器重排、DPI 变化等），状态机就一直以为窗口还藏着：隐藏与越界回弹逻辑只在"正常显示"状态运行，所以不再隐藏、也不回弹，直到鼠标碰巧进入那块过期的边缘区域。

### 修复

- **最小化感知**：每轮先判断主窗口是否最小化，最小化期间绝不读取 / 保存它的几何信息。
  - 已贴边（隐藏或刚展开）时被最小化：不激活地还原并放回贴边隐藏状态（"最小化"等同于"收回边缘"）；1.5 秒内再次被最小化则尊重用户意图，不来回抢。
  - 正常显示时被最小化：保持最小化，状态机休眠，窗口被还原后按真实位置重新接管。
- **状态与现实对账**：
  - `AutoHidden`：窗口不可见或位置与预期隐藏位置不符时，若仍藏在同一条边外则采用新位置；若已回到屏幕内则回到正常显示，隐藏 / 回弹立即恢复。
  - `Hidden`（独立触发条模式）：主窗口被外部显示时回到正常显示；触发条被外部隐藏时重新显示。
  - `OpenedByStrip`：主窗口不可见时回到正常显示。
- **"上次正常位置"过滤**：小于 260×180 的矩形（如最小化小标题条）一律不记录。
- **AnimateWindow 兜底**：`AnimateWindow` 只能由窗口所属线程调用，在动画线程上必然失败；失败时改为直接 `ShowWindow` 显示 / 隐藏，修复独立触发条模式下"从触发条出不来"的隐患。
- **加固**：
  - 动画标志改为 `Drop` 守卫清除（panic 展开也会复位），并加 3 秒看门狗，防止某次动画卡住让整个状态机永久停摆。
  - 挂起计时改用单调时钟，系统时间回拨（休眠唤醒、NTP 校准）不再影响。
  - 窗口句柄优先使用 Tauri 提供的真实 HWND，回退查找只匹配本进程窗口，不再误抓其它进程的同名窗口。
  - 主窗口条模式下缺少 `edge-strip` 窗口不再让贴边功能整体停摆。
  - 状态机线程 panic 后自动重启；配置锁中毒时继续使用数据。
- **诊断日志**：状态切换与异常写入应用日志目录的 `edge-dock.log`（超过 512 KB 轮转为 `.log.old`），以后再出问题可直接查看。
- 新增 7 个单元测试；`verify-source-fixes` 新增 7 条检查和 3 条禁止项。

---

## V159 — 阻塞命令移出主线程、发布构建开启 LTO、提交 Cargo.lock

> 后端稳定性 / 构建修复，界面与功能不变。

### 1. 四个同步命令移出主线程

Tauri 里不带 `async` 的命令跑在**主线程**上（见 `src-tauri/src/blocking.rs` 的说明）。以下命令以前是同步的，会在主线程上做可能卡住的事：

| 命令 | 可能卡住的地方 |
| --- | --- |
| `launch_item` | `Path::exists()` 碰到断开的网络盘 / 休眠硬盘可能卡数秒到数十秒；以管理员身份启动时 `ShellExecuteW("runas")` 要等 UAC 确认框关掉才返回 |
| `open_file_location` | `is_dir()` 同上 |
| `get_path_kind`（`transfer_station.rs`） | `is_dir()` / `is_file()` 同上 |
| `test_browser_target` | 实际拉起浏览器进程 |

- 全部改成 `async`，原函数体改名为 `*_blocking`，经 `crate::blocking::offload` 放到阻塞线程池执行；前端 `invoke` 调用方式不变。
- `ShellExecuteW` 可能经 COM 激活 shell 扩展，阻塞线程池默认没有 COM 公寓，所以 `shell_execute` 进来先建 STA 公寓。
- 原来 `icon_native.rs` 私有的 `ComApartment` 守卫挪到 `blocking.rs` 共用，并按 `ShellExecute` 文档加上 `COINIT_DISABLE_OLE1DDE`。

### 2. 发布构建开启 LTO

- `Cargo.toml` 新增 `[profile.release]`：`lto = true`、`codegen-units = 1`、`strip = true`。产物更小、运行更快，代价是 release 编译变慢。
- 刻意**不**设 `panic = "abort"`：命令里万一 panic，只让那一次调用失败，不会带走整个程序（`verify-source-fixes` 加了禁止断言）。

### 3. 提交 `Cargo.lock`

- `.gitignore` 去掉 `Cargo.lock`，`src-tauri/Cargo.lock` 纳入版本管理。应用程序应该锁定依赖版本 —— `Cargo.toml` 里已经有一段专门为 indexmap 版本组合打的补丁，说明依赖一漂就会编译失败；V153 新增的 GitHub Actions 每次都会重新解析依赖，迟早踩坑。

### 验证

- `cargo clippy --all-targets` 通过，无新增 warning（仍是既有的 25 条）；`cargo test --lib`、`npx tsc --noEmit`、`npx vitest run`（42 个文件 / 224 个用例）通过。
- `node scripts/verify-source-fixes.mjs` 新增 7 条必须 / 2 条禁止断言（四个命令必须 async、`ShellExecuteW` 必须在 COM 公寓内、release 必须 LTO、必须提交 `Cargo.lock`；`.gitignore` 不得忽略 `Cargo.lock`、不得 `panic = "abort"`），输出 `OK`。
- `npx tauri build --no-bundle` 通过：release 编译 8 分 12 秒，`shortcut-launcher.exe` 从 17,693,184 字节降到 **16,046,080 字节（-1.57 MB，约 -9.3%）**。

---

## V158 — 去掉触发条轮询、收紧根组件订阅、修正 Vite 的 Tauri v2 环境变量

> 纯性能 / 构建修复，界面与功能不变。

### 1. 贴边触发条不再每 250ms 解析整份配置

- **问题**：`src/edge-strip.tsx` 用 `setInterval(installStripStyle, 250)` 每秒 4 次从 `localStorage` 读出并 `JSON.parse` 整份配置（含全部分组与项目，可能几百 KB），只为拿触发条的颜色 / 透明度 / 尺寸 4 个值；只要开着贴边就一直跑。
- **修复**：
  - 新增 `src/lib/edgeStripStyle.ts`：`resolveEdgeStripStyle` / `sameEdgeStripStyle` / `applyEdgeStripStyle`，主窗口与触发条共用同一套换算。
  - 新增 `src/hooks/useEdgeStripStyleSync.ts`（在 `App.tsx` 调用）：只订阅 `theme` 与 4 个触发条字段，值变化时 `emit('edge-strip-style')`。
  - `edge-strip.tsx`：启动时读一次 `localStorage` 打底 → 监听 `edge-strip-style` 更新；监听挂好后发 `edge-strip-ready`，主窗口收到即补发当前外观（触发条窗口可能比主窗口晚创建）。`storage` 事件保留兜底，且只在 `win-launcher-config` 变化时处理；值未变化时不重复写 CSS 变量。

### 2. 根组件不再订阅整棵 `groups`

- **问题**：`App.tsx` 用 `useAppStore((state) => state.groups)` 订阅整棵分组树，只为查「外部拖入目标分组」的名字；改任何项目的颜色、名称、顺序都会让根组件连同整棵组件树重新渲染。
- **修复**：改为只选出那个分组名（字符串），分组树其他变化不再触发根组件渲染。

### 3. Vite 配置改用 Tauri v2 环境变量

- **问题**：`vite.config.ts` 读的是 v1 的 `TAURI_PLATFORM` / `TAURI_DEBUG`，Tauri v2 CLI 只设置 `TAURI_ENV_*`。结果编译目标永远是 `es2020`，调试构建也永远压缩、没有 sourcemap；`envPrefix: 'TAURI_'` 还可能把 `TAURI_SIGNING_PRIVATE_KEY` 之类的变量暴露进前端产物。
- **修复**：改读 `TAURI_ENV_PLATFORM` / `TAURI_ENV_DEBUG === 'true'`，`envPrefix` 收窄为 `TAURI_ENV_`（前端代码没有任何 `import.meta.env` 引用，不受影响）。

### 4. 删除未使用的 `src/hooks/useEdgeSnap.ts`

- 该 hook 在全项目没有任何引用（贴边早已由 `useStableEdgeDock` + Rust 原生 `edge_dock_native` 接管），删除 290 行死代码；它原本每 80–180ms 轮询窗口位置的逻辑从未实际运行。

### 验证

- `npx tsc --noEmit` 通过；`npx vitest run` 42 个测试文件 / 224 个用例全绿（新增 `src/lib/__tests__/edgeStripStyle.test.ts` 4 条：默认值、自定义色仅在关闭主题色时生效、空色回退、按值比较）。
- `npm run build` 通过；`node scripts/verify-source-fixes.mjs` 新增 3 条必须 / 3 条禁止断言（触发条不得再 `setInterval`、App 不得订阅整棵 `groups`、Vite 不得再读 v1 变量名），输出 `OK`。

---

## V157 — 根目录历史说明文档归档到 docs/history

纯整理，不涉及任何代码与功能改动。

- 根目录下 179 个历史文档（`*_README.md`、`*_TEST_RESULTS.txt`、`*_CODE_STRUCTURE_REVIEW.md`、`V114_SETTINGS_EFFECT_AUDIT.md`、`TOPBAR_ACTIONS_CODE.md`、`TOPBAR_PANEL_ANCHOR_VERIFY.png`）用 `git mv` 移到 `docs/history/`，文件历史保留（`git log --follow` 可追溯）。
- 根目录只保留 `README.md`、`CHANGELOG.md`、`AGENTS.md`、`LICENSE`、构建脚本与工程配置。
- `README.md` 中引用这些文档的路径同步改为 `docs/history/...`；文档之间互相引用（如 `TOPBAR_PANEL_ANCHOR_VERIFY.png`）仍在同一目录，不受影响。
- `AGENTS.md` 配套要求第 3 条更新：今后新增的 `V<版本号>_<主题>_README.md` 放在 `docs/history/`。
- 新增 `docs/history/README.md` 说明该目录用途。

---

## V156 — 项目同色相邻自动成组框 + 拖入网站标题秒出

> **版本号说明**：本版从 0.1.154 直接升到 0.1.156，**没有单独的 V155**。下面两项改动（同色相邻成组框、拖入网站标题提速）合并在 V156 一起提交，Git 历史中不存在 0.1.155 版本。

> 本版两件事：内容区项目卡片补上「同色相邻成组框」，以及拖入网站后标签页标题的获取提速（`src-tauri/src/website_metadata.rs`、`src-tauri/src/native_browser_drop.rs`、`src/hooks/useWebsiteDropController.ts`）。

### 需求

顶部同色相邻的父目录会自动被一个更鲜艳的框圈成一组（v138），内容区的项目卡片没有这个效果。本次让项目卡片也具备同样的行为。

### 实现

- 把 v138 的分组规则抽成纯函数 `resolveColorFrameClusters`（`src/lib/colorFrames.ts`），父目录与项目共用同一套语义。
- 内容区复用同一套画法：新增 `src/components/ContentArea/ItemColorClusterFrames.tsx`，样式 `.item-color-clusters` / `.item-color-cluster-segment` 写在 `src/components/ContentArea/ContentArea.css`（`.items-grid` 补 `position: relative`，框才有正确的定位父级）。
- **分组**：按显示顺序（含搜索过滤后的顺序）把「颜色相同且相邻」的项目并成一组，**数量 ≥2 才画框**（单个已上色项目不额外加框）；颜色比较忽略大小写（`#FF0000` 与 `#ff0000` 视为同色），框色用组内第一项的写法。
- **用实际渲染色判断**：分组输入是 `resolveColorFrameColors` 之后的结果，所以「相邻颜色 = 相邻组合」模式下组内逐格渐浅时不会被硬框成一个色块 —— 屏幕上看着同色才框。
- **测量**：按卡片 `offsetLeft / offsetTop` 算出每组覆盖的区域，外扩 5px 后描边 + 发光；一组被换行拆开时**按行分段**，跨行也能分别框住（与父目录跨行时的分段行为一致）。
- **不干扰交互**：框 `pointer-events: none`，点击、双击、右键、拖入、拖拽排序全部照旧穿透到卡片；排序拖动开始时框淡出（`suppressed`），松手后按新位置重新测量。
- **设置**：设置 → 界面 → 子目录与项目彩色框 新增「同色相邻成组框」开关（`colorFrameClusterFrame`，默认开启），不需要时可以单独关掉；全局搜索关键词补了「成组 / 成组框 / 同色 / 同色相邻 / 圈起来」。

### 验证

- `npx tsc --noEmit` 通过；`npx vitest run` 41 个测试文件 / 220 个用例全绿（新增 5 条分组规则用例：相邻同色成组、大小写不敏感、单个不上色的不成组、异色打断、空列表）。
- 无头 Chrome 加载真实 CSS（`ContentArea.css` + `ItemCard.css` + 全局 `border-box`）渲染 8 张卡片实测：3 列布局下 `i1..i4` 跨行组被拆成 2 段、`i5/i6` 与 `i7/i8` 各 1 段；每段框完整包住成员卡片（外扩 5px），且不误圈同行其他颜色的卡片，断言输出 `problems: []`。

---

## V156 之二 — 拖入网站后，标签页标题秒出

### 需求

从浏览器把标签页拖进窗口，命名对话框里「标签页标题」那一项总要先转一会儿。慢在四处：前端要等对话框画完第一帧才发请求；Rust 端把整页（最多 512KB）**读完**才去解析 `<title>`；超时 8 秒；Chrome / Edge 的原生拖拽数据里根本不给标题，只能等网络。顺带还有国内 GBK 站点标题乱码的问题。

### 实现（七层，任一层缺失都会退化成「等」）

1. **前端提前起跑**（`src/hooks/useWebsiteDropController.ts`）：`if (!droppedName) void loadTitle();` 提到 `if (shouldPromptRename)` **之前**，标题请求与对话框首帧并行；传给 `uiWebsiteNameChoice` 的仍是同一个 in-flight promise，不会重复请求。
2. **流式早退解析**（`src-tauri/src/website_metadata.rs`）：`read_title_stream` 按 `TITLE_CHUNK_BYTES`（8KB）分块读，凑齐 `</title>` 立刻返回，不再等整页下完。
3. **字节级查找**：新增 `find_ascii_ci`，大小写不敏感地扫原始字节，省掉「整页复制成小写」那一次分配。
4. **按页面声明解码**：`resolve_encoding` 依次看 `Content-Type` 的 `charset=` → `<meta charset>` → UTF-8，再用 `encoding_rs` 解码，GBK / GB18030 站点标题不再乱码。
5. **连接与超时**：`connect_timeout` 4s→3s、总超时 8s→6s、`pool_idle_timeout` 90s→300s、`pool_max_idle_per_host` 8→16、`tcp_keepalive(60s)`、`tcp_nodelay(true)` —— 同一站点第二次拖入省掉 TCP + TLS 握手。
6. **缓存增强**：重定向后的**最终网址**也写进标题缓存（下次拖同一入口直接命中）；新增 `TITLE_FAILURE` 失败黑名单（60s），死站不会每次拖入都吃满 6 秒；`image/` `video/` `audio/` `application/pdf` `octet-stream` `zip` 这类非网页直链直接判失败，不读正文。
7. **悬停预热 + 原生标题**（`src-tauri/src/native_browser_drop.rs`）：`DragEnter` 阶段就把 URL 交给 `website_metadata::prefetch_title`（`spawn_blocking`）去抓，用户拖到落点松手时标题往往已在缓存里；同时新增 `title_from_html_payload`，从 Chrome / Edge 的 `text/html`、`HTML Format` 载荷里取 `<title>` 或 `<a href>` 的文字（CF_HTML 头按 `StartFragment:` 字节偏移剥离），有本地标题就完全不走网络。

### 验证

- `npx tsc --noEmit` 通过；`npx vitest run` 41 个测试文件 / 220 个用例全绿；`node scripts/verify-source-fixes.mjs` 输出 `Persistent Windows/Rust source fixes: OK`。
- `cargo check` 通过（仅剩既有的 4 条无关 warning）。
- `src-tauri/build.rs` 与 `scripts/verify-source-fixes.mjs` 各补 7 条 V156 断言（`read_title_stream`、`TITLE_CHUNK_BYTES`、`encoding_rs::Encoding`、`TITLE_FAILURE`、`prefetch_title`、`title_from_html_payload`、前端「先发请求再开对话框」的顺序），任一被删都会在构建期 panic。

---

## V154 — 修复「每行字数」换行失效与全局搜索搜不到设置项

### 1. 「每行字数（换行）」在 8 以上完全没反应

- **现象**：设置 → 字体 → 项目名称显示 里的滑块「每行字数（换行）」（范围 4–20，默认 8）从 8 往右拉到 20，卡片上的名称换行位置一动不动，看起来就是「多字（更大字数）换行没有效果」。
- **根因**：`.item-label` 的换行只靠 `max-width: calc(var(--label-chars, 8) * 1em)`。默认卡片宽 108px、内边距 `8px 6px`，名称可用宽只有 96px，而 12px 字号下一个汉字正好 1em = 12px，**物理上限约 8 个字**；字号更大时更少。于是 charsPerLine ≥ 8 之后 max-width 永远被卡片内容宽夹住，滑块后 13/17 的行程（8 → 20）全部无效。用无头 Chrome 复刻真实 CSS 实测：4 → 48px、6 → 72px 生效；8/10/12/16 全部被夹到 84px（实际只排 7 个字）。
- **修复**：新增 `src/lib/cardMetrics.ts`，把「每行字数」换算成卡片最小宽度，再与用户设置的占位宽度、视图模式最小宽度取最大值：
  - `getLabelDrivenCardWidth(display)` = `charsPerLine × fontSize + 12`（卡片左右内边距）；「完整显示项目名称」开启（`labelLines < 1`）时返回 0，不参与计算。
  - `getEffectiveCardWidth(display)` = `max(itemWidth, 视图模式最小宽度, 每行字数所需宽度)`，`getEffectiveCardMinHeight()` 同理。
  - 内容区网格（`ShortcutGrid` 注入 `--item-card-width` / `--item-card-min-height`）与 设置 → 显示 的实时预览卡片（`DisplaySettings`）共用这两个函数，预览与实际完全一致；`.preview-card` 内边距同步为 `8px 6px`，与 `.item-card` 对齐。
- **效果**：4–20 每一档都真实生效（20 字 → 卡片 252px），长名称按设定字数换行，不再被卡片宽度悄悄夹断。

### 2. 右上角搜索搜不到「设置里的搜索」能搜到的内容

- **现象**：设置面板里搜「换行」「完整显示项目名称」「窗口贴边隐藏」能搜到具体开关；界面右上角的搜索（全局命令面板，Ctrl+K）搜同样的词什么都搜不到。
- **根因**：两套索引各自独立。设置面板用 `src/lib/settingsSearchIndex.ts` 的 `SETTINGS_SEARCH_ITEMS`（49 条细粒度设置项，带 label / description / keywords / focusText / targetId）；命令面板只用 `src/lib/settingsCatalog.ts` 的 `SETTINGS_CATALOG`（20 条「打开设置：xx」分类条目）。而且命中后只能打开分类标签页，无法定位到具体设置项 —— `SettingsPanel` 收到外部请求时会把 `focusText` / `targetId` 强制清空。
- **修复**：
  - `commandPalette.ts`：`includeSettings` 分支在原有分类条目之外，并入 `SETTINGS_SEARCH_ITEMS` 生成细粒度条目（`setting-item:<id>`，标题为设置项名、副标题为「设置 · 分类」、detail 为描述、keywords 追加 `focusText`）；`PaletteEntry` 新增 `settingSection` / `settingFocusText` / `settingTargetId` 三个跳转字段。
  - `settingsCatalog.ts`：新增 `requestSettingsItem(request)`；`SettingsOpenRequest` 增加 `focusText` / `targetId`。
  - `GlobalSearch.tsx`：新增 `openSettingsEntry(entry)`，回车与点击都带着 section / focusText / targetId 打开设置。
  - `SettingsPanel.tsx`：监听设置打开请求时不再清空 `focusText` / `targetId`，改为沿用请求里的值，于是命中后会自动展开对应折叠区、滚动到并高亮那个控件（复用设置页内搜索的同一套定位机制）。
- **附带**：「每行字数」的滑块标题原本不在设置页的可搜字段里（只搜 label / description / keywords），命令面板已把 `focusText` 并入 keywords，搜「每行字数」也能直达。

### 回归保护与验证

- 新增 `src/lib/__tests__/cardMetrics.test.ts`：断言字数换算、视图模式最小宽度、`max(itemWidth, …)` 取舍，并逐档校验 **4–20 每一档的标签可用宽都 ≥ 字数 × 字号**（这条断言就是「8 以上失效」的回归网）。
- `src/lib/__tests__/commandPalette.test.ts` 新增一组用例：细粒度设置条目带正确跳转字段；设置页前几条带锚点的命中项，命令面板都能搜到（覆盖「换行 / 完整显示项目名称 / 贴边隐藏 / 右键」）；粗粒度的「打开设置：xx」条目保持不变。
- `scripts/verify-source-fixes.mjs` 增加 5 条 v154 断言（卡片宽度换算、命令面板并入设置索引、面板携带跳转锚点、设置面板沿用 focusText）。
- `npx tsc --noEmit` 0 错误；`npx vitest run` 41 个文件 / 215 个用例全通过。
- 改动文件：`src/lib/cardMetrics.ts`（新增）、`src/lib/__tests__/cardMetrics.test.ts`（新增）、`src/components/ContentArea/ShortcutGrid/ShortcutGrid.tsx`、`src/components/Settings/DisplaySettings.tsx`、`src/components/Settings/Settings.css`、`src/lib/commandPalette.ts`、`src/lib/settingsCatalog.ts`、`src/components/GlobalSearch/GlobalSearch.tsx`、`src/components/Settings/SettingsPanel.tsx`、`src/lib/settingsSearchIndex.ts`、`src/lib/__tests__/commandPalette.test.ts`、`scripts/verify-source-fixes.mjs`。

## V153 — 右键菜单新增「显示完整名称」

- **子目录右键菜单**：管理区新增「显示完整名称」开关（位置在「子目录背景色」与「合并到子目录」之间），开启后左侧子目录名称完整换行显示，不再按行数省略。
- **项目右键菜单**：在「文字显示」子菜单下方新增「显示完整名称」开关，开启后项目卡片名称不再按最大显示行数截断，完整换行显示。
- 两处都直接切换既有的全局 display 设置（子目录 → `display.sidebarShowFullNames`，项目 → `display.showFullItemName`），与 设置-字体、空白处右键菜单**共用同一份状态**：任意一处改动，其它入口立刻同步显示 ✓，不必重启。
- 切换后弹出轻提示（`showLauncherNotice`）：开启提示「…将完整换行显示」，关闭提示「…恢复按行数省略」。
- 子目录菜单项已纳入右键菜单自定义体系：`DirectoryContextMenuItemId` 新增 `'fullNames'`，`DIRECTORY_CONTEXT_MENU_IDS` 与 设置-界面-右键菜单 的「子目录右键菜单」列表同步出现「显示完整名称」，可以像其它菜单项一样勾掉隐藏。
- 设置搜索：`item-name-full` / `sidebar-name-full` 两条结果补充「右键」「显示完整名称」关键词，搜「右键」即可找到这两个开关。
- **回归保护**：新增 `src/lib/__tests__/contextMenuFullNames.test.ts`（断言两个菜单都暴露该开关、且分别绑定到对应 display 字段）；`scripts/verify-source-fixes.mjs` 与 `src-tauri/build.rs` 各加 v153 断言；`src/lib/__tests__/experienceSettings.test.ts` 的目录菜单 id 数组同步插入 `'fullNames'`。
- 新增 GitHub Actions 回归工作流 `.github/workflows/regression.yml`：`npm run verify`（测试 + 前端构建）与 Windows 上的 `npm run test` + `cargo check`。
- 改动文件：`src/components/ContextMenu/DirectoryContextMenu.tsx`、`src/components/ContextMenu/ItemContextMenu.tsx`、`src/types.ts`、`src/lib/experienceSettings.ts`、`src/components/Settings/ContextMenuSettingsSection.tsx`、`src/lib/settingsSearchIndex.ts`、`src/lib/__tests__/contextMenuFullNames.test.ts`（新增）、`src/lib/__tests__/experienceSettings.test.ts`、`scripts/verify-source-fixes.mjs`、`src-tauri/build.rs`。

## V152 — AGENTS.md 写入「从 GitHub 检查更新并落地便捷版 exe」流程

- 纯文档改动，代码与构建产物不变；按规范照常升版本号（4 处版本号 + Cargo.lock 同步 0.1.152）。
- `AGENTS.md` 新增一节「更新：先看 GitHub 有没有新版，有就下载并落到便捷版 exe」：查 `releases/latest` → 取 `browser_download_url` 下载 NSIS 安装包 → 7z 解出裸 `shortcut-launcher.exe` → **替换便捷版 exe（改名换新，运行中也安全）** → sha256 校验 → 提醒重启生效。
- 🔴 明确**便捷版唯一有效位置**：`C:\Users\yile\DeskBox\DeskBox\Yue launcher.exe`；并把「不是桌面」写死 —— `C:\Users\yile\Desktop\Yue launcher.exe` 是 V135 前后的旧位置，本机已不存在。附三步核对法（全盘搜索 / 运行中进程 `ExecutablePath` / 开始菜单 `.lnk` 目标）。
- 本次实测证据：`releases/latest` = **v0.1.146**，本机工作树已 0.1.151（**Releases 落后于本地源码是常态**）；本地 `Yue launcher_0.1.151_x64-setup.exe` 解出 `shortcut-launcher.exe` 17,699,840 字节 ver=0.1.151；GitHub v0.1.146 资产（4,686,159 字节）解出 17,353,216 字节 ver=0.1.146。
- 顺带修正 `yue-launcher-build-release` 技能文档里残留的「部署到桌面」旧路径（改为 DeskBox），避免照着往桌面写文件。

## V151 — 启动恢复路径去掉重复的全树规范化

- **问题**：`src/stores/appStore/normalizers.ts` 的 `getFirstDirectory()` 只是想读「第一个分组 → 该分组第一个子目录」的两个 id，却会先跑一遍 `normalizeGroups()` 把整棵分组树重新规范化；而它的四个热路径调用点**传进去的本来就是 `normalizeGroups()` 的输出**，等于对同一份数据连续规范化两次。
- **实测（4000 个快捷项，20 次平均）**：`normalizeGroups` 3.916 ms/次，`getFirstDirectory` 2.975 ms/次，`restorePersistedState` 全程 7.006 ms —— `getFirstDirectory` 单独占了启动恢复的 **42.5%**。
- **修法**：`getFirstDirectory(groups, options?)` 新增 `{ normalized: true }` 快速路径，直接读已规范化树的 `groups[0].directories[0].id`；不传该选项时行为与以前完全一致（仍先规范化，兼容未规范化的原始数据）。`normalizeGroups` 末尾走 `reindex(sort(byOrder))`，输出必定有序且 order 被重置为 0..n-1，所以下标 `[0]` 就是规范化意义上的第一个，取值与慢路径等价。
- **优化后（同一台机器、同一载荷）**：快速路径 **0.004 ms**（慢路径 4.095 ms，约千倍），`restorePersistedState` 由 7.006 ms 降到 **4.377 ms**（约 −37%）；启动恢复的开销此时几乎只剩那唯一一次 `normalizeGroups`（restore/normalize 比值 0.83x）。
- **生效范围**：`src/stores/appStore/persistence.ts`（启动恢复 `restorePersistedState`）、`src/stores/appStore/slices/navigationSlice.ts`（`deleteGroup` 删分组、`moveDirectoryToGroup` 移动子目录）、`src/stores/appStore/slices/configSlice.ts`（`importConfig` 导入配置）四处改走快速路径；`cloneConfig()` 那两个调用点（`configSlice.resetAll` / `appStore.ts` 初始化）只有 49 个默认项且各执行一次，保持原样不动。
- **回归保护**：新增 `src/stores/appStore/__tests__/perfBaseline.test.ts`，既锁住「快速路径与慢路径结果完全一致」（含空数组、缺字段等边界回退），也记录启动恢复的耗时基线。
- 改动文件：`src/stores/appStore/normalizers.ts`、`src/stores/appStore/persistence.ts`、`src/stores/appStore/slices/navigationSlice.ts`、`src/stores/appStore/slices/configSlice.ts`、`src/stores/appStore/__tests__/perfBaseline.test.ts`（新增）。

## V150 — 便签子目录可以直接拖入网址和文字

- **便签子目录现在能接收拖入**：以前拖拽只认普通子目录和镜像子目录（开始菜单 / 映射文件夹），拖到便签上没有任何反应；本版把便签也加入可接收目标，侧栏的便签项和内容区的便签编辑区都能落点。
- **文字（微信 / QQ 会话文本）直接进便签**：Windows 原生拖拽层新增原始文本读取（`CF_UNICODETEXT` → `text/unicode` → `text/plain` → `text/x-moz-text-internal`，ANSI 兜底放最后），WebView 内拖拽则走 `DataTransfer`（多来源时取最长的一段，只有 HTML 时先剥标签转纯文本）。
- **新内容自动隔一行**：`src/lib/noteDrop.ts` 的 `appendNoteText()` 会先把已有正文尾部的空白收干净，再以「空一行」拼接新内容；空便签直接落内容，空白内容不写入。统一换行、清掉 NUL、去首尾空行，单次最多写入 20000 字符。
- **网址也是文字**：拖进便签的网址按原样追加（不再弹「添加快捷项目」/ 改名对话框，也不会生成 `.url`），便签里就是一行可复制的地址。
- **不会覆盖正在输入的内容**：便签为性能把输入留在本地草稿、空闲 450ms 才落盘，拖拽是直接写 store，所以新增草稿桥 `src/lib/noteDraftBridge.ts`：写入前先 `flush` 打开中的草稿，写入后把 store 新正文同步回编辑器草稿（同步时清掉待执行的自动保存定时器）。
- 改动文件：`src-tauri/src/native_browser_drop.rs`（载荷新增 `text`）、`src/lib/nativeExternalDrop.ts`、`src/lib/browserDrop.ts`（`extractDroppedPlainText` / `extractDroppedPlainTextAsync`、`stripHtmlToText`）、`src/lib/noteDrop.ts`（新增）、`src/lib/noteDraftBridge.ts`（新增）、`src/hooks/useWebsiteDropController.ts`（便签目标判定与追加）、`src/stores/appStore/slices/settingsSlice.ts` + `types.ts`（`appendDirectoryNote`）、`src/components/ContentArea/ContentArea.tsx`（便签区挂 `data-directory-id`）、`src/components/ContentArea/NoteEditor/useNoteEditorController.ts`（草稿注册与外部同步）。
- 验证：`npx tsc --noEmit` 0 错误；`npx vitest run` **38 文件 / 196 用例全过**（含新增 `src/lib/__tests__/noteDrop.test.ts` 6 用例：换行归一、空白丢弃、空便签直接落、自动隔一行、空内容不写、超长截断）。

## V149 — 用安装包装更新时，更新包默认下到你上次放的地方

- 关于页新增「检查更新」区块：直接查 GitHub 最新 Release（`api.github.com/repos/momoqiqi-qwq/WinShortcutLauncher/releases/latest`），挑出 setup exe，下载完可以一键运行安装包并退出自身。
- **更新包的默认下载位置自动检测**（本版主线）：按「上次下载目录 → 当前程序所在目录 → 系统下载文件夹 → 临时目录」依次尝试，每一档都要求目录存在且**真的可写**（写探针文件实测，不是只看路径），不合适就往后顺延；界面上直接写明「本次默认位置取自哪里」。
- **软件装在哪也自动认**：读当前 exe 所在目录，同目录若存在 `uninstall.exe` 判为已安装版本；运行安装包时把该目录作为安装目标一起传给 NSIS（`/D=`）。
- 记住上次下载位置：`ExperienceSettings` 新增 `installerDownloadDir` 字段（localStorage 版本 24 → 25，`normalizeExperience` 会给旧配置补空值），另外可手动「更改下载位置…」（目录选择框）或「恢复自动检测」（清空该字段）。
- 不占住进程的安装方式：写一个临时 cmd 脚本，延迟几秒后 `start` 安装包再自删，随后本程序退出 —— 避免安装程序要覆盖一个正在运行的程序。
- 护栏与细节：文件名取自 Release 资产名并拒绝含 `/`、`\`、`..` 的名字；下载先写 `.part` 再删旧文件改名，失败不留半成品；进度事件 `updater-download-progress` 每读 128 KB 一块、按 512 KB 节流上报；检查和下载分用两个超时（15 秒 / 15 分钟）。
- 顺手修掉 release 构建链上一个依赖问题：`schemars 0.8.22` 开 `preserve_order` 后按三泛型写法用 `indexmap 1.9.3` 的 `IndexMap`，而该版本默认不带 `std` feature，会报 `error[E0107]: struct takes 3 generic arguments but 2 generic arguments were supplied`；已在 `src-tauri/Cargo.toml` 的 `[build-dependencies]` 显式打开 `indexmap/std`（resolver v2 下主依赖图不管用，必须落在 build 图）。
- 验证：`cargo check --release --lib` 0 错误；`npx tsc --noEmit` 0 错误；`npx vitest run` **37 文件 / 190 用例全过**（含新增 `src/lib/__tests__/updater.test.ts` 10 用例：版本比较、安装包挑选、字节格式化、来源说明）；`node scripts/verify-source-fixes.mjs` OK。

## V148 — 子目录与项目的相邻颜色可以并成一组

- 新增「相邻组合」模式：左侧子目录列表和内容区项目网格可以按显示顺序**每 N 项并成一组**，组内共用同一个色系，原来各自独立的彩色框能连成一条色带甚至一整块同色区域。
  - 取色规则：组内**第一个已上色的项**的颜色作基色，其余**已上色**成员取该基色的同色系浅色（向白色混）；**没上色的项不参与、也不会被凭空染色**，所以随时能回退到「只有我选过的才上色」。
  - 相邻指的是**视觉上相邻**：内容区按当前显示顺序（含搜索过滤后的结果）分组，左侧按子目录排列顺序分组。
- 界面设置新增一节（界面 → 「子目录与项目彩色框」）：
  - 「相邻颜色」二选一：**各自独立**（默认，与 v147 行为完全一致）/ **相邻组合**。
  - 「每组项数」2–6 项；「组内深浅落差」0%–60%：**0% 时组内完全同色**，相邻几项看起来就是一个整体色块；调大则同色系逐格变浅，形成色带。落差累计上限 80%，最深一格不会糊成白色。
- 实现落在 `src/lib/colorFrames.ts`（新增）：`resolveColorFrameColors()` 统一算出每个子目录/项目实际该用的渲染色，UI 只负责把结果注入 `--directory-accent` / `--item-accent`；新增 10 个单元测试覆盖分组、基色选择、未上色项跳过、落差上限与非法色值容错。
- 兼容性：三个新显示字段（`colorFrameBlend` / `colorFrameGroupSize` / `colorFrameGroupTint`）都带默认值并逐字段夹取，旧配置文件读入后行为与 v147 一致；已有颜色数据不受影响。

## V147 — 子目录与项目也能上色框起来

- 把父目录的彩色框能力下放到**子目录**和**项目**：两者各自新增 `color` 字段（`#RGB` / `#RRGGBB` / `#RRGGBBAA`，非法值一律丢弃），上色后左侧子目录标签、内容区项目卡片都会带上同款彩色描边 + 填充 + 高亮光晕，和父目录标签一套逻辑。
  - 子目录：`.side-tab.has-custom-color` 复用 `--directory-accent` 变量，激活态用实色描边 + 3px 光晕 + 彩色数字徽标，开始菜单/映射子目录的左侧强调条也跟着换成该颜色。
  - 项目：`.item-card.has-custom-color` 复用 `--item-accent`，选中时实色描边 + 光晕，图标颜色也随之变化。
- 右键入口补齐：**子目录右键 → 「子目录背景色」**、**项目右键 → 「项目背景色（N 项）」**（多选时批量生效），各有 8 个预设色 + 「自定义颜色…」（走输入框，正则校验后写入，非法值弹提示且不改动配置）。子目录右键菜单项同时进入「右键菜单项」设置项与搜索索引。
- 设置页新增两块：
  - **导航 → 「子目录与项目配色」**面板：列出全部父目录下的子目录（显示为 `父目录名 / 子目录名`），以及当前子目录/当前父目录下全部项目；每块都带「一键彩色 / 换一组颜色 / 全部跟随主题」三个批量按钮，逐行给单个子目录或项目选色。镜像子目录不属于本地配置，只给一行提示文案。
  - **界面 → 「子目录与项目彩色框」**：4 个外观预设（淡描边 / 标准 / 彩色卡片 / 醒目）+ 边框粗细（0–4px）、填充强度（4–55%）、圆角或方形三个滑杆，通过 `--color-frame-border-width` / `--color-frame-strength` / `--color-frame-shape-*` 三个 CSS 变量挂在应用根节点上，全局一次生效。
- 配色不影响已有数据：`Directory.color` / `ShortcutItem.color` 走既有的 `normalizeGroups` 通道随配置一起持久化，无需迁移；新增的三个外观字段由 `normalizeDisplay` 逐项夹取（越界取边界值，非法枚举回落到 `round`）。
- 回归护栏：`normalizers.test.ts` 断言合法色值保留 / 畸形色值丢弃与外观字段的上下夹取；`appStoreSlices.test.ts` 断言 `setDirectoryColor(s)` / `setItemColor(s)` 只改动点名的那一个子目录或项目、不存在的 id 不制造多余对象替换；`experienceSettings.test.ts` 的菜单项全量断言同步加入 `color`。
- 验证：`npx tsc --noEmit` 0 错误；`npm test` **35 文件 / 170 用例全过**。

## V146 — 主线程阻塞清零（第二批）

- 接着 V145 的思路继续排查「主线程上跑耗时活儿」，又清掉四处，都是同一类问题：
  1. **开机自启动状态用 PowerShell 查**。`get_auto_start` / `set_auto_start` 各起一个 `powershell.exe` 读写注册表，实测单次 **330–400 ms**（进程启动占绝大部分）。打开设置 → 操作行为时会卡约 0.4 秒，切换开关要连续跑 `set` + `get`，接近 **0.8 秒**。现在改用 `RegGetValueW` / `RegSetValueExW` / `RegDeleteValueW` 直接读注册表（新增 `src-tauri/src/windows_registry.rs`），耗时降到微秒级。
  2. **浏览器探测兜底走 PowerShell**。`find_browser_executable` 在候选路径都找不到时，会去 `App Paths` 注册表项查（`App Paths\<exe>`），原来是用 PowerShell 查的 —— 每有一个没装的浏览器就多起一个进程。启动时扫一次浏览器目录、以及每次「用指定浏览器打开网址」，都会白白卡 **约 0.4 秒**。现在同样改走原生注册表。
  3. **中转站拖拽复制跑在主线程**。`copy_transfer_paths_to_folder` 是同步命令，复制/移动大文件或整个文件夹时整个界面冻住（几 GB 的文件夹能冻几十秒）。现在改成 `async` + `spawn_blocking`，界面全程可交互。
  4. **纯 I/O 命令仍在主线程**。`scan_browsers`（扫浏览器配置目录）、`save_config` / `load_config`（读写整份配置 JSON，含自动保存）、`import_legacy_db_config`（读旧版数据库并转换）一并挪到阻塞线程池。
- 顺手修掉一个原生读取引入的真实缺陷：最初没加 `RRF_NOEXPAND`，而 `RegGetValueW` 会**自己**展开 `REG_EXPAND_SZ`，却仍按未展开的长度回报 `pcbData` —— 实测把 `%SystemRoot%\System32` 读成「`C:\Windows\System32` 后面多一个 NUL 和类型数字 2」（那正是 REG_EXPAND_SZ 的类型值）。凡是走环境变量的 `App Paths` / `Run` 值都会被这个尾巴污染（路径带上 NUL 和 `2`，浏览器探测或自启动命令都会失效）。现在加 `RRF_NOEXPAND`，环境变量展开统一由 `expand_environment` 自己做，与 PowerShell 的差分比对恢复逐字符一致。
- 回归护栏：`src-tauri/build.rs` 与 `scripts/verify-source-fixes.mjs` 补了一组不变量 —— 必须存在原生注册表调用（`RegGetValueW` / `RegSetValueExW` / `RegDeleteValueW`）且必须带 `RRF_NOEXPAND`，`commands.rs` **不许**再出现 PowerShell 版自启动脚本与 `Test-Path $k` 式 App Paths 查询，中转站复制、浏览器扫描、配置读写、旧库导入必须都是 `async`。
- 验证：独立基准工程用 `#[path]` 直接引入**要发布的那份** `windows_registry.rs` 后实测 —— 旧 `get_auto_start`（PowerShell 读 Run 键）**570–854 ms**，旧 `find_registered_app_path`（PowerShell 查 App Paths）**435–762 ms**，新的 `read_run_entry` / `find_app_path` 各跑 2000 次平均 **0.023 ms**（最快 0.011 ms），约 **3 万倍**。六个键值与旧 PowerShell 路径差分比对**逐字符一致**（`Run\Yue launcher`、`App Paths` 的 chrome / msedge / floorp / 缺失项）；写入、读取、删除往返与「删除不存在的值」的幂等行为也都验证通过（`Ok(true)` → 值消失 → `Ok(false)`）。`node scripts/verify-source-fixes.mjs` / `npx tsc --noEmit`（0 错误）/ `npx vitest run`（35 文件 167 用例全过）/ `cargo build --release --lib`（仅既有警告）全绿。

## V145 — 映射文件夹卡顿修复

- 定位到卡顿的三条链路，逐条修掉：
  1. **取图标的命令跑在主线程上**。Tauri 里没标 `async` 的命令在**主线程**执行（官方文档：*Commands without the async keyword are executed on the main thread unless defined with `#[tauri::command(async)]`*），而 `get_file_icon` 每次都要起一个 `powershell.exe`，实测单次约 **560 ms**。映射文件夹列的是根目录里**全部文件与文件夹**（开始菜单只列快捷方式），几十上百个条目就等于把界面冻结几十秒 —— 这就是卡顿的主因。现在 `get_file_icon` / `read_icon_as_data_url`，以及映射文件夹、开始菜单、`resolve_lnk`、`get_file_info` 等会扫盘或起 PowerShell 的命令全部改成 `async` + `spawn_blocking`（新增 `src-tauri/src/blocking.rs` 统一封装）。
  2. **扫描完就批量预取图标**。`mappedSlice` / `startMenuSlice` 以前在每次扫描结束后，对**每一个**条目各发一次取图标请求，把 `iconCache` 的 6 路并发在主线程上排成了长队。现在切片不再预取，图标交给 `ItemCard` 既有的 IntersectionObserver 视口懒加载（320px 预取边距 + 内存/持久化两级缓存），只有滚到眼前的条目才会去取。
  3. **每个图标一个 PowerShell 进程**。新增 `src-tauri/src/icon_native.rs`：直接 `SHGetFileInfoW` 取 `HICON` → `GetIconInfo` 问出真实尺寸 → `DrawIconEx` 合成到 32bpp 顶向下 DIB → 反预乘 alpha → `png` 编码成 data URL。实测 **2.78 ms/图标**，比原来快约 **200 倍**；PowerShell 脚本保留为兜底（原生拿不到图标时才走）。输出格式仍是 `data:image/png;base64,`，前端与持久化缓存无需改动。
- 顺带修掉的两个真实问题：
  - `DrawIconEx` 在 32bpp 目标上是**按 alpha 混合**画的，而目标 DIB 初始全透明，于是结果被**预乘**了一次（半透明边缘会偏暗，浅色主题下能看到一圈暗边）。现在逐像素反预乘还原；与旧实现逐像素比对：**可见像素（alpha ≥ 128）最大通道差 ≤ 3/255**，纯属取整误差。
  - 旧实现用 `ExtractIconEx` + `ExtractAssociatedIcon`，对**文件夹**根本取不到图标；`SHGetFileInfoW` 走系统关联，文件夹现在能拿到正常的文件夹图标。
- 拖入合并：往镜像目录拖多个文件时，`create_shortcuts` 以前**每个文件起一个 PowerShell 进程**（20 个文件 ≈ 12 秒）。现在合并成**一条脚本一次跑完**，成功与否在 Rust 侧用「目标文件是否存在」判定，不解析 PowerShell 的 stdout（本机是 GBK，解析输出容易出乱码）。
- 回归护栏：`src-tauri/build.rs` 与 `scripts/verify-source-fixes.mjs` 各加了一组不变量检查 —— 图标命令必须 `async`、必须优先走原生、镜像切片**不许**再出现 `resolveIconDataUrl`、映射/开始菜单命令必须 `async`、拖入必须合并成一次 PowerShell；新增 `src/stores/appStore/__tests__/mappedFolderPerformance.test.ts` 断言一次扫描只发一次 invoke。
- 验证：`npm run typecheck` 0 错误；`npm test` 35 文件 / 167 用例全过；`cargo build --release --lib` 通过（仅既有警告）；原生取图标与旧 PowerShell 实现做了逐像素差分（结论见上）。

## V144 — 按名称排序时文件夹优先分组

- 「按名称」排序改为**两级比较**：一级先按类型分组，二级再按名称排（中文/数字感知）。文件夹永远排在最前，其余类型（command / file / url）各自成组、组内按名称。
- 修掉的现象：镜像子目录（映射文件夹、开始菜单）以及含文件夹快捷方式的普通子目录，在「按名称」下会变成文件夹和文件按首字母交错混排；现在文件夹统一归到前面，文件类统一在后面。
- 「按类型」排序保持原有语义（纯类型名分组 command → file → folder → url），未做改动。

## V143 — 版本更新提示

- 应用启动时对比「当前构建版本」与「上次运行记录的版本」：不一致（含首次运行）就弹出提示 **「当前版本是 vX.Y.Z」**，随后记录本次版本；同版本重复启动不再打扰。
- 版本号唯一来源为 `package.json`：新增 `src/lib/appVersion.ts` 统一导出 `APP_PACKAGE_VERSION`，设置 → 关于页改为复用同一常量，不再各自读一份。
- 新增配置字段 `experience.lastSeenVersion`（随配置持久化）；store 版本号 `APP_STORE_VERSION` 23 → 24，旧配置经归一化后该字段为空，因此升级后首次启动会正常看到提示。

## V142 — 便捷版同步写进开发规范

- `AGENTS.md` 新增「构建后必须同步便捷版」一节：每次构建出可运行产物后，把免安装裸 exe 同步到桌面收纳盒里的便捷版位置，避免日常双击用的还是旧版本。
- 记录便捷版的源 / 目标路径、备份位置、一键同步脚本的调用方式，以及「便捷版正在运行时如何替换」的处理法 —— 运行中的 exe 不能覆盖、不能删除，但**可以重命名**，所以走「改名换新」，用户当前窗口不受影响、重启后生效。
- 本次为**纯文档改动**，不含代码与资源变化。

## V141 — 界面文字色彩点缀开关

- 设置 → 界面新增「文字色彩点缀」开关，可随时开启/关闭主界面和设置界面的文字色彩变化。
- 开启后为父目录、子目录、项目标题、设置分组标题等不同界面文字使用主题派生色，减轻纯单色文字的单调感，同时保留原有主题的可读性。

## V140 — 映射文件夹子目录（自选文件夹实时镜像）

- 空白处右键 →「新建子目录」新增第五类**映射文件夹子目录**：创建时先选一个文件夹，之后该子目录实时镜像这个文件夹的内容（扫根目录一层，文件与文件夹全部显示）。它与「开始菜单子目录」同源——都是「不落盘、实时读、写回真实文件夹」的镜像目录，区别只在根目录由用户自选、且条目不做类型过滤。
- 拖入应用/文件/文件夹即写回所选文件夹：`.lnk` / `.url` 原样复制，`.exe` 与文件夹用 `WScript.Shell` 生成指向它的 `.lnk`（带 `WorkingDirectory`），网址写成 `.url`；重名自动加「(2)」后缀，已在目标文件夹内的路径自动跳过。
- 条目右键菜单作用于**真实文件**：重命名改真实文件名（保留原扩展名），删除送**回收站**（可恢复）；固定、图标编辑、文字显示、复制/移动到目录等只影响配置的操作在该目录下隐藏。
- 子目录右键菜单新增「刷新映射文件夹」「打开映射文件夹」「重新选择文件夹」（重新选完立即重扫）；「清空子目录项目」「粘贴项目」「添加系统功能」禁用，「便签/普通切换」隐藏，且不参与「合并到全部」。
- 侧栏用虚线强调条与开始菜单子目录区分（实线 vs 虚线），并显示实时条目数；内容区顶部有刷新按钮，未选文件夹时空态提示「右键 → 重新选择文件夹」。
- **可建多个**：与开始菜单子目录（每个父目录唯一）不同，映射文件夹子目录不限数量，各镜像各自的文件夹（条目按 `directoryId` 分组存储）。所选路径随配置持久化（`directory.mappedPath`），条目本身仍只在运行时，不落盘。
- 安全边界：删除/重命名前校验目标确实位于所选文件夹内，越界拒绝；比较时统一小写、统一分隔符、剥掉 `\\?\` 前缀，并**带上路径分隔符比对**（否则 `…\Prog2\x` 会被误判成在 `…\Prog` 内）。
- 重构：镜像逻辑抽成 `folder_mirror.rs` 共享核心（`EntryFilter::ShortcutsOnly` / `All` 区分两类镜像语义），`start_menu.rs` 与新增的 `mapped_folder.rs` 都是薄封装，后续再加镜像类目录只需加一个薄封装。
- 已知限制：只扫根目录一层，不递归子文件夹；内拖（把启动器已有项目拖进映射子目录）不生效，只有从外部拖入才写回；`WScript.Shell` 建 `.lnk` 与回收站删除两条分支**未做运行时验证**（本沙箱硬拦 COM 实例化 / Add-Type / 回收站 API，仅做静态审查 + 路径护栏独立 `rustc` 编译验证）。

## V139 — 开始菜单子目录（直连系统开始菜单）

- 空白处右键 →「新建子目录」新增第四类**开始菜单子目录**：直接连到当前用户的开始菜单文件夹 `%APPDATA%\Microsoft\Windows\Start Menu\Programs`，内容实时镜像该文件夹（只扫根目录一层的 `.lnk` / `.url` / `.exe`），外面装了新软件切回该子目录即可看到，无需手动添加。
- 把应用、文件或文件夹拖到这个子目录上，就在系统开始菜单文件夹里生成对应快捷方式：`.lnk` / `.url` 原样复制，`.exe` 及文件夹用 WScript.Shell 生成指向它的 `.lnk`；重名自动加「(2)」后缀，已在开始菜单里的路径自动跳过。网址拖入则写成 `.url` 快捷方式。
- 子目录右键菜单新增「刷新开始菜单」「打开开始菜单文件夹」两项；「清空子目录项目」「粘贴项目」「添加系统功能」在开始菜单子目录下禁用，「便签/普通切换」隐藏（该子目录每个父目录唯一，且不参与合并）。
- 条目右键菜单改为作用于真实文件：重命名改真实 `.lnk` / `.url` 文件名，删除送入**回收站**（可恢复），并保留打开、以管理员身份运行、打开所在文件夹、复制名称/路径；固定、图标编辑、文字显示、复制/移动到目录等只影响配置的操作在该目录下隐藏。
- 侧栏开始菜单子目录用左侧强调条区分并显示实时条目数；内容区顶部有刷新按钮，空态给出拖入引导；图标走既有 iconCache 异步补齐，不阻塞列表渲染。
- 安全边界：删除/重命名都会先校验目标确实位于开始菜单文件夹内，越界直接拒绝；比较时统一小写、统一分隔符、剥掉 `\\?\` 前缀，并**带上路径分隔符比对**（否则 `…\Programs2\x.lnk` 会被误判成在 `…\Programs` 内）；扫描结果只存在于运行时，不写入配置（`normalizeDirectory` 会丢弃该类型子目录落盘的 items）。
- 已知限制：只对接当前用户开始菜单（公共开始菜单 `%ProgramData%` 需要管理员权限，未纳入）；扫描不递归子文件夹。

## V138 — 同色标签成组框 · 折叠动画优化

- 顶栏父目录标签：颜色相同且相邻（顺序上紧挨着）的标签 ≥2 个时，自动在外面画一个颜色更鲜艳的描边发光框，把同色标签框成一组；标签换行时框按行分段描边，仍是同一组。
- 抓住框的四条边框即可整组拖动：整组标签跟随框一起移动，落点处显示插入指示条，松手后整组插到目标标签前/后；Esc 可取消。框中间镂空，不影响标签本身的单击、双击重命名、右键和单独拖动排序。
- 成组框实时跟随标签尺寸与换行变化（ResizeObserver 测量），窗口缩放（UI 缩放 zoom）下拖动位移已做换算；拖动单个标签排序时成组框自动隐藏避免遮挡。
- 设置面板折叠区块动画优化：箭头从「▸/▾ 字符切换」改为常驻 ▾ 旋转 90° 过渡，展开/收起内容新增 0fr ↔ 1fr 高度过渡——收起不再瞬间消失，而是平滑收回；内容常驻挂载，折叠时通过 visibility 保证不可聚焦、不可交互。
- 「减少动画」开启时（体验设置或系统级），折叠与成组框动画全部禁用。

## V137（最新）— 主题画廊迷你界面预览

- 主题卡片预览从抽象色条改为应用界面迷你模拟图：顶栏（accent 圆点 + 搜索条）、侧边栏、图标格与高亮块，一眼可辨主题装上后的真实观感。
- 预览配色直接取自主题 `vars`（`--bg` / `--panel` / `--panel-2` / `--text` / `--border` / `--accent`），浅色与深色主题均按自身边框与底色渲染。
- 移除 31 个主题中与 `vars` 重复维护的 `preview` 字段及 `ThemePreset` 类型定义，预览与主题数据不再两处维护。

## V136（最新）— 父目录字母排序 · 一键还原

- 顶部「父目录按字母排列」按钮改为切换式：点击先把当前父目录顺序保存到配置（`display.sortGroupsSavedOrder`），再按名称排序。
- 再次点击时按钮显示「还原排列顺序」（图标切换为撤销样式），点击恢复之前保存的顺序并清除保存状态。
- 保存的顺序随配置持久化，重启应用后仍可还原；排序后删除的父目录还原时自动跳过，新增的父目录接在末尾。
- 新增字段归一化：非法值/空数组按未保存处理；补充归一化测试。

---

## V10（最新）— 滚动条设置 · 设置分组折叠

- 设置 → 界面 新增「滚动条 / 滑动条」设置：可调整宽度、圆角、滑块颜色、悬停颜色、轨道颜色，支持跟随当前主题 accent 色。
- 设置 → 界面 各设置块新增展开/收起箭头，方便在设置项很多时快速折叠。
- 滚动条设置同步作用到左侧子目录、设置面板和其他可滚动区域。

---

## V8 — 窗口越界弹回修复

修复 `useWindowBoundsGuard.ts` 的触发时机：

- 移除旧的 `onMoved + 180ms` 防抖逻辑，改为 `mouseup` 后才检查窗口是否超出屏幕。
- 只有「窗口确实超出屏幕边界 + 用户已经松开鼠标」两个条件同时满足时，才执行弹回动画。
- 贴边隐藏原生模式启用时跳过边界弹回，避免和隐藏/展开动画抢窗口位置。

---

## V6 — 贴边隐藏 Rust 原生即时模式

- 贴边隐藏由 Rust 后端原生控制，轮询周期 8ms。
- 使用 Win32 `GetCursorPos / GetWindowRect` 判断鼠标和窗口位置，不依赖前端事件。
- 隐藏和展开使用 Win32 `AnimateWindow`，动画速度可在设置中调节，默认 90ms。
- 默认贴边隐藏延迟改为「立即」。

---

## V5（2026-06）— 贴边体验优化

- 贴边触发条支持在「设置 → 操作」中调节宽度、透明度、是否跟随主题 accent 色、自定义颜色。
- 关闭按钮行为可选「隐藏到系统托盘」或「直接退出应用」。
- 贴边滑入/滑出改为 Rust 后端 `SetWindowPos` 原生位置动画，避免透明窗口出现半透明框残影。
- 从触发条展开后，如果用户将主窗口拖离屏幕边缘，会退出贴边模式，不会再自动吸回边缘。

推荐参数：隐藏延迟「立即」或 0.3s，动画速度 70～100ms，触发条宽度 8～12px。

---

## V4 — 贴边隐藏 Rust 原生轮询

从前端事件驱动改为 Rust + Win32 原生轮询控制器：

- `GetCursorPos / GetWindowRect` 每 8ms 检测鼠标与窗口边界。
- `AnimateWindow` 执行原生滑入/滑出动画。
- 「立即」模式不再强制加 40/60/100ms 延迟。
- 隐藏后需要鼠标离开触发条再进入才会展开，避免反复闪烁。

---

## V3 — 贴边隐藏双窗口稳定版

- 改成双窗口架构：主窗口 `main` 负责完整界面，独立的 `edge-strip` 触发条窗口负责悬停展开。
- 隐藏时主窗口滑出后真正 `hide()`，触发条单独保留在屏幕边缘。
- 不再出现「展开后马上收回 / 一贴边就闪烁」的同窗口事件循环问题。

---

## 2026-06-19 — 独立缩放 · 设置拖动 · 新图标 · 内容搜索

**缩放**
- 主界面与设置界面缩放完全分离，`Ctrl + 滚轮` 只缩放鼠标所在区域，`Ctrl + 0` 重置。
- 设置 → 界面 可分别调节「主界面缩放」和「设置界面缩放」。

**设置窗口**
- 按住设置窗口边框可拖动位置；内容区、按钮、输入框不会误触发拖动。
- 右下角调整大小，顶部和右下角均有关闭按钮。

**新应用图标**
- 透明背景火箭/快捷启动主题图标：`launcher_new.ico / launcher_new_512.png / launcher_new_256.png`。

**内容区搜索**
- 新增快速搜索栏，`Ctrl + F` 聚焦，`Esc` 清空。

---

## 2026-06-19 — 贴边滑出屏幕动画 · 单击启动修复 · 越界弹回

- 贴边隐藏改为真实位置动画：收起时滑出屏幕，只保留边缘触发条。
- 修复单击启动模式：使用 `pointer up` 判定，避免 dnd-kit 拖拽吞掉 click 事件。
- 新增窗口越界回弹：拖动超出显示器边界后松开鼠标自动弹回。

---

## 2026-06-19 — edge-tabs-context 修复

- 边缘检测容差从 3px 扩大到 24px，支持靠近左/右/上边缘后隐藏。
- 设置 → 界面 新增父目录标签设置：等宽显示、等宽宽度可调、分组框形状（圆角/方形）。
- 增强空白区域右键：内容区、左侧栏、顶部栏、外层空白区域均弹出对应菜单，不再出现浏览器默认右键菜单。

---

## 2026-06-19 — 设置浮窗 · 贴边优化 · 图标自动恢复

- 设置界面改成可拖动、可缩放的浮动窗口，不再全屏遮罩。
- 贴边隐藏「立即」模式优化为更短轮询与零延迟触发。
- 项目没有自定义图标时，按项目路径自动重新提取系统图标。

---

## 2026-06-19 — 贴边延迟调节 · 左侧栏细化

- 自动贴边隐藏支持「立即隐藏」和 0.5～10 秒可调延迟。
- 设置 → 界面 新增左侧子目录列表调节：宽度、文字大小、项高度、间距、圆角。

---

## 2026-06-19 — 菜单 · 图标路径 · 设置面板重组

- 右键二级子菜单根据窗口空间自动选择左右展开。
- 项目图标支持相对路径，如 `icons/app.png`、`./icons/app.png` 或 `/icons/app.png`。
- 设置面板改为左侧分类导航：**常规、操作、界面、数据**。

---

## 2026-06-18 — 系统图标路径 · 菜单修复 · 自动保存

- 「引用系统图标」支持 `/system/imageres.dll,0`、`/system/shell32.dll,3` 等路径（数字为图标资源索引）。
- 全局禁止浏览器默认右键菜单。
- 设置面板新增右键菜单大小：菜单字体大小、行高、最小宽度。
- 设置面板新增自动保存：可选择保存目录、文件名、保存间隔，并可立即保存一次。

---

## 早期版本 — 核心模块

**菜单与托盘**
- 新增 Windows 系统托盘：左键显示主窗口，右键菜单含显示/隐藏/退出。
- 关闭窗口时默认隐藏到托盘。
- 快捷项目「编辑」改为统一弹窗（名称、路径、类型、图标一次显示）。
- 右键二级菜单改成互斥显示。
- 父目录右键菜单精简为「新建分区 / 删除分区」。

**多选操作**
- `Delete` 键删除选中项目；无选中时删除当前子目录（删除前确认）。
- `Ctrl + A` 选中当前页面全部项目。
- `Ctrl + 左键` 多选，`Ctrl + 右键` 切换多选。
- 右键菜单新增多选操作：加入多选、取消选择、选中全部、清除多选。

**拖入加速**
- 拖入文件后先用路径立即显示项目，再后台异步解析真实路径和系统图标，避免大量文件拖入时卡住。

**初始版本**
- 顶部父目录标签：拖拽排序、双击改名、自动换行，最多 3 行后横向滚动。
- 左侧子目录标签：拖拽排序、双击改名，选中时高亮并显示全名。
- 内容区快捷项目：ShellX 风格图标 + 多行文字卡片，支持 1～5 行、字号设置、tooltip 全名。
- 右键菜单：打开、管理员运行、打开所在文件夹、编辑、编辑图标、文字显示子菜单、复制/移动/删除。
- 设置面板：主题、透明度、文字显示、自动贴边隐藏、启动方式、导入/导出配置。
- Windows 系统工具内置分组。
- 文件/文件夹/`.lnk` 拖入添加，Rust 解析 `.lnk` 并提取 Windows 图标。
- 配置持久化：Zustand localStorage + JSON 导入导出。
