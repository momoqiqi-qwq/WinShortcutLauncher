import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, ClipboardCopy, LocateFixed, RefreshCw, ScanSearch, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { analyzeAppConfig, formatConfigDiagnostics, type DiagnosticEntry } from '../../lib/configDiagnostics';
import { showLauncherNotice } from '../../lib/notify';
import { getProcessIntegrityStatus, relaunchWithHighPermissions, relaunchWithStandardPermissions, type ProcessIntegrityStatus } from '../../lib/processIntegrity';
import { useAppStore } from '../../stores/appStore';

function issueClass(severity: 'error' | 'warning' | 'info') {
  return `diagnostic-issue diagnostic-${severity}`;
}

function entryLocation(entry: DiagnosticEntry) {
  const parts = [entry.groupName];
  if (entry.directoryName) parts.push(entry.directoryName);
  if (entry.itemName) parts.push(entry.itemName);
  return parts.join(' / ');
}

export function DiagnosticsSettingsSection() {
  const groups = useAppStore((state) => state.groups);
  const setActiveGroup = useAppStore((state) => state.setActiveGroup);
  const setActiveDirectory = useAppStore((state) => state.setActiveDirectory);
  const selectItem = useAppStore((state) => state.selectItem);
  const clearSelection = useAppStore((state) => state.clearSelection);
  const setSettingsOpen = useAppStore((state) => state.setSettingsOpen);
  const [refreshToken, setRefreshToken] = useState(0);
  const [expandedIssues, setExpandedIssues] = useState<Set<string>>(new Set());
  const [integrityStatus, setIntegrityStatus] = useState<ProcessIntegrityStatus | null>(null);
  const [integrityError, setIntegrityError] = useState('');
  const [relaunchBusy, setRelaunchBusy] = useState(false);
  const [relaunchHint, setRelaunchHint] = useState('');
  const result = useMemo(() => analyzeAppConfig({ groups }), [groups, refreshToken]);

  useEffect(() => {
    let disposed = false;
    void getProcessIntegrityStatus().then((status) => {
      if (disposed) return;
      setIntegrityStatus(status);
      setIntegrityError('');
    }).catch((error) => {
      if (disposed) return;
      setIntegrityStatus(null);
      setIntegrityError(String(error));
    });
    return () => { disposed = true; };
  }, [refreshToken]);

  async function copySummary() {
    const text = formatConfigDiagnostics(result);
    try {
      await navigator.clipboard.writeText(text);
      showLauncherNotice('诊断摘要已复制');
    } catch {
      showLauncherNotice('复制失败，请检查剪贴板权限');
    }
  }

  async function relaunchAsStandard() {
    setRelaunchBusy(true);
    setRelaunchHint('正在用桌面 Shell 的普通令牌启动新实例…');
    try {
      const message = await relaunchWithStandardPermissions();
      setRelaunchHint(message);
      showLauncherNotice(message, { durationMs: 6000 });
    } catch (error) {
      setRelaunchBusy(false);
      const text = String(error);
      setRelaunchHint(text);
      showLauncherNotice(`按标准权限重启失败：${text}`, { durationMs: 9000 });
    }
  }

  async function relaunchAsHigh() {
    setRelaunchBusy(true);
    setRelaunchHint('已请求管理员权限，请在 UAC 窗口里确认…');
    try {
      const message = await relaunchWithHighPermissions();
      setRelaunchHint(message);
      showLauncherNotice(message, { durationMs: 6000 });
    } catch (error) {
      setRelaunchBusy(false);
      const text = String(error);
      setRelaunchHint(text);
      showLauncherNotice(`切换到高权限失败：${text}`, { durationMs: 9000 });
    }
  }

  function toggleIssue(code: string) {
    setExpandedIssues((current) => {
      const next = new Set(current);
      next.has(code) ? next.delete(code) : next.add(code);
      return next;
    });
  }

  function jumpTo(entry: DiagnosticEntry) {
    setActiveGroup(entry.groupId);
    if (entry.directoryId) setActiveDirectory(entry.directoryId);
    clearSelection();
    if (entry.itemId) selectItem(entry.itemId, false);
    setSettingsOpen(false);
    window.setTimeout(() => {
      if (entry.itemId) {
        document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(entry.itemId)}"]`)?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
      } else if (entry.directoryId) {
        document.querySelector<HTMLElement>(`[data-directory-id="${CSS.escape(entry.directoryId)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      } else {
        document.querySelector<HTMLElement>(`[data-group-id="${CSS.escape(entry.groupId)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
      }
    }, 180);
    showLauncherNotice(`已跳转到：${entryLocation(entry)}`);
  }

  return (
    <div className="settings-category-grid diagnostics-settings-grid">
      <section className="settings-section diagnostics-summary-section">
        <div className="settings-section-title-row">
          <div>
            <h3>{integrityStatus?.isMedium ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />} Windows 权限 / 拖放兼容</h3>
            <p className="settings-hint">主进程默认应为 Medium Integrity。管理员功能仍由单个快捷项目通过 runas 单独提权，不需要让整个 Launcher 长期处于 High。</p>
          </div>
          <span className={`diagnostic-result-badge ${integrityStatus?.isMedium ? 'healthy' : 'has-issues'}`}>
            {integrityStatus ? `${integrityStatus.level} · RID 0x${integrityStatus.rid.toString(16)}` : '检测中'}
          </span>
        </div>
        {integrityError ? (
          <div className="diagnostic-issue diagnostic-warning">
            <strong>无法读取当前 Integrity Level</strong>
            <small>{integrityError}</small>
          </div>
        ) : integrityStatus ? (
          <div className={integrityStatus.isMedium ? 'diagnostic-healthy-card' : 'diagnostic-issue diagnostic-warning'}>
            {integrityStatus.isMedium ? <CheckCircle2 size={24} /> : <AlertTriangle size={24} />}
            <div><strong>{integrityStatus.isMedium ? '标准 Medium · 拖放权限匹配' : integrityStatus.isAboveMedium ? '权限高于 Medium · 拖放可能被 UIPI 阻止' : '权限低于 Medium · 部分功能可能受限'}</strong><small>{integrityStatus.message}</small></div>
          </div>
        ) : null}
        {integrityStatus ? (
          <div className="diagnostic-integrity-actions">
            {integrityStatus.isAboveMedium ? (
              <button className="btn-secondary btn-compact" onClick={relaunchAsStandard} disabled={relaunchBusy}>
                <ShieldCheck size={13} /> {relaunchBusy ? '正在以标准权限重启…' : '切回标准权限'}
              </button>
            ) : (
              <button className="btn-secondary btn-compact" onClick={relaunchAsHigh} disabled={relaunchBusy}>
                <ShieldCheck size={13} /> {relaunchBusy ? '正在请求管理员权限…' : '切换到高权限模式'}
              </button>
            )}
            <span className="settings-hint">{relaunchHint || (integrityStatus.isAboveMedium
              ? '用桌面 Shell 的普通令牌重新拉起一个标准权限实例，当前高权实例随即退出；单个项目仍可右键「以管理员身份运行」单独提权。'
              : '高权限模式以管理员身份重启（弹 UAC）：能直接启动需要提权的程序、写 Program Files / HKLM 注册表；代价是从资源管理器或浏览器拖进来的文件会被 UIPI 拒绝。')}</span>
          </div>
        ) : null}
      </section>

      <section className="settings-section diagnostics-summary-section">
        <div className="settings-section-title-row">
          <div>
            <h3><ScanSearch size={17} /> 配置自检</h3>
            <p className="settings-hint">检查重复 ID、空路径、异常网址、重复项目和缺失图标。展开问题可查看父目录、子目录、项目和路径，并一键跳转。</p>
          </div>
          <div className="settings-inline-actions">
            <button className="btn-secondary btn-compact" onClick={() => setRefreshToken((value) => value + 1)}>
              <RefreshCw size={13} /> 重新检查
            </button>
            <button className="btn-secondary btn-compact" onClick={copySummary}>
              <ClipboardCopy size={13} /> 复制详细摘要
            </button>
          </div>
        </div>

        <div className="diagnostic-stat-grid">
          <div><strong>{result.summary.groups}</strong><span>父目录</span></div>
          <div><strong>{result.summary.directories}</strong><span>子目录</span></div>
          <div><strong>{result.summary.items}</strong><span>项目</span></div>
          <div><strong>{result.summary.notes}</strong><span>便签</span></div>
          <div><strong>{result.summary.urls}</strong><span>网址</span></div>
          <div><strong>{result.summary.missingIcons}</strong><span>缺失图标</span></div>
        </div>
      </section>

      <section className="settings-section diagnostics-result-section">
        <div className="settings-section-title-row">
          <h3>{result.issues.length ? <AlertTriangle size={17} /> : <CheckCircle2 size={17} />} 检查结果</h3>
          <span className={`diagnostic-result-badge ${result.issues.length ? 'has-issues' : 'healthy'}`}>
            {result.issues.length ? `${result.issues.length} 类提示` : '状态正常'}
          </span>
        </div>

        {result.issues.length === 0 ? (
          <div className="diagnostic-healthy-card">
            <CheckCircle2 size={24} />
            <div><strong>没有发现明显配置问题</strong><small>仍建议定期导出配置作为备份。</small></div>
          </div>
        ) : (
          <div className="diagnostic-issue-list">
            {result.issues.map((issue) => {
              const expanded = expandedIssues.has(issue.code);
              return (
                <div className={issueClass(issue.severity)} key={issue.code}>
                  <button type="button" className="diagnostic-issue-toggle" onClick={() => toggleIssue(issue.code)}>
                    <span className="diagnostic-expand-icon">{expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</span>
                    <span className="diagnostic-issue-head-copy"><strong>{issue.title}</strong><small>{issue.detail}</small></span>
                    <span className="diagnostic-count-badge">{issue.entries.length || issue.count}</span>
                  </button>
                  {expanded && (
                    <div className="diagnostic-entry-list">
                      {issue.entries.map((entry) => (
                        <div className="diagnostic-entry" key={entry.key}>
                          <div className="diagnostic-entry-copy">
                            <strong>{entryLocation(entry)}</strong>
                            <span>{entry.message}</span>
                            {entry.path && <code title={entry.path}>{entry.path}</code>}
                          </div>
                          <button type="button" className="btn-secondary btn-compact diagnostic-jump-button" onClick={() => jumpTo(entry)}>
                            <LocateFixed size={13} /> 跳转
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="settings-section diagnostics-test-section">
        <h3>开发回归测试</h3>
        <p className="settings-hint">源码包已加入 Vitest 测试和持续集成配置。打包前运行 <code>npm run verify</code>，会先执行回归测试，再执行 TypeScript 与 Vite 构建。</p>
        <div className="diagnostic-command-row">
          <code>npm test</code>
          <code>npm run verify</code>
          <code>npm run test:watch</code>
        </div>
      </section>
    </div>
  );
}
