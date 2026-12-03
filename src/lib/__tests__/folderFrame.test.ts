import { describe, expect, it } from 'vitest';
import {
  FOLDER_FRAME_DEFAULT_HEIGHT,
  FOLDER_FRAME_DEFAULT_WIDTH,
  FOLDER_FRAME_MAX_WIDTH,
  FOLDER_FRAME_MIN_WIDTH,
  canBecomeFolderFrame,
  clampFolderFrameSize,
  folderFrameModeLabel,
  folderFrameModePatch,
  folderFrameOffPatch,
  folderFramePatch,
  resolveFolderFrame
} from '../folderFrame';
import type { ShortcutItem } from '../../types';

function item(overrides: Partial<ShortcutItem> = {}): Pick<ShortcutItem, 'type' | 'path' | 'folderFrame'> {
  return { type: 'folder', path: 'D:\\Projects\\yue', ...overrides };
}

describe('v274 文件夹项目 → 文件夹框', () => {
  it('文件夹项目的补丁：默认尺寸 + 只看子文件夹', () => {
    expect(folderFramePatch()).toEqual({
      folderFrame: { width: FOLDER_FRAME_DEFAULT_WIDTH, height: FOLDER_FRAME_DEFAULT_HEIGHT, mode: 'folders' }
    });
    expect(folderFramePatch('all').folderFrame?.mode).toBe('all');
  });

  it('普通文件夹项目可以变成文件夹框，已经是的就不出现入口', () => {
    expect(canBecomeFolderFrame(item())).toBe(true);
    expect(canBecomeFolderFrame(item({ folderFrame: { width: 220, height: 260, mode: 'folders' } }))).toBe(false);
  });

  it('非文件夹 / 空路径都排除', () => {
    expect(canBecomeFolderFrame(item({ type: 'file' }))).toBe(false);
    expect(canBecomeFolderFrame(item({ path: '   ' }))).toBe(false);
    expect(canBecomeFolderFrame(null)).toBe(false);
  });

  it('resolveFolderFrame 只认文件夹项目', () => {
    const frame = { width: 300, height: 320, mode: 'all' as const };
    expect(resolveFolderFrame(item({ folderFrame: frame }))).toEqual(frame);
    expect(resolveFolderFrame(item({ type: 'file', folderFrame: frame }))).toBeNull();
    expect(resolveFolderFrame(item())).toBeNull();
  });

  it('尺寸夹在合理范围内，脏值退回默认', () => {
    expect(clampFolderFrameSize({ width: 10, height: 10, mode: 'all' }).width).toBe(FOLDER_FRAME_MIN_WIDTH);
    expect(clampFolderFrameSize({ width: 99999, height: 99999, mode: 'all' }).width).toBe(FOLDER_FRAME_MAX_WIDTH);
    expect(clampFolderFrameSize({ width: Number.NaN, height: Number.NaN, mode: 'bogus' as never })).toEqual({
      width: FOLDER_FRAME_DEFAULT_WIDTH,
      height: FOLDER_FRAME_DEFAULT_HEIGHT,
      mode: 'folders'
    });
  });

  it('切模式保留尺寸，还原时整字段清掉', () => {
    expect(folderFrameModePatch({ width: 400, height: 300, mode: 'folders' }, 'all')).toEqual({
      folderFrame: { width: 400, height: 300, mode: 'all' }
    });
    expect(folderFrameOffPatch()).toEqual({ folderFrame: undefined });
    expect(folderFrameModeLabel('folders')).toBe('子文件夹');
    expect(folderFrameModeLabel('all')).toBe('全部文件');
  });
});
