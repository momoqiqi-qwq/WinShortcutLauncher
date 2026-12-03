/**
 * v235: 便签号码旗帜 —— 输入 `+86` 这类国际区号时自动补上对应国家/地区的旗帜。
 *
 * 设计约束：
 * - 只在「用户刚敲了一个字符」时触发（单字符插入），粘贴整段文字不会被动改内容；
 *   已有的便签正文要一次性补旗，走便签右键菜单的「给号码加旗帜」（annotateDialCodeFlags）。
 * - 区号保留：`+852` → `🇭🇰+852`，旗子贴在 `+` 前面，号码本身一个字符都不动。
 * - 已经带旗的号码不会重复加（检测 `+` 前面是不是已经有两个区域指示符）。
 * - 区号有归属歧义时（`+1` 是北美区号，`+1` 也是 `+1868` 等 4 位区号的前缀）先不动，
 *   等用户敲到边界（空格/标点）或敲到不再歧义的那一位再补旗。
 */

/** ISO2 → 国际区号（不含加号）。同一区号被多国共用时取第一项。 */
const DIAL_TABLE: ReadonlyArray<readonly [iso2: string, dial: string]> = [
  ['US', '1'],
  ['RU', '7'],
  ['EG', '20'],
  ['ZA', '27'],
  ['GR', '30'],
  ['NL', '31'],
  ['BE', '32'],
  ['FR', '33'],
  ['ES', '34'],
  ['HU', '36'],
  ['IT', '39'],
  ['RO', '40'],
  ['CH', '41'],
  ['AT', '43'],
  ['GB', '44'],
  ['DK', '45'],
  ['SE', '46'],
  ['NO', '47'],
  ['PL', '48'],
  ['DE', '49'],
  ['PE', '51'],
  ['MX', '52'],
  ['CU', '53'],
  ['AR', '54'],
  ['BR', '55'],
  ['CL', '56'],
  ['CO', '57'],
  ['VE', '58'],
  ['MY', '60'],
  ['AU', '61'],
  ['ID', '62'],
  ['PH', '63'],
  ['NZ', '64'],
  ['SG', '65'],
  ['TH', '66'],
  ['JP', '81'],
  ['KR', '82'],
  ['VN', '84'],
  ['CN', '86'],
  ['TR', '90'],
  ['IN', '91'],
  ['PK', '92'],
  ['AF', '93'],
  ['LK', '94'],
  ['MM', '95'],
  ['IR', '98'],
  ['SS', '211'],
  ['MA', '212'],
  ['DZ', '213'],
  ['TN', '216'],
  ['LY', '218'],
  ['GM', '220'],
  ['SN', '221'],
  ['MR', '222'],
  ['ML', '223'],
  ['GN', '224'],
  ['CI', '225'],
  ['BF', '226'],
  ['NE', '227'],
  ['TG', '228'],
  ['BJ', '229'],
  ['MU', '230'],
  ['LR', '231'],
  ['SL', '232'],
  ['GH', '233'],
  ['NG', '234'],
  ['TD', '235'],
  ['CF', '236'],
  ['CM', '237'],
  ['CV', '238'],
  ['ST', '239'],
  ['GQ', '240'],
  ['GA', '241'],
  ['CG', '242'],
  ['CD', '243'],
  ['AO', '244'],
  ['GW', '245'],
  ['IO', '246'],
  ['SC', '248'],
  ['SD', '249'],
  ['RW', '250'],
  ['ET', '251'],
  ['SO', '252'],
  ['DJ', '253'],
  ['KE', '254'],
  ['TZ', '255'],
  ['UG', '256'],
  ['BI', '257'],
  ['MZ', '258'],
  ['ZM', '260'],
  ['MG', '261'],
  ['RE', '262'],
  ['ZW', '263'],
  ['NA', '264'],
  ['MW', '265'],
  ['LS', '266'],
  ['BW', '267'],
  ['SZ', '268'],
  ['KM', '269'],
  ['SH', '290'],
  ['ER', '291'],
  ['AW', '297'],
  ['FO', '298'],
  ['GL', '299'],
  ['GI', '350'],
  ['PT', '351'],
  ['LU', '352'],
  ['IE', '353'],
  ['IS', '354'],
  ['AL', '355'],
  ['MT', '356'],
  ['CY', '357'],
  ['FI', '358'],
  ['BG', '359'],
  ['LT', '370'],
  ['LV', '371'],
  ['EE', '372'],
  ['MD', '373'],
  ['AM', '374'],
  ['BY', '375'],
  ['AD', '376'],
  ['MC', '377'],
  ['SM', '378'],
  ['UA', '380'],
  ['RS', '381'],
  ['ME', '382'],
  ['HR', '385'],
  ['SI', '386'],
  ['BA', '387'],
  ['MK', '389'],
  ['CZ', '420'],
  ['SK', '421'],
  ['LI', '423'],
  ['FK', '500'],
  ['BZ', '501'],
  ['GT', '502'],
  ['SV', '503'],
  ['HN', '504'],
  ['NI', '505'],
  ['CR', '506'],
  ['PA', '507'],
  ['HT', '509'],
  ['GP', '590'],
  ['BO', '591'],
  ['GY', '592'],
  ['EC', '593'],
  ['PY', '595'],
  ['SR', '597'],
  ['UY', '598'],
  ['CW', '599'],
  ['TL', '670'],
  ['NF', '672'],
  ['BN', '673'],
  ['NR', '674'],
  ['PG', '675'],
  ['TO', '676'],
  ['SB', '677'],
  ['VU', '678'],
  ['FJ', '679'],
  ['PW', '680'],
  ['WF', '681'],
  ['CK', '682'],
  ['NU', '683'],
  ['WS', '685'],
  ['KI', '686'],
  ['NC', '687'],
  ['TV', '688'],
  ['PF', '689'],
  ['TK', '690'],
  ['FM', '691'],
  ['MH', '692'],
  ['KP', '850'],
  ['HK', '852'],
  ['MO', '853'],
  ['KH', '855'],
  ['LA', '856'],
  ['BD', '880'],
  ['TW', '886'],
  ['MV', '960'],
  ['LB', '961'],
  ['JO', '962'],
  ['SY', '963'],
  ['IQ', '964'],
  ['KW', '965'],
  ['SA', '966'],
  ['YE', '967'],
  ['OM', '968'],
  ['PS', '970'],
  ['AE', '971'],
  ['IL', '972'],
  ['BH', '973'],
  ['QA', '974'],
  ['BT', '975'],
  ['MN', '976'],
  ['NP', '977'],
  ['TJ', '992'],
  ['TM', '993'],
  ['AZ', '994'],
  ['GE', '995'],
  ['KG', '996'],
  ['UZ', '998'],
  // 北美 +1 的 4 位区号（比裸 +1 更精确；用户敲到第 4 位才补旗）
  ['AI', '1264'],
  ['AG', '1268'],
  ['VG', '1284'],
  ['VI', '1340'],
  ['KY', '1345'],
  ['BM', '1441'],
  ['GD', '1473'],
  ['TC', '1649'],
  ['MS', '1664'],
  ['MP', '1670'],
  ['GU', '1671'],
  ['AS', '1684'],
  ['SX', '1721'],
  ['LC', '1758'],
  ['DM', '1767'],
  ['VC', '1784'],
  ['PR', '1787'],
  ['DO', '1809'],
  ['BS', '1242'],
  ['BB', '1246'],
  ['TT', '1868'],
  ['KN', '1869'],
  ['JM', '1876'],
];

