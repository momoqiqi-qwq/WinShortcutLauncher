import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { startProfileSession } from './lib/profileSession';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import './index.css';
import './components/TopBar/TopBar.css';
import './components/Sidebar/Sidebar.css';
import './components/ContentArea/ItemCard.css';
import './components/ContentArea/ContentArea.css';
import './components/ContextMenu/ContextMenu.css';
import './components/Settings/Settings.css';
import './components/DropImportDialog/DropImportDialog.css';

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);
void startProfileSession().then(() => root.render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
)).catch(error => {
  console.error('工作区加载失败', error);
  root.render(<main role="alert" style={{ padding: 24 }}>
    <p>无法打开配置。为保护原数据，已停止自动保存。</p>
    <p>{error instanceof Error ? error.message : '请检查存储空间后再试。'}</p>
    <button onClick={() => window.location.reload()}>重试</button>
  </main>);
});
