import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import clsx from 'clsx';
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Maximize,
  Minus,
  Plus,
  SquareDashedMousePointer,
  X,
} from 'lucide-react';
import { useImageViewerStore } from '../../stores/imageViewerStore';
import { useAppStore } from '../../stores/appStore';
import { clampImageCropRect } from '../../lib/imageCard';
import { normalizeQuickerOcr, quickerOcrReady } from '../../lib/quickerOcr';
import {
  buildTextLayer,
  charIndexAt,
  isPointInImage,
  lineCharRange,
  nearestCharIndex,
  rectFromPoints,
  selectionRects,
  selectionText,
  wordCharRange,
  type NormalizedRect,
  type OcrResult,
  type Point,
} from '../../lib/ocrSelection';
import {
  DOUBLE_CLICK_ZOOM,
  MIN_ZOOM,
  MAX_ZOOM,
  ZOOM_STEP,
  clampZoom,
  cropFromRect,
  defaultFrameSize,
  focusGeometry,
  focusPanLimits,
  frameAround,
  frameResizeHandleAt,
  frameRectIsUseful,
  isPannable,
  moveFrameRect,
  rectFromCrop,
  resizeFrameRect,
  stageCursor,
  zoomFromWheel,
  type FocusGeometry,
  type FrameResizeHandle,
  type Size,
} from '../../lib/imageViewerGesture';
import { writeTextToClipboard } from '../../lib/clipboardText';
import { putImageOnClipboard, readClipboardText } from '../../lib/clipboardImage';
import { copiedTextNotice, isPreviewTitleDrag } from '../../lib/imageViewerInteraction';
import { showLauncherNotice } from '../../lib/notify';
import './ImageViewer.css';

/** 图被拖出视口时还能拽回来这么多像素。 */
const PAN_MARGIN = 72;

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** 两个归一化框是不是同一个（容差比 1px 还小，够判「有没有被拖动过」）。 */
function sameFrame(a: NormalizedRect, b: NormalizedRect): boolean {
  const eps = 0.0005;
  return Math.abs(a.left - b.left) < eps
    && Math.abs(a.top - b.top) < eps
    && Math.abs(a.right - b.right) < eps
    && Math.abs(a.bottom - b.bottom) < eps;
}

interface DragState {
  /** `none` = 按在图上但什么也不拖：既不选字也不平移（1× 时、或没按 Alt 的放大状态）。
   *  v207 起框选不再走这里的 `frame` 分支 —— 它改成「点一下定起点、鼠标自己跟着走」。
   *  v230 新增 `move-frame`：框定下之后按住框里拖 = 整块挪位置。
   *  v231 新增 `draw-frame`：按住拖出框，松手即定；只点不拖就直接落一个默认大小的框。 */
  mode: 'pan' | 'select' | 'resize-frame' | 'move-frame' | 'draw-frame' | 'none';
  startX: number;
  startY: number;
  panX: number;
  panY: number;
  moved: boolean;
  handle?: FrameResizeHandle;
  /** `move-frame` 的起点矩形（归一化），位移都相对它算。 */
  frame?: NormalizedRect;
}

