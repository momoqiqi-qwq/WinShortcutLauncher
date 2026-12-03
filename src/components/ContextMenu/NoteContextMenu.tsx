import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { invoke } from '@tauri-apps/api/core';
import { ChevronRight, ClipboardList, Eraser, Flag, Minus, Palette, Ruler, Sparkles } from 'lucide-react';
import { computeSubmenuPlacement, type SubmenuPlacement } from '../../lib/noteSubmenuPlacement';
import { NOTE_COLOR_PRESETS } from '../../lib/noteTextColors';

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface NoteContextMenuProps {
  x: number;
  y: number;
  separatorLength: number;
  dashSeparator: string;
  starSeparator: string;
  onSeparatorLengthChange?: (length: number) => void;
  onInsertSeparator: (separator: string) => void;
  /** v235: 给正文里所有 +区号 补国旗。 */
  onAnnotateDialCodes?: () => void;
  /** v236: 给选中文字上色。 */
  onApplyNoteColor?: (color: string) => void;
  /** v236: 清掉选中文字的顔色。 */
  onClearNoteColor?: () => void;
  /** v236: 当前范围已经统一是哪个颜色（没有 / 不统一为 null）。 */
  activeNoteColor?: string | null;
  /** v236: 上色范围是「选中」还是「整行」，用于提示文案。 */
  noteColorTarget?: 'selection' | 'line';
  onClose: () => void;
}

type SubmenuKind = 'separator' | 'color';

const SEPARATOR_LENGTHS = [8, 14, 20, 28, 40, 56, 72];
const SEPARATOR_TYPES = [
  { label: '横线', char: '—', icon: Minus },
  { label: '细线', char: '─', icon: Minus },
  { label: '粗线', char: '━', icon: Minus },
  { label: '短横线', char: '-', icon: Minus },
  { label: '星号', char: '*', icon: Sparkles },
  { label: '等号', char: '=', icon: Minus },
  { label: '点线', char: '·', icon: Sparkles },
  { label: '波浪线', char: '~', icon: Sparkles },
  { label: '井号', char: '#', icon: Sparkles },
  { label: '菱形', char: '◆', icon: Sparkles },
];

function normalizeSeparator(value: string, fallback: string) {
  const trimmed = value.trim();
  return trimmed || fallback;
}

function clamp(value: number, min: number, max: number) {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

function makeSeparator(char: string, length: number) {
  const glyph = Array.from((char || '—').trim())[0] ?? '—';
  return glyph.repeat(Math.max(4, Math.min(80, Math.round(Number(length) || 14))));
}

function getFirstChar(separator: string, fallback: string) {
  return Array.from((separator || fallback).trim())[0] ?? fallback;
}

function toRect(element: Element): Rect {
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
}

function useNoteMenuPosition(x: number, y: number) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [style, setStyle] = useState<CSSProperties>({ left: x, top: y, opacity: 0 });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const menuElement = element;

    function update() {
      const rect = menuElement.getBoundingClientRect();
      const menuWidth = Math.max(1, rect.width || menuElement.offsetWidth || 230);
      const menuHeight = Math.max(1, rect.height || menuElement.offsetHeight || 210);
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const margin = 10;
      const gap = 3;

      const openLeft = x + gap + menuWidth + margin > viewportWidth && x - gap - menuWidth >= margin;
      const openUp = y + gap + menuHeight + margin > viewportHeight && y - gap - menuHeight >= margin;
      let left = openLeft ? x - gap - menuWidth : x + gap;
      let top = openUp ? y - gap - menuHeight : y + gap;

      left = clamp(left, margin, viewportWidth - menuWidth - margin);
      top = clamp(top, margin, viewportHeight - menuHeight - margin);
      setStyle({ left, top, opacity: 1 });
    }

    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [x, y]);

  return { ref, style };
}

