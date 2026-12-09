import type { CSSProperties } from 'react';
import { useAppStore } from '../../stores/appStore';
import { SliderRow } from './SettingsPrimitives';

export function DragSettingsSection() {
  const behavior = useAppStore((state) => state.behavior);
  const updateBehavior = useAppStore((state) => state.updateBehavior);
  return (
    <section className="settings-section narrow-section">
      <h3>拖动</h3>
      <p className="settings-hint">调整项目拖动排序，以及从浏览器拖入网站后的行为。启用单击启动时，需长按后再拖动。</p>
      <label className="check-row">
        <input type="checkbox" checked={behavior.promptRenameDroppedWebsite !== false} onChange={(event) => updateBehavior({ promptRenameDroppedWebsite: event.target.checked })} />
        拖入网站后显示命名选择界面
      </label>
      <p className="settings-hint">默认开启。开启后可在“标签页标题命名”和“网站地址命名”之间选择，也可以先手动修改其中一个再确定；取消则不添加该网站。关闭后直接使用浏览器提供的名称或域名。</p>
      <label className="check-row">
        <input type="checkbox" checked={behavior.revealPanelOnExternalDrag !== false} onChange={(event) => updateBehavior({ revealPanelOnExternalDrag: event.target.checked })} />
        拖动文件或网页时提前显示面板
      </label>
      <p className="settings-hint">默认开启。面板贴在屏幕边缘自动隐藏（只剩几像素的触发条）后，按住左键拖着一个网页、链接或文件，先把指针拖过界面中线、走到靠隐藏边那一半，再靠近屏幕边缘（离触发条 220 像素以内），面板才会整块滑出来，不用等指针压到触发条上，松手正好落进网格。只靠近、没越过中线不弹。拖动窗口、在浏览器页面里拖图片换标签这类动作不会触发。关掉后只在指针压到触发条时按原来的贴边规则弹出。</p>
      <SliderRow label="项目长按进入拖动" min={80} max={1200} step={10} value={behavior.itemDragLongPressMs ?? 220} unit=" ms" onChange={(value) => updateBehavior({ itemDragLongPressMs: value })} />
      <SliderRow label="拖动前允许抖动" min={2} max={28} step={1} value={behavior.itemDragTolerance ?? 10} unit=" px" onChange={(value) => updateBehavior({ itemDragTolerance: value })} />
      <div className="settings-subtitle settings-subtitle-spaced">拖动外观</div>
      <div className="field-row"><label>拖动时项目背景颜色</label><div className="color-pick-row"><input type="color" value={behavior.itemDragBackgroundColor || '#5b8def'} onChange={(event) => updateBehavior({ itemDragBackgroundColor: event.target.value })} /><span className="settings-hint">拖动中的项目底色</span></div></div>
      <div className="field-row"><label>拖动时发光颜色</label><div className="color-pick-row"><input type="color" value={behavior.itemDragGlowColor || '#5b8def'} onChange={(event) => updateBehavior({ itemDragGlowColor: event.target.value })} /><span className="settings-hint">拖动边缘和光晕颜色</span></div></div>
      <SliderRow label="拖动发光亮度" min={0} max={1} step={0.05} value={Number((behavior.itemDragGlowBrightness ?? 0.72).toFixed(2))} onChange={(value) => updateBehavior({ itemDragGlowBrightness: Math.round(value * 100) / 100 })} />
      <div className="drag-preview-wrap"><div className="drag-preview-card" style={{ '--item-drag-bg': behavior.itemDragBackgroundColor || '#5b8def', '--item-drag-glow': behavior.itemDragGlowColor || '#5b8def', '--item-drag-glow-brightness': String(behavior.itemDragGlowBrightness ?? 0.72) } as CSSProperties}><span className="drag-preview-icon">Aa</span><span>拖动效果预览</span></div></div>
    </section>
  );
}
