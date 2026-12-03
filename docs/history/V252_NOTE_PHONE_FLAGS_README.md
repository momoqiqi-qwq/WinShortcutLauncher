# V252 便签号码国旗（+区号 → 🏳️）

## 为什么做

便签里记了一堆海外号码（`+852 香港`、`+63 菲律宾`…），想看「这条是哪儿的号码」得靠旁边那句中文，
而中文经常懒得写、写了也常常和号码分开一行。所以让号码自己带旗。

## 行为

| 你敲的 | 变成 |
| --- | --- |
| `+86` | `🇨🇳+86` |
| `+852` | `🇭🇰+852` |
| `+1` + 空格 | `🇺🇸+1 `（等空格才补，因为 `+1` 也可能是 `+1868`） |
| `+1868` | `🇹🇹+1868` |

三条硬规则：

1. **号码不动**：旗子插在 `+` 前面，区号与号段一个字符都不改、不删、不空格化。
2. **只对「刚敲下的一个字符」反应**：粘贴整段不会被动改。要批量补，用便签右键的「给号码加国旗」。
3. **歧义先等**：一次只有 `+1` 时先不补（北美 vs `+1868`/`+1876` 等），敲到边界字符或第 4 位再定。

## 为什么还要自带字体

Windows 没有国旗 emoji 字形：`🇨🇳` 在 WebView2 里会退化成 `CN` 两个字母（实测截图确认）。
所以随包带一份 **只含区域指示符（U+1F1E6–U+1F1FF）的 Noto Color Emoji 子集**：
`src/assets/fonts/flags.woff2`（1.9 MB，OFL 授权），在 `src/index.css` 里用
`@font-face + unicode-range` 只接管国旗这两个码位，插到 `--font-family` 最前面。
其它字符一个像素都不受影响；国旗从"两个字母"变成真的彩色旗。

## 代码位置

- `src/lib/phoneFlag.ts` —— 区号表（230+ 条，含北美 4 位）、`flagEmoji`、`flagForDialCode`、
  `longestDialCode`、`applyDialCodeFlagOnInput`（输入规则）、`annotateDialCodeFlags`（整段补旗）。
- `src/components/ContentArea/NoteEditor/useNoteEditorController.ts` —— `handleChange` 里调输入规则并回填光标；
  `annotateDialFlags` 给右键菜单用。
- `src/components/ContextMenu/NoteContextMenu.tsx` —— 新增「给号码加国旗」菜单项。
- `src/components/Settings/NoteSettingsSection.tsx` —— 「输入国际区号时自动加国旗」开关（`notes.phoneFlags`，默认开）。
- `src/lib/__tests__/phoneFlag.test.ts` —— 12 条：旗帜映射、最长区号、歧义前缀等待、边界触发、
  不误伤裸号码/字母、整段补旗幂等。

## 已知取舍

- 共用区号取「第一国」：`+1` → 🇺🇸 美国（加拿大也是 +1，需要区分只能靠 4 位区号或人工改）。
- `+7` → 🇷🇺 俄罗斯（哈萨克斯坦共用）；`+44` → 🇬🇧 英国（泽西/根西/马恩岛共用）。
- 不认识的号段（`+9999`）原样保留，不猜。
