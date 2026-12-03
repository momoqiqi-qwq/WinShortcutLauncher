# V205 — 图片预览「取字」改成逐字可选

## 一句话

拖动选字时**拖到哪个字就选到哪个字**，跨行自动带换行，双击选词、单击选整行 —— 不再是「框一块矩形、把重叠的词块拼起来」。

## 上一版的问题

V203 的选区模型是「一个矩形 + 所有跟它重叠的词块」：

- 矩形歪一点就多选半行，少一点就漏字，对齐全靠运气；
- 跨行时把词块按行拼字符串，换行靠「换一行补一个 `\n`」的约定，行内顺序、空格全靠猜；
- 词是 OCR 给的最小单位，中英混排时一个「词」可能是半个句子，选不准。

## 这一版的做法（照 PixPin 那套骨架）

1. **后端给出逐字框**：`ppocr` 的 CTC 解码除了文本，还记下每个字落在第几帧（`RecResult.char_steps`）；再按相邻字中心距算每个字的左右边界：

   ```
   center_i = (frame_i + 0.5) / 总帧数
   prev / next = 相邻字中心（行首行尾取自己）
   half = min(|next - prev| * 0.5, 行高)
   left = center_i - half/2 ; right = center_i + half/2
   ```

   `min(..., 行高)` 是护栏：斜排/艺术字里相邻字距可能拉得很远，不封顶会切成一张张纸片。系统 OCR（WinRT）只给词框，就按可见字数横向均分 —— 精度差一点，但两个引擎都能逐字选。

2. **前端拼一份 `plainText`，并记住每个字的全局下标**：行间**只插一个换行**，整行一次追加、行内绝不重排；只有真有框的字才成为 `TextChar`（`charStart` = 它在 `plainText` 里的位置）。空格、被滤掉的低置信字照样留在原文里 —— 选得到、复制得到，只是不能单独点选。

3. **选区 = 一对下标**：`anchor` / `focus`，取文本就是

   ```
   plainText.slice(chars[lo].charStart, chars[hi].charStart + chars[hi].text.length)
   ```

   跨行自带 `\n`，空格自动带上，永远不用拼字符串。

## 交互

| 操作 | 结果 |
| --- | --- |
| 拖动 | 从按下的那个字选到拖到的地方；拖进字缝会吸到最近的字 |
| 单击 | 选中整行 |
| 双击 | 英文选词（按空隙切），中文选整行 |
| `Ctrl+A` | 全选 |
| `Ctrl+C` | 复制选中的；没有选区就复制全部 |
| `Esc` | 清掉选区（不关预览） |

高亮按行画：同一行里下标连续的字合并成一条底色，换行或跳过没框的字就断开，所以字缝不会被涂成一片。只画底色不画文字 —— 文字本来就在图上。

## 文件

| 文件 | 改动 |
| --- | --- |
| `src-tauri/src/ppocr/decode.rs` | `RecResult.char_steps`、`char_edges()` |
| `src-tauri/src/ppocr/mod.rs` | `CharBox`、`LineResult.chars`、`line_chars()`、`PieceResult` |
| `src-tauri/src/image_ocr.rs` | `OcrCharBox`、`OcrOutcome.chars`、系统引擎的 `split_word_chars()` |
| `src/lib/ocrSelection.ts` | 整份重写：`buildTextLayer` / `selectionText` / `selectionRects` / `charIndexAt` / `nearestCharIndex` / `lineCharRange` / `wordCharRange` / `lineRectAt` |
| `src/lib/imageViewerGesture.ts` | 删掉旧词级命中函数（`wordAtPoint` / `lineAtPoint` / `rectOfBox`） |
| `src/components/ImageViewer/ImageViewer.tsx` | 选区状态换成 `{anchor, focus}`、拖动/单击/双击/Ctrl+A 接线、高亮渲染 |
| `src/components/ImageViewer/ImageViewer.css` | `.image-viewer__highlight`（按行断开的高亮），删掉矩形 marquee |

## 测试

- `src/lib/__tests__/ocrSelection.test.ts`：32 条（逐字归一化、行间只插一个换行、空格跳过、跨行 slice、按行断开、吸附距离、词/行边界、词框均分兜底、坏数据返回 null）。
- `src/lib/__tests__/imageViewerGesture.test.ts`：23 条。
- Rust：`cargo test --release --lib -- ppocr image_ocr` 36 条通过（新增 12 条：CTC 时间步、左右边界、行高封顶、不越界、不重叠、逐字框落在裁剪框内）。
- 前端全量 58 个测试文件 / 382 条用例全绿。

## 已知取舍

- 数字和标点偏窄（CTC 时间步少，边界自然窄），选到边界时会差半个字宽 —— 可接受，不影响复制出来的文本。
- 系统 OCR 的逐字框是按词均分的，只有内置 PP-OCR 才有真正的逐字边界；想要最准的框就去设置里把 OCR 引擎换成「内置」。
- 老版本后端没有 `chars` 字段时自动退回词框均分，所以旧数据不会崩。
