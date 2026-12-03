import { invoke } from '@tauri-apps/api/core';

export interface ProcessIntegrityStatus {
  level: string;
  rid: number;
  isMedium: boolean;
  isAboveMedium: boolean;
  message: string;
}

export async function getProcessIntegrityStatus() {
  return invoke<ProcessIntegrityStatus>('get_process_integrity_status');
}

/** v186: 用桌面 Shell 的普通令牌把当前高权实例换成标准 Medium 实例（当前进程随后自行退出）。 */
export async function relaunchWithStandardPermissions() {
  return invoke<string>('relaunch_with_standard_permissions');
}

/** v186: 通过 runas 拉起高权限实例（弹 UAC），当前标准权限实例随后退出。 */
export async function relaunchWithHighPermissions() {
  return invoke<string>('relaunch_with_high_permissions');
}
