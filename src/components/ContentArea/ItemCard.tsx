import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { Folder, Link2, TerminalSquare, FileIcon, ImageOff, FolderSearch, RefreshCw, Pin, Trash2, Type } from 'lucide-react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { BehaviorSettings, DisplaySettings, ImageCardSize, ShortcutItem } from '../../types';
import { useAppStore } from '../../stores/appStore';
import { whenIconVisible } from '../../lib/iconVisibility';
import { chooseIconResolveCommand, getCachedIcon, isDirectImageSource, resolveIconDataUrl, type IconResolveCommand } from '../../lib/iconCache';
import { clampImageCardSize, layoutImageCrop, resolveImageCardSize, resolveImageCardZoom, resolveImageCrop, stepImageCardZoom } from '../../lib/imageCard';
import { clampTextBoxSize, resolveTextBox, textBoxDisplayName } from '../../lib/textBox';
// v272: 文件夹框卡片 —— type 为 folder 时把卡片展开成一个列出子项的框，边框可拖拽改大小。
import { clampFolderFrameSize, FOLDER_FRAME_LIST_LIMIT, listFolderFrameEntries, resolveFolderFrame } from '../../lib/folderFrame';
import type { MappedEntry } from '../../lib/mappedFolder';
// v228: 演示模式 —— 文本框正文只显示前 3 位（仅遮罩渲染，不动真实内容）。
import { maskPresentationText } from '../../lib/presentationMode';
import type { IconResolveMode, TransferStationSettings } from '../../utils/v16Types';
import { transferStationFolderDropProps } from './ItemCard.drop-patch';
import { uiAlert, uiConfirm } from '../../lib/uiDialog';
import { buildItemTooltip } from '../../lib/itemExperience';
import { getItemCopyPayload, getItemInteractionHint, resolveItemClickAction, type ResolvedItemClickAction } from '../../lib/itemClickActions';
import { writeTextToClipboard } from '../../lib/clipboardText';
import { getSystemDoubleClickTimeMs, primeSystemDoubleClickTime } from '../../lib/doubleClickTiming';
import { showLauncherNotice } from '../../lib/notify';
import { launchHtmlPage, launchShortcutItem, launchTextLink } from '../../lib/launchShortcut';
import { canRelocate, ensureShortcutTarget, relocateShortcut, SHORTCUT_RELOAD_EVENT } from '../../lib/shortcutRecovery';
import { isMirroredItemId } from '../../lib/directoryLinks';
import { isFolderMirrorItemId } from '../../lib/folderMirror';
// v199: 双击图片卡片 → 启动器内放大预览（可缩放、可框选复制图中文字）。
import { openCardPreview, toPreviewSrc } from '../../lib/imagePreview';
import { trackActivePointerReset } from '../../lib/pointerResetHub';
import { RichTextEditor } from '../RichTextEditor';
import { readRichText, renderRichText, type RichTextValue } from '../../lib/richText';
import { shouldOpenTextLink } from '../../lib/textLink';

interface ItemCardProps {
  item: ShortcutItem;
  selected: boolean;
  display: DisplaySettings;
  behavior: BehaviorSettings;
  transferStation: TransferStationSettings;
  /** v148: 相邻组合后的实际渲染色（independent 模式下就是 item.color）。 */
  frameColor?: string;
  /**
   * v286: 「自动填充空位」模式下由网格算出来的绝对坐标。
   * 只有开了自动填充才有值；没有时卡片照旧参与 flex 布局。
   */
  positionStyle?: CSSProperties;
  onContextMenu: (itemId: string, x: number, y: number) => void;
}

const LAUNCH_DEBOUNCE_MS = 500;

/**
 * v188: 图片卡片的八个缩放手柄。
 *
 * 和 HTML 目录卡片是同一套方向约定（n/s/e/w/ne/nw/se/sw），这样两个地方的
 * 拖拽手感完全一致。手柄按下必须 stopPropagation，否则会被卡片自己的
 * pointerdown（排序拖拽 / 单击打开）吃掉。
 */
const IMAGE_HANDLE_DIRS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const;
type ImageHandleDir = (typeof IMAGE_HANDLE_DIRS)[number];
const IMAGE_HANDLE_CURSOR: Record<ImageHandleDir, string> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize'
};

function safeTrim(value: unknown) {
  return typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
}

function shouldResolveIcon(value: string) {
  return Boolean(value) && !isDirectImageSource(value);
}

function canAutoExtractIcon(item: ShortcutItem) {
  return item.type !== 'url' && Boolean(safeTrim(item.path));
}

function getIconResolveTarget(item: ShortcutItem) {
  const customIcon = safeTrim(item.icon);
  if (customIcon) return { value: customIcon, fromItemPath: false };
  if (canAutoExtractIcon(item)) return { value: safeTrim(item.path), fromItemPath: true };
  return { value: '', fromItemPath: false };
}

export function resolveCommand(rawIcon: string, fromItemPath: boolean, mode: IconResolveMode = 'auto'): IconResolveCommand {
  return chooseIconResolveCommand(rawIcon, fromItemPath, mode);
}

function FallbackIcon({ type, size }: { type: ShortcutItem['type']; size: number }) {
  if (type === 'folder') return <Folder size={size} />;
  if (type === 'url') return <Link2 size={size} />;
  if (type === 'command') return <TerminalSquare size={size} />;
  if (type === 'text') return <Type size={size} />;
  return <FileIcon size={size} />;
}

