import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type UIEvent,
} from 'react';
import type { Directory } from '../../../types';
import { useAppStore } from '../../../stores/appStore';
import {
  ensureNoteLine,
  getNoteLineCount,
  getNoteLineStart,
  insertNoteSeparatorAtLine,
  makeNoteSeparator,
} from '../../../lib/noteEditor';
import { registerActiveNoteFlush } from '../../../lib/noteDraftBridge';
// v235: 输入 +86 这类国际区号时自动补国旗。
import { annotateDialCodeFlags, applyDialCodeFlagOnInput } from '../../../lib/phoneFlag';
// v228: 演示模式 —— 便签正文只显示前 3 位（只遮罩渲染，不动 directory.note）。
import { maskPresentationText } from '../../../lib/presentationMode';
// v236: 便签局部文字颜色 —— 颜色不写进正文，单独存区间表，跟着编辑平移。
import {
  adjustNoteColorRunsForEdit,
  applyNoteColor as applyNoteColorRuns,
  clearNoteColor as clearNoteColorRuns,
  diffNoteEdits,
  readNoteColorRuns,
  writeNoteColorRuns,
  type NoteColorRun,
} from '../../../lib/noteTextColors';

interface NoteEditorControllerProps {
  directory: Directory;
}

interface SavedSelection {
  start: number;
  end: number;
  direction: 'forward' | 'backward' | 'none';
  scrollTop: number;
  hadFocus: boolean;
}