const DIAL_TO_ISO2 = new Map<string, string>();
for (const [iso2, dial] of DIAL_TABLE) {
  if (!DIAL_TO_ISO2.has(dial)) DIAL_TO_ISO2.set(dial, iso2);
}

/** 所有区号的真前缀（用于判断「再敲一位可能变成别的国家」）。 */
const DIAL_PREFIXES = new Set<string>();
for (const dial of DIAL_TO_ISO2.keys()) {
  for (let length = 1; length < dial.length; length += 1) {
    DIAL_PREFIXES.add(dial.slice(0, length));
  }
}

const RI_FIRST = 0x1f1e6;
const RI_LAST = 0x1f1ff;
/** 最长区号 4 位 + 可能是 4 位数里嵌的边界。 */
const MAX_DIAL_LENGTH = 4;
function isRegionalIndicator(codePoint: number): boolean {
  return codePoint >= RI_FIRST && codePoint <= RI_LAST;
}

/** index 前面（不含）是否已经是一面旗帜 emoji。 */
function precededByFlag(text: string, index: number): boolean {
  if (index < 2) return false;
  const before = Array.from(text.slice(Math.max(0, index - 8), index));
  if (before.length < 2) return false;
  const second = before[before.length - 1].codePointAt(0) ?? 0;
  const first = before[before.length - 2].codePointAt(0) ?? 0;
  return isRegionalIndicator(first) && isRegionalIndicator(second);
}

export function isDialCode(value: string): boolean {
  return /^\d{1,4}$/.test(value) && DIAL_TO_ISO2.has(value);
}

export function isAmbiguousDialPrefix(value: string): boolean {
  return DIAL_PREFIXES.has(value);
}

