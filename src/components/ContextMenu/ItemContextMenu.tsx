import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { ChevronRight, ClipboardCopy, ClipboardPaste, Copy, CopyPlus, FolderOpen, ImagePlus, Maximize, Palette, Pencil, Pin, PinOff, RefreshCw, RotateCcw, Scissors, Shield, Sparkles, Trash2, CheckSquare, Type } from 'lucide-react';
import { useMemo, useState, useEffect, useRef, type FormEvent } from 'react';
import type { BrowserRouteOverride, ContextMenuState, ItemClickAction, ShortcutItem, ShortcutType } from '../../types';
import { useAppStore } from '../../stores/appStore';
import { byOrder } from '../../lib/sort';
import { launchShortcutItem } from '../../lib/launchShortcut';
import { TextDisplaySubmenu } from './TextDisplaySubmenu';
import { useSmartMenuPosition } from './useSmartMenuPosition';
import { uiAlert, uiConfirm, uiPrompt } from '../../lib/uiDialog';
import { refreshShortcutIcon } from '../../lib/refreshShortcutIcon';
import { showLauncherNotice } from '../../lib/notify';
import { BrowserRoutePicker } from '../Settings/BrowserRoutePicker';
import { useBrowserCatalog } from '../../hooks/useBrowserCatalog';
import { ItemClickActionPicker } from '../ItemInteraction/ItemClickActionPicker';
import { writeTextToClipboard } from '../../lib/clipboardText';
import { isStartMenuItemId } from '../../lib/startMenu';
import { isMappedItemId } from '../../lib/mappedFolder';
import { clampTextBoxFontSize, defaultTextBoxCard, textBoxDisplayName, type TextBoxAlign } from '../../lib/textBox';
import { resolveImageCardZoom } from '../../lib/imageCard';
import { collectDirectoryPreviews, previewableItemsOfDirectory, toPreviewSrc } from '../../lib/imagePreview';
import { openImagePreview, updateImagePreviewEntries } from '../../stores/imageViewerStore';
import { listen } from '@tauri-apps/api/event';
import { chooseIconResolveCommand, isDirectImageSource, resolveIconDataUrl } from '../../lib/iconCache';
import {
  isAbsoluteFilePath,
  iconDropDisplayName,
  isDragPointInside,
  isIconImagePath,
  pickIconDropPath,
  pointInsideElement,
  registerIconDropHandler,
} from '../../lib/iconDrop';
import { NATIVE_EXTERNAL_DRAG_STATE_EVENT, type NativeExternalDragStatePayload } from '../../lib/nativeExternalDrop';

interface ItemContextMenuProps {
  menu: Extract<ContextMenuState, { kind: 'item' }>;
  onClose: () => void;
}

type ItemSubmenu = 'text' | 'copy' | 'move' | 'color' | null;

// v147: 与父目录/子目录背景色共用同一套色板，保证三处观感一致。
const ITEM_COLOR_PRESETS = [
  { label: '默认', value: '' },
  { label: '琥珀', value: '#f59e0b' },
  { label: '青绿', value: '#10b981' },
  { label: '天蓝', value: '#0ea5e9' },
  { label: '紫色', value: '#8b5cf6' },
  { label: '玫红', value: '#ec4899' },
  { label: '珊瑚', value: '#f97316' },
  { label: '石墨', value: '#64748b' },
] as const;


function isAbsoluteLocalPath(value: string) {
  return /^[a-zA-Z]:[\\/]/.test(value) || value.startsWith('\\\\') || value.startsWith('/system/') || value.startsWith('/windows/');
}

function isRelativeImagePath(value: string) {
  return /\.(png|jpe?g|webp|gif|svg|ico)$/i.test(value) && !isAbsoluteLocalPath(value) && !value.startsWith('data:image/') && !value.startsWith('http://') && !value.startsWith('https://');
}

