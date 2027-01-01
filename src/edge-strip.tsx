import { emit, listen } from '@tauri-apps/api/event';
import {
  EDGE_STRIP_READY_EVENT,
  EDGE_STRIP_STYLE_EVENT,
  applyEdgeStripStyle,
  resolveEdgeStripStyle,
  sameEdgeStripStyle,
  type EdgeStripStyle,
} from './lib/edgeStripStyle';
import './edge-strip.css';

type Edge = 'left' | 'right' | 'top';

type PersistedConfig = {
  state?: {
    theme?: string;
    behavior?: {
      edgeStripSize?: number;
      edgeStripOpacity?: number;
      edgeStripUseThemeColor?: boolean;
      edgeStripColor?: string;
    };
  };
};

function readPersistedConfig(): PersistedConfig['state'] {
  try {
    const raw = localStorage.getItem('win-launcher-config');
    if (!raw) return undefined;
    return (JSON.parse(raw) as PersistedConfig).state;
  } catch {
    return undefined;
  }
}

function updateEdgeClass(element: HTMLElement, edge: Edge) {
  element.classList.remove('edge-strip-left', 'edge-strip-right', 'edge-strip-top');
  element.classList.add(`edge-strip-${edge}`);
}

const root = document.getElementById('root');
if (!root) throw new Error('edge-strip root element not found');

const strip = document.createElement('div');
strip.className = 'edge-strip edge-strip-left';
strip.title = '悬停展开快捷启动器';
const glow = document.createElement('div');
glow.className = 'edge-strip-glow';
strip.append(glow);
root.replaceChildren(strip);

let currentStyle: EdgeStripStyle | null = null;
let armed = false;
let visibleOnce = false;
let disposed = false;
const unlistenCallbacks: Array<() => void> = [];

const apply = (next: EdgeStripStyle) => {
  if (sameEdgeStripStyle(currentStyle, next)) return;
  currentStyle = next;
  applyEdgeStripStyle(next);
};

const wake = () => {
  if (!armed) return;
  armed = false;
  void emit('edge-strip-hover').catch(() => undefined);
};

const arm = () => {
  if (visibleOnce) armed = true;
};

strip.addEventListener('mouseleave', arm);
strip.addEventListener('mouseenter', wake);
strip.addEventListener('mousemove', wake);

apply(resolveEdgeStripStyle(readPersistedConfig()));

const onStorage = (event: StorageEvent) => {
  if (event.key === null || event.key === 'win-launcher-config') {
    apply(resolveEdgeStripStyle(readPersistedConfig()));
  }
};
window.addEventListener('storage', onStorage);

function track(unlisten: () => void) {
  if (disposed) unlisten();
  else unlistenCallbacks.push(unlisten);
}

void listen<{ edge: Edge }>('edge-strip-config', ({ payload }) => {
  updateEdgeClass(strip, payload.edge);
}).then(track).catch(console.warn);
void listen('edge-strip-sleep', () => {
  // 主窗口刚隐藏时，鼠标通常还压在触发条上，必须先离开再允许唤醒。
  armed = false;
  visibleOnce = true;
}).then(track).catch(console.warn);

void listen<EdgeStripStyle>(EDGE_STRIP_STYLE_EVENT, ({ payload }) => apply(payload)).then((unlisten) => {
  track(unlisten);
  // 监听挂好后再通知主窗口补发当前外观，避免错过启动时的推送。
  if (!disposed) return emit(EDGE_STRIP_READY_EVENT);
}).catch(console.warn);

window.addEventListener('pagehide', (event) => {
  if (event.persisted || disposed) return;
  disposed = true;
  strip.removeEventListener('mouseleave', arm);
  strip.removeEventListener('mouseenter', wake);
  strip.removeEventListener('mousemove', wake);
  window.removeEventListener('storage', onStorage);
  unlistenCallbacks.splice(0).forEach((unlisten) => unlisten());
});