export function useNoteEditorController({ directory }: NoteEditorControllerProps) {
  const noteSettings = useAppStore((state) => state.notes);
  // v179: 便签字号同样跟随「设置 → 字体 → 整体字号」缩放。
  const noteFontScale = useAppStore((state) => state.display.fontScale ?? 1);
  const setDirectoryNote = useAppStore((state) => state.setDirectoryNote);
  const setDirectoryNoteLineNumbers = useAppStore((state) => state.setDirectoryNoteLineNumbers);
  const updateNoteSettings = useAppStore((state) => state.updateNoteSettings);
  // v228: 演示模式：便签只读、正文只露前 3 位，绝不把遮罩后的文字写回 directory.note。
  const presentationMode = useAppStore((state) => state.display.presentationMode === true);
  const linkedReadOnly = directory.kind === 'link';
  const readOnly = presentationMode || linkedReadOnly;
  const [draftNote, setDraftNote] = useState(directory.note ?? '');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'pending'>('saved');
  const [noteMenu, setNoteMenu] = useState<{
    x: number;
    y: number;
    lineStart: number;
    /** v236: 上色范围（右键那一刻的选区；没选东西就是光标所在整行） */
    colorStart: number;
    colorEnd: number;
    colorTarget: 'selection' | 'line';
    activeColor: string | null;
  } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const colorLayerRef = useRef<HTMLDivElement | null>(null);
  const [colorRuns, setColorRuns] = useState<NoteColorRun[]>([]);
  const colorRunsRef = useRef<NoteColorRun[]>([]);
  const colorPersistTimerRef = useRef<number | null>(null);
  const colorLoadedRef = useRef(false);
  const lineGutterRef = useRef<HTMLDivElement | null>(null);
  const selectionBeforeMenuRef = useRef<SavedSelection | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const directoryIdRef = useRef(directory.id);
  const draftRef = useRef(directory.note ?? '');
  const lastCommittedRef = useRef(directory.note ?? '');

  const showLineNumbers = !presentationMode && (noteSettings.lineNumberScope === 'current'
    ? Boolean(directory.noteShowLineNumbers)
    : Boolean(noteSettings.showLineNumbers));
  // v228: 显示用正文。演示模式下只露前 3 位，真实内容始终留在 draftRef / directory.note 里，
  // 千万别把 displayNote 写回 store。
  const displayNote = useMemo(
    () => (presentationMode ? maskPresentationText(draftNote) : draftNote),
    [presentationMode, draftNote],
  );
  const actualLineCount = useMemo(() => Math.max(1, displayNote.split('\n').length), [displayNote]);
  const [renderedLineCount, setRenderedLineCount] = useState(actualLineCount);
  const [lineRowHeights, setLineRowHeights] = useState<number[]>([]);
  const lineNumbers = useMemo(
    () => Array.from({ length: Math.max(1, actualLineCount, renderedLineCount) }, (_, index) => index + 1),
    [actualLineCount, renderedLineCount],
  );
  const editorStyle = {
    '--note-font-size': `${Math.round((noteSettings.fontSize ?? 15) * noteFontScale * 100) / 100}px`,
    '--note-line-height': String(noteSettings.lineHeight ?? 1.7),
    '--note-padding': `${noteSettings.padding ?? 16}px`,
    '--note-radius': `${noteSettings.radius ?? 16}px`,
  } as CSSProperties;

  const clearSaveTimer = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const commitDraft = useCallback(() => {
    clearSaveTimer();
    const directoryId = directoryIdRef.current;
    const nextNote = draftRef.current;
    if (!directoryId || nextNote === lastCommittedRef.current) {
      setSaveStatus('saved');
      return;
    }
    lastCommittedRef.current = nextNote;
    setDirectoryNote(directoryId, nextNote);
    setSaveStatus('saved');
  }, [clearSaveTimer, setDirectoryNote]);

  useEffect(() => () => commitDraft(), [commitDraft]);

  // ---- v236: 文字颜色的持久化（防抖写 localStorage，切便签 / 卸载时兜底 flush） ----
  const clearColorPersistTimer = useCallback(() => {
    if (colorPersistTimerRef.current !== null) {
      window.clearTimeout(colorPersistTimerRef.current);
      colorPersistTimerRef.current = null;
    }
  }, []);

  const flushColorRuns = useCallback(() => {
    clearColorPersistTimer();
    // v236: 还没为当前便签读过颜色时不能写 —— 首屏 effect 先 flush 后 read，
    // 不挡住就会拿空数组把 localStorage 里存着的颜色覆掉（刷新后颜色全没）。
    if (!colorLoadedRef.current || !directoryIdRef.current) return;
    writeNoteColorRuns(directoryIdRef.current, colorRunsRef.current, draftRef.current.length);
  }, [clearColorPersistTimer]);

  const scheduleColorPersist = useCallback(() => {
    clearColorPersistTimer();
    colorPersistTimerRef.current = window.setTimeout(() => {
      colorPersistTimerRef.current = null;
      writeNoteColorRuns(directoryIdRef.current, colorRunsRef.current, draftRef.current.length);
    }, 320);
  }, [clearColorPersistTimer]);

  const setRuns = useCallback((next: NoteColorRun[]) => {
    colorRunsRef.current = next;
    setColorRuns(next);
  }, []);

  useEffect(() => () => {
    clearColorPersistTimer();
    if (!colorLoadedRef.current || !directoryIdRef.current) return;
    writeNoteColorRuns(directoryIdRef.current, colorRunsRef.current, draftRef.current.length);
  }, [clearColorPersistTimer]);

  useEffect(() => {
    commitDraft();
    flushColorRuns();
    colorLoadedRef.current = false;
    const nextNote = directory.note ?? '';
    directoryIdRef.current = directory.id;
    draftRef.current = nextNote;
    lastCommittedRef.current = nextNote;
    setDraftNote(nextNote);
    setSaveStatus('saved');
    setNoteMenu(null);
    const stored = readNoteColorRuns(directory.id, nextNote.length);
    colorRunsRef.current = stored;
    setColorRuns(stored);
    colorLoadedRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [directory.id]);

  // v150: 拖入便签前需要先把草稿落盘，否则拖拽写入的内容会被自动保存覆盖。
  useEffect(() => registerActiveNoteFlush(directory.id, commitDraft), [directory.id, commitDraft]);

  // v150: 外部（拖拽）直接写 store 后，把新正文同步进草稿，避免 450ms 后的自动保存把它冲掉。
  useEffect(() => {
    const incoming = directory.note ?? '';
    if (incoming === lastCommittedRef.current) return;
    clearSaveTimer();
    // v236: 外部（拖拽 / 另一处编辑）换了正文，颜色区间跟着这次差值一起平移。
    const edit = diffNoteEdits(lastCommittedRef.current, incoming);
    if (edit && colorRunsRef.current.length) {
      const adjusted = adjustNoteColorRunsForEdit(colorRunsRef.current, edit, incoming.length);
      colorRunsRef.current = adjusted;
      setColorRuns(adjusted);
      writeNoteColorRuns(directory.id, adjusted, incoming.length);
    }
    directoryIdRef.current = directory.id;
    draftRef.current = incoming;
    lastCommittedRef.current = incoming;
    setDraftNote(incoming);
    setSaveStatus('saved');
  }, [directory.id, directory.note, clearSaveTimer]);

  function getTextLineCount(value = draftRef.current) {
    return getNoteLineCount(value);
  }

  function getLineMetrics(textarea: HTMLTextAreaElement) {
    const style = window.getComputedStyle(textarea);
    const fontSize = Number.parseFloat(style.fontSize) || (noteSettings.fontSize ?? 15);
    const lineHeight = style.lineHeight === 'normal'
      ? fontSize * 1.35
      : Number.parseFloat(style.lineHeight) || fontSize * (noteSettings.lineHeight ?? 1.7);
    const paddingTop = Number.parseFloat(style.paddingTop) || (noteSettings.padding ?? 16);
    const paddingRight = Number.parseFloat(style.paddingRight) || (noteSettings.padding ?? 16);
    const paddingBottom = Number.parseFloat(style.paddingBottom) || (noteSettings.padding ?? 16);
    const paddingLeft = Number.parseFloat(style.paddingLeft) || (noteSettings.padding ?? 16);
    return { lineHeight, paddingTop, paddingRight, paddingBottom, paddingLeft };
  }

  function shallowEqualNumberArray(a: number[], b: number[]) {
    if (a.length !== b.length) return false;
    for (let index = 0; index < a.length; index += 1) {
      if (Math.abs(a[index] - b[index]) > 0.5) return false;
    }
    return true;
  }

  function measureLogicalLineHeights(textarea: HTMLTextAreaElement, targetCount: number) {
    const value = draftRef.current;
    const style = window.getComputedStyle(textarea);
    const { lineHeight, paddingLeft, paddingRight } = getLineMetrics(textarea);
    const contentWidth = Math.max(24, textarea.clientWidth - paddingLeft - paddingRight);
    const lines = value.split('\n');
    const heights: number[] = [];

    try {
      const mirror = document.createElement('div');
      const copyProperties = [
        'fontFamily',
        'fontSize',
        'fontWeight',
        'fontStyle',
        'letterSpacing',
        'lineHeight',
        'textAlign',
        'textIndent',
        'textTransform',
        'wordSpacing',
        'tabSize',
      ] as const;
      copyProperties.forEach((property) => {
        mirror.style[property] = style[property];
      });
      mirror.style.position = 'absolute';
      mirror.style.left = '-100000px';
      mirror.style.top = '0';
      mirror.style.visibility = 'hidden';
      mirror.style.pointerEvents = 'none';
      mirror.style.width = `${contentWidth}px`;
      mirror.style.height = 'auto';
      mirror.style.minHeight = '0';
      mirror.style.overflow = 'hidden';
      mirror.style.whiteSpace = textarea.wrap === 'off' ? 'pre' : 'pre-wrap';
      mirror.style.overflowWrap = textarea.wrap === 'off' ? 'normal' : 'break-word';
      mirror.style.wordBreak = textarea.wrap === 'off' ? 'normal' : 'break-word';
      mirror.style.boxSizing = 'border-box';

      lines.forEach((line) => {
        const row = document.createElement('div');
        row.textContent = line.length ? line : '\u200b';
        row.style.minHeight = `${lineHeight}px`;
        row.style.padding = '0';
        row.style.margin = '0';
        row.style.border = '0';
        row.style.whiteSpace = 'inherit';
        row.style.overflowWrap = 'inherit';
        row.style.wordBreak = 'inherit';
        mirror.appendChild(row);
      });

      document.body.appendChild(mirror);
      const rows = Array.from(mirror.children) as HTMLDivElement[];
      rows.forEach((row) => {
        const measured = row.getBoundingClientRect().height;
        heights.push(Math.max(lineHeight, Number.isFinite(measured) ? measured : lineHeight));
      });
      document.body.removeChild(mirror);
    } catch {
      lines.forEach(() => heights.push(lineHeight));
    }

    while (heights.length < targetCount) heights.push(lineHeight);
    return heights.slice(0, targetCount);
  }

  function getLineNumberFromY(textarea: HTMLTextAreaElement, clientY: number) {
    const rect = textarea.getBoundingClientRect();
    const { lineHeight, paddingTop } = getLineMetrics(textarea);
    const y = Math.max(0, clientY - rect.top - paddingTop + textarea.scrollTop);
    const heights = lineRowHeights.length
      ? lineRowHeights
      : Array.from({ length: Math.max(actualLineCount, renderedLineCount) }, () => lineHeight);
    let offset = 0;
    for (let index = 0; index < heights.length; index += 1) {
      offset += Math.max(1, heights[index] || lineHeight);
      if (y < offset) return index + 1;
    }
    return Math.max(1, Math.floor(y / Math.max(1, lineHeight)) + 1);
  }

  function updateRenderedLineCount(textarea = textareaRef.current) {
    const actualCount = getTextLineCount();
    if (!textarea) {
      setRenderedLineCount((previous) => Math.max(previous, actualCount));
      return;
    }
    const { lineHeight, paddingTop } = getLineMetrics(textarea);
    const visibleEndLine = Math.ceil(
      Math.max(0, textarea.scrollTop + textarea.clientHeight - paddingTop) / Math.max(1, lineHeight),
    ) + 2;
    const nextCount = Math.max(actualCount, visibleEndLine);
    setRenderedLineCount((previous) => (previous === nextCount ? previous : nextCount));
  }

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea || !showLineNumbers) {
      setLineRowHeights([]);
      return;
    }
    const targetCount = Math.max(1, actualLineCount, renderedLineCount);
    const nextHeights = measureLogicalLineHeights(textarea, targetCount);
    setLineRowHeights((previous) => (
      shallowEqualNumberArray(previous, nextHeights) ? previous : nextHeights
    ));
  }, [
    draftNote,
    actualLineCount,
    renderedLineCount,
    noteSettings.fontSize,
    noteSettings.lineHeight,
    noteSettings.padding,
    noteSettings.wrap,
    showLineNumbers,
  ]);

  function handleScroll(event: UIEvent<HTMLTextAreaElement>) {
    if (lineGutterRef.current) lineGutterRef.current.scrollTop = event.currentTarget.scrollTop;
    syncColorLayer(event.currentTarget);
    updateRenderedLineCount(event.currentTarget);
  }

  useEffect(() => {
    setRenderedLineCount(actualLineCount);
    window.requestAnimationFrame(() => updateRenderedLineCount());
  }, [directory.id, actualLineCount, noteSettings.fontSize, noteSettings.lineHeight, noteSettings.padding, showLineNumbers]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const observer = new ResizeObserver(() => updateRenderedLineCount(textarea));
    observer.observe(textarea);
    return () => observer.disconnect();
  }, [directory.id, showLineNumbers]);

  function toggleLineNumbers() {
    const next = !showLineNumbers;
    if (noteSettings.lineNumberScope === 'current') {
      setDirectoryNoteLineNumbers(directory.id, next);
      return;
    }
    updateNoteSettings({ showLineNumbers: next });
  }

  function getLineStartFromValue(value: string, lineNumber: number) {
    return getNoteLineStart(value, lineNumber);
  }

  function restoreCaretAfterPatch(caret: number) {
    window.requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      const safe = Math.max(0, Math.min(caret, textarea.value.length));
      textarea.selectionStart = safe;
      textarea.selectionEnd = safe;
    });
  }

  function handleChange(value: string) {
    // v228: 演示模式下便签是只读的，任何输入都不该进草稿（否则遮罩后的文字会被自动保存覆盖正文）。
    if (readOnly) return;
    // v235: 刚敲完一个国际区号（+86 / +852 …）就补上国旗，号码本身不动。
    let nextValue = value;
    let nextCaret: number | null = null;
    if (noteSettings.phoneFlags !== false) {
      const textarea = textareaRef.current;
      const caret = textarea && textarea.value === value ? textarea.selectionStart : value.length;
      const edit = applyDialCodeFlagOnInput(draftRef.current, value, caret);
      if (edit) {
        nextValue = edit.text;
        nextCaret = edit.caret;
      }
    }
    // v236: 正文变了，颜色区间跟着这次编辑平移（先算差值，再写 draft）。
    const previousValue = draftRef.current;
    if (colorRunsRef.current.length) {
      const edit = diffNoteEdits(previousValue, nextValue);
      if (edit) {
        const adjusted = adjustNoteColorRunsForEdit(colorRunsRef.current, edit, nextValue.length);
        setRuns(adjusted);
        scheduleColorPersist();
      }
    }
    setDraftNote(nextValue);
    setSaveStatus('pending');
    draftRef.current = nextValue;
    clearSaveTimer();
    saveTimerRef.current = window.setTimeout(commitDraft, noteSettings.autosaveDelayMs ?? 450);
    if (nextCaret !== null) restoreCaretAfterPatch(nextCaret);
  }

  /** v235: 便签右键「给号码加国旗」—— 一次性把正文里所有 +区号 补上旗。 */
  function annotateDialFlags() {
    setNoteMenu(null);
    if (readOnly) return;
    const result = annotateDialCodeFlags(draftRef.current);
    if (!result.changed) return;
    handleChange(result.text);
  }

  function ensureLineExists(lineNumber: number, textarea = textareaRef.current) {
    if (readOnly) return draftRef.current;
    const target = Math.max(1, Math.round(lineNumber));
    const value = draftRef.current;
    const currentCount = getTextLineCount(value);
    if (currentCount >= target) return value;
    const nextValue = ensureNoteLine(value, target);
    handleChange(nextValue);
    if (textarea && textarea.value.length < nextValue.length) textarea.value = nextValue;
    setRenderedLineCount((previous) => Math.max(previous, target));
    return nextValue;
  }

  function jumpToLine(lineNumber: number, shouldScroll = true) {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const target = Math.max(1, Math.round(lineNumber));
    const nextValue = ensureLineExists(target, textarea);
    const position = getLineStartFromValue(nextValue, target);

    const applyJump = (attempt = 0) => {
      const latest = textareaRef.current;
      if (!latest) return;
      if (latest.value.length < nextValue.length && attempt < 4) {
        window.setTimeout(() => applyJump(attempt + 1), 16);
        return;
      }
      latest.focus({ preventScroll: true });
      const safePosition = Math.max(0, Math.min(position, latest.value.length));
      latest.selectionStart = safePosition;
      latest.selectionEnd = safePosition;
      if (shouldScroll) {
        const { paddingTop } = getLineMetrics(latest);
        const heights = measureLogicalLineHeights(latest, Math.max(target, getTextLineCount(nextValue)));
        const beforeTargetHeight = heights.slice(0, target - 1).reduce((sum, height) => sum + height, 0);
        latest.scrollTop = Math.max(0, beforeTargetHeight - paddingTop);
      }
      if (lineGutterRef.current) lineGutterRef.current.scrollTop = latest.scrollTop;
      updateRenderedLineCount(latest);
    };
    window.requestAnimationFrame(() => applyJump());
  }

  function makeSeparator(char: string | undefined, length: number | undefined, fallback: string) {
    return makeNoteSeparator(char, length, fallback);
  }

  function saveSelectionForMenu(textarea: HTMLTextAreaElement) {
    selectionBeforeMenuRef.current = {
      start: textarea.selectionStart,
      end: textarea.selectionEnd,
      direction: textarea.selectionDirection,
      scrollTop: textarea.scrollTop,
      hadFocus: document.activeElement === textarea,
    };
  }

  function restoreSelectionFromMenu() {
    const textarea = textareaRef.current;
    const selection = selectionBeforeMenuRef.current;
    if (!textarea || !selection) return;
    if (selection.hadFocus) textarea.focus({ preventScroll: true });
    textarea.selectionStart = Math.max(0, Math.min(selection.start, textarea.value.length));
    textarea.selectionEnd = Math.max(0, Math.min(selection.end, textarea.value.length));
    textarea.selectionDirection = selection.direction;
    textarea.scrollTop = selection.scrollTop;
  }

  /** v236: 颜色层跟着 textarea 的滚动和滚动条宽度走，否则长行换行的位置会和正文错开。 */
  function syncColorLayer(textarea = textareaRef.current) {
    const layer = colorLayerRef.current;
    if (!textarea || !layer) return;
    const style = window.getComputedStyle(textarea);
    const paddingRight = Number.parseFloat(style.paddingRight) || (noteSettings.padding ?? 16);
    const scrollbar = Math.max(0, textarea.offsetWidth - textarea.clientWidth);
    layer.style.paddingRight = `${paddingRight + scrollbar}px`;
    layer.style.transform = `translate3d(${-textarea.scrollLeft}px, ${-textarea.scrollTop}px, 0)`;
  }

  useLayoutEffect(() => {
    syncColorLayer();
  });

  /** v236: 右键那一刻算出「要上色的范围」和「现在是不是已经有统一颜色」。 */
  function resolveColorTarget(textarea: HTMLTextAreaElement, lineNumber: number) {
    const value = draftRef.current;
    const selection = selectionBeforeMenuRef.current;
    const start = Math.max(0, Math.min(selection?.start ?? textarea.selectionStart, value.length));
    const end = Math.max(0, Math.min(selection?.end ?? textarea.selectionEnd, value.length));
    if (end > start) {
      const active = colorRunsRef.current.find((run) => run.start <= start && run.end >= end);
      return { colorStart: start, colorEnd: end, colorTarget: 'selection' as const, activeColor: active?.color ?? null };
    }
    const lineStart = getLineStartFromValue(value, lineNumber);
    const newline = value.indexOf('\n', lineStart);
    const lineEnd = newline === -1 ? value.length : newline;
    const active = lineEnd > lineStart
      ? colorRunsRef.current.find((run) => run.start <= lineStart && run.end >= lineEnd)
      : undefined;
    return { colorStart: lineStart, colorEnd: lineEnd, colorTarget: 'line' as const, activeColor: active?.color ?? null };
  }

  function applyNoteColor(color: string) {
    const menu = noteMenu;
    if (readOnly || !menu) {
      setNoteMenu(null);
      return;
    }
    const length = draftRef.current.length;
    if (menu.colorEnd <= menu.colorStart) {
      setNoteMenu(null);
      return;
    }
    const next = applyNoteColorRuns(colorRunsRef.current, menu.colorStart, menu.colorEnd, color, length);
    setNoteMenu(null);
    setRuns(next);
    writeNoteColorRuns(directoryIdRef.current, next, length);
  }

  function clearNoteColor() {
    const menu = noteMenu;
    if (readOnly || !menu) {
      setNoteMenu(null);
      return;
    }
    const length = draftRef.current.length;
    const next = clearNoteColorRuns(colorRunsRef.current, menu.colorStart, menu.colorEnd, length);
    setNoteMenu(null);
    setRuns(next);
    writeNoteColorRuns(directoryIdRef.current, next, length);
  }

  function handleMouseDown(event: MouseEvent<HTMLTextAreaElement>) {
    const textarea = event.currentTarget;
    if (event.button === 2) {
      saveSelectionForMenu(textarea);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    setNoteMenu(null);
    event.stopPropagation();
  }

  function openContextMenu(event: MouseEvent<HTMLTextAreaElement>) {
    event.preventDefault();
    event.stopPropagation();
    const textarea = event.currentTarget;
    if (!selectionBeforeMenuRef.current) saveSelectionForMenu(textarea);
    const lineNumber = getLineNumberFromY(textarea, event.clientY);
    const lineStart = getLineStartFromValue(draftRef.current, lineNumber);
    const colorTarget = resolveColorTarget(textarea, lineNumber);
    setNoteMenu({ x: event.clientX, y: event.clientY, lineStart, ...colorTarget });
    window.requestAnimationFrame(restoreSelectionFromMenu);
  }

  function insertSeparator(separator: string) {
    if (readOnly) {
      setNoteMenu(null);
      return;
    }
    const value = draftRef.current;
    const lineStart = Math.max(
      0,
      Math.min(noteMenu?.lineStart ?? textareaRef.current?.selectionStart ?? value.length, value.length),
    );
    const result = insertNoteSeparatorAtLine(value, lineStart, separator);
    const nextValue = result.value;
    const nextCaret = result.caret;

    setNoteMenu(null);
    handleChange(nextValue);
    window.requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.selectionStart = nextCaret;
      textarea.selectionEnd = nextCaret;
    });
  }

  function handleClick(event: MouseEvent<HTMLTextAreaElement>) {
    if (event.button !== 0) return;
    const textarea = event.currentTarget;
    const clickedLine = getLineNumberFromY(textarea, event.clientY);
    if (clickedLine > getTextLineCount()) {
      event.preventDefault();
      event.stopPropagation();
      jumpToLine(clickedLine, false);
    }
  }

  return {
    noteSettings,
    draftNote,
    /** v228: 真正渲染到 textarea 的正文；演示模式下是遮罩后的前 3 位。 */
    displayNote,
    presentationMode,
    readOnly,
    linkedReadOnly,
    saveStatus,
    showLineNumbers,
    lineNumbers,
    lineRowHeights,
    editorStyle,
    textareaRef,
    lineGutterRef,
    noteMenu,
    toggleLineNumbers,
    jumpToLine,
    handleChange,
    handleScroll,
    commitDraft,
    handleMouseDown,
    handleClick,
    openContextMenu,
    insertSeparator,
    annotateDialFlags,
    colorRuns,
    colorLayerRef,
    applyNoteColor,
    clearNoteColor,
    closeMenu: () => setNoteMenu(null),
    setSeparatorLength: (length: number) => updateNoteSettings({ separatorLength: length }),
    dashSeparator: makeSeparator(noteSettings.dashSeparatorChar, noteSettings.separatorLength, '—'),
    starSeparator: makeSeparator(noteSettings.starSeparatorChar, noteSettings.separatorLength, '*'),
  };
}