function CardLoadError({ item, message, retry, multiSelect }: {
  item: ShortcutItem; message: string; retry: () => void; multiSelect: boolean;
}) {
  const [picking, setPicking] = useState(false);
  const linked = isMirroredItemId(item.id);
  const canDelete = item.imageSize && !linked && !isFolderMirrorItemId(item.id);
  useEffect(() => {
    function refresh(event: Event) {
      if ((event as CustomEvent<string>).detail === item.id) retry();
    }
    window.addEventListener(SHORTCUT_RELOAD_EVENT, refresh);
    return () => window.removeEventListener(SHORTCUT_RELOAD_EVENT, refresh);
  }, [item.id, retry]);

  async function locate() {
    setPicking(true);
    await relocateShortcut(item);
    setPicking(false);
  }

  async function deleteCard() {
    if (useAppStore.getState().experience.confirmDeleteItems) {
      const confirmed = await uiConfirm('只从启动器移除这张卡片，不会删除原图或独立副本。', `删除「${item.name}」？`, '删除卡片');
      if (!confirmed) return;
    }
    const state = useAppStore.getState();
    if (state.getItemById(item.id) !== item) {
      showLauncherNotice('卡片已变更，未删除。');
      return;
    }
    state.deleteItemsByIds([item.id]);
    showLauncherNotice(`已删除卡片「${item.name}」`);
  }

  return (
    <div className="card-load-error">
      {item.imageSize ? <ImageOff size={25} aria-hidden /> : <FolderSearch size={25} aria-hidden />}
      <span>{linked ? '请在源目录中重新定位' : message}</span>
      {!multiSelect && (
        <div className="card-recovery-actions"
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}>
          <button type="button" onClick={retry} disabled={picking} aria-label="重试" title="重新读取原路径"><RefreshCw size={14} /><span>重试</span></button>
          {canRelocate(item) && <button type="button" className="card-recovery-locate" onClick={() => void locate()} disabled={picking} aria-label="重新定位" title="选择新位置，保留卡片设置"><FolderSearch size={15} /><span>重新定位</span></button>}
          {canDelete && <button type="button" className="card-recovery-delete" onClick={() => void deleteCard()} disabled={picking} aria-label="删除" title="仅删除这张卡片，不删除图片文件"><Trash2 size={14} /><span>删除</span></button>}
        </div>
      )}
    </div>
  );
}

// v272: 点文件夹框里的子项 —— 走 launchHtmlPage（底层同样是 launch_item，只是不记启动次数、不弹提示），
// 因为框里的子项不是内容区里登记过的 ShortcutItem，没有自己的启动配置。
async function openFolderEntry(entry: MappedEntry) {
  try {
    await launchHtmlPage(entry.path);
  } catch (error) {
    console.error(error);
    void uiAlert(`打开失败：${String(error)}`);
  }
}

type FolderListProps = { entries: MappedEntry[] };
const FolderPage = memo(function FolderPage({ entries, start }: FolderListProps & { start: number }) {
  return entries.slice(start, start + FOLDER_FRAME_LIST_LIMIT).map((entry) => (
    <button
      key={entry.path}
      type="button"
      className="folder-frame-item"
      title={entry.path}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void openFolderEntry(entry);
      }}
      onDoubleClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <span className="folder-frame-item-icon">
        {entry.isDir ? <Folder size={13} /> : <FileIcon size={13} />}
      </span>
      <span className="folder-frame-item-name">{entry.name}</span>
    </button>
  ));
});

// 滚动或键盘浏览接近末尾才追加下一批。已显示的条目保留焦点和滚动位置。
function FolderFrameList({ entries }: FolderListProps) {
  const [pages, setPages] = useState(1);
  function showMore() {
    if (pages * FOLDER_FRAME_LIST_LIMIT < entries.length) setPages(pages + 1);
  }
  return (
    <div
      className="folder-frame-body"
      onScroll={({ currentTarget: list }) => {
        if (list.scrollHeight - list.clientHeight - list.scrollTop < 160) showMore();
      }}
      onFocus={({ target, currentTarget }) => {
        if (target === currentTarget.lastElementChild) showMore();
      }}
    >
      {Array.from({ length: pages }, (_, page) => (
        <FolderPage key={page} entries={entries} start={page * FOLDER_FRAME_LIST_LIMIT} />
      ))}
    </div>
  );
}