export function NoteContextMenu({
  x,
  y,
  separatorLength,
  dashSeparator,
  starSeparator,
  onSeparatorLengthChange,
  onInsertSeparator,
  onAnnotateDialCodes,
  onApplyNoteColor,
  onClearNoteColor,
  activeNoteColor = null,
  noteColorTarget = 'selection',
  onClose
}: NoteContextMenuProps) {
  const { ref, style } = useNoteMenuPosition(x, y);
  const [openSubmenu, setOpenSubmenu] = useState<SubmenuKind | null>(null);
  const [anchorRect, setAnchorRect] = useState<Rect | null>(null);
  const [placement, setPlacement] = useState<SubmenuPlacement | null>(null);
  const submenuRef = useRef<HTMLDivElement | null>(null);
  const submenuCloseTimerRef = useRef<number | null>(null);
  const [currentLength, setCurrentLength] = useState(() => Math.max(4, Math.min(80, Math.round(Number(separatorLength) || 14))));
  const dash = normalizeSeparator(dashSeparator, '——————');
  const star = normalizeSeparator(starSeparator, '********');
  const customSeparators = useMemo(() => {
    const items = [
      { label: '设置里的横线', char: getFirstChar(dash, '—'), icon: Minus },
      { label: '设置里的符号', char: getFirstChar(star, '*'), icon: Sparkles },
    ];
    const seen = new Set<string>();
    return items.filter((item) => {
      if (seen.has(item.char)) return false;
      seen.add(item.char);
      return true;
    });
  }, [dash, star]);

  useEffect(() => {
    setCurrentLength(Math.max(4, Math.min(80, Math.round(Number(separatorLength) || 14))));
  }, [separatorLength]);

  function clearSubmenuCloseTimer() {
    if (submenuCloseTimerRef.current !== null) {
      window.clearTimeout(submenuCloseTimerRef.current);
      submenuCloseTimerRef.current = null;
    }
  }

  function scheduleSubmenuClose() {
    clearSubmenuCloseTimer();
    submenuCloseTimerRef.current = window.setTimeout(() => setOpenSubmenu(null), 180);
  }

  /**
   * v236: 二级菜单改成 portal 到 body + 纯函数算位置。
   * 之前它嵌在「插入分界线」那一行里面，靠 position: fixed + useLayoutEffect 定位；
   * 只要祖先节点上出现 backdrop-filter / transform / contain（主题里的毛玻璃就会加），
   * fixed 就会以那个祖先为包含块，算出来的视口坐标会被再叠加一次偏移 —— 结果是
   * 点了「插入分界线」什么都没有。挂到 body 之后就没有祖先能影响它了。
   */
  useLayoutEffect(() => {
    if (!openSubmenu || !anchorRect) {
      setPlacement(null);
      return;
    }
    const element = submenuRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const next = computeSubmenuPlacement(
      anchorRect,
      { width: rect.width || element.offsetWidth || 260, height: rect.height || element.offsetHeight || 320 },
      { width: window.innerWidth, height: window.innerHeight },
      { minWidth: openSubmenu === 'color' ? 216 : 256 },
    );
    setPlacement(next);
  }, [openSubmenu, anchorRect, currentLength, customSeparators]);

  useEffect(() => () => clearSubmenuCloseTimer(), []);

  async function openClipboardHistory() {
    onClose();
    await invoke('open_windows_clipboard_history').catch(() => {
      // Fallback only dispatches a browser event; native Win+V is handled by Tauri on Windows.
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', metaKey: true, bubbles: true }));
    });
  }

  function openSubmenuFrom(event: MouseEvent<HTMLDivElement>, kind: SubmenuKind) {
    clearSubmenuCloseTimer();
    setAnchorRect(toRect(event.currentTarget));
    setPlacement(null);
    setOpenSubmenu(kind);
  }

  /** 鼠标沿对角线进入、或者从二级菜单滑回来时，mouseenter 可能不触发，补一个 move。 */
  function moveSubmenu(event: MouseEvent<HTMLDivElement>, kind: SubmenuKind) {
    if (openSubmenu === kind) return;
    if (!anchorRect || openSubmenu === null) {
      openSubmenuFrom(event, kind);
    }
  }

  function toggleSubmenu(event: MouseEvent<HTMLDivElement>, kind: SubmenuKind) {
    event.stopPropagation();
    if (openSubmenu === kind) {
      setOpenSubmenu(null);
      setPlacement(null);
      return;
    }
    openSubmenuFrom(event, kind);
  }

  function changeLength(length: number) {
    const next = Math.max(4, Math.min(80, Math.round(length)));
    setCurrentLength(next);
    onSeparatorLengthChange?.(next);
  }

  function insertWithChar(char: string) {
    onInsertSeparator(makeSeparator(char, currentLength));
    onClose();
  }

  function pickColor(color: string) {
    onApplyNoteColor?.(color);
    onClose();
  }

  function submenuContent() {
    if (openSubmenu === 'separator') {
      return (
        <>
          <div className="note-submenu-title"><Ruler size={13} />分界线长度</div>
          <div className="note-length-grid">
            {SEPARATOR_LENGTHS.map((length) => (
              <button
                key={length}
                type="button"
                className={currentLength === length ? 'active' : ''}
                onMouseDown={(event) => event.preventDefault()}
                onClick={(event) => { event.stopPropagation(); changeLength(length); }}
              >
                {length}
              </button>
            ))}
          </div>
          <label className="note-length-custom" onClick={(event) => event.stopPropagation()}>
            <span>自定义</span>
            <input
              value={currentLength}
              min={4}
              max={80}
              type="number"
              onMouseDown={(event) => event.stopPropagation()}
              onChange={(event) => changeLength(Number(event.target.value))}
            />
          </label>
          <div className="menu-separator" />
          <div className="note-submenu-title"><Sparkles size={13} />分界线种类</div>
          {[...customSeparators, ...SEPARATOR_TYPES].map((item, index) => {
            const Icon = item.icon;
            const preview = makeSeparator(item.char, Math.min(currentLength, 20));
            return (
              <div
                key={`${item.label}-${item.char}-${index}`}
                className="menu-item note-separator-option"
                onClick={(event) => { event.stopPropagation(); insertWithChar(item.char); }}
              >
                <span>{item.label}</span>
                <span className="note-separator-preview" title={preview}>{preview}</span>
                <Icon size={14} />
              </div>
            );
          })}
        </>
      );
    }
    return (
      <>
        <div className="note-submenu-title"><Palette size={13} />文字颜色</div>
        <div className="note-color-hint">
          {noteColorTarget === 'line' ? '没有选中文字，给光标所在的整行上色' : '只给选中的这段文字上色'}
        </div>
        <div className="note-color-grid">
          {NOTE_COLOR_PRESETS.map((preset) => (
            <button
              key={preset.color}
              type="button"
              className={`note-color-swatch${activeNoteColor === preset.color ? ' active' : ''}`}
              title={preset.label}
              aria-label={preset.label}
              style={{ '--swatch-color': preset.color } as CSSProperties}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => { event.stopPropagation(); pickColor(preset.color); }}
            >
              <span />
            </button>
          ))}
        </div>
        <div className="menu-separator" />
        <div
          className="menu-item"
          onClick={(event) => { event.stopPropagation(); onClearNoteColor?.(); onClose(); }}
        >
          <span>清除颜色</span><Eraser size={14} />
        </div>
      </>
    );
  }

  const submenu = openSubmenu ? createPortal(
    <div
      ref={submenuRef}
      className={`menu-surface note-submenu ${openSubmenu === 'color' ? 'note-color-submenu' : 'note-separator-submenu'} ${placement?.side === 'left' ? 'open-left' : 'open-right'}`}
      style={placement
        ? { position: 'fixed', left: placement.left, top: placement.top, maxHeight: placement.maxHeight, opacity: 1 }
        : { position: 'fixed', left: -9999, top: 0, opacity: 0, visibility: 'hidden' }}
      onMouseDown={(event) => { event.preventDefault(); event.stopPropagation(); }}
      onContextMenu={(event) => event.preventDefault()}
      onMouseEnter={clearSubmenuCloseTimer}
      onMouseLeave={scheduleSubmenuClose}
    >
      {submenuContent()}
    </div>,
    document.body,
  ) : null;

  const menu = (
    <div
      ref={ref}
      className="menu-surface item-context-menu note-context-menu"
      style={style}
      onMouseDown={(event) => { event.preventDefault(); event.stopPropagation(); }}
      onContextMenu={(event) => event.preventDefault()}
      onMouseLeave={scheduleSubmenuClose}
    >
      <div
        className={`menu-item with-submenu note-separator-entry${openSubmenu === 'separator' ? ' submenu-open' : ''}`}
        onMouseEnter={(event) => openSubmenuFrom(event, 'separator')}
        onMouseMove={(event) => moveSubmenu(event, 'separator')}
        onClick={(event) => toggleSubmenu(event, 'separator')}
      >
        <span>插入分界线</span>
        <ChevronRight size={14} />
      </div>
      {onApplyNoteColor && (
        <div
          className={`menu-item with-submenu note-color-entry${openSubmenu === 'color' ? ' submenu-open' : ''}`}
          onMouseEnter={(event) => openSubmenuFrom(event, 'color')}
          onMouseMove={(event) => moveSubmenu(event, 'color')}
          onClick={(event) => toggleSubmenu(event, 'color')}
        >
          <span>文字颜色</span>
          <span className="note-color-entry-dot" style={activeNoteColor ? { background: activeNoteColor } : undefined} />
          <ChevronRight size={14} />
        </div>
      )}
      <div className="menu-preview-line" title={makeSeparator(getFirstChar(dash, '—'), currentLength)}>{makeSeparator(getFirstChar(dash, '—'), Math.min(currentLength, 34))}</div>
      <div className="menu-separator" />
      {onAnnotateDialCodes && (
        <div
          className="menu-item"
          title="把正文里的 +86 / +852 这类区号前面补上对应国旗，号码本身不改"
          onClick={() => { setOpenSubmenu(null); onAnnotateDialCodes(); }}
          onMouseEnter={() => { setOpenSubmenu(null); setPlacement(null); }}
        >
          <span>给号码加国旗</span><Flag size={14} />
        </div>
      )}
      <div className="menu-item" onClick={openClipboardHistory} onMouseEnter={() => { setOpenSubmenu(null); setPlacement(null); }}>
        <span>剪贴板（Win+V）</span><ClipboardList size={14} />
      </div>
    </div>
  );

  return (
    <>
      {createPortal(menu, document.body)}
      {submenu}
    </>
  );
}