function ItemEditDialog({ item, onSave, onCancel }: {
  item: ShortcutItem;
  onSave: (patch: Partial<ShortcutItem>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [path, setPath] = useState(item.path);
  const [type, setType] = useState<ShortcutType>(item.type);
  const [icon, setIcon] = useState(item.icon ?? '');
  const [browserRoute, setBrowserRoute] = useState<BrowserRouteOverride>(item.browserRoute ?? { mode: 'inherit' });
  const [singleClickAction, setSingleClickAction] = useState<ItemClickAction>(item.singleClickAction ?? 'inherit');
  const [doubleClickAction, setDoubleClickAction] = useState<ItemClickAction>(item.doubleClickAction ?? 'inherit');
  // v193: 文本框内容 / 字号 / 对齐。
  const [text, setText] = useState(item.textBox?.text ?? '');
  const [fontSize, setFontSize] = useState(String(item.textBox?.fontSize ?? 15));
  const [textAlign, setTextAlign] = useState<TextBoxAlign>(item.textBox?.align ?? 'left');
  // v215: 「图标」框支持把文件直接拖进来 —— 拖进来的文件就是项目的新图标来源。
  const [iconDropActive, setIconDropActive] = useState(false);
  const [iconPreview, setIconPreview] = useState('');
  const iconDropRef = useRef<HTMLDivElement | null>(null);
  const isText = type === 'text';

  // v215: 落点压在图标框上就把这次拖入吃掉，交给图标字段，而不是在外面新建项目。
  useEffect(() => registerIconDropHandler((request) => {
    if (!pointInsideElement(iconDropRef.current, request.point)) return false;
    const dropped = pickIconDropPath(request.paths);
    setIconDropActive(false);
    if (!dropped || !isAbsoluteFilePath(dropped)) {
      showLauncherNotice('这个文件当不了图标：请拖图片（png / jpg / webp / gif / svg / ico）或 exe、lnk');
      return true;
    }
    setIcon(dropped);
    showLauncherNotice(isIconImagePath(dropped)
      ? `已把「${iconDropDisplayName(dropped)}」设为图标，点保存生效`
      : `已用「${iconDropDisplayName(dropped)}」的图标，点保存生效`);
    return true;
  }), []);

  // v215: 拖拽悬停时框内高亮，告诉用户「这里可以松手」。
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<NativeExternalDragStatePayload>(NATIVE_EXTERNAL_DRAG_STATE_EVENT, ({ payload }) => {
      if (!payload.hovering) {
        setIconDropActive(false);
        return;
      }
      setIconDropActive(isDragPointInside(iconDropRef.current, payload.x, payload.y));
    }).then((off) => {
      if (disposed) off();
      else unlisten = off;
    }).catch((error) => console.error('[icon-drop] drag state listener failed', error));
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // v215: 图标框下面给一张小预览 —— 拖进去的路径是否真的能出图，一眼就能看出来。
  useEffect(() => {
    const raw = icon.trim();
    if (!raw) {
      setIconPreview('');
      return;
    }
    if (isDirectImageSource(raw)) {
      setIconPreview(raw);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void resolveIconDataUrl(chooseIconResolveCommand(raw, false), raw)
        .then((dataUrl) => {
          if (!cancelled) setIconPreview(dataUrl || '');
        })
        .catch(() => {
          if (!cancelled) setIconPreview('');
        });
    }, 160);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [icon]);

  const router = useAppStore((state) => state.browserRouter);
  const globalLaunchMode = useAppStore((state) => state.behavior.launchMode);
  const { catalog } = useBrowserCatalog(router.customBrowsers);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isText) {
      const nextText = text.replace(/\r\n/g, '\n');
      onSave({
        name: name.trim() || textBoxDisplayName(nextText),
        type: 'text',
        path: '',
        icon: undefined,
        browserRoute: undefined,
        singleClickAction: undefined,
        doubleClickAction: undefined,
        textBox: {
          ...(item.textBox ?? defaultTextBoxCard()),
          text: nextText,
          fontSize: clampTextBoxFontSize(fontSize),
          align: textAlign,
        },
      });
      return;
    }
    onSave({
      name: name.trim() || item.name,
      path: path.trim() || item.path,
      type,
      icon: icon.trim() || undefined,
      browserRoute: type === 'url' ? browserRoute : item.browserRoute,
      singleClickAction: singleClickAction === 'inherit' ? undefined : singleClickAction,
      doubleClickAction: doubleClickAction === 'inherit' ? undefined : doubleClickAction,
      ...(item.type === 'text' ? { textBox: undefined } : {}),
    });
  }

  return (
    <div className="edit-dialog-backdrop" onMouseDown={(event) => event.stopPropagation()} onContextMenu={(event) => event.preventDefault()}>
      <form className="edit-dialog" onSubmit={submit}>
        <div className="edit-dialog-title">编辑快捷项目</div>
        <label className="edit-field">
          <span>名称</span>
          <input autoFocus={!isText} value={name} onChange={(event) => setName(event.target.value)} placeholder={isText ? '留空时自动取正文第一行' : ''} />
        </label>
        {isText ? (
          <>
            <label className="edit-field">
              <span>文本内容</span>
              <textarea
                autoFocus
                rows={8}
                value={text}
                placeholder="输入要显示的文字，支持换行"
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault();
                    event.currentTarget.blur();
                  }
                }}
              />
            </label>
            <label className="edit-field">
              <span>字号 / 对齐</span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="number"
                  min={12}
                  max={48}
                  step={1}
                  value={fontSize}
                  onChange={(event) => setFontSize(event.target.value)}
                  style={{ width: 88 }}
                />
                <select value={textAlign} onChange={(event) => setTextAlign(event.target.value as TextBoxAlign)}>
                  <option value="left">左对齐</option>
                  <option value="center">居中</option>
                  <option value="right">右对齐</option>
                </select>
              </span>
              <small className="settings-hint">字号可填 12–48；卡片大小仍然拖边框或四角调整，双击卡片也能直接改字。</small>
            </label>
          </>
        ) : (
          <label className="edit-field">
            <span>路径或命令</span>
            <textarea rows={3} value={path} onChange={(event) => setPath(event.target.value)} />
          </label>
        )}
        <label className="edit-field">
          <span>类型</span>
          <select value={type} onChange={(event) => setType(event.target.value as ShortcutType)}>
            <option value="file">文件</option>
            <option value="folder">文件夹</option>
            <option value="url">网址</option>
            <option value="command">命令</option>
            <option value="text">文本框</option>
          </select>
        </label>
        {type === 'url' && (
          <label className="edit-field">
            <span>网址浏览器 / Profile</span>
            <BrowserRoutePicker
              value={browserRoute}
              onChange={setBrowserRoute}
              catalog={catalog}
              router={router}
            />
            <small className="settings-hint">“继承上一级”会先读取所在父目录设置，再读取全局浏览器路由中心。</small>
          </label>
        )}
        {!isText && (
          <div className="edit-field item-click-action-editor">
            <span>点击动作</span>
            <div className="item-click-action-grid">
              <label>
                <small>左键单击</small>
                <ItemClickActionPicker
                  value={singleClickAction}
                  interaction="single"
                  itemType={type}
                  globalLaunchMode={globalLaunchMode}
                  onChange={setSingleClickAction}
                />
              </label>
              <label>
                <small>左键双击</small>
                <ItemClickActionPicker
                  value={doubleClickAction}
                  interaction="double"
                  itemType={type}
                  globalLaunchMode={globalLaunchMode}
                  onChange={setDoubleClickAction}
                />
              </label>
            </div>
            <small className="settings-hint">可分别设置打开、复制名称、复制{type === 'url' ? '网址' : type === 'command' ? '命令' : '路径'}、复制“名称 + 内容”或无动作。单击和双击都有动作时，会按 Windows 双击速度自动区分，不会误触发两次复制。</small>
          </div>
        )}
        {!isText && (
          <div
            className={`edit-field icon-drop-field${iconDropActive ? ' is-drop-active' : ''}`}
            ref={iconDropRef}
            onDragOver={(event) => {
              if (event.dataTransfer?.types?.includes('Files')) setIconDropActive(true);
            }}
            onDragLeave={() => setIconDropActive(false)}
            onDrop={() => setIconDropActive(false)}
          >
            <span>图标</span>
            <textarea
              rows={3}
              placeholder="可填 data:image/base64、相对路径 icons/app.png、本地图标路径、/system/imageres.dll,0；也可以把图片 / exe / 快捷方式直接拖进这个框"
              value={icon}
              onChange={(event) => setIcon(event.target.value)}
            />
            <small className="icon-drop-hint">
              {iconPreview
                ? <img className="icon-drop-preview" src={iconPreview} alt="" draggable={false} />
                : <span className="icon-drop-preview is-empty"><ImagePlus size={13} /></span>}
              <span>{iconDropActive
                ? '松手就用它当这个项目的图标'
                : '把图片、exe 或快捷方式拖到这里，就等于填了它的图标；拖入后点保存生效'}</span>
            </small>
          </div>
        )}
        <div className="edit-dialog-actions">
          <button type="button" className="btn-secondary" onClick={onCancel}>取消</button>
          <button type="submit" className="btn-primary">保存</button>
        </div>
      </form>
    </div>
  );
}