/** `+86` 这类区号 → 对应国旗；未知区号返回 null。入参可带或不带 `+`。 */
export function flagForDialCode(value: string): string | null {
  const dial = String(value ?? '').replace(/^\+/, '');
  const iso2 = DIAL_TO_ISO2.get(dial);
  return iso2 ? flagEmoji(iso2) : null;
}

/** ISO2（CN / hk）→ 旗帜 emoji；非法输入返回 null。 */
export function flagEmoji(iso2: string): string | null {
  const code = String(iso2 ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return null;
  return String.fromCodePoint(
    RI_FIRST + (code.charCodeAt(0) - 65),
    RI_FIRST + (code.charCodeAt(1) - 65),
  );
}

/** 从一段数字里取最长的已知区号（用于整段补旗：+1868 优先于 +1）。 */
export function longestDialCode(digits: string): string | null {
  const clean = String(digits ?? '').slice(0, MAX_DIAL_LENGTH);
  for (let length = clean.length; length > 0; length -= 1) {
    const candidate = clean.slice(0, length);
    if (DIAL_TO_ISO2.has(candidate)) return candidate;
  }
  return null;
}

export interface DialFlagEdit {
  text: string;
  caret: number;
}

function digitsBefore(text: string, end: number): { digits: string; plusIndex: number } {
  let cursor = end;
  while (cursor > 0 && /\d/.test(text[cursor - 1])) cursor -= 1;
  const digits = text.slice(cursor, end);
  const plusIndex = cursor > 0 && text[cursor - 1] === '+' ? cursor - 1 : -1;
  return { digits, plusIndex };
}

/**
 * 输入里刚敲下一个字符时的补旗规则。
 * 返回 null 表示这次输入不需要（或不应该）改动文本。
 */
export function applyDialCodeFlagOnInput(previous: string, next: string, caret: number): DialFlagEdit | null {
  if (typeof previous !== 'string' || typeof next !== 'string') return null;
  if (previous === next) return null;
  // 只认「插入一个字符」的输入法行为；粘贴/多字符替换不在这里动
  if (next.length !== previous.length + 1) return null;

  let diff = 0;
  while (diff < previous.length && previous[diff] === next[diff]) diff += 1;
  const inserted = next[diff] ?? '';
  if (!inserted) return null;
  // 正在起一个新号码，没什么可补的
  if (inserted === '+') return null;

  const safeCaret = Math.max(0, Math.min(Number.isFinite(caret) ? caret : next.length, next.length));
  const typedDigits = /\d/.test(inserted);
  // 敲数字：区号以刚敲的这一位为界；敲其它字符（空格/标点/字母）= 区号写完了，区号在这一位之前
  const tokenEnd = typedDigits ? diff + 1 : diff;
  if (tokenEnd <= 0) return null;

  const { digits, plusIndex } = digitsBefore(next, tokenEnd);
  if (plusIndex < 0 || !digits) return null;
  if (precededByFlag(next, plusIndex)) return null;

  let dial: string | null = null;
  if (typedDigits) {
    // 敲数字：只有当这串数字刚好等于某个区号、且不是更长区号的前缀时才立刻补旗
    if (DIAL_TO_ISO2.has(digits) && !DIAL_PREFIXES.has(digits)) dial = digits;
  } else {
    // 敲边界：区号写完了，取最长匹配
    dial = longestDialCode(digits);
  }
  if (!dial) return null;

  const flag = flagForDialCode(dial);
  if (!flag) return null;

  const text = next.slice(0, plusIndex) + flag + next.slice(plusIndex);
  const baseCaret = safeCaret + flag.length;
  return { text, caret: baseCaret };
}

export interface AnnotateResult {
  text: string;
  changed: number;
}

/**
 * 整段正文一次性补旗（便签右键菜单用）。已带旗的号码跳过，
 * 区内 4 位区号优先于 2/1 位（`+1868` → 🇹🇹+1868）。
 */
export function annotateDialCodeFlags(text: string): AnnotateResult {
  if (typeof text !== 'string' || !text.includes('+')) return { text: text ?? '', changed: 0 };
  let result = '';
  let changed = 0;
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char !== '+' || (index > 0 && /[\d+]/.test(text[index - 1])) || precededByFlag(text, index)) {
      result += char;
      index += 1;
      continue;
    }
    let cursor = index + 1;
    while (cursor < text.length && /\d/.test(text[cursor])) cursor += 1;
    const dial = longestDialCode(text.slice(index + 1, cursor));
    const flag = dial ? flagForDialCode(dial) : null;
    if (flag) {
      result += flag;
      changed += 1;
    }
    result += char;
    index += 1;
  }
  return { text: result, changed };
}

/** 供设置页/测试用的区号总量。 */
export function dialCodeCount(): number {
  return DIAL_TO_ISO2.size;
}
