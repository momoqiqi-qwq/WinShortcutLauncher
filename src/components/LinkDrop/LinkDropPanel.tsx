import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { CheckCheck, Copy, ExternalLink, FolderOpen, Inbox, Puzzle, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react';
import { clearAll, extensionOpenFolder, extensionOpenPage, extensionPrepare, extensionStatus, formatReceivedAt, hostOf, LINK_DROP_ENDPOINT, markAllRead, markRead, policyApply, policyRemove, policyStatus, refresh, removeItems, type LinkDropExtensionStatus, type LinkDropItem, type LinkDropPolicyStatus, type LinkDropSnapshot } from '../../lib/linkDrop';
import { showLauncherNotice } from '../../lib/notify';
import './LinkDropPanel.css';

export interface LinkDropPanelProps {
  open: boolean;
  closing: boolean;
  snapshot: LinkDropSnapshot;
  onClose: () => void;
}

function sourceBadge(item: LinkDropItem) {
  if (item.sourceType === 'bookmark') {
    return <span className="link-drop-badge bookmark" title={item.sourceLabel ? `书签：${item.sourceLabel}` : '来自书签'}>{item.sourceLabel ? item.sourceLabel.split('/').pop()?.trim() || '书签' : '书签'}</span>;
  }
  return <span className="link-drop-badge tab">标签页</span>;
}

// v267: 带落点的条目显示「配置 / 父 / 子」和落地状态，落地成功变成常亮的已落地徽章。
function targetBadge(item: LinkDropItem) {
  if (!item.target) return null;
  const { profileName, groupName, directoryName } = item.target;
  const path = [profileName, groupName, directoryName].filter(Boolean).join(' / ');
  return (
    <span className={`link-drop-badge landed ${item.landedAt ? 'done' : 'pending'}`} title={item.landedAt ? `已落地：${path}` : `准备落地到：${path}`}>
      {item.landedAt ? '已落地' : '待落地'} · {path}
    </span>
  );
}

function previewImage(item: LinkDropItem) {
  return item.favicon ? <img className="link-drop-favicon" src={item.favicon} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="link-drop-favicon fallback">{hostOf(item.url).slice(0, 1).toUpperCase()}</span>;
}

// v281: 打开面板时要连做三次 IPC（读扩展状态、必要时把扩展文件铺到磁盘、读注册表策略），
// 全塞在首帧里会把展开动画堵住。挪到空闲回调，图标先出来，状态随后补。
function whenIdle(run: () => void) {
  const ric = (window as unknown as {
    requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
  }).requestIdleCallback;
  const cic = (window as unknown as { cancelIdleCallback?: (handle: number) => void }).cancelIdleCallback;
  if (typeof ric === 'function') {
    const handle = ric(run, { timeout: 700 });
    return () => {
      if (typeof cic === 'function') cic(handle);
    };
  }
  const timer = window.setTimeout(run, 60);
  return () => window.clearTimeout(timer);
}

// v281: 每行单独 memo。最多 500 行，快照一变（比如又来了一条链接）时
// 只重绘真正变过的那几行，不再整串重建。
const LinkDropRow = memo(function LinkDropRow({
  item,
  onOpen,
  onCopy,
  onRemove,
}: {
  item: LinkDropItem;
  onOpen: (item: LinkDropItem) => void;
  onCopy: (item: LinkDropItem) => void;
  onRemove: (item: LinkDropItem) => void;
}) {
  return (
    <div className={`link-drop-item ${item.read ? '' : 'unread'}`}>
      {previewImage(item)}
      <div className="link-drop-body">
        <button type="button" className="link-drop-item-title" title={item.title} onClick={() => onOpen(item)}>{item.title}</button>
        <div className="link-drop-meta">
          <span className="link-drop-host">{hostOf(item.url)}</span>
          {sourceBadge(item)}
          {targetBadge(item)}
          <span className="link-drop-time">{formatReceivedAt(item.receivedAt)}</span>
        </div>
      </div>
      <div className="link-drop-item-actions">
        <button type="button" title="打开" onClick={() => onOpen(item)}><ExternalLink size={14} /></button>
        <button type="button" title="复制链接" onClick={() => onCopy(item)}><Copy size={14} /></button>
        <button type="button" title="删除" onClick={() => onRemove(item)}><Trash2 size={14} /></button>
      </div>
    </div>
  );
});

export function LinkDropPanel({ open, closing, snapshot, onClose }: LinkDropPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [extStatus, setExtStatus] = useState<LinkDropExtensionStatus | null>(null);
  const [extBusy, setExtBusy] = useState(false);
  const [policy, setPolicy] = useState<LinkDropPolicyStatus | null>(null);
  const [policyBusy, setPolicyBusy] = useState(false);
  const items = snapshot.items;
  const unread = snapshot.unread;

  // 打开时刷新一次：避免面板显示的还是上一条事件之前的旧快照。
  useEffect(() => {
    if (open) void refresh();
  }, [open]);

  // v263: 扩展没连上时，把本地那份铺好并显示三步引导（Chrome 只给纳管机器开策略强装的口子）。
  // v281: 这条链会读状态、必要时真的往磁盘铺扩展文件，首帧里做等于把入场动画按住不放 —— 挪到空闲时。
  useEffect(() => {
    if (!open || snapshot.clients > 0) return;
    let cancelled = false;
    const stop = whenIdle(() => {
      void (async () => {
        let status = await extensionStatus();
        if (!cancelled && status && (!status.stagedPath || status.needsRefresh)) {
          await extensionPrepare();
          status = await extensionStatus();
        }
        if (!cancelled) setExtStatus(status);
      })();
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [open, snapshot.clients]);

  // v265: 强制安装策略的现状（写过没有、写了会不会真生效）。v281: 读注册表，同样挪到空闲时。
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const stop = whenIdle(() => {
      void (async () => {
        const next = await policyStatus();
        if (!cancelled) setPolicy(next);
      })();
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const statusText = useMemo(() => {
    if (!snapshot.running) return snapshot.lastError ? `未监听：${snapshot.lastError}` : '未监听';
    if (snapshot.clients > 0) return `监听 ${snapshot.port} · 扩展已连接`;
    return `监听 ${snapshot.port} · 等扩展连入`;
  }, [snapshot.running, snapshot.clients, snapshot.lastError, snapshot.port]);

  // v281: 这两个回调引用必须稳定（useCallback 空依赖），否则 memo 行每次都会因新函数引用重绘。
  const openItem = useCallback(async (item: LinkDropItem) => {
    await markRead([item.id]);
    await invoke('launch_item', {
      path: item.url,
      asAdmin: false,
      urlOpenMode: 'default',
      specifiedBrowserId: '',
      specifiedProfileId: '',
      customBrowsers: [],
    }).catch((error) => showLauncherNotice(`打开失败：${String(error)}`));
  }, []);

  const copyItem = useCallback(async (item: LinkDropItem) => {
    try {
      await navigator.clipboard.writeText(item.url);
      showLauncherNotice('链接已复制');
    } catch {
      showLauncherNotice('复制失败，剪贴板不可用');
    }
    await markRead([item.id]);
  }, []);

  const removeRow = useCallback(async (item: LinkDropItem) => {
    await removeItems([item.id]);
  }, []);

  async function handleOpenExtensionPage() {
    const ok = await extensionOpenPage();
    if (!ok) showLauncherNotice('没打开扩展页，手动在 Chrome 地址栏输入 chrome://extensions');
  }

  async function handleCopyExtensionPath() {
    const target = extStatus?.stagedPath;
    if (!target) return;
    try {
      await navigator.clipboard.writeText(target);
      showLauncherNotice('扩展文件夹路径已复制');
    } catch {
      showLauncherNotice('复制失败，剪贴板不可用');
    }
  }

  async function handleRestageExtension() {
    setExtBusy(true);
    try {
      const result = await extensionPrepare();
      setExtStatus(await extensionStatus());
      showLauncherNotice(result ? '扩展文件已就位（v' + result.version + '）' : '扩展文件准备失败');
    } finally {
      setExtBusy(false);
    }
  }

  async function handleOpenExtensionFolder() {
    const path = await extensionOpenFolder();
    if (!path) {
      showLauncherNotice('打不开扩展文件夹，先点「重新铺一份」');
      return;
    }
    setExtStatus(await extensionStatus());
  }

  async function handleApplyPolicy() {
    setPolicyBusy(true);
    try {
      const next = await policyApply();
      setPolicy(next);
      showLauncherNotice(
        next
          ? next.takesEffect
            ? '策略已写入：下次启动 Chrome 会自动装上'
            : '策略已写入（本机未纳管，Chrome 会忽略非商店条目）'
          : '写入策略失败',
      );
    } finally {
      setPolicyBusy(false);
    }
  }

  async function handleRemovePolicy() {
    setPolicyBusy(true);
    try {
      setPolicy(await policyRemove());
      showLauncherNotice('强制安装策略已移除');
    } finally {
      setPolicyBusy(false);
    }
  }

  async function handleClear() {
    if (!items.length) return;
    setBusy(true);
    try {
      await clearAll();
      showLauncherNotice('收件箱已清空');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      ref={panelRef}
      className={`link-drop-panel ${closing ? 'is-closing' : ''}`}
      data-no-drag
      onMouseDown={(event) => event.stopPropagation()}
    >
      <header className="link-drop-header">
        <div className="link-drop-title">
          <Inbox size={16} />
          <span>Link Drop 收件箱</span>
          {unread > 0 && <span className="link-drop-unread">{unread}</span>}
        </div>
        <div className="link-drop-header-actions">
          <button type="button" title="刷新" onClick={() => void refresh()}><RefreshCw size={15} /></button>
          <button type="button" title="关闭" onClick={onClose}><X size={15} /></button>
        </div>
      </header>

      <div className={`link-drop-status ${snapshot.running ? (snapshot.clients > 0 ? 'online' : 'idle') : 'offline'}`}>
        <span className="link-drop-dot" aria-hidden="true" />
        <span className="link-drop-status-text">{statusText}</span>
        <span className="link-drop-count">{items.length} 条</span>
      </div>

      <div className="link-drop-toolbar">
        <button type="button" onClick={() => void markAllRead()} disabled={unread === 0 || busy}><CheckCheck size={14} />全部已读</button>
        <button type="button" onClick={() => void handleClear()} disabled={items.length === 0 || busy}><Trash2 size={14} />清空</button>
      </div>

      {snapshot.clients === 0 && extStatus && (
        <div className="link-drop-setup">
          <div className="link-drop-setup-head">
            <Puzzle size={14} />
            <span>浏览器扩展还没连上</span>
          </div>
          <p className="link-drop-setup-text">{extStatus.policyBlockedReason}</p>
          {extStatus.stagedPath ? (
            <>
              <ol className="link-drop-setup-steps">
                <li>点「打开扩展页」，或手动在 Chrome 输入 <code>chrome://extensions</code></li>
                <li>右上角打开「开发者模式」</li>
                <li>点「加载已解压的扩展程序」，选下面这个文件夹</li>
              </ol>
              <code className="link-drop-setup-path" title={extStatus.stagedPath}>{extStatus.stagedPath}</code>
              <p className="link-drop-setup-note">装好后这条提示会自己消失——扩展连上 {snapshot.port} 就算成功。</p>
            </>
          ) : (
            <p className="link-drop-setup-note">扩展文件还没铺到本地，点下面的「重新铺一份」。</p>
          )}
          <div className="link-drop-setup-actions">
            <button type="button" onClick={() => void handleOpenExtensionPage()} disabled={!extStatus.chromeInstalled || !extStatus.stagedPath}><ExternalLink size={13} />打开扩展页</button>
            <button type="button" onClick={() => void handleCopyExtensionPath()} disabled={!extStatus.stagedPath}><Copy size={13} />复制路径</button>
            <button type="button" onClick={() => void handleOpenExtensionFolder()}><FolderOpen size={13} />打开文件夹</button>
            <button type="button" onClick={() => void handleRestageExtension()} disabled={extBusy}><RefreshCw size={13} />{extStatus.stagedPath ? '重新铺一份' : '铺到本地'}</button>
          </div>
          <div className="link-drop-policy">
            <div className="link-drop-policy-head">
              <ShieldCheck size={13} />
              <span>强制安装（写注册表）</span>
              {policy ? (
                policy.applied
                  ? <span className={'link-drop-policy-badge ' + (policy.takesEffect ? 'ok' : 'pending')}>{policy.takesEffect ? '已生效' : '已写入 · 未生效'}</span>
                  : <span className="link-drop-policy-badge">未写入</span>
              ) : null}
            </div>
            {policy ? <p className="link-drop-policy-note">{policy.note}</p> : null}
            {policy?.machineError ? <p className="link-drop-policy-warn">机器级没写成：{policy.machineError}</p> : null}
            {policy?.applied ? <code className="link-drop-policy-entry" title={policy.entry}>{policy.entry}</code> : null}
            <div className="link-drop-policy-actions">
              <button type="button" onClick={() => void handleApplyPolicy()} disabled={policyBusy}>{policy?.applied ? '重新写入' : '写入策略'}</button>
              <button type="button" onClick={() => void handleRemovePolicy()} disabled={policyBusy || !policy?.applied}>移除策略</button>
            </div>
          </div>
        </div>
      )}

      <div className="link-drop-list">
        {items.length === 0 && (
          <div className="link-drop-empty">
            <Inbox size={28} />
            <p>还没有收到链接</p>
            <p className="hint">在 Chrome 扩展「Yue Link Drop」里把接收端填成 <code>{LINK_DROP_ENDPOINT}</code>，<br />打开网页点「发送到 Link Hub」或者勾选书签发过来。</p>
          </div>
        )}
        {items.map((item) => (
          <LinkDropRow key={item.id} item={item} onOpen={openItem} onCopy={copyItem} onRemove={removeRow} />
        ))}
      </div>

      {snapshot.storePath && (
        <footer className="link-drop-footer" title={snapshot.storePath}>数据文件：{snapshot.storePath}</footer>
      )}
    </div>
  );
}
