import { describe, expect, it } from 'vitest';
import { resolveLinkTarget } from '../directoryLinks';
import type { Directory, DirectoryLinkRef, Group } from '../../types';

function makeGroup(id: string, directoryIds: string[]): Group {
  return {
    id,
    name: id,
    order: 0,
    directories: directoryIds.map((directoryId) => ({
      id: directoryId,
      name: directoryId,
      order: 0,
      items: [],
    }) as unknown as Directory),
  } as unknown as Group;
}

function makeRef(patch: Partial<DirectoryLinkRef> = {}): DirectoryLinkRef {
  return { profileId: '', groupId: 'g1', directoryId: 'd2', ...patch };
}

describe('resolveLinkTarget', () => {
  const groups = [makeGroup('g1', ['d1', 'd2'])];

  it('resolves the source group and its sub-directory', () => {
    const target = resolveLinkTarget(groups, makeRef());
    expect(target?.group.id).toBe('g1');
    expect(target?.directoryId).toBe('d2');
  });

  it('keeps the group but drops a deleted source sub-directory', () => {
    const target = resolveLinkTarget(groups, makeRef({ directoryId: 'gone' }));
    expect(target?.group.id).toBe('g1');
    expect(target?.directoryId).toBeUndefined();
  });

  it('supports parent-directory links that have no directoryId', () => {
    const target = resolveLinkTarget(groups, makeRef({ directoryId: undefined }));
    expect(target?.group.id).toBe('g1');
    expect(target?.directoryId).toBeUndefined();
  });

  it('returns null when the source group is gone', () => {
    expect(resolveLinkTarget(groups, makeRef({ groupId: 'gone' }))).toBeNull();
  });
});
