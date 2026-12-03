import { Cloud, Download, Github, Loader2, RefreshCw, ShieldCheck, Upload, Unplug } from 'lucide-react';
import { useEffect, useState } from 'react';
import { uiAlert, uiConfirm } from '../../lib/uiDialog';
import { showLauncherNotice } from '../../lib/notify';
import { useAppStore } from '../../stores/appStore';
import {
  connectGitHubBackup,
  createGitHubBackupRepository,
  disconnectGitHubBackup,
  listGitHubBackups,
  restoreGitHubBackup,
  saveGitHubBackup,
  type GitHubBackupEntry,
} from '../../lib/githubBackup';

function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export function GitHubBackupSettingsSection() {
  const settings = useAppStore((state) => state.githubBackup);
  const update = useAppStore((state) => state.updateGitHubBackup);
  const exportConfig = useAppStore((state) => state.exportConfig);
  const importConfig = useAppStore((state) => state.importConfig);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [entries, setEntries] = useState<GitHubBackupEntry[]>([]);
  const [error, setError] = useState('');

  async function createRepository() {
    if (!token.trim()) return void uiAlert('请先输入 GitHub PAT。令牌只会交给 GitHub，并由 Windows DPAPI 加密保存。');
    if (!await uiConfirm('将创建一个名为 Backup-YueLauncher 的私有 GitHub 仓库，需要 PAT 具备创建用户仓库的权限。继续吗？', '创建私有备份仓库')) return;
    setBusy(true); setError('');
    try {
      const status = await createGitHubBackupRepository(token.trim());
      update({ enabled: true, repository: status.repository, branch: status.branch, deviceName: status.deviceName });
      setToken('');
      showLauncherNotice('私有 GitHub 备份仓库已创建并连接');
    } catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }

  async function connect() {
    if (!settings.repository.trim()) return void uiAlert('请填写 GitHub 仓库地址。');
    setBusy(true); setError('');
    try {
      const status = await connectGitHubBackup({ repository: settings.repository, branch: settings.branch, deviceName: settings.deviceName, token: token.trim() || undefined, config: exportConfig() });
      update({ enabled: true, repository: status.repository, branch: status.branch, deviceName: status.deviceName });
      setToken('');
      showLauncherNotice('GitHub 备份已连接');
    } catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }

  async function backupNow() {
    setBusy(true); setError('');
    try { await saveGitHubBackup({ repository: settings.repository, branch: settings.branch || 'main', deviceName: settings.deviceName || 'yue-launcher', config: exportConfig() }); showLauncherNotice('配置已备份到 GitHub'); await refreshHistory(); }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }

  async function refreshHistory() {
    if (!settings.repository.trim()) return;
    try { setEntries(await listGitHubBackups(settings.repository, settings.branch || 'main', settings.deviceName || 'yue-launcher')); }
    catch (e) { setError(String(e)); }
  }

  async function restore(entry: GitHubBackupEntry) {
    if (!await uiConfirm(`确定从 GitHub 恢复 ${entry.name} 吗？当前配置会被替换。`, '恢复 GitHub 备份')) return;
    setBusy(true); setError('');
    try { importConfig(JSON.parse(await restoreGitHubBackup(settings.repository, settings.branch || 'main', entry.path))); showLauncherNotice('已恢复 GitHub 配置备份'); }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }

  async function disconnect() {
    if (!await uiConfirm('断开 GitHub 备份会清除本机保存的 PAT，并关闭自动备份。远端仓库和历史备份不会删除。', '断开 GitHub 备份')) return;
    await disconnectGitHubBackup();
    update({ enabled: false, autoBackup: false, repository: '', branch: 'main' });
    setEntries([]);
    showLauncherNotice('已断开 GitHub 备份');
  }

  useEffect(() => { void refreshHistory(); }, [settings.branch, settings.deviceName, settings.repository]);

  return <section className="settings-section narrow-section" data-settings-search-root="github-backup">
    <h3>GitHub 配置备份</h3>
    <p className="settings-hint"><ShieldCheck size={14} /> 私有仓库备份使用 GitHub Contents API；PAT 只保存在本机 DPAPI 文件，不写入配置 JSON、日志或仓库地址。</p>
    <div className="settings-subtitle">首次连接</div>
    <div className="field-row"><label>GitHub PAT</label><input className="soft-input" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="ghp_… / github_pat_…" autoComplete="off" /></div>
    <div className="field-row"><label>仓库地址</label><input className="soft-input" value={settings.repository} onChange={(e) => update({ repository: e.target.value })} placeholder="https://github.com/owner/repo.git" /></div>
    <div className="button-row"><button className="btn-primary" disabled={busy} onClick={() => void connect()}><Github size={14} />连接已有仓库</button><button className="btn-secondary" disabled={busy} onClick={() => void createRepository()}><Cloud size={14} />创建 Backup-YueLauncher 私有仓库</button></div>
    <p className="settings-hint">仓库创建需要 PAT 的创建用户仓库权限；不会自动创建公共仓库，也不会把 PAT 拼进 URL。</p>
    <div className="settings-subtitle settings-subtitle-spaced">备份策略</div>
    <div className="field-row"><label>分支</label><input className="soft-input" value={settings.branch} onChange={(e) => update({ branch: e.target.value })} /></div>
    <div className="field-row"><label>设备名</label><input className="soft-input" value={settings.deviceName} onChange={(e) => update({ deviceName: e.target.value })} placeholder="默认使用电脑名" /></div>
    <label className="check-row"><input type="checkbox" checked={settings.autoBackup} onChange={(e) => update({ autoBackup: e.target.checked, enabled: e.target.checked || settings.enabled })} />开启定时自动备份</label>
    <div className="field-row"><label>备份间隔：{settings.intervalMinutes} 分钟</label><input type="range" min={5} max={1440} step={5} value={settings.intervalMinutes} onChange={(e) => update({ intervalMinutes: Number(e.target.value) })} /></div>
    <div className="button-row"><button className="btn-primary" disabled={busy || !settings.repository || !settings.enabled} onClick={() => void backupNow()}><Upload size={14} />立即备份</button><button className="btn-secondary" disabled={busy || !settings.repository} onClick={() => void refreshHistory()}><RefreshCw size={14} />刷新历史</button><button className="btn-secondary" disabled={busy || !settings.enabled} onClick={() => void disconnect()}><Unplug size={14} />断开连接</button></div>
    {error && <p className="settings-error">{error}</p>}
    <div className="settings-subtitle settings-subtitle-spaced">远端历史</div>
    {entries.length === 0 ? <p className="settings-hint">暂无备份记录。连接仓库后点击“刷新历史”。</p> : <div className="settings-data-snapshot-card">{entries.map((entry) => <div key={entry.path} className="button-row"><span title={entry.path}>{entry.name} · {formatBytes(entry.size)}</span><button className="btn-secondary btn-compact" disabled={busy} onClick={() => void restore(entry)}><Download size={13} />恢复</button></div>)}</div>}
  </section>;
}
