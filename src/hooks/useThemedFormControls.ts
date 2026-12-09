import { useEffect } from 'react';

function updateRangeProgress(input: HTMLInputElement) {
  if (input.type !== 'range') return;
  const min = Number.isFinite(Number(input.min)) ? Number(input.min) : 0;
  const max = Number.isFinite(Number(input.max)) ? Number(input.max) : 100;
  const value = Number(input.value);
  const span = max - min;
  const progress = span > 0 && Number.isFinite(value)
    ? Math.max(0, Math.min(100, ((value - min) / span) * 100))
    : 0;
  input.style.setProperty('--range-progress', `${progress}%`);
  // 无单位比例：填充画在 track 上，断点靠它换算到 thumb 圆心的轨迹，
  // 拖动时蓝/灰交界才始终对准圆点（而非按 input 全宽百分比错开约 10%）。
  input.style.setProperty('--range-ratio', `${progress / 100}`);
}

function updateRangesInside(root: ParentNode) {
  if (root instanceof HTMLInputElement) updateRangeProgress(root);
  root.querySelectorAll?.('input[type="range"]').forEach((element) => {
    if (element instanceof HTMLInputElement) updateRangeProgress(element);
  });
}

/** Keeps themed range progress fills in sync for controls mounted in floating panels. */
export function useThemedFormControls() {
  useEffect(() => {
    updateRangesInside(document);

    const handleValueChange = (event: Event) => {
      if (event.target instanceof HTMLInputElement) updateRangeProgress(event.target);
    };
    const refreshAfterAction = () => window.requestAnimationFrame(() => updateRangesInside(document));
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => mutation.addedNodes.forEach((node) => {
        if (node instanceof HTMLElement) updateRangesInside(node);
      }));
    });

    const markRangeDragging = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLInputElement && target.type === 'range') target.dataset.rangeDragging = '';
    };
    const clearRangeDragging = () => {
      document.querySelectorAll<HTMLInputElement>('input[type="range"][data-range-dragging]')
        .forEach((element) => { delete element.dataset.rangeDragging; });
    };

    document.addEventListener('input', handleValueChange, true);
    document.addEventListener('change', handleValueChange, true);
    document.addEventListener('click', refreshAfterAction, true);
    document.addEventListener('pointerdown', markRangeDragging, true);
    document.addEventListener('pointerup', clearRangeDragging, true);
    document.addEventListener('pointercancel', clearRangeDragging, true);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      document.removeEventListener('input', handleValueChange, true);
      document.removeEventListener('change', handleValueChange, true);
      document.removeEventListener('click', refreshAfterAction, true);
      document.removeEventListener('pointerdown', markRangeDragging, true);
      document.removeEventListener('pointerup', clearRangeDragging, true);
      document.removeEventListener('pointercancel', clearRangeDragging, true);
      observer.disconnect();
    };
  }, []);
}