export function ImageViewer() {
  const open = useImageViewerStore((state) => state.open);
  const entries = useImageViewerStore((state) => state.entries);
  const index = useImageViewerStore((state) => state.index);
  const close = useImageViewerStore((state) => state.close);
  const step = useImageViewerStore((state) => state.step);
  const entry = entries[index];

  const viewerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const copyingRef = useRef(false);
  const copyQueueRef = useRef<Promise<void>>(Promise.resolve());
  const copyOperationRef = useRef(0);
  const noticeSequenceRef = useRef(0);
  const [previewNotice, setPreviewNotice] = useState<{ id: number; message: string } | null>(null);
  /** 正在拖的框：放 ref 里是因为 pointerup 要读最后一帧的框，state 可能还没提交。 */
  const frameRectRef = useRef<NormalizedRect | null>(null);
  /**
   * v230：这个项目**已经存下来**的缩略图框。
   *
   * 和 `frameRectRef` 是两件事：那个是手上正在画的框，这个是磁盘上生效的那个。
   * 再次点「框选」时用它把框画出来（修改位置），取消修改时也用它把框恢复回去。
   */
  const savedCropRef = useRef<NormalizedRect | null>(null);
  /**
   * v207：框选的左上角。点一下就落在这里，之后鼠标走到哪右下角就跟到哪 ——
   * 不需要一直按住鼠标（按住拖一整个屏幕的图很容易中途松手）。
   */
  const frameAnchorRef = useRef<Point | null>(null);
  /** 框已经定下后，拖边/角调整时的视觉状态。 */
  const frameEditingRef = useRef(false);
  /** 框选几何的真值，`clampPan` / 缩放都要在事件里同步读它。 */
  const focusViewRef = useRef<FocusGeometry | null>(null);

  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const [ocr, setOcr] = useState<OcrResult | null>(null);
  const [ocrRunning, setOcrRunning] = useState(false);
  // v205：选区不再是「一个矩形」，而是文字层里两个**元素下标**。
  // 这样跨行、空格、字间没框的符号全都自动正确 —— 取文本就是一次 slice。
  const [selection, setSelection] = useState<{ anchor: number; focus: number } | null>(null);
  const [imageError, setImageError] = useState(false);
  // v204：框选。`framing` = 正在等用户拖一块出来；`focus` = 只显示框内那块。
  const [framing, setFraming] = useState(false);
  const [frameRect, setFrameRect] = useState<NormalizedRect | null>(null);
  const [frameEditing, setFrameEditing] = useState(false);
  const [frameHoverHandle, setFrameHoverHandle] = useState<FrameResizeHandle | null>(null);
  const [focus, setFocus] = useState<NormalizedRect | null>(null);
  const [focusView, setFocusView] = useState<FocusGeometry | null>(null);

  // 缩放/平移的「真值」存在 ref 里：滚轮事件比 React 提交快得多，
  // 只用 state 的话同一帧里的几格滚轮会各自基于同一个旧 zoom 计算，
  // 滚半天只放大一档 —— 这就是上一版滚轮像没反应的原因。
  const zoomRef = useRef(MIN_ZOOM);
  const panRef = useRef({ x: 0, y: 0 });
  /** 递增后会让尚未完成的 OCR 结果只缓存、不再抢回当前交互模式。 */
  const ocrRequestRef = useRef(0);
  const ocrSessionRef = useRef(0);
  const previewOpenRef = useRef(open);
  previewOpenRef.current = open;
  /**
   * v232：已经替哪张图跑过一次取字。
   * Quicker 那一档成功后不写 `ocr`（它只有纯文本、没有字符框），
   * 自动取字的 effect 会一直觉得「还没识别过」而反复重跑 —— 用这张表的路径兜住。
   */
  const ocrTriedRef = useRef<string | null>(null);
  const entryPathRef = useRef<string | undefined>(entry?.path);
  entryPathRef.current = entry?.path;

  const layer = useMemo(() => buildTextLayer(ocr), [ocr]);
  /** 归一化坐标把 x/y 压到同一段 0..1，算距离时得把横向差异还原成纵向的比例。 */
  const aspect = ocr && ocr.height > 0 ? ocr.width / ocr.height : 1;
  const highlightRects = useMemo(
    () => (layer && selection ? selectionRects(layer, selection.anchor, selection.focus) : []),
    [layer, selection],
  );
  const selectedText = useMemo(
    () => (layer && selection ? selectionText(layer, selection.anchor, selection.focus) : ''),
    [layer, selection],
  );

  const notifyPreview = useCallback((message: string) => {
    setPreviewNotice({ id: ++noticeSequenceRef.current, message });
  }, []);

  const enqueueTextCopy = useCallback((text: string, isCurrent: () => boolean): Promise<void> => {
    const operation = ++copyOperationRef.current;
    const pending = copyQueueRef.current.then(async () => {
      if (!isCurrent()) return;
      copyingRef.current = true;
      try {
        await writeTextToClipboard(text);
        if (isCurrent() && operation === copyOperationRef.current) {
          notifyPreview(copiedTextNotice(text));
        }
      } finally {
        copyingRef.current = false;
      }
    });
    copyQueueRef.current = pending.catch(() => undefined);
    return pending;
  }, [notifyPreview]);

  useEffect(() => {
    if (!previewNotice) return;
    const timer = window.setTimeout(() => setPreviewNotice(null), 6500);
    return () => window.clearTimeout(timer);
  }, [previewNotice]);

  const commitView = useCallback((nextZoom: number, nextPan: { x: number; y: number }) => {
    zoomRef.current = nextZoom;
    panRef.current = nextPan;
    setZoom(nextZoom);
    setPan(nextPan);
  }, []);

  // 换一张图：所有视图状态归零。识别结果也不复用（不同图没有可比性）。
  useEffect(() => {
    copyOperationRef.current += 1;
    ocrRequestRef.current += 1;
    ocrSessionRef.current += 1;
    ocrTriedRef.current = null;
    zoomRef.current = MIN_ZOOM;
    panRef.current = { x: 0, y: 0 };
    setZoom(MIN_ZOOM);
    setPan({ x: 0, y: 0 });
    setPanning(false);
    setOcr(null);
    setSelection(null);
    setPreviewNotice(null);
    setOcrRunning(false);
    setImageError(false);
    setFraming(false);
    setFrameRect(null);
    frameRectRef.current = null;
    // v230：换图时同步这张图「已经存下的缩略图框」，再次点「框选」就从它开始改。
    savedCropRef.current = entry?.crop ? rectFromCrop(entry.crop) : null;
    frameAnchorRef.current = null;
    frameEditingRef.current = false;
    setFrameEditing(false);
    setFrameHoverHandle(null);
    setFocus(null);
    setFocusView(null);
    focusViewRef.current = null;
  }, [entry?.path, open]);

  /** 舞台的「可用区」：扣掉 18px 内边距，框内内容就是按这块铺满的。 */
  const measureStage = useCallback((): Size | null => {
    const element = stageRef.current;
    if (!element) return null;
    const style = window.getComputedStyle(element);
    const padX = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
    const padY = (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
    const width = element.clientWidth - padX;
    const height = element.clientHeight - padY;
    return width > 0 && height > 0 ? { width, height } : null;
  }, []);

  /** 图片在 1× 下的像素尺寸。`offsetWidth` 是布局尺寸，不吃 transform。 */
  const measureDisplay = useCallback((): Size | null => {
    const img = imgRef.current;
    if (!img) return null;
    const width = img.offsetWidth;
    const height = img.offsetHeight;
    return width > 0 && height > 0 ? { width, height } : null;
  }, []);

  const computeFocusView = useCallback(
    (rect: NormalizedRect): FocusGeometry | null => {
      const stage = measureStage();
      const display = measureDisplay();
      if (!stage || !display) return null;
      return focusGeometry({ stage, display, focus: rect });
    },
    [measureDisplay, measureStage],
  );

  /** 清掉还没确认的框；同时让正在进行的 OCR 不再强行切回取字模式。 */
  const cancelFraming = useCallback(() => {
    ocrRequestRef.current += 1;
    setFraming(false);
    setFrameRect(null);
    frameRectRef.current = null;
    frameAnchorRef.current = null;
    frameEditingRef.current = false;
    setFrameEditing(false);
    setFrameHoverHandle(null);
  }, []);

  /**
   * 只看框内：把框内那块铺满舞台，从 1× 看起。
   *
   * v230 起它不是双击的默认动作了（双击 = 设缩略图 + 收工），只有 Shift+双击 才进这里 ——
   * 想放大读一小块字的时候用。
   */
  const applyFocus = useCallback(
    (rect: NormalizedRect) => {
      const geometry = computeFocusView(rect);
      // 量不到尺寸（图还没加载完）时不进框选视图：那样 clip-path 是空的，
      // 画面不会变，按钮却写着「退出框选」，看着像坏了。
      if (!geometry) {
        cancelFraming();
        showLauncherNotice('图片还没画出来，等一下再框');
        return;
      }
      focusViewRef.current = geometry;
      setFocusView(geometry);
      setFocus(rect);
      // 保留最后一次框选矩形；退出框内视图或再次点「框选」时可以继续调整。
      setFraming(false);
      setFrameRect(rect);
      frameRectRef.current = rect;
      frameAnchorRef.current = null;
      frameEditingRef.current = false;
      setFrameEditing(false);
      setFrameHoverHandle(null);
      setSelection(null);
      commitView(MIN_ZOOM, { x: 0, y: 0 });
    },
    [cancelFraming, commitView, computeFocusView],
  );

  /**
   * v230：双击确认框 = 把这一块设成缩略图，然后**退出框选状态**。
   *
   * v229 是「确认后停在只看框内」，工具栏一直挂着「退出框选」，用户得再点一次才回整图；
   * 现在确认即收工：框收起来、回到整张图，想改位置再点一次「框选」。
   *
   * 只写「打开预览的那个项目」（`entry.itemId`），← / → 翻到的其它图片不动。
   */
  const commitCrop = useCallback(
    (rect: NormalizedRect) => {
      const clamped = clampImageCropRect(cropFromRect(rect));
      const targetId = entry?.itemId;
      if (targetId && clamped) {
        useAppStore.getState().updateItem(targetId, { imageCrop: clamped });
        savedCropRef.current = rectFromCrop(clamped);
        showLauncherNotice(`已把框选这一块设为「${entry?.name ?? '图片'}」的缩略图 · 再点「框选」可以改位置，右键可还原整张图`);
      } else if (targetId) {
        showLauncherNotice('框选范围太小了，没有保存');
      } else {
        showLauncherNotice('这个项目没有可保存的缩略图位置');
      }
      // 退出框选状态：框收起来、看图回整张。
      ocrRequestRef.current += 1;
      setFraming(false);
      setFrameRect(null);
      frameRectRef.current = null;
      frameAnchorRef.current = null;
      frameEditingRef.current = false;
      setFrameEditing(false);
      setFrameHoverHandle(null);
      focusViewRef.current = null;
      setFocusView(null);
      setFocus(null);
      commitView(MIN_ZOOM, { x: 0, y: 0 });
    },
    [commitView, entry?.itemId, entry?.name],
  );

  /**
   * v230：取消这次改框 —— 框回到**已保存的那个位置**（没有就干脆不画）。
   *
   * 取消不改数据，所以卡片缩略图仍然是原来那块。
   */
  const cancelCropAdjust = useCallback(() => {
    ocrRequestRef.current += 1;
    setFraming(false);
    frameAnchorRef.current = null;
    frameEditingRef.current = false;
    setFrameEditing(false);
    setFrameHoverHandle(null);
    focusViewRef.current = null;
    setFocusView(null);
    setFocus(null);
    const saved = savedCropRef.current;
    frameRectRef.current = saved ? { ...saved } : null;
    setFrameRect(saved ? { ...saved } : null);
    commitView(MIN_ZOOM, { x: 0, y: 0 });
  }, [commitView]);

  /** 点「退出框选」/ Esc：框选状态整个丢掉，回到整张图。 */
  const exitFocus = useCallback(() => {
    ocrRequestRef.current += 1;
    focusViewRef.current = null;
    setFocusView(null);
    const rememberedFrame = focus ?? frameRectRef.current;
    setFocus(null);
    if (rememberedFrame) {
      setFrameRect(rememberedFrame);
      frameRectRef.current = rememberedFrame;
    } else {
      setFrameRect(null);
      frameRectRef.current = null;
    }
    frameAnchorRef.current = null;
    frameEditingRef.current = false;
    setFrameEditing(false);
    setFrameHoverHandle(null);
    commitView(MIN_ZOOM, { x: 0, y: 0 });
  }, [commitView, focus]);

  /**
   * 开始框选。
   *
   * v230：不一定是「从空白画」——
   * 手上已经有框（这次画的）就接着改；这个项目存过缩略图框就把那个框摆出来改位置；
   * 两样都没有才进入「按住拖出框」的等待状态（v231：松手即定，单击落默认框）。
   */
  const beginFraming = useCallback(() => {
    ocrRequestRef.current += 1;
    if (focus) exitFocus();
    const existing = frameRectRef.current;
    const saved = savedCropRef.current;
    if (existing) {
      setFraming(false);
    } else if (saved) {
      const seeded = { ...saved };
      frameRectRef.current = seeded;
      setFrameRect(seeded);
      setFraming(false);
      showLauncherNotice('这是现在的缩略图位置：拖整块或拖边角改，双击保存，再点「框选」取消');
    } else {
      setFraming(true);
    }
    frameAnchorRef.current = null;
    frameEditingRef.current = false;
    setFrameEditing(false);
    setFrameHoverHandle(null);
    setSelection(null);
  }, [exitFocus, focus]);

  const clampPan = useCallback(
    (next: { x: number; y: number }, nextZoom: number) => {
      const stage = stageRef.current;
      const canvas = canvasRef.current;
      // 1× 时整张图都在舞台里，没有可拖的余地 —— 直接钉在原位，
      // 免得「适屏状态还能把图拖走 72px」这种莫名其妙的手感。
      if (!stage || !canvas || !isPannable(nextZoom)) return { x: 0, y: 0 };
      // 框选视图里能拖的范围只由「框内那块」决定：框外根本没画出来，拖远了也只有空白。
      const focusGeometryNow = focusViewRef.current;
      const stageSize = measureStage();
      if (focusGeometryNow && stageSize) {
        const limits = focusPanLimits(focusGeometryNow, stageSize, nextZoom);
        return {
          x: clampNumber(next.x, -limits.x, limits.x),
          y: clampNumber(next.y, -limits.y, limits.y),
        };
      }
      const stageRect = stage.getBoundingClientRect();
      // offsetWidth 是布局尺寸，不受 transform 影响 —— 正好拿来算「图片比视口大多少」。
      const limitX = Math.max(0, (canvas.offsetWidth * nextZoom - stageRect.width) / 2) + PAN_MARGIN;
      const limitY = Math.max(0, (canvas.offsetHeight * nextZoom - stageRect.height) / 2) + PAN_MARGIN;
      return {
        x: clampNumber(next.x, -limitX, limitX),
        y: clampNumber(next.y, -limitY, limitY),
      };
    },
    [measureStage],
  );

  // 框选视图要跟着窗口/图片尺寸重算：窗口一缩小，原来那点位移就可能把框内拖出画面。
  useEffect(() => {
    if (!open || !focus) return;
    const refresh = () => {
      const geometry = computeFocusView(focus);
      focusViewRef.current = geometry;
      setFocusView(geometry);
      const stageSize = measureStage();
      if (!geometry || !stageSize) return;
      const limits = focusPanLimits(geometry, stageSize, zoomRef.current);
      const x = clampNumber(panRef.current.x, -limits.x, limits.x);
      const y = clampNumber(panRef.current.y, -limits.y, limits.y);
      if (x !== panRef.current.x || y !== panRef.current.y) commitView(zoomRef.current, { x, y });
    };
    refresh();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(refresh);
    if (stageRef.current) observer.observe(stageRef.current);
    if (canvasRef.current) observer.observe(canvasRef.current);
    return () => observer.disconnect();
  }, [open, focus, entry?.path, commitView, computeFocusView, measureStage]);

  const applyZoom = useCallback(
    (next: number, anchor: Point | null) => {
      const current = zoomRef.current;
      const target = clampZoom(next);
      if (Math.abs(target - current) < 0.0008) return;

      const stage = stageRef.current;
      let nextPan = panRef.current;
      if (anchor && stage && isPannable(target)) {
        // 以鼠标位置为锚点：缩放前后锚点下的那一点像素不许动。
        const rect = stage.getBoundingClientRect();
        const anchorX = anchor.x - (rect.left + rect.width / 2);
        const anchorY = anchor.y - (rect.top + rect.height / 2);
        const ratio = target / current;
        nextPan = {
          x: anchorX - (anchorX - nextPan.x) * ratio,
          y: anchorY - (anchorY - nextPan.y) * ratio,
        };
      }
      if (!isPannable(target)) nextPan = { x: 0, y: 0 };
      commitView(target, clampPan(nextPan, target));
    },
    [clampPan, commitView],
  );

  const resetZoom = useCallback(() => {
    commitView(MIN_ZOOM, { x: 0, y: 0 });
  }, [commitView]);

  const toLocalPoint = useCallback((clientX: number, clientY: number): Point | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return { x: (clientX - rect.left) / rect.width, y: (clientY - rect.top) / rect.height };
  }, []);

  const runOcr = useCallback(async () => {
    if (!entry || ocrRunning) return;
    const sourcePath = entry.path;
    ocrTriedRef.current = sourcePath;
    const session = ocrSessionRef.current;
    const isCurrentSession = () => previewOpenRef.current
      && ocrSessionRef.current === session && entryPathRef.current === sourcePath;
    const requestId = ++ocrRequestRef.current;
    setOcrRunning(true);
    try {
      // v232：设置里把引擎切到 Quicker 时先走它；不成就自动落回本地 PP-OCR。
      // Quicker 只回纯文本、没有字符坐标，所以这一档拿不到逐字热区，
      // 结果直接进剪贴板 —— 要的就是那段字，不是屏幕上的选框。
      const imageSettings = useAppStore.getState().imageBrowser;
      const quicker = normalizeQuickerOcr(imageSettings?.quickerOcr);
      if (imageSettings?.ocrEngine === 'quicker' && quickerOcrReady(quicker)) {
        try {
          if (quicker.delivery === 'clipboard') {
            // v233：剪贴板取回 —— 图由我们塞进剪贴板，动作库里现成的 OCR 动作自己去读，
            // 跑完我们再把它复制回来的文本读走。这样不用用户自己搭包装动作。
            await putImageOnClipboard(entry.src, sourcePath);
            if (!isCurrentSession()) return;
            await invoke<string>('quicker_action', {
              source: sourcePath,
              port: quicker.port,
              secure: quicker.secure,
              token: quicker.token,
              action: quicker.action,
              maxWaitMs: quicker.maxWaitMs,
            });
            if (!isCurrentSession()) return;
            const text = (await readClipboardText()).trim();
            if (!isCurrentSession()) return;
            if (!text) {
              throw new Error('动作跑完了，但剪贴板里没有文字 —— 这个动作大概只显示结果、没复制到剪贴板');
            }
            await enqueueTextCopy(text, isCurrentSession);
            return;
          }
          const outcome = await invoke<{ text: string; lineCount: number; elapsedMs: number }>('quicker_ocr', {
            source: sourcePath,
            port: quicker.port,
            secure: quicker.secure,
            token: quicker.token,
            action: quicker.action,
            maxWaitMs: quicker.maxWaitMs,
          });
          if (!isCurrentSession()) return;
          await enqueueTextCopy(outcome.text, isCurrentSession);
          return;
        } catch (error) {
          if (!isCurrentSession()) return;
          showLauncherNotice(`Quicker 取字没成（${String(error)}），这次改用本地引擎`);
        }
      }

      const result = await invoke<OcrResult>('ocr_image_high', { source: sourcePath });
      // 结果可以缓存下来供下一次取字使用，但换图后不能把旧图的 OCR
      // 写进新图；用户在识别期间切到框选时也不能被强行切回取字模式。
      if (!isCurrentSession()) return;
      setOcr(result);
      if (requestId !== ocrRequestRef.current) return;
      const built = buildTextLayer(result);
      if (!built) {
        showLauncherNotice('这张图里没识别到文字');
      } else {
        showLauncherNotice(`识别到 ${built.lineCount} 行，拖动逐字选、双击选词`);
      }
    } catch (error) {
      if (isCurrentSession() && requestId === ocrRequestRef.current) {
        showLauncherNotice(`提取文字失败：${String(error)}`);
      }
    } finally {
      if (isCurrentSession()) setOcrRunning(false);
    }
  }, [entry, ocrRunning, enqueueTextCopy]);

  // 图片预览打开后自动准备文字层；用户不需要再点“提取文字”。
  useEffect(() => {
    if (open && entry && ocrTriedRef.current !== entry.path && !ocrRunning) void runOcr();
  }, [entry?.path, open, ocr, ocrRunning, runOcr]);

  const copyText = useCallback(async () => {
    if (copyingRef.current) return;
    const text = selectedText;
    if (!text.trim()) {
      notifyPreview('请先选中要复制的文字');
      return;
    }
    const session = ocrSessionRef.current;
    const isCurrentSession = () => previewOpenRef.current && session === ocrSessionRef.current;
    try {
      await enqueueTextCopy(text, isCurrentSession);
    } catch (error) {
      if (isCurrentSession()) notifyPreview(`复制失败：${String(error)}`);
    }
  }, [selectedText, enqueueTextCopy, notifyPreview]);

  const copyRef = useRef<(event: ClipboardEvent) => void>(() => {});
  copyRef.current = (event: ClipboardEvent) => {
    if (copyingRef.current) return;
    if (!selectedText || !event.clipboardData) return;
    event.preventDefault();
    event.stopPropagation();
    event.clipboardData.setData('text/plain', selectedText);
    if (!copyingRef.current) notifyPreview(copiedTextNotice(selectedText));
  };
  useEffect(() => {
    if (!open) return;
    const handler = (event: ClipboardEvent) => copyRef.current(event);
    document.addEventListener('copy', handler, true);
    return () => document.removeEventListener('copy', handler, true);
  }, [open]);

  // 滚轮必须用原生监听：React 的 wheel 是被动的，preventDefault 无效，
  // 会把缩放的同时把整页也滚动一次。
  // 监听挂在整个预览层上：图、文字热区、四周空白滚哪儿都在缩放，不会漏。
  const wheelRef = useRef<(event: WheelEvent) => void>(() => {});
  wheelRef.current = (event: WheelEvent) => {
    if ((event.target as Element | null)?.closest('.image-viewer__notice')) return;
    event.preventDefault();
    applyZoom(zoomFromWheel(zoomRef.current, event.deltaY, event.deltaMode), {
      x: event.clientX,
      y: event.clientY,
    });
  };

  useEffect(() => {
    if (!open || !entry) return;
    const element = viewerRef.current;
    if (!element) return;
    const handler = (event: WheelEvent) => wheelRef.current(event);
    element.addEventListener('wheel', handler, { passive: false });
    return () => element.removeEventListener('wheel', handler);
  }, [open, entry?.path]);

  const keyRef = useRef<(event: KeyboardEvent) => void>(() => {});
  keyRef.current = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
      if (event.code === 'KeyC' || event.key.toLowerCase() === 'c') {
        event.preventDefault();
        event.stopPropagation();
        void copyText();
        return;
      }
      if (event.code === 'KeyA' || event.key.toLowerCase() === 'a') {
        event.preventDefault();
        event.stopPropagation();
        if (layer && !framing && !frameRect && !focus) {
          setSelection({ anchor: 0, focus: layer.chars.length - 1 });
        }
        return;
      }
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      // 一层一层退：先退出框选视图 → 取消/恢复框 → 收起已保存的框 → 清选字 → 关预览。
      if (focus) exitFocus();
      else if (framing) {
        cancelCropAdjust();
      } else if (frameRectRef.current) {
        // 框就是磁盘上已经生效的那个：再 Esc 一次把框收起来（不写数据，缩略图不变）。
        if (savedCropRef.current && sameFrame(frameRectRef.current, savedCropRef.current)) {
          setFrameRect(null);
          frameRectRef.current = null;
          setFrameHoverHandle(null);
        } else {
          cancelCropAdjust();
        }
      } else if (selection) setSelection(null);
      else close();
      return;
    }
    if (event.key === 'ArrowLeft' && entries.length > 1) {
      event.preventDefault();
      step(-1);
      return;
    }
    if (event.key === 'ArrowRight' && entries.length > 1) {
      event.preventDefault();
      step(1);
      return;
    }
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      applyZoom(zoomRef.current * ZOOM_STEP, null);
      return;
    }
    if (event.key === '-') {
      event.preventDefault();
      applyZoom(zoomRef.current / ZOOM_STEP, null);
      return;
    }
    if (event.key === '0') {
      event.preventDefault();
      resetZoom();
    }
  };

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => keyRef.current(event);
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [open]);

  const selectingMode = layer !== null && !framing && !frameRect && !focus;
  /** 框选模式：只等用户拖一块出来（已经框住之后就不再画框了）。 */
  const framingMode = framing && !focus;

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // 框选模式优先：这一下只用来定「左上角」，不选字、不平移。
    // v207：按下之后不必一直按住 —— 松手也照样继续，双击才确认。
    // 框已经跟着鼠标走过（右下角 = 光标）之后，任何一下点击都在框角上，
    // 所以「换起点」只在还没有框的时候成立；想重画请再点一次「框选」。
    if (framingMode || frameRectRef.current) {
      const point = toLocalPoint(event.clientX, event.clientY);
      const existing = frameRectRef.current;
      const drawn = existing !== null && frameRectIsUseful(existing, measureDisplay());
      // 框还在绘制时，第二次单击把当前点作为右下角并退出绘制；
      // 边/角调整只在确认后的下一次按下开始，避免单击确认被误判为缩放。
      if (framingMode && point && isPointInImage(point) && drawn) {
        dragRef.current = null;
        const confirmed = frameAnchorRef.current ? rectFromPoints(frameAnchorRef.current, point) : existing;
        if (confirmed) {
          frameRectRef.current = confirmed;
          setFrameRect(confirmed);
        }
        setFraming(false);
        frameAnchorRef.current = null;
        setFrameHoverHandle(null);
        setPanning(false);
        return;
      }
      if (!framingMode && point && isPointInImage(point) && drawn) {
        const display = measureDisplay();
        const toleranceX = display ? Math.max(12 / display.width, 0.006) : 0.02;
        const toleranceY = display ? Math.max(12 / display.height, 0.006) : 0.02;
        const handle = frameResizeHandleAt(existing, point, toleranceX, toleranceY);
        if (handle) {
          dragRef.current = {
            mode: 'resize-frame',
            handle,
            startX: event.clientX,
            startY: event.clientY,
            panX: 0,
            panY: 0,
            moved: false,
          };
          frameEditingRef.current = true;
          setFrameEditing(true);
          event.currentTarget.setPointerCapture(event.pointerId);
          setPanning(false);
          return;
        }
        // v230：按在框里面（没压在边角上）= 整块挪位置。
        const insideFrame = existing
          && point.x >= existing.left && point.x <= existing.right
          && point.y >= existing.top && point.y <= existing.bottom;
        if (insideFrame) {
          dragRef.current = {
            mode: 'move-frame',
            startX: event.clientX,
            startY: event.clientY,
            panX: 0,
            panY: 0,
            moved: false,
            frame: { ...existing },
          };
          frameEditingRef.current = true;
          setFrameEditing(true);
          event.currentTarget.setPointerCapture(event.pointerId);
          setPanning(false);
          return;
        }
        // 已有框时，普通单击固定右下角并退出绘制状态，保留框供边缘调整。
        setFraming(false);
        frameAnchorRef.current = null;
        setPanning(false);
        return;
      }
      if (point && isPointInImage(point) && !drawn) {
        // v231：按下即起画，松手就定下来（不再让框跟着鼠标飘到第二次单击才落定）。
        frameAnchorRef.current = point;
        // 先落一个 0×0 的框：边框画出来就是一个定位点，让「这一下点住了」有反馈。
        const rect = rectFromPoints(point, point);
        frameRectRef.current = rect;
        setFrameRect(rect);
        dragRef.current = {
          mode: 'draw-frame',
          startX: event.clientX,
          startY: event.clientY,
          panX: 0,
          panY: 0,
          moved: false,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      setPanning(false);
      return;
    }

    // 取字模式下拖动 = 逐字选；按 Alt 拖动仍可平移。
    const selecting = selectingMode && !event.altKey;
    // v207：放大之后不再「按住就拖图」—— 双击放大本来是为了看清一处，
    // 结果手一抖整张图跟着跑。平移改成 Alt+拖动，光标也不会再变抓手。
    const mode: DragState['mode'] = selecting
      ? 'select'
      : event.altKey && isPannable(zoomRef.current)
        ? 'pan'
        : 'none';
    dragRef.current = {
      mode,
      startX: event.clientX,
      startY: event.clientY,
      panX: panRef.current.x,
      panY: panRef.current.y,
      moved: false,
    };
    if (mode === 'none') {
      setSelection(null);
      return;
    }
    if (selecting) {
      const point = toLocalPoint(event.clientX, event.clientY);
      // 按下只认「真的点在一个字上」：点空白就清掉旧选区，别让上一次的选区赖着不走。
      const exact = point && layer ? charIndexAt(layer, point) : -1;
      const inLine = point && layer?.lineRects.some((rect) => rect
        && point.x >= rect.left && point.x <= rect.right
        && point.y >= rect.top && point.y <= rect.bottom);
      const hit = exact >= 0 ? exact : inLine && point ? nearestCharIndex(layer, point, aspect) : -1;
      if (hit < 0) {
        dragRef.current = null;
        setSelection(null);
        return;
      }
      event.preventDefault();
      setSelection({ anchor: hit, focus: hit });
    } else {
      setPanning(true);
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    // v231：框不再「没人按着也自己跟着鼠标走」—— 只认按住拖出来的那一块。
    if (frameRectRef.current && !dragRef.current) {
      const current = toLocalPoint(event.clientX, event.clientY);
      const display = measureDisplay();
      if (current && isPointInImage(current) && display) {
        setFrameHoverHandle(frameResizeHandleAt(
          frameRectRef.current,
          current,
          Math.max(12 / display.width, 0.006),
          Math.max(12 / display.height, 0.006),
        ));
      } else {
        setFrameHoverHandle(null);
      }
    }

    const drag = dragRef.current;
    if (!drag || drag.mode === 'none') return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 3) drag.moved = true;
    if (!drag.moved) return;

    if (drag.mode === 'pan') {
      commitView(zoomRef.current, clampPan({ x: drag.panX + dx, y: drag.panY + dy }, zoomRef.current));
      return;
    }

    if (drag.mode === 'draw-frame') {
      const anchor = frameAnchorRef.current;
      const current = toLocalPoint(event.clientX, event.clientY);
      if (!anchor || !current) return;
      const rect = rectFromPoints(anchor, current);
      frameRectRef.current = rect;
      setFrameRect(rect);
      return;
    }

    if (drag.mode === 'move-frame') {
      const display = measureDisplay();
      if (!display || !drag.frame) return;
      const next = moveFrameRect(drag.frame, dx / display.width, dy / display.height);
      frameRectRef.current = next;
      setFrameRect(next);
      return;
    }

    if (drag.mode === 'resize-frame') {
      const current = toLocalPoint(event.clientX, event.clientY);
      const rect = frameRectRef.current;
      if (!current || !rect || !drag.handle) return;
      if (!drag.moved) drag.moved = true;
      const next = resizeFrameRect(rect, drag.handle, current);
      frameRectRef.current = next;
      setFrameRect(next);
      return;
    }

    const current = toLocalPoint(event.clientX, event.clientY);
    if (!current) return;
    // 逐字选：落在字上就选它，落在字缝里吸附到最近的那个 —— 拖快一点也不会断在半空。
    if (!layer) return;
    const hit = charIndexAt(layer, current);
    const index = hit >= 0
      ? hit
      : isPointInImage(current) ? nearestCharIndex(layer, current, aspect) : -1;
    if (index < 0) return;
    // anchor 只在第一次移动时落地：按下到抬起之间没动过就不算拖动（交给 pointerup 判整行）。
    setSelection((previous) =>
      previous ? { anchor: previous.anchor, focus: index } : { anchor: index, focus: index },
    );
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    setPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!drag) return;

    // v231：框选时松手 = 框定下来 —— 一次「按下-拖-松开」就够，不用再补一次单击。
    if (drag.mode === 'draw-frame') {
      const anchor = frameAnchorRef.current;
      frameAnchorRef.current = null;
      if (!drag.moved) {
        // 只点了一下没拖：单击就落一个默认大小的框（沿用上次的尺寸），接着能拖整块、拖边角。
        const center = toLocalPoint(event.clientX, event.clientY) ?? anchor;
        if (center) {
          const rect = frameAround(center, defaultFrameSize(savedCropRef.current));
          frameRectRef.current = rect;
          setFrameRect(rect);
        }
      }
      setFraming(false);
      frameEditingRef.current = false;
      setFrameEditing(false);
      setFrameHoverHandle(null);
      return;
    }

    if (drag.mode === 'resize-frame' || drag.mode === 'move-frame') {
      frameEditingRef.current = false;
      setFrameEditing(false);
      setFrameHoverHandle(null);
      return;
    }

    if (drag.mode !== 'select' || drag.moved) return;

    // 单击（没拖动）：选中点中的那一整行 —— 和微信截图取字一样，
    // 想整行拿不用按住一行一行拖。
    const point = toLocalPoint(event.clientX, event.clientY);
    if (!point || !layer) return;
    const exact = charIndexAt(layer, point);
    const hit = exact >= 0 ? exact : nearestCharIndex(layer, point, aspect);
    if (hit < 0) {
      setSelection(null);
      return;
    }
    const range = lineCharRange(layer, hit);
    if (range) setSelection({ anchor: range[0], focus: range[1] });
  };

  const handleDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    // 框选里双击 = 「就选这一块」，不再兼做缩放。
    // v230：默认动作是「设为缩略图 + 退出框选」；Shift+双击 才进只看框内（放大读那一块）。
    if (!focus && frameRectRef.current) {
      const rect = frameRectRef.current;
      // 框太小 = 只点了一下没动过：留在框选模式里等用户重新点起点。
      if (rect && frameRectIsUseful(rect, measureDisplay())) {
        if (event.shiftKey) applyFocus(rect);
        else commitCrop(rect);
      } else {
        showLauncherNotice('框选范围太小了：按住拖一块出来再双击确认，或者单击放一个默认大小的框');
      }
      return;
    }
    // 取字模式里双击 = 选词（落在行内空白就选整行），不再兼做缩放，
    // 否则选字时画面跟着跳，选好的词也飘走。
    if (selectingMode) {
      const point = toLocalPoint(event.clientX, event.clientY);
      if (point && layer) {
        const hit = charIndexAt(layer, point);
        const index = hit >= 0
          ? hit
          : isPointInImage(point) ? nearestCharIndex(layer, point, aspect) : -1;
        // 英文按空隙切词，中文没有词边界就整行一块。
        const range = index >= 0 ? wordCharRange(layer, index, aspect) : null;
        if (range) setSelection({ anchor: range[0], focus: range[1] });
      }
      return;
    }
    if (isPannable(zoomRef.current)) {
      resetZoom();
      return;
    }
    applyZoom(DOUBLE_CLICK_ZOOM, { x: event.clientX, y: event.clientY });
  };

  if (!open || !entry) return null;

  const showTextLayer = selectingMode;
  const cursor = frameHoverHandle
    ? 'frame-resize'
    : stageCursor({
    selecting: false,
    panning,
    // v207：放大后按着拖不再平移（要按 Alt），所以光标也不再是抓手 ——
    // 抓手是在「请你拖我」，现在拖不动了就别装。
    pannable: false,
    framing: framingMode || frameEditing,
    });
  // 框选视图：先把整张图按 fit 倍率缩一缩（框内正好铺满舞台），再把框心平移到舞台中心；
  // pan 是在这个基础上继续拖的位移。transform 里 translate 在前、scale 在后，
  // 所以位移不会被缩放放大 —— offset*zoom 才等于「实际挪了多少像素」。
  const canvasTransform = focusView
    ? `translate3d(${pan.x + focusView.offsetX * zoom}px, ${pan.y + focusView.offsetY * zoom}px, 0) scale(${zoom * focusView.fit})`
    : `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`;

  return (
      <div
        className="image-viewer"
        data-no-drag
        role="dialog"
        aria-modal="true"
        aria-label={`${entry.name} 预览`}
        ref={viewerRef}
        // 预览是固定浮层，所有按下事件都属于预览内部交互，不能交给 app-shell 拖动窗口。
        onMouseDown={(event) => event.stopPropagation()}
      >
      <div className="image-viewer__backdrop" />

      <header className="image-viewer__bar">
        <div
          className="image-viewer__title"
          title="双击后按住拖动窗口"
          onMouseDown={(event) => {
            event.stopPropagation();
            if (!isPreviewTitleDrag(event)) return;
            event.preventDefault();
            void getCurrentWindow().startDragging().catch((error) => notifyPreview(`移动窗口失败：${String(error)}`));
          }}
        >
          <span className="image-viewer__name" title={entry.path}>
            {entry.name}
          </span>
          {entries.length > 1 && (
            <span className="image-viewer__counter">
              {index + 1} / {entries.length}
            </span>
          )}
        </div>

        <div className="image-viewer__actions">
          <button
            type="button"
            className="image-viewer__btn"
            onClick={() => applyZoom(zoomRef.current / ZOOM_STEP, null)}
            disabled={zoom <= MIN_ZOOM + 0.0001}
            title="缩小（-）"
          >
            <Minus size={16} />
          </button>
          <button type="button" className="image-viewer__zoom" onClick={resetZoom} title="还原（0）">
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="image-viewer__btn"
            onClick={() => applyZoom(zoomRef.current * ZOOM_STEP, null)}
            disabled={zoom >= MAX_ZOOM - 0.0001}
            title="放大（+）"
          >
            <Plus size={16} />
          </button>
          <button type="button" className="image-viewer__btn" onClick={resetZoom} title="适应窗口">
            <Maximize size={16} />
          </button>

          <span className="image-viewer__divider" />

          <button
            type="button"
            className={clsx('image-viewer__btn', 'image-viewer__btn--label', (framingMode || focus || frameRect) && 'is-active')}
            onClick={() => {
              // v230：按钮在「框选状态」里点一次就是退出这一轮，不改数据。
              // 看框内 → 回整图；正在画/正在改 → 取消（框回到已保存的位置）；否则进入框选。
              if (focus) exitFocus();
              else if (framing) {
                cancelCropAdjust();
                showLauncherNotice('已取消这次框选，缩略图没变');
              } else if (frameRectRef.current) {
                cancelCropAdjust();
                showLauncherNotice(savedCropRef.current
                  ? '已取消修改，框回到现在的缩略图位置'
                  : '已取消框选，缩略图没变');
              } else {
                beginFraming();
              }
            }}
            title={focus
              ? '退出框选，看整张图'
              : framing || frameRect
                ? '取消这次框选 / 修改（缩略图不变）'
                : '点左上角 → 移到右下角 → 双击设为缩略图'}
            disabled={imageError}
          >
            <SquareDashedMousePointer size={16} />
            <span>{focus ? '退出框选' : framing ? '框选中' : frameRect ? '调整位置' : '框选'}</span>
          </button>

          <span className="image-viewer__divider" />

          <button type="button" className="image-viewer__btn" onClick={close} title="关闭（Esc）">
            <X size={18} />
          </button>
        </div>
      </header>

      {previewNotice && (
        <div className="image-viewer__notice" key={previewNotice.id} role="status" aria-live="polite">
          <div className="image-viewer__notice-text">{previewNotice.message}</div>
          <button type="button" title="关闭提醒" aria-label="关闭提醒" onClick={() => setPreviewNotice(null)}><X size={16} /></button>
        </div>
      )}

      <div
        className={clsx('image-viewer__stage', `cursor-${cursor}`, (framingMode || frameEditing) && 'is-framing', focus && 'is-focused')}
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onMouseDown={(event) => {
          // ImageViewer 位于 app-shell 内；框选时阻断外层 startWindowDrag，
          // 防止拖框把整个 Tauri 窗口一起拖走。
          if (framingMode || frameEditing || frameRect) event.stopPropagation();
        }}
      >
        <div
          className={clsx('image-viewer__canvas', focusView && 'is-focused')}
          ref={canvasRef}
          style={{ transform: canvasTransform, clipPath: focusView?.clip }}
        >
          {imageError ? (
            <div className="image-viewer__fallback">图片加载失败</div>
          ) : (
            <img
              className="image-viewer__img"
              ref={imgRef}
              src={entry.src}
              alt={entry.name}
              draggable={false}
              onError={() => setImageError(true)}
            />
          )}

          {showTextLayer && layer && (
            <div className="image-viewer__text-layer" aria-label="图片文字">
              {layer.lineRects.map((rect, line) => rect && (
                  <div
                    key={`text-line-${line}`}
                    className="image-viewer__word"
                    style={{
                      left: `${rect.left * 100}%`,
                      top: `${rect.top * 100}%`,
                      width: `${(rect.right - rect.left) * 100}%`,
                      height: `${(rect.bottom - rect.top) * 100}%`,
                    }}
                  />
              ))}
            </div>
          )}

          {/* 高亮直接使用 OCR 行高，避免隐藏字形的浏览器选区溢出和重复着色。 */}
          {highlightRects.map((rect, rectIndex) => (
            <div
              key={`highlight-${rectIndex}-${rect.left}`}
              className="image-viewer__highlight"
              style={{
                left: `${rect.left * 100}%`,
                top: `${rect.top * 100}%`,
                width: `${(rect.right - rect.left) * 100}%`,
                height: `${(rect.bottom - rect.top) * 100}%`,
              }}
            />
          ))}

          {/* 正在拖的框：框外压暗（box-shadow 铺满 9999px，被舞台的 overflow 裁住）。 */}
          {(framingMode || frameRect) && frameRect && (
            <div
              className={clsx('image-viewer__frame', frameEditing && 'is-editing', frameHoverHandle && `handle-${frameHoverHandle}`)}
              style={{
                left: `${frameRect.left * 100}%`,
                top: `${frameRect.top * 100}%`,
                width: `${(frameRect.right - frameRect.left) * 100}%`,
                height: `${(frameRect.bottom - frameRect.top) * 100}%`,
              }}
            />
          )}
        </div>

        {entries.length > 1 && (
          <>
            <button
              type="button"
              className="image-viewer__nav is-prev"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                step(-1);
              }}
              title="上一张（←）"
            >
              <ChevronLeft size={22} />
            </button>
            <button
              type="button"
              className="image-viewer__nav is-next"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                step(1);
              }}
              title="下一张（→）"
            >
              <ChevronRight size={22} />
            </button>
          </>
        )}
      </div>

      <footer className="image-viewer__status">
        {imageError ? (
          <span className="image-viewer__status-error">{entry.path}</span>
        ) : (
          <>
            <span>
              {focus
                ? '只看框内 · 滚轮缩放 · Alt+拖动平移 · 再点「退出框选」看全图'
                : framingMode
                  ? '按住拖出框，松手即定 · 只点不拖 = 放一个默认大小的框 · 双击设为缩略图 · Esc 取消'
                  : frameRect
                    ? '拖整块或拖边角改位置 · 双击设为缩略图 · Esc 取消（Shift+双击只看框内）'
                    : showTextLayer
                      ? `${ocr?.language || 'OCR'} · 拖动选字 · 双击选词 · Ctrl+C 复制 · Ctrl+A 全选`
                      : ocr
                        ? `${ocr.language || 'OCR'} · ${ocr.lines.length} 行${ocr.downscaled ? ' · 已缩图识别' : ''}`
                      : '滚轮缩放 · 双击放大 · Alt+拖动平移 · 点「取字」后可拖动选字'}
            </span>
          </>
        )}
      </footer>
    </div>
  );
}
