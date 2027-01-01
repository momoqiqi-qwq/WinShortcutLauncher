export type SearchOpenAction = 'open' | 'locate';
export type IconResolveMode = 'auto' | 'read_icon_as_data_url' | 'get_file_icon';
export type ImageNamePosition = 'inside' | 'top' | 'bottom' | 'hidden';

export interface GlobalSearchSettings {
  enabled: boolean;
  placeholder: string;
  maxResults: number;
  debounceMs: number;
  iconSize: number;
  iconResolveMode: IconResolveMode;
  iconParallelTasks: number;
  showItemIcon: boolean;
  showGroupPath: boolean;
  showFullPath: boolean;
  highlightMatches: boolean;
  searchInName: boolean;
  searchInPath: boolean;
  searchInUrl: boolean;
  searchInGroup: boolean;
  searchInSubGroup: boolean;
  includeNotes: boolean;
  includeSystemTools: boolean;
  includeDirectories: boolean;
  includeSettings: boolean;
  includeCommands: boolean;
  enablePinyin: boolean;
  preferRecent: boolean;
  showResultType: boolean;
  enterAction: SearchOpenAction;
  ctrlEnterAction: SearchOpenAction;
}

export interface ImageBrowserGroup {
  id: string;
  name: string;
  order: number;
}

/**
 * v232：Quicker 本地 HTTP API 的连接参数。
 *
 * 取字走「Quicker 动作」：HTTP API 只接受 copy/paste/input/open/action 这几种操作，
 * 没有直接的 OCR 操作，所以要在 Quicker 里准备一个装了识字步骤的动作，
 * 数据（图片路径）传进去，动作把识别文本返回。
 */
export interface QuickerOcrConfig {
  port: number;
  /** 安全连接（HTTPS/WSS）。Quicker 默认开启，域名形如 127-0-0-1.lan.quicker.cc。 */
  secure: boolean;
  token: string;
  /** 动作 ID（建议），也接受动作名。 */
  action: string;
  maxWaitMs: number;
  /**
   * v233：结果怎么取回来。
   * `returnValue` = 动作把识别文本设为返回值（要自己搭一个包装动作）。
   * `clipboard` = 我们先把图放进剪贴板，让现成动作去识别、把字复制到剪贴板，跑完我们再读回来
   *               （这样动作库里现成的 OCR 动作就能直接用，不用改造）。
   */
  delivery: 'returnValue' | 'clipboard';
}

export interface ImageBrowserSettings {
  enabled: boolean;
  panelWidth: number;
  thumbnailPaneWidth: number;
  thumbnailWidth: number;
  showFileName: boolean;
  imageNamePosition: ImageNamePosition;
  previewFit: 'contain' | 'cover' | 'actual';
  previewBackground: string;
  previewPadding: number;
  previewRadius: number;
  panelOpacity: number;
  showHint: boolean;
  showImageMeta: boolean;
  acceptExternalDrops: boolean;
  dragExportAction: 'copy' | 'move';
  confirmClear: boolean;
  groups: ImageBrowserGroup[];
  activeGroupId: string;
  showAddButton: boolean;
  showCopyAllButton: boolean;
  showClearButton: boolean;
  showActiveActions: boolean;
  /**
   * v249：「添加图片」的文件对话框从哪个目录开始。
   * 空串 = 不指定，交给系统对话框自己决定位置（目录被改名/盘没挂上时也是这个效果）。
   */
  addImageDir: string;
  /** 新建图片卡片和图片浏览器条目时自动保留本地副本。 */
  autoSaveImageCopy: boolean;
  /** v232：取字引擎。`local` = 内置 PP-OCRv6（逐字可选），`quicker` = 走 Quicker 的识字服务（纯文本）。 */
  ocrEngine: 'local' | 'quicker';
  quickerOcr: QuickerOcrConfig;
}

export interface ImageBrowserItem {
  id: string;
  name: string;
  path: string;
  /** 预览使用副本，拖出、移动等文件操作仍使用原路径。 */
  copyPath?: string;
  groupId?: string;
  dataUrl?: string;
  addedAt: number;
}

export interface TransferStationSettings {
  enabled: boolean;
  panelWidth: number;
  acceptExternalDrops: boolean;
  dragToShortcutFolders: boolean;
  dropAction: 'copy' | 'move';
  iconSize: number;
  showIcon: boolean;
  confirmClear: boolean;
}

export interface TransferStationItem {
  id: string;
  name: string;
  path: string;
  icon?: string;
  kind: 'file' | 'folder' | 'unknown';
  addedAt: number;
}

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  vars: Record<string, string>;
}

export const DEFAULT_GLOBAL_SEARCH_SETTINGS: GlobalSearchSettings = {
  enabled: true,
  placeholder: '搜索项目、父目录、子目录、拼音或命令',
  maxResults: 80,
  debounceMs: 80,
  iconSize: 28,
  iconResolveMode: 'auto',
  iconParallelTasks: 6,
  showItemIcon: true,
  showGroupPath: true,
  showFullPath: true,
  highlightMatches: true,
  searchInName: true,
  searchInPath: true,
  searchInUrl: true,
  searchInGroup: true,
  searchInSubGroup: true,
  includeNotes: true,
  includeSystemTools: true,
  includeDirectories: true,
  includeSettings: true,
  includeCommands: true,
  enablePinyin: true,
  preferRecent: true,
  showResultType: true,
  enterAction: 'open',
  ctrlEnterAction: 'locate',
};

/**
 * v249：两个「添加图片」入口的文件对话框默认打开这里。
 * 设置面板里可以改：输入框直接写、或点「选择文件夹」从磁盘挑；也可以清空（= 交给系统决定）。
 */
export const DEFAULT_ADD_IMAGE_DIR = 'E:\\Pictures\\Yue';

export const DEFAULT_IMAGE_BROWSER_SETTINGS: ImageBrowserSettings = {
  enabled: true,
  panelWidth: 860,
  thumbnailPaneWidth: 170,
  thumbnailWidth: 132,
  showFileName: true,
  imageNamePosition: 'bottom',
  previewFit: 'contain',
  previewBackground: 'rgba(0, 0, 0, 0.28)',
  previewPadding: 12,
  previewRadius: 4,
  panelOpacity: 0.96,
  showHint: true,
  showImageMeta: true,
  acceptExternalDrops: true,
  dragExportAction: 'copy',
  confirmClear: true,
  groups: [{ id: 'default', name: '默认', order: 0 }],
  activeGroupId: 'default',
  showAddButton: true,
  showCopyAllButton: true,
  showClearButton: true,
  showActiveActions: true,
  addImageDir: DEFAULT_ADD_IMAGE_DIR,
  autoSaveImageCopy: true,
  ocrEngine: 'local',
  quickerOcr: { port: 668, secure: true, token: '', action: '', maxWaitMs: 30000, delivery: 'returnValue' },
};

export const DEFAULT_TRANSFER_STATION_SETTINGS: TransferStationSettings = {
  enabled: true,
  panelWidth: 420,
  acceptExternalDrops: true,
  dragToShortcutFolders: true,
  dropAction: 'copy',
  iconSize: 28,
  showIcon: true,
  confirmClear: true,
};