export function ItemContextMenu({ menu, onClose }: ItemContextMenuProps) {
  // 镜像子目录（开始菜单 / 映射文件夹）里的条目不在配置里，需要回退到运行时条目。
  const storedItem = useAppStore((state) => state.getItemById(menu.itemId));
  const startMenuItem = useAppStore((state) => state.getStartMenuItemById(menu.itemId));
  const mappedItem = useAppStore((state) => state.findMappedItemById(menu.itemId));
  const item = storedItem ?? startMenuItem ?? mappedItem;
  const groups = useAppStore((state) => state.groups);
  const selectedItemIds = useAppStore((state) => state.selectedItemIds);
  const activeGroup = useAppStore((state) => state.getActiveGroup());
  const activeDirectory = useAppStore((state) => state.getActiveDirectory());
  const globalDisplay = useAppStore((state) => state.display);
  const experience = useAppStore((state) => state.experience);
  // v153: 项目右键也能直接切换“显示完整名称”，与 设置-字体 / 空白处菜单共用同一份 display 开关。
  const updateDisplay = useAppStore((state) => state.updateDisplay);
  const selectItem = useAppStore((state) => state.selectItem);
  const selectItems = useAppStore((state) => state.selectItems);
  const setItemColors = useAppStore((state) => state.setItemColors);
  const beginMultiSelect = useAppStore((state) => state.beginMultiSelect);
  const deleteSelectedItems = useAppStore((state) => state.deleteSelectedItems);
  const updateItem = useAppStore((state) => state.updateItem);
  const copyItemsToDirectory = useAppStore((state) => state.copyItemsToDirectory);
  const moveItemToDirectory = useAppStore((state) => state.moveItemToDirectory);
  const duplicateItem = useAppStore((state) => state.duplicateItem);
  const copyItemsToClipboard = useAppStore((state) => state.copyItemsToClipboard);
  const cutItemsToClipboard = useAppStore((state) => state.cutItemsToClipboard);
  const itemClipboardMode = useAppStore((state) => state.itemClipboardMode);
  const itemClipboard = useAppStore((state) => state.itemClipboard);
  const pasteItemsToDirectory = useAppStore((state) => state.pasteItemsToDirectory);
  const startMenuItems = useAppStore((state) => state.startMenuItems);
  const removeFromStartMenu = useAppStore((state) => state.removeFromStartMenu);
  const renameStartMenuItem = useAppStore((state) => state.renameStartMenuItem);
  const activeMappedItems = useAppStore((state) => state.getMappedItems(state.activeDirectoryId));
  const mappedDirectoryId = useAppStore((state) => state.findMappedDirectoryIdByItemId(menu.itemId));
  const removeFromMappedFolder = useAppStore((state) => state.removeFromMappedFolder);
  const renameMappedItem = useAppStore((state) => state.renameMappedItem);
  const [openSubmenu, setOpenSubmenu] = useState<ItemSubmenu>(null);
  const [editOpen, setEditOpen] = useState(false);
  const { ref, style, submenuClassName } = useSmartMenuPosition(menu.x, menu.y, 8, 320);

  const directories = useMemo(() => groups
    .slice()
    .sort(byOrder)
    .flatMap((group) => group.directories.slice().sort(byOrder).filter((dir) => (dir.kind ?? 'normal') === 'normal').map((dir) => ({ ...dir, groupName: group.name }))), [groups]);

  const visibleItemIds = useMemo(() => {
    if (!activeDirectory) return [];
    if ((activeDirectory.kind ?? 'normal') === 'startMenu') {
      return startMenuItems.map((entry) => entry.id);
    }
    if ((activeDirectory.kind ?? 'normal') === 'mapped') {
      return activeMappedItems.map((entry) => entry.id);
    }
    if ((activeDirectory.kind ?? 'normal') === 'all') {
      return (activeGroup?.directories ?? [])
        .filter((dir) => (dir.kind ?? 'normal') === 'normal')
        .flatMap((dir) => dir.items.map((entry) => entry.id));
    }
    if ((activeDirectory.kind ?? 'normal') !== 'normal') return [];
    return activeDirectory.items.map((entry) => entry.id);
  }, [activeDirectory, activeGroup, startMenuItems, activeMappedItems]);

  if (!item) return null;
  const currentItem = item;
  const isTextItem = currentItem.type === 'text';
  // v198: 图片卡片 —— 缩放只作用在框里的图片，还原也只需要清掉 imageZoom 一个字段。
  const isImageCard = Boolean(currentItem.imageSize);
  const imageZoom = resolveImageCardZoom(currentItem);
  const currentIsSelected = selectedItemIds.includes(currentItem.id);
  const actionItemIds = currentIsSelected ? selectedItemIds : [currentItem.id];
  const actionCount = actionItemIds.length;
  // 镜像子目录里的条目是真实文件，操作要落到文件上（开始菜单 / 映射文件夹同理）。
  const isStartMenuItem = isStartMenuItemId(currentItem.id);
  const isMappedItem = isMappedItemId(currentItem.id);

  function copyActionItemsToDirectory(directoryId: string) {
    const count = copyItemsToDirectory(actionItemIds, directoryId);
    if (count > 0) showLauncherNotice(`已复制 ${count} 个项目到目标子目录`);
    onClose();
  }

  function moveActionItemsToDirectory(directoryId: string) {
    actionItemIds.forEach((id) => moveItemToDirectory(id, directoryId));
    onClose();
  }

  /** v199: 「放大预览」—— 和双击走同一套流程：先授权协议作用域，再换成 asset 地址。 */
  async function openImagePreviewAction() {
    const path = currentItem.path;
    try {
      openImagePreview({ src: await toPreviewSrc(path), path, name: currentItem.name || '图片' });
      void collectDirectoryPreviews(previewableItemsOfDirectory(activeDirectory)).then(updateImagePreviewEntries).catch(() => undefined);
    } catch (error) {
      showLauncherNotice(`打不开预览：${String(error)}`);
    }
    onClose();
  }

  function saveEditedItem(patch: Partial<ShortcutItem>) {
    updateItem(currentItem.id, patch);
    setEditOpen(false);
    onClose();
  }

  async function resolveIconInput(raw: string) {
    const value = raw.trim();
    if (!value) return undefined;
    if (value.startsWith('data:image/') || value.startsWith('http://') || value.startsWith('https://')) return value;
    if (isRelativeImagePath(value)) return value;
    if (/\.(png|jpe?g|webp|gif|svg|ico)$/i.test(value) && !value.startsWith('/system/') && !value.startsWith('/windows/')) {
      const dataUrl = await invoke<string>('read_icon_as_data_url', { path: value }).catch(() => '');
      if (dataUrl) return dataUrl;
    }
    return await invoke<string>('get_file_icon', { path: value }).catch((error) => {
      void uiAlert(`提取图标失败：${String(error)}`);
      return '';
    }) || value;
  }

  async function editIconByText() {
    const raw = await uiPrompt('输入图标路径、相对路径 icons/app.png、/system/imageres.dll,0 或 data:image/base64', currentItem.icon ?? currentItem.path);
    if (raw === null) return;
    const icon = await resolveIconInput(raw);
    updateItem(currentItem.id, { icon });
    onClose();
  }

  async function useSystemIcon() {
    const raw = await uiPrompt('输入系统图标资源，例如 /system/imageres.dll,0 或 /system/shell32.dll,3；留空则引用当前项目路径', '/system/imageres.dll,0');
    if (raw === null) return;
    const target = raw.trim() || currentItem.path;
    const icon = await invoke<string>('get_file_icon', { path: target }).catch((error) => {
      void uiAlert(`提取系统图标失败：${String(error)}`);
      return '';
    });
    if (icon) updateItem(currentItem.id, { icon });
    onClose();
  }

  async function chooseLocalIcon() {
    const picked = await open({
      multiple: false,
      directory: false,
      title: '选择图标图片',
      filters: [
        { name: '图标图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ico'] }
      ]
    });
    if (!picked || Array.isArray(picked)) return;
    const icon = await invoke<string>('read_icon_as_data_url', { path: picked }).catch((error) => {
      void uiAlert(`读取图标失败：${String(error)}`);
      return '';
    });
    if (icon) updateItem(currentItem.id, { icon });
    onClose();
  }


  async function refreshCurrentItemIcon() {
    onClose();
    const icon = await refreshShortcutIcon(currentItem, globalDisplay, { forceRefresh: true });
    if (!icon) {
      showLauncherNotice(`「${currentItem.name}」图标刷新失败`);
      return;
    }
    updateItem(currentItem.id, { icon });
    showLauncherNotice(`已刷新当前项目图标：${currentItem.name}`);
  }

  function togglePinned() {
    updateItem(currentItem.id, { pinned: !currentItem.pinned });
    showLauncherNotice(currentItem.pinned ? `已取消固定：${currentItem.name}` : `已固定到前面：${currentItem.name}`);
    onClose();
  }

  /** v198: 把图片缩放清回 100%（卡片尺寸不动）。 */
  function resetImageZoom() {
    updateItem(currentItem.id, { imageZoom: undefined });
    showLauncherNotice(`已还原「${currentItem.name}」的图片缩放`);
    onClose();
  }

  // v153: 切换全局“显示完整名称”（项目卡片名称不再按最大显示行数截断）。
  function toggleFullItemName() {
    const next = !(globalDisplay.showFullItemName === true);
    updateDisplay({ showFullItemName: next });
    showLauncherNotice(next ? '项目名称将完整换行显示' : '项目名称恢复按行数省略');
    onClose();
  }

  function duplicateCurrentItem() {
    duplicateItem(currentItem.id);
    showLauncherNotice(`已创建副本：${currentItem.name}`);
    onClose();
  }

  /** v147: 给项目上色；多选时整批生效，传空表示回到跟随主题。 */
  function applyItemColor(color?: string) {
    const next = color || undefined;
    setItemColors(Object.fromEntries(actionItemIds.map((id) => [id, next])));
    showLauncherNotice(next
      ? `已设置 ${actionCount} 个项目的背景色`
      : `已让 ${actionCount} 个项目跟随主题`);
    onClose();
  }

  async function applyCustomItemColor() {
    const raw = await uiPrompt('请输入项目颜色（支持 #RGB / #RRGGBB / #RRGGBBAA）', currentItem.color ?? '#8b5cf6');
    if (raw == null) return;
    const next = raw.trim();
    if (!next) {
      applyItemColor(undefined);
      return;
    }
    if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(next)) {
      await uiAlert('颜色格式不正确，请输入类似 #8b5cf6 的十六进制颜色。');
      return;
    }
    applyItemColor(next);
  }

  function copyActionItems() {
    const count = copyItemsToClipboard(actionItemIds);
    if (count > 0) showLauncherNotice(`已复制 ${count} 个项目，可在目标子目录粘贴`);
    onClose();
  }

  function cutActionItems() {
    const count = cutItemsToClipboard(actionItemIds);
    if (count > 0) showLauncherNotice(`已剪切 ${count} 个项目，切到目标子目录后按 Ctrl+V 即可移动过去`);
    onClose();
  }

  function pasteActionItems() {
    const sourceDirectory = groups.flatMap((group) => group.directories).find((directory) => directory.items.some((entry) => entry.id === currentItem.id));
    const targetDirectory = (activeDirectory?.kind ?? 'normal') === 'normal' ? activeDirectory : sourceDirectory;
    if (!targetDirectory || (targetDirectory.kind ?? 'normal') !== 'normal') return;
    const count = pasteItemsToDirectory(targetDirectory.id);
    if (count > 0) {
      showLauncherNotice(itemClipboardMode === 'cut'
        ? `已移动 ${count} 个项目到「${targetDirectory.name}」`
        : `已粘贴 ${count} 个项目到「${targetDirectory.name}」`);
    }
    onClose();
  }

  async function copyText(value: string, label: string) {
    try {
      await writeTextToClipboard(value);
      showLauncherNotice(`已复制${label}`);
    } catch (error) {
      void uiAlert(`复制失败：${String(error)}`);
    }
    onClose();
  }

  async function renameStartMenuEntry() {
    const next = await uiPrompt('快捷方式名称', currentItem.name, '重命名开始菜单快捷方式');
    if (next === null) return;
    const name = next.trim();
    if (!name || name === currentItem.name) {
      onClose();
      return;
    }
    onClose();
    try {
      await renameStartMenuItem(currentItem.id, name);
      showLauncherNotice(`已重命名开始菜单快捷方式：${name}`);
    } catch (error) {
      void uiAlert(`重命名失败：${String(error)}`);
    }
  }

  /** 映射子目录的重命名改的是那个文件夹里的真实文件名。 */
  async function renameMappedEntry() {
    if (!mappedDirectoryId) return;
    const next = await uiPrompt('名称', currentItem.name, '重命名（会改真实文件名）');
    if (next === null) return;
    const name = next.trim();
    if (!name || name === currentItem.name) {
      onClose();
      return;
    }
    onClose();
    try {
      await renameMappedItem(mappedDirectoryId, currentItem.id, name);
      showLauncherNotice(`已重命名：${name}`);
    } catch (error) {
      void uiAlert(`重命名失败：${String(error)}`);
    }
  }

  async function deleteActionItems() {
    if (isStartMenuItem) {
      const targets = actionItemIds.filter(isStartMenuItemId);
      if (!targets.length) return;
      const label = targets.length > 1 ? `选中的 ${targets.length} 个开始菜单快捷方式` : `「${currentItem.name}」`;
      if (experience.confirmDeleteItems) {
        const ok = await uiConfirm(`确定删除 ${label} 吗？文件会被送入回收站，可从回收站恢复。`);
        if (!ok) return;
      }
      onClose();
      try {
        const removed = await removeFromStartMenu(targets);
        showLauncherNotice(removed > 0
          ? `已从开始菜单删除 ${removed} 个快捷方式（可在回收站恢复）`
          : '没有删除任何快捷方式');
      } catch (error) {
        void uiAlert(`删除失败：${String(error)}`);
      }
      return;
    }
    if (isMappedItem) {
      if (!mappedDirectoryId) return;
      const targets = actionItemIds.filter(isMappedItemId);
      if (!targets.length) return;
      const label = targets.length > 1 ? `选中的 ${targets.length} 个项目` : `「${currentItem.name}」`;
      if (experience.confirmDeleteItems) {
        const ok = await uiConfirm(`确定删除 ${label} 吗？会删除映射文件夹里的真实文件（送入回收站，可从回收站恢复）。`);
        if (!ok) return;
      }
      onClose();
      try {
        const removed = await removeFromMappedFolder(mappedDirectoryId, targets);
        showLauncherNotice(removed > 0
          ? `已从映射文件夹删除 ${removed} 个项目（可在回收站恢复）`
          : '没有删除任何项目');
      } catch (error) {
        void uiAlert(`删除失败：${String(error)}`);
      }
      return;
    }
    if (experience.confirmDeleteItems) {
      const ok = await uiConfirm(`确定删除${actionCount > 1 ? `选中的 ${actionCount} 个项目` : `「${currentItem.name}」`}吗？`);
      if (!ok) return;
    }
    if (!currentIsSelected) selectItem(currentItem.id, false);
    window.setTimeout(() => useAppStore.getState().deleteSelectedItems(), 0);
    onClose();
  }

  return (
    <>
      <div
        ref={ref}
        className={`menu-surface item-context-menu ${submenuClassName}`}
        style={style}
        onMouseDown={(event) => event.stopPropagation()}
        onContextMenu={(event) => event.preventDefault()}
      >
        {isTextItem ? (
          <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => setEditOpen(true)}>
            <span>编辑文本</span><Type size={14} />
          </div>
        ) : (
          <>
            {isImageCard && (
              <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void openImagePreviewAction()}>
                <span>放大预览 / 提取文字</span><Maximize size={14} />
              </div>
            )}
            <div className="menu-item" onClick={() => { launchShortcutItem(currentItem, false).catch((error) => uiAlert(`启动失败：${String(error)}`)); onClose(); }}>打开</div>
            <div className="menu-item" onClick={() => { launchShortcutItem(currentItem, true).catch((error) => uiAlert(`启动失败：${String(error)}`)); onClose(); }}>
              <span>以管理员身份运行</span><Shield size={14} />
            </div>
            <div className="menu-item" onClick={() => { invoke('open_file_location', { path: currentItem.path }).catch((error) => uiAlert(`打开所在文件夹失败：${String(error)}`)); onClose(); }}>
              <span>打开所在文件夹</span><FolderOpen size={14} />
            </div>
          </>
        )}
        <div className="menu-separator" />
        <div
          className="menu-item"
          onMouseEnter={() => setOpenSubmenu(null)}
          onClick={() => { beginMultiSelect(currentItem.id); onClose(); }}
        >
          <span>使用多选</span><CheckSquare size={14} />
        </div>
        {visibleItemIds.length > 1 && (
          <div
            className="menu-item"
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() => { selectItems(visibleItemIds); beginMultiSelect(); onClose(); }}
          >
            <span>选中本页全部</span><CheckSquare size={14} />
          </div>
        )}
        <div className="menu-separator" />
        {isStartMenuItem || isMappedItem ? (
          <>
            <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void (isStartMenuItem ? renameStartMenuEntry() : renameMappedEntry())}><span>{isStartMenuItem ? '重命名快捷方式' : '重命名（改真实文件名）'}</span><Pencil size={14} /></div>
            <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void copyText(currentItem.name, '名称')}><span>复制名称</span><ClipboardCopy size={14} /></div>
            <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void copyText(currentItem.path, '路径')}><span>复制路径</span><ClipboardCopy size={14} /></div>
            <div className="menu-separator" />
            <div className="menu-item danger" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void deleteActionItems()}>
              <span>删除{actionCount > 1 ? ` ${actionCount} 项` : ''}（送回收站）</span><Trash2 size={14} />
            </div>
          </>
        ) : (
        <>
        <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => setEditOpen(true)}><span>{isTextItem ? '编辑文本' : '编辑'}</span><Pencil size={14} /></div>
        <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={togglePinned}>
          <span>{currentItem.pinned ? '取消固定项目' : '固定项目到前面'}</span>{currentItem.pinned ? <PinOff size={14} /> : <Pin size={14} />}
        </div>
        <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={copyActionItems}><span>复制项目{actionCount > 1 ? `（${actionCount} 项）` : ''}</span><Copy size={14} /></div>
        <div className="menu-item" title="剪切后到目标子目录按 Ctrl+V，项目会直接移动过去（不会产生副本）" onMouseEnter={() => setOpenSubmenu(null)} onClick={cutActionItems}><span>剪切项目{actionCount > 1 ? `（${actionCount} 项）` : ''}</span><Scissors size={14} /></div>
        <div className={`menu-item ${itemClipboard.length ? '' : 'disabled'}`} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => itemClipboard.length && pasteActionItems()}><span>粘贴项目{itemClipboard.length ? `（${itemClipboard.length} 项）` : ''}</span><ClipboardPaste size={14} /></div>
        <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={duplicateCurrentItem}><span>创建当前项目副本</span><CopyPlus size={14} /></div>
        <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void copyText(isTextItem ? (currentItem.textBox?.text ?? '') : currentItem.path, isTextItem ? '文本内容' : currentItem.type === 'url' ? '网址' : '路径')}><span>复制{isTextItem ? '文本内容' : currentItem.type === 'url' ? '网址' : '路径'}</span><ClipboardCopy size={14} /></div>
        {!isTextItem && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={refreshCurrentItemIcon}><span>刷新当前项目图标</span><RefreshCw size={14} /></div>}
        {!isTextItem && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={editIconByText}><span>编辑图标</span><ImagePlus size={14} /></div>}
        {!isTextItem && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={useSystemIcon}><span>引用系统图标</span><Sparkles size={14} /></div>}
        {!isTextItem && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={chooseLocalIcon}><span>浏览本地图标</span><FolderOpen size={14} /></div>}
        {!isTextItem && (
          <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('text')} onClick={() => setOpenSubmenu((value) => value === 'text' ? null : 'text')}>
            <span>文字显示</span><ChevronRight size={14} />
            {openSubmenu === 'text' && <TextDisplaySubmenu item={currentItem} onDone={onClose} />}
          </div>
        )}
        {!isTextItem && <div className="menu-item" title="开启后项目名称完整换行显示，不再按最大显示行数截断（全局设置，等同 设置-字体 里的“完整显示项目名称”）" onMouseEnter={() => setOpenSubmenu(null)} onClick={toggleFullItemName}><span>显示完整名称</span>{globalDisplay.showFullItemName ? <span>✓</span> : <Type size={14} />}</div>}
        {isImageCard && (
          <div
            className={`menu-item ${imageZoom > 1 ? '' : 'disabled'}`}
            title="鼠标悬停在图片卡片上，Ctrl + 滚轮（或触控板双指捏合）可以缩放框里的图片；卡片本身的宽高不变"
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() => imageZoom > 1 && resetImageZoom()}
          >
            <span>还原图片缩放{imageZoom > 1 ? `（当前 ${Math.round(imageZoom * 100)}%）` : '（100%）'}</span><RotateCcw size={14} />
          </div>
        )}
        <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('color')} onClick={() => setOpenSubmenu((value) => value === 'color' ? null : 'color')}>
          <span>项目背景色{actionCount > 1 ? `（${actionCount} 项）` : ''}</span><ChevronRight size={14} />
          {openSubmenu === 'color' && (
            <div className="menu-surface directory-submenu small-submenu">
              {ITEM_COLOR_PRESETS.map((preset) => (
                <div
                  className="menu-item"
                  key={preset.label}
                  onClick={(event) => {
                    event.stopPropagation();
                    applyItemColor(preset.value || undefined);
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <span
                      aria-hidden="true"
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: 999,
                        border: '1px solid color-mix(in srgb, var(--border), transparent 18%)',
                        background: preset.value || 'linear-gradient(135deg, transparent 0 46%, var(--danger) 46% 54%, transparent 54% 100%)',
                      }}
                    />
                    {preset.label}
                  </span>
                  <Palette size={13} />
                </div>
              ))}
              <div className="menu-item" onClick={(event) => { event.stopPropagation(); void applyCustomItemColor(); }}>
                <span>自定义颜色…</span><Palette size={13} />
              </div>
            </div>
          )}
        </div>
        <div className="menu-separator" />
        <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('copy')} onClick={() => setOpenSubmenu((value) => value === 'copy' ? null : 'copy')}>
          <span>复制{actionCount > 1 ? ` ${actionCount} 项` : ''}到目录</span><ChevronRight size={14} />
          {openSubmenu === 'copy' && (
            <div className="menu-surface directory-submenu">
              {directories.map((dir) => (
                <div className="menu-item" key={dir.id} onClick={() => copyActionItemsToDirectory(dir.id)}>
                  <span>{dir.groupName} / {dir.name}</span><Copy size={13} />
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('move')} onClick={() => setOpenSubmenu((value) => value === 'move' ? null : 'move')}>
          <span>移动{actionCount > 1 ? ` ${actionCount} 项` : ''}到目录</span><ChevronRight size={14} />
          {openSubmenu === 'move' && (
            <div className="menu-surface directory-submenu">
              {directories.map((dir) => (
                <div className="menu-item" key={dir.id} onClick={() => moveActionItemsToDirectory(dir.id)}>
                  {dir.groupName} / {dir.name}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="menu-separator" />
        <div className="menu-item danger" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void deleteActionItems()}>
          <span>删除{actionCount > 1 ? ` ${actionCount} 项` : ''}</span><Trash2 size={14} />
        </div>
        </>
        )}
      </div>
      {editOpen && (
        <ItemEditDialog
          item={currentItem}
          onCancel={() => setEditOpen(false)}
          onSave={saveEditedItem}
        />
      )}
    </>
  );
}