function ItemCardComponent({ item, selected, display, behavior, transferStation, frameColor, positionStyle, onContextMenu }: ItemCardProps) {
  const selectItem = useAppStore((state) => state.selectItem);
  const selectItemRange = useAppStore((state) => state.selectItemRange);
  const setItemSelectionAnchor = useAppStore((state) => state.setItemSelectionAnchor);
  const clearSelection = useAppStore((state) => state.clearSelection);
  const multiSelectMode = useAppStore((state) => state.multiSelectMode);
  const itemTooltipMode = useAppStore((state) => state.experience.itemTooltipMode);
  const showLaunchCountBadge = useAppStore((state) => state.experience.showLaunchCountBadge);
  // v228: 演示模式从全局设置读，不走 per-directory 的 display 覆盖（那是个全局开关）。
  const presentationMode = useAppStore((state) => state.display.presentationMode === true);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: display.sortMode !== 'custom' || multiSelectMode,
  });
  const sortableListeners = listeners as Record<string, ((event: unknown) => void) | undefined>;
  const cardRef = useRef<HTMLDivElement | null>(null);
  const untrackPointerResetRef = useRef<(() => void) | null>(null);
  const [resourceReady, setResourceReady] = useState(false);
  // v188: 图片卡片 —— 有 imageSize 就说明这张卡要显示图片本身，并且可以拖边改大小。
  const imageSize = resolveImageCardSize(item);
  const isImageCard = imageSize !== null;
  // v193: 文本框卡片 —— type 为 text 时正文就是一段文字，同样能拖边改大小、双击改字。
  const textBox = resolveTextBox(item);
  const isTextBox = textBox !== null;
  // v272: 文件夹框卡片 —— type 为 folder 且带 folderFrame 字段，卡片就变成一张列出目录内容的框。
  const folderFrame = resolveFolderFrame(item);
  const isFolderFrame = folderFrame !== null;
  const updateItem = useAppStore((state) => state.updateItem);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);
  const retry = useCallback(() => setReload((count) => count + 1), []);
  // 拖拽过程中的临时尺寸（图片和文本框共用，松手才落盘）。
  const [liveCardSize, setLiveCardSize] = useState<ImageCardSize | null>(null);
  const liveCardSizeRef = useRef<ImageCardSize | null>(null);
  const [cardResize, setCardResize] = useState<{
    kind: 'image' | 'text' | 'folder';
    dir: ImageHandleDir;
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
  } | null>(null);
  const textBoxRef = useRef(textBox);
  textBoxRef.current = textBox;
  // 松手落盘时要拿到最新的 folderFrame（mode 可能刚被右键改过）。
  const folderFrameRef = useRef(folderFrame);
  folderFrameRef.current = folderFrame;
  const [textEditing, setTextEditing] = useState(false);
  const textEditorRef = useRef<HTMLDivElement | null>(null);
  const textBeforeEditRef = useRef<RichTextValue>({ text: '' });
  const textEditActiveRef = useRef(false);
  const setCardNodeRef = useCallback((node: HTMLDivElement | null) => {
    cardRef.current = node;
    setNodeRef(node);
  }, [setNodeRef]);
  const effectiveLines = item.labelLines ?? display.labelLines;
  const fallbackIconSize = Math.max(28, display.iconSize - 12);
  const pointerDownRef = useRef<{ x: number; y: number; button: number; pointerId: number } | null>(null);
  const singleClickDragTimerRef = useRef<number | null>(null);
  const pendingSingleActionTimerRef = useRef<number | null>(null);
  const pendingSingleActionGenerationRef = useRef(0);
  const pointerStillDownRef = useRef(false);
  const singleClickSortableStartedRef = useRef(false);
  const pointerMovedBeyondClickRef = useRef(false);
  // 单击启动模式下，pointerdown 先不交给 dnd-kit；等确认是拖拽（指针动过阈值或长按到点）时
  // 再回放按下时的那份事件，dnd-kit 才能拿到有效坐标。
  const singleClickPressEventRef = useRef<PointerEvent<HTMLDivElement> | null>(null);
  const launchLockRef = useRef<{ pending: boolean; lastAt: number }>({ pending: false, lastAt: 0 });
  const itemIconMode = display.itemIconResolveMode ?? 'auto';
  const singleClickAction = resolveItemClickAction(item.singleClickAction, 'single', behavior.launchMode);
  const doubleClickAction = resolveItemClickAction(item.doubleClickAction, 'double', behavior.launchMode);
  // v216: 文本框的单击固定是「复制正文」，所以哪怕动作设置解析成 none 也得按「有单击动作」处理，
  // 否则 pointerdown 会立刻交给 dnd-kit，一次普通单击就被当成排序起手。
  const singleClickHasAction = singleClickAction !== 'none' || isTextBox;
  const interactionHint = multiSelectMode
    ? '多选模式：左键选择或取消选择，右键对已选项目执行批量操作'
    : isTextBox
      ? (presentationMode
        ? '演示模式：正文只显示前 3 位；单击复制正文；拖边框或四角可以改大小；右键管理'
        : '单击复制正文；双击直接改字；拖边框或四角可以改大小；右键管理')
      : isImageCard
        ? '双击放大预览，可在预览里框选复制图中的文字；右键管理'
        : getItemInteractionHint(item, behavior.launchMode, display.sortMode === 'custom');
  const iconTarget = useMemo(() => {
    const target = getIconResolveTarget(item);
    const rawIcon = target.value;
    if (!rawIcon) return { rawIcon: '', command: 'get_file_icon' as IconResolveCommand };
    const command = resolveCommand(rawIcon, target.fromItemPath, itemIconMode);
    return { rawIcon, command };
  }, [item.icon, item.path, item.type, itemIconMode]);
  const [resolvedIcon, setResolvedIcon] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (resourceReady || isTextBox || (!isImageCard && !isFolderFrame && !iconTarget.rawIcon)) return;
    return whenIconVisible(cardRef.current, '.content-area', 320, () => setResourceReady(true));
  }, [resourceReady, iconTarget.rawIcon, isImageCard, isTextBox, isFolderFrame]);

  // v228: 演示模式打开时立刻退出行内编辑 —— 此时卡片里已经是遮罩后的文字，
  // 继续编辑（或失焦提交）会把「前 3 位…」当成正文写回 item.textBox.text。
  useEffect(() => {
    if (!presentationMode || !textEditing) return;
    textEditActiveRef.current = false;
    setTextEditing(false);
  }, [presentationMode, textEditing]);

  useEffect(() => {
    const { rawIcon, command } = iconTarget;
    if (isImageCard || isTextBox || isFolderFrame) {
      // 图片卡片显示图片本身、文本框显示文字、文件夹框显示目录内容，都不需要再额外取一次系统图标。
      setResolvedIcon(undefined);
      return;
    }
    if (!rawIcon) {
      setResolvedIcon(undefined);
      return;
    }
    if (!resourceReady) {
      setResolvedIcon(undefined);
      return;
    }
    if (isDirectImageSource(rawIcon)) {
      setResolvedIcon(rawIcon);
      return;
    }

    const cached = getCachedIcon(command, rawIcon);
    if (cached) {
      setResolvedIcon(cached);
      return;
    }

    let cancelled = false;
    // Keep the fallback icon visible while the persistent / native cache resolves.
    setResolvedIcon(undefined);
    resolveIconDataUrl(command, rawIcon)
      .then((dataUrl) => {
        if (!cancelled && dataUrl) setResolvedIcon(dataUrl);
      })
      .catch(() => {
        if (!cancelled && shouldResolveIcon(rawIcon)) setResolvedIcon(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [iconTarget, resourceReady, isImageCard, isTextBox, isFolderFrame]);

  useEffect(() => {
    setLoadError('');
    setImageSrc(null);
    if (!isImageCard || !resourceReady) return;
    const path = safeTrim(item.path);
    if (!path) {
      setLoadError('缺少图片路径');
      return;
    }
    let cancelled = false;
    toPreviewSrc(path)
      .then((src) => {
        if (!cancelled) setImageSrc(src);
      })
      .catch(() => {
        if (!cancelled) setLoadError('无法访问原图');
      });
    return () => {
      cancelled = true;
    };
  }, [resourceReady, isImageCard, isFolderFrame, item.path, reload]);

  // 落盘之后（item.imageSize / item.textBox / item.folderFrame 变了）就丢掉拖拽过程中的临时尺寸，改用真实值。
  useEffect(() => {
    liveCardSizeRef.current = null;
    setLiveCardSize(null);
  }, [
    item.imageSize?.width,
    item.imageSize?.height,
    item.textBox?.width,
    item.textBox?.height,
    item.folderFrame?.width,
    item.folderFrame?.height
  ]);

  // v272: 文件夹框 —— 每次展开、每次切换「子文件夹 / 全部文件」都重新读一遍目录，
  // 这样在资源管理器里新建的文件夹不用重启启动器就能看到。
  const [folderEntries, setFolderEntries] = useState<MappedEntry[] | null>(null);
  useEffect(() => {
    if (!isFolderFrame || !folderFrame || !resourceReady) {
      setFolderEntries(null);
      return;
    }
    let cancelled = false;
    setLoadError('');
    setFolderEntries(null);
    listFolderFrameEntries(item.path, folderFrame.mode)
      .then((entries) => {
        if (!cancelled) setFolderEntries(entries);
      })
      .catch(() => {
        if (!cancelled) setLoadError('无法读取文件夹');
      });
    return () => {
      cancelled = true;
    };
  }, [resourceReady, isFolderFrame, item.path, folderFrame?.mode, reload]);

  // v198: 图片缩放 —— 手势只改框里的图片，卡片的宽高（imageSize）一点不动。
  const savedImageZoom = isImageCard ? resolveImageCardZoom(item) : 1;
  const [liveImageZoom, setLiveImageZoom] = useState<number | null>(null);
  const liveImageZoomRef = useRef<number | null>(null);
  const savedImageZoomRef = useRef(savedImageZoom);
  savedImageZoomRef.current = savedImageZoom;
  const zoomCommitTimerRef = useRef<number | null>(null);
  const zoomHintTimerRef = useRef<number | null>(null);
  const [zoomHintVisible, setZoomHintVisible] = useState(false);

  // 自己落盘的回声不要打断正在进行的连续缩放：值一致就把本地态留着，
  // 只有外部真的改了（右键「还原缩放」之类）才清掉。
  useEffect(() => {
    const live = liveImageZoomRef.current;
    if (live != null && Math.abs(live - savedImageZoom) < 0.001) return;
    liveImageZoomRef.current = null;
    setLiveImageZoom(null);
  }, [savedImageZoom]);

  // 拖拽：监听挂在 window 上，鼠标滑出手柄、甚至滑出卡片都不会丢事件。
  useEffect(() => {
    if (!cardResize) return;
    const resizeKind = cardResize.kind;
    const previousCursor = document.body.style.cursor;
    const previousSelect = document.body.style.userSelect;
    document.body.style.cursor = IMAGE_HANDLE_CURSOR[cardResize.dir];
    document.body.style.userSelect = 'none';

    function handleMove(event: globalThis.PointerEvent) {
      if (!cardResize) return;
      const dx = event.clientX - cardResize.startX;
      const dy = event.clientY - cardResize.startY;
      let width = cardResize.startWidth;
      let height = cardResize.startHeight;
      if (cardResize.dir.includes('e')) width = cardResize.startWidth + dx;
      if (cardResize.dir.includes('w')) width = cardResize.startWidth - dx;
      if (cardResize.dir.includes('s')) height = cardResize.startHeight + dy;
      if (cardResize.dir.includes('n')) height = cardResize.startHeight - dy;
      const next = resizeKind === 'text'
        ? clampTextBoxSize({ width, height })
        : resizeKind === 'folder'
          ? clampFolderFrameSize({ width, height })
          : clampImageCardSize({ width, height });
      liveCardSizeRef.current = next;
      setLiveCardSize(next);
    }

    function handleUp() {
      const size = liveCardSizeRef.current;
      const kind = resizeKind;
      setCardResize(null);
      if (!size) return;
      if (kind === 'text') {
        const current = textBoxRef.current;
        if (current) {
          updateItem(item.id, { textBox: { ...current, width: size.width, height: size.height } });
        }
        return;
      }
      if (kind === 'folder') {
        const current = folderFrameRef.current;
        if (current) {
          updateItem(item.id, { folderFrame: { ...current, width: size.width, height: size.height } });
        }
        return;
      }
      updateItem(item.id, { imageSize: size });
    }

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousSelect;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [cardResize, item.id, updateItem]);

  // v198: Ctrl + 滚轮（触控板双指捏合在 Chromium 里也走带 ctrlKey 的 wheel）缩放框里的图片。
  // 必须用原生监听器 + passive:false，React 的 onWheel 是 passive 的，preventDefault 会被忽略。
  useEffect(() => {
    if (!isImageCard) return;
    const element = cardRef.current;
    if (!element) return;

    const commit = (value: number) => {
      updateItem(item.id, { imageZoom: value > 1 ? value : undefined });
    };

    function handleWheel(event: WheelEvent) {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      event.stopPropagation();
      const base = liveImageZoomRef.current ?? savedImageZoomRef.current;
      const next = stepImageCardZoom(base, event.deltaY);
      if (next === base) return;
      liveImageZoomRef.current = next;
      setLiveImageZoom(next);
      setZoomHintVisible(true);

      // 连续滚动时不要每一下都写配置：停手 220ms 再落盘。
      if (zoomCommitTimerRef.current != null) window.clearTimeout(zoomCommitTimerRef.current);
      zoomCommitTimerRef.current = window.setTimeout(() => {
        zoomCommitTimerRef.current = null;
        commit(next);
      }, 220);
      if (zoomHintTimerRef.current != null) window.clearTimeout(zoomHintTimerRef.current);
      zoomHintTimerRef.current = window.setTimeout(() => setZoomHintVisible(false), 1100);
    }

    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', handleWheel);
      // 卡片被换掉 / 卸载时把还没落盘的那一档写下去，免得最后一下滚轮白滚。
      if (zoomCommitTimerRef.current != null) {
        window.clearTimeout(zoomCommitTimerRef.current);
        zoomCommitTimerRef.current = null;
        const pending = liveImageZoomRef.current;
        if (pending != null) commit(pending);
      }
    };
  }, [isImageCard, item.id, updateItem]);

  const stationDropProps = transferStation?.dragToShortcutFolders === false ? {} : transferStationFolderDropProps(item);

  // v188/v193/v272: 图片卡片、文本框、文件夹框都用自己记住的宽高（拖拽过程中先用临时值，松手才落盘）。
  const effectiveImageSize = isImageCard ? (liveCardSize ?? imageSize) : null;
  const effectiveTextBoxSize = isTextBox ? (liveCardSize ?? textBox) : null;
  const effectiveFolderFrameSize = isFolderFrame ? (liveCardSize ?? folderFrame) : null;
  const effectiveCardSize = effectiveImageSize ?? effectiveTextBoxSize ?? effectiveFolderFrameSize;
  // v198: 图片本体的缩放（框不动，只放大/缩小框里的那张图）。
  const effectiveImageZoom = isImageCard ? (liveImageZoom ?? savedImageZoom) : 1;

  // v229: 缩略图框选 —— 卡片只画「框选那块」，并让它铺满卡片。
  // 盒子尺寸用 ResizeObserver 实测（卡片被拖大拖小时跟着变），图片自然尺寸从 onLoad 拿；
  // 两者都齐了才算得出布局，缺一个就先按整张图铺，不会画出空白卡片。
  const imageCrop = isImageCard ? resolveImageCrop(item) : null;
  const imageCropKey = imageCrop
    ? `${imageCrop.x},${imageCrop.y},${imageCrop.width},${imageCrop.height}`
    : '';
  const imageBoxRef = useRef<HTMLDivElement | null>(null);
  const [imageBoxSize, setImageBoxSize] = useState<{ width: number; height: number } | null>(null);
  const [imageNaturalSize, setImageNaturalSize] = useState<{ width: number; height: number } | null>(null);

  // 换图（或路径变了）就重测自然尺寸。
  useEffect(() => {
    setImageNaturalSize(null);
  }, [imageSrc]);

  useEffect(() => {
    if (!imageBoxRef.current) return;
    if (!imageCropKey || !resourceReady) {
      setImageBoxSize(null);
      return;
    }
    const element = imageBoxRef.current;
    const measure = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      setImageBoxSize(width > 0 && height > 0 ? { width, height } : null);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [resourceReady, imageCropKey, effectiveCardSize?.width, effectiveCardSize?.height]);

  const imageCropLayout = imageCrop ? layoutImageCrop(imageCrop, imageNaturalSize, imageBoxSize) : null;

  // 拖左边 / 上边时，卡片在 flex 流里的位置不会动，只靠改变宽高会让「被拖的那条边」
  // 往反方向跑。所以边拖边补一个平移量，让那条边始终黏在光标上；松手时平移归零
  // （卡片回到正常流位置，尺寸已经变大，邻居按 flex 重新排列）。
  const liveOffset = cardResize && liveCardSize
    ? {
      x: cardResize.dir.includes('w') ? cardResize.startWidth - liveCardSize.width : 0,
      y: cardResize.dir.includes('n') ? cardResize.startHeight - liveCardSize.height : 0
    }
    : null;

  const style = {
    transform: CSS.Transform.toString(transform) ?? (liveOffset ? `translate(${liveOffset.x}px, ${liveOffset.y}px)` : undefined),
    transition,
    '--label-lines': effectiveLines,
    '--label-chars': display.charsPerLine,
    // v179: 项目名称字号 = 项目字号 × 全局字号缩放（0.8–1.5）。
    '--label-font-size': Math.round(display.fontSize * (display.fontScale ?? 1) * 100) / 100,
    // v147: 项目自定义颜色通过 CSS 变量注入，由 ItemCard.css 画成彩色框。
    // v148: frameColor 已经是「相邻组合」算完的最终颜色。
    ...(frameColor ? { '--item-accent': frameColor } : {}),
    ...(effectiveCardSize ? { width: `${effectiveCardSize.width}px`, height: `${effectiveCardSize.height}px` } : {}),
    // v286: 自动填充模式下的绝对坐标；放最后，保证 left/top 不会被上面的规则覆盖。
    ...positionStyle
  } as CSSProperties;

  /** v188/v193: 手柄按下 —— 必须抢在卡片自己的 pointerdown 之前拦下来。 */
  function startCardResize(event: PointerEvent<HTMLSpanElement>, dir: ImageHandleDir) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const base = effectiveCardSize;
    if (!base) return;
    liveCardSizeRef.current = base;
    setCardResize({
      kind: isTextBox ? 'text' : isFolderFrame ? 'folder' : 'image',
      dir,
      startX: event.clientX,
      startY: event.clientY,
      startWidth: base.width,
      startHeight: base.height
    });
  }

  useEffect(() => {
    primeSystemDoubleClickTime();
  }, []);

  async function launch(asAdmin = false) {
    const now = Date.now();
    if (launchLockRef.current.pending || now - launchLockRef.current.lastAt < LAUNCH_DEBOUNCE_MS) return;
    launchLockRef.current = { pending: true, lastAt: now };
    try {
      await launchShortcutItem(item, asAdmin);
    } catch (error) {
      console.error(error);
      void uiAlert(`启动失败：${String(error)}`);
    } finally {
      launchLockRef.current.pending = false;
    }
  }

  /** v290: Ctrl+点击文本框里的链接 —— 直接交给系统 / 指定浏览器打开，不走卡片复制。 */
  async function openTextLink(href: string) {
    try {
      await launchTextLink(href, item);
    } catch (error) {
      console.error('open text link failed', error);
      void uiAlert(`打开链接失败：${String(error)}`);
    }
  }

  /** v193: 进入行内编辑 —— 双击文本框 / 单击「打开」都走这里。 */
  function beginTextEdit() {
    const box = textBoxRef.current;
    // v228: 演示模式下卡片上是遮罩后的文字，进去编辑会把「前 3 位…」当成正文存回去。
    if (!box || textEditing || presentationMode) {
      if (box && presentationMode) showLauncherNotice('演示模式下不能改字：先到「设置 → 界面」关掉演示模式');
      return;
    }
    cancelPendingSingleAction();
    textBeforeEditRef.current = { text: box.text, html: box.html };
    textEditActiveRef.current = true;
    setTextEditing(true);
    window.setTimeout(() => {
      const node = textEditorRef.current;
      if (!node) return;
      try {
        node.focus();
        const range = document.createRange();
        range.selectNodeContents(node);
        range.collapse(false);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      } catch {
        // 某些 WebView 组合下选区 API 会抛，能聚焦就够了。
      }
    }, 0);
  }

  /** 失焦 / Ctrl+Enter：把编辑后的文字落盘。 */
  function commitTextEdit() {
    if (!textEditActiveRef.current || presentationMode) return;
    textEditActiveRef.current = false;
    const node = textEditorRef.current;
    const next = node ? readRichText(node) : textBeforeEditRef.current;
    const nextText = next.text;
    setTextEditing(false);
    const box = textBoxRef.current;
    if (!box || (nextText === box.text && next.html === box.html)) return;
    updateItem(item.id, {
      textBox: { ...box, ...next },
      // 名称还是上一段正文（或新建时的「文本框」）时跟着改，用户自己起过名字就不动它。
      ...(item.name === '文本框' || item.name === textBoxDisplayName(box.text)
        ? { name: textBoxDisplayName(nextText) }
        : {})
    });
  }

  function cancelTextEdit() {
    const node = textEditorRef.current;
    textEditActiveRef.current = false;
    if (node) renderRichText(node, textBeforeEditRef.current);
    setTextEditing(false);
    node?.blur();
  }

  /** v199: 打开图片放大预览。没有 imageSrc 时补一次协议作用域授权，再走 asset 地址。 */
  async function openPreview() {
    const path = safeTrim(item.path);
    if (!path) return;
    try {
      if (!await ensureShortcutTarget(item)) {
        retry();
        return;
      }
      if (loadError) retry();
      await openCardPreview(item, useAppStore.getState().getActiveDirectory());
    } catch (error) {
      showLauncherNotice(`打不开预览：${String(error)}`);
    }
  }

  async function executeClickAction(action: ResolvedItemClickAction) {
    if (action === 'none') return;
    if (action === 'open') {
      if (textBoxRef.current) {
        beginTextEdit();
        return;
      }
      await launch(false);
      return;
    }
    const payload = getItemCopyPayload(item, action);
    if (!payload || !payload.text) {
      showLauncherNotice(textBoxRef.current
        ? '文本框里还没有字：双击写成字之后就能单击复制'
        : '当前项目没有可复制的内容');
      return;
    }
    try {
      await writeTextToClipboard(payload.text);
      showLauncherNotice(`已复制${payload.label}：${item.name}`);
    } catch (error) {
      console.error('copy item click action failed', error);
      void uiAlert(`复制失败：${String(error)}`);
    }
  }

  function cancelPendingSingleAction() {
    pendingSingleActionGenerationRef.current += 1;
    if (pendingSingleActionTimerRef.current !== null) {
      window.clearTimeout(pendingSingleActionTimerRef.current);
      pendingSingleActionTimerRef.current = null;
    }
  }

  function scheduleSingleAction(action: ResolvedItemClickAction) {
    cancelPendingSingleAction();
    const generation = pendingSingleActionGenerationRef.current;
    void getSystemDoubleClickTimeMs().then((systemDelay) => {
      if (generation !== pendingSingleActionGenerationRef.current) return;
      const delay = Math.max(220, Math.min(1050, systemDelay + 28));
      pendingSingleActionTimerRef.current = window.setTimeout(() => {
        pendingSingleActionTimerRef.current = null;
        if (generation !== pendingSingleActionGenerationRef.current) return;
        void executeClickAction(action);
      }, delay);
    });
  }

  function getSingleClickTolerance() {
    return Math.max(2, Math.min(28, Math.round(behavior.itemDragTolerance ?? 10)));
  }

  function wasPointerDrag(start: { x: number; y: number } | null, event: { clientX: number; clientY: number }) {
    if (!start) return true;
    const threshold = singleClickHasAction ? getSingleClickTolerance() : 6;
    return Math.hypot(event.clientX - start.x, event.clientY - start.y) > threshold;
  }

  function clearSingleClickDragTimer() {
    if (singleClickDragTimerRef.current !== null) {
      window.clearTimeout(singleClickDragTimerRef.current);
      singleClickDragTimerRef.current = null;
    }
  }

  function resetPressState(pointerId?: number) {
    const start = pointerDownRef.current;
    if (pointerId !== undefined && start && start.pointerId !== pointerId) return;
    untrackPointerResetRef.current?.();
    untrackPointerResetRef.current = null;
    clearSingleClickDragTimer();
    pointerStillDownRef.current = false;
    pointerDownRef.current = null;
    pointerMovedBeyondClickRef.current = false;
    singleClickSortableStartedRef.current = false;
    singleClickPressEventRef.current = null;
  }

  useEffect(() => () => {
    untrackPointerResetRef.current?.();
    untrackPointerResetRef.current = null;
    clearSingleClickDragTimer();
    cancelPendingSingleAction();
  }, []);

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    // 多选模式只负责切换选中状态，不触发项目原本的单击/双击动作。
    event.stopPropagation();
    if (multiSelectMode) return;
    // v254: 与父目录 / 子目录同一套键位 —— Shift 连选、Ctrl 追加选。
    // pointerup 里带修饰键的按下会被跳过（不启动项目），所以选择在这里落地。
    if (event.shiftKey && !event.altKey) {
      selectItemRange(item.id);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      selectItem(item.id, true);
      return;
    }
    // 普通左键同时清掉旧选择，避免残留蓝色状态造成歧义；
    // 但要记住这张卡，下一次 Shift 连选才有起点。
    clearSelection();
    setItemSelectionAnchor(item.id);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (multiSelectMode) {
      cancelPendingSingleAction();
      resetPressState();
      if (event.button === 0) {
        // 多选不需要等待 pointerup / 双击判定：按下一次就立即切换选中状态。
        event.preventDefault();
        event.stopPropagation();
        selectItem(item.id, true);
      }
      return;
    }
    pointerDownRef.current = { x: event.clientX, y: event.clientY, button: event.button, pointerId: event.pointerId };
    pointerStillDownRef.current = true;
    untrackPointerResetRef.current?.();
    untrackPointerResetRef.current = trackActivePointerReset(() => resetPressState());
    pointerMovedBeyondClickRef.current = false;
    singleClickSortableStartedRef.current = false;
    singleClickPressEventRef.current = null;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Some WebView / device combinations do not support capture for every pointer.
    }
  }

  /** 把按下时的那份 pointerdown 回放给 dnd-kit：只有它才带得出正确的起始坐标。 */
  function startSingleClickSortableDrag() {
    const pressEvent = singleClickPressEventRef.current;
    if (!pressEvent || singleClickSortableStartedRef.current) return;
    singleClickSortableStartedRef.current = true;
    clearSingleClickDragTimer();
    sortableListeners.onPointerDown?.(pressEvent);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = pointerDownRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    if (!wasPointerDrag(start, event)) return;
    pointerMovedBeyondClickRef.current = true;
    // 单击启动模式下，用户一旦真的把指针拖出点击容差，意图就是排序而不是单击。
    // 这时立刻接入 dnd-kit，否则必须按住不动等满长按时间才拖得动 —— 正常的
    // 「按下即拖」会完全没有反应，看起来就是「项目之间拖不动」。
    if (singleClickHasAction) startSingleClickSortableDrag();
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = pointerDownRef.current;
    const sortableAlreadyStarted = singleClickSortableStartedRef.current;
    clearSingleClickDragTimer();
    pointerStillDownRef.current = false;
    pointerDownRef.current = null;
    singleClickPressEventRef.current = null;
    if (!start || start.pointerId !== event.pointerId) return;
    const modified = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
    const dragged = sortableAlreadyStarted || pointerMovedBeyondClickRef.current || wasPointerDrag(start, event) || isDragging;
    if (multiSelectMode) {
      cancelPendingSingleAction();
      if (event.button === 0 && !dragged) {
        event.stopPropagation();
        selectItem(item.id, true);
      }
      return;
    }
    // v216: 文本框单击 = 复制正文（复制走「文本内容」这一路，和右键菜单的「复制」同源），
    // 双击 = 改字。双击要进编辑，所以单击得等满一个系统双击窗口再复制，
    // 否则一次双击会先复制一次、再跳进编辑；handleDoubleClick 里会把待复制的那次取消掉。
    if (textBoxRef.current) {
      // 正在改字时点卡片空白（内边距）只当失焦保存，不再顺手复制一次。
      if (event.button !== 0 || modified || dragged || textEditing) return;
      event.stopPropagation();
      scheduleSingleAction('copy-path');
      return;
    }

    if (event.button !== 0 || modified || dragged || singleClickAction === 'none') return;
    event.stopPropagation();

    // 当单击和双击都配置了动作时，等待 Windows 当前的双击时间。
    // 这样双击不会先执行一次单击复制，再覆盖成双击复制。
    if (doubleClickAction !== 'none' || isImageCard) {
      scheduleSingleAction(singleClickAction);
      return;
    }

    cancelPendingSingleAction();
    // 让 dnd-kit 的 document pointerup 先完成清理，再执行复制/打开动作。
    window.setTimeout(() => void executeClickAction(singleClickAction), 60);
  }

  function handlePointerCancel(event: PointerEvent<HTMLDivElement>) {
    resetPressState(event.pointerId);
  }

  function handleDoubleClick(event: MouseEvent<HTMLDivElement>) {
    cancelPendingSingleAction();
    event.preventDefault();
    event.stopPropagation();
    if (multiSelectMode) return;
    const modified = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
    if (event.button !== 0 || modified || isDragging) return;
    // 文本框：双击就是改字，不受单击/双击动作设置影响（单击则由上面那条走「复制正文」）。
    if (textBoxRef.current) {
      beginTextEdit();
      return;
    }
    // v199: 图片卡片双击固定进放大预览，不再交给「双击动作」设置 ——
    // 看图 / 取字是这个操作唯一的意图，用系统看图程序可以从右键菜单走。
    if (isImageCard) {
      void openPreview();
      return;
    }
    if (doubleClickAction === 'none') return;
    void executeClickAction(doubleClickAction);
  }

  function handleContext(event: MouseEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (multiSelectMode) {
      if (!selected) selectItem(item.id, true);
    } else if (event.ctrlKey || event.metaKey) {
      selectItem(item.id, true);
    } else {
      // v254: 右键落在多选集合里就保持整组不动（资源管理器口径），否则收敛到这一张。
      const picked = useAppStore.getState().selectedItemIds;
      if (!(selected && picked.length > 1)) selectItem(item.id, false);
    }
    onContextMenu(item.id, event.clientX, event.clientY);
  }

  // v228: 演示模式下，悬浮提示和 aria-label 也不能漏正文 ——
  // 文本框项目的 item.name 本身就是「正文首行（最多 24 字）」，得一起遮。
  const presentationLabel = isTextBox && presentationMode && textBox
    ? (maskPresentationText(textBox.text) || '文本框')
    : item.name;
  const cardTooltip = isTextBox && presentationMode && textBox && itemTooltipMode !== 'off'
    ? [
      presentationLabel,
      itemTooltipMode === 'details' && (item.launchCount ?? 0) > 0 ? `启动次数：${item.launchCount}` : ''
    ].filter(Boolean).join('\n')
    : buildItemTooltip(item, itemTooltipMode);

  return (
    <div
      ref={setCardNodeRef}
      style={style}
      className={`item-card ${selected ? 'selected' : ''} ${isDragging ? 'dragging' : ''} ${item.pinned ? 'pinned' : ''} ${multiSelectMode ? 'multi-select-item' : ''} ${display.showFullItemName ? 'full-item-name' : ''} ${frameColor ? 'has-custom-color' : ''} ${isImageCard ? 'image-card' : ''} ${cardResize ? 'image-card-resizing' : ''} ${isTextBox ? 'text-card' : ''} ${textEditing ? 'text-card-editing' : ''} ${cardResize?.kind === 'text' ? 'text-card-resizing' : ''} ${isFolderFrame ? 'folder-card' : ''} ${cardResize?.kind === 'folder' ? 'folder-card-resizing' : ''}`}
      title={[
        cardTooltip,
        interactionHint,
        isImageCard ? '拖拽卡片边框或四角可以调整卡片大小；Ctrl + 滚轮（或双指捏合）只缩放框里的图片，框不动' : '',
        isFolderFrame ? '拖拽卡片边框或四角可以调整卡片大小；框里列的是这个文件夹的内容，点一下就打开' : ''
      ].filter(Boolean).join('\n')}
      data-item-id={item.id}
      aria-selected={selected}
      aria-label={`${presentationLabel}，${interactionHint}`}
      data-launch-mode={behavior.launchMode}
      {...attributes}
      {...listeners}
      {...stationDropProps}
      onClick={handleClick}
      onPointerDown={(event) => {
        handlePointerDown(event);
        if (event.button !== 0 || multiSelectMode) return;

        if (!singleClickHasAction) {
          sortableListeners.onPointerDown?.(event);
          return;
        }

        // 单击启动模式：先不把 pointerdown 交给 dnd-kit，免得一次普通单击被当成排序。
        // 之后有两条通道进入拖拽：指针拖出点击容差（handlePointerMove），
        // 或者按住达到设置的长按时间（下面这个定时器）。
        const expectedPointerId = event.pointerId;
        singleClickPressEventRef.current = event;
        clearSingleClickDragTimer();
        singleClickDragTimerRef.current = window.setTimeout(() => {
          const start = pointerDownRef.current;
          if (!pointerStillDownRef.current || !start || start.pointerId !== expectedPointerId || start.button !== 0) return;
          startSingleClickSortableDrag();
        }, Math.max(80, Math.min(1200, Math.round(behavior.itemDragLongPressMs ?? 220))));
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={(event) => { if (!pointerStillDownRef.current) resetPressState(event.pointerId); }}
      onDoubleClick={handleDoubleClick}
      onContextMenu={handleContext}
    >
      {item.pinned && <span className="item-pin-badge" title="固定项目"><Pin size={11} fill="currentColor" /></span>}
      {showLaunchCountBadge && (item.launchCount ?? 0) > 0 && (
        <span className="item-launch-count-badge" title={`已启动 ${item.launchCount} 次`}>{item.launchCount}</span>
      )}
      {isImageCard && zoomHintVisible && (
        <span className="image-card-zoom-badge" aria-hidden>{Math.round(effectiveImageZoom * 100)}%</span>
      )}
      {isTextBox && textBox ? (
        <RichTextEditor
          ref={textEditorRef}
          className="text-card-body"
          value={presentationMode ? { text: maskPresentationText(textBox.text) } : textBox}
          style={{ fontSize: textBox.fontSize ?? 15, textAlign: textBox.align ?? 'left' }}
          editable={textEditing && !presentationMode}
          onPointerDown={(event) => {
            const href = shouldOpenTextLink(event);
            if (href) {
              // 在卡片 pointerdown（会 setPointerCapture 并接管点击）之前拦住：
              // 不启动排序/选择，也不让 WebView 自己跳转。
              event.preventDefault();
              event.stopPropagation();
              void openTextLink(href);
              return;
            }
            if (textEditing) event.stopPropagation();
          }}
          onClick={(event) => {
            if (shouldOpenTextLink(event)) {
              event.preventDefault();
              event.stopPropagation();
              return;
            }
            if ((event.target as HTMLElement).closest('a')) event.preventDefault();
            if (textEditing) event.stopPropagation();
          }}
          onBlur={commitTextEdit}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              cancelTextEdit();
              return;
            }
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              event.stopPropagation();
              commitTextEdit();
            }
          }}
        />
      ) : (
        <div className="item-edit-name">
          {isImageCard ? (
            <div className="item-icon item-image-box" ref={imageBoxRef}>
              {loadError ? <CardLoadError item={item} message={loadError} retry={retry} multiSelect={multiSelectMode} /> : imageSrc
                ? (
                  <img
                    className={`item-image-photo ${effectiveImageZoom !== 1 && !imageCropLayout ? 'image-card-zoomed' : ''} ${imageCropLayout ? 'image-card-cropped' : ''}`}
                    src={imageSrc}
                    alt=""
                    draggable={false}
                    loading="lazy"
                    decoding="async"
                    style={imageCropLayout
                      // v229: 框选缩略图 —— 位置尺寸都是 layoutImageCrop 算好的 px，
                      // object-fit 不参与（宽高比已经和原图一致，fill 不会变形）。
                      ? {
                        width: `${imageCropLayout.width}px`,
                        height: `${imageCropLayout.height}px`,
                        left: `${imageCropLayout.left}px`,
                        top: `${imageCropLayout.top}px`,
                        objectFit: 'fill' as const
                      }
                      : {
                        objectFit: item.imageFit === 'contain' ? 'contain' as const : 'cover' as const,
                        ...(effectiveImageZoom !== 1 ? { transform: `scale(${effectiveImageZoom})` } : {})
                      }}
                    onLoad={(event) => {
                      if (imageCropLayout) return;
                      const { naturalWidth, naturalHeight } = event.currentTarget;
                      if (naturalWidth > 0 && naturalHeight > 0) {
                        setImageNaturalSize({ width: naturalWidth, height: naturalHeight });
                      }
                    }}
                    onError={() => { setImageSrc(null); setLoadError('图片加载失败'); }}
                  />
                )
                : null}
            </div>
          ) : isFolderFrame ? null : (
            <div className="item-icon">
              {resolvedIcon ? <img src={resolvedIcon} alt="" draggable={false} loading="lazy" decoding="async" /> : <FallbackIcon type={item.type} size={fallbackIconSize} />}
            </div>
          )}
          {isFolderFrame && folderFrame ? (
            folderEntries?.length && !loadError ? <FolderFrameList entries={folderEntries} /> : (
              <div className="folder-frame-body">
                {loadError ? (
                  <CardLoadError item={item} message={loadError} retry={retry} multiSelect={multiSelectMode} />
                ) : folderEntries === null ? (
                  <div className="folder-frame-hint">正在读取…</div>
                ) : (
                  <div className="folder-frame-hint">{folderFrame.mode === 'folders' ? '没有子文件夹' : '这个文件夹是空的'}</div>
                )}
              </div>
            )
          ) : null}
          <div className="item-label">{item.name}</div>
        </div>
      )}
      {(isImageCard || isTextBox || isFolderFrame) && IMAGE_HANDLE_DIRS.map((dir) => (
        <span
          key={dir}
          className={`image-card-handle image-drag-${dir}`}
          aria-hidden
          onPointerDown={(event) => startCardResize(event, dir)}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
        />
      ))}
    </div>
  );
}

