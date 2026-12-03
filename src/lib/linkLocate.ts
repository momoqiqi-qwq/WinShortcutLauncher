import type { DirectoryLinkRef, Group } from '../types';
import { useAppStore } from '../stores/appStore';
import { flushAppStorePersistence } from '../stores/appStore/persistence';
import {
  getActiveConfigProfileId,
  getConfigProfileConfig,
  saveConfigProfileConfig,
  setActiveConfigProfileId,
} from './configProfiles';
import { isSameProfileLink, resolveLinkTarget } from './directoryLinks';

/**
 * v184: 「定位到源子目录」的实际跳转。
 *
 * 同配置链接：源就在当前 store 里，直接切父目录 + 选中子目录。
 * 跨配置链接：源只存在于 IndexedDB 里那份已保存的配置 —— 先把当前配置存盘，
 * 再把目标配置载入工作区，最后定位。对使用者就是「点一下就跳过去了」。
 */

export type LocateLinkResult =
  | {
      ok: true;
      switchedProfile: boolean;
      profileName?: string;
      /** 源子目录已经被删，只跳到了它所在的父目录。 */
      directoryMissing: boolean;
    }
  | { ok: false; reason: 'source-missing' | 'source-profile-missing' | 'switch-failed'; message?: string };

/** 在 groups 里定位到源父目录（+ 源子目录），返回是否缺了子目录。 */
function focusSource(groups: Group[], ref: DirectoryLinkRef): { ok: boolean; directoryMissing: boolean } {
  const target = resolveLinkTarget(groups, ref);
  if (!target) return { ok: false, directoryMissing: false };
  const store = useAppStore.getState();
  store.setActiveGroup(target.group.id);
  if (target.directoryId) store.setActiveDirectory(target.directoryId);
  return { ok: true, directoryMissing: Boolean(ref.directoryId && !target.directoryId) };
}

export async function locateLinkSource(ref: DirectoryLinkRef): Promise<LocateLinkResult> {
  const activeId = getActiveConfigProfileId() ?? '';
  if (isSameProfileLink(ref, activeId)) {
    const focused = focusSource(useAppStore.getState().groups, ref);
    return focused.ok
      ? { ok: true, switchedProfile: false, directoryMissing: focused.directoryMissing }
      : { ok: false, reason: 'source-missing' };
  }

  const targetProfileId = ref.profileId;
  if (!targetProfileId) return { ok: false, reason: 'source-missing' };

  const targetConfig = await getConfigProfileConfig(targetProfileId).catch(() => null);
  if (!targetConfig) return { ok: false, reason: 'source-profile-missing' };
  if (!resolveLinkTarget(targetConfig.groups, ref)) return { ok: false, reason: 'source-missing' };

  try {
    // 当前配置里还没保存的改动先落盘，否则切过去就丢了。
    if (activeId) {
      await saveConfigProfileConfig(activeId, useAppStore.getState().exportConfig());
    }
    useAppStore.getState().importConfig(targetConfig);
    flushAppStorePersistence();
    setActiveConfigProfileId(targetProfileId);
  } catch (error) {
    return {
      ok: false,
      reason: 'switch-failed',
      message: error instanceof Error ? error.message : String(error),
    };
  }

  const focused = focusSource(useAppStore.getState().groups, ref);
  return focused.ok
    ? {
        ok: true,
        switchedProfile: true,
        profileName: ref.profileName,
        directoryMissing: focused.directoryMissing,
      }
    : { ok: false, reason: 'source-missing' };
}
