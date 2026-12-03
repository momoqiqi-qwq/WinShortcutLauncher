import { invoke } from '@tauri-apps/api/core';
import type { AppConfig } from '../types';

export interface GitHubBackupStatus {
  connected: boolean;
  repository: string;
  branch: string;
  deviceName: string;
  tokenStored: boolean;
}

export interface GitHubBackupEntry {
  name: string;
  path: string;
  sha: string;
  size: number;
  downloadUrl: string;
}

export async function connectGitHubBackup(input: {
  repository: string;
  branch?: string;
  deviceName?: string;
  token?: string;
  config: AppConfig;
}) {
  return invoke<GitHubBackupStatus>('github_backup_connect', { input: { ...input, config: JSON.stringify(input.config) } });
}

export async function createGitHubBackupRepository(token: string, appName = 'YueLauncher') {
  return invoke<GitHubBackupStatus>('github_backup_create_repository', { token, appName });
}

export async function saveGitHubBackup(input: {
  repository: string;
  branch: string;
  deviceName: string;
  config: AppConfig;
}) {
  return invoke<GitHubBackupEntry>('github_backup_save', { input: { ...input, config: JSON.stringify(input.config) } });
}

export async function listGitHubBackups(repository: string, branch: string, deviceName: string) {
  return invoke<GitHubBackupEntry[]>('github_backup_list', { repository, branch, deviceName });
}

export async function restoreGitHubBackup(repository: string, branch: string, path: string) {
  return invoke<string>('github_backup_restore', { repository, branch, path });
}

export async function disconnectGitHubBackup() {
  return invoke('github_backup_disconnect');
}