function areItemCardPropsEqual(previous: ItemCardProps, next: ItemCardProps) {
  return previous.item === next.item
    && previous.selected === next.selected
    && previous.frameColor === next.frameColor
    && previous.positionStyle?.left === next.positionStyle?.left
    && previous.positionStyle?.top === next.positionStyle?.top
    && previous.onContextMenu === next.onContextMenu
    && previous.transferStation.dragToShortcutFolders === next.transferStation.dragToShortcutFolders
    && previous.display.sortMode === next.display.sortMode
    && previous.display.labelLines === next.display.labelLines
    && previous.display.showFullItemName === next.display.showFullItemName
    && previous.display.iconSize === next.display.iconSize
    && previous.display.itemIconResolveMode === next.display.itemIconResolveMode
    && previous.display.charsPerLine === next.display.charsPerLine
    && previous.display.fontSize === next.display.fontSize
    && (previous.display.fontScale ?? 1) === (next.display.fontScale ?? 1)
    && previous.behavior.launchMode === next.behavior.launchMode
    && previous.behavior.itemDragTolerance === next.behavior.itemDragTolerance
    && previous.behavior.itemDragLongPressMs === next.behavior.itemDragLongPressMs;
}

export const ItemCard = memo(ItemCardComponent, areItemCardPropsEqual);
