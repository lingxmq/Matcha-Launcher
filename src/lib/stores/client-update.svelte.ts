// Oopz 风格自有版本在线热更新管理（100% 免登录可检可更：未登录启动同样自动弹更新公告，支持软件内一键流式下载、SHA-256 校验、自动静默覆盖升级并重启）
import { desktop, onBridgeEvent } from '../api/bridge';
import {
  launcherApi,
  type ClientUpdateProgressEvent,
  type UpdateInfo,
} from '../api/launcher';
import { app } from './app.svelte';

const DISMISSED_SESSION_KEY = 'matcha.dismissedUpdateSessionVer';

export const clientUpdate = $state<{
  checking: boolean;
  info: UpdateInfo | null;
  error: string;
  modalOpen: boolean;
  updating: boolean;
  progressState: 'idle' | 'downloading' | 'verifying' | 'installing' | 'canceled' | 'failed';
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  speedBps: number;
  updateError: string;
}>({
  checking: false,
  info: null,
  error: '',
  modalOpen: false,
  updating: false,
  progressState: 'idle',
  downloadedBytes: 0,
  totalBytes: 0,
  percent: 0,
  speedBps: 0,
  updateError: '',
});

let started = false;

export function dismissClientUpdateModal() {
  if (clientUpdate.info?.forceUpdate || clientUpdate.updating) return;
  clientUpdate.modalOpen = false;
  if (clientUpdate.info?.latest) {
    try {
      sessionStorage.setItem(DISMISSED_SESSION_KEY, clientUpdate.info.latest);
    } catch {
      // ignore
    }
  }
}

export async function checkClientUpdate(manual = false): Promise<UpdateInfo | null> {
  if (!desktop || clientUpdate.checking) return clientUpdate.info;
  clientUpdate.checking = true;
  clientUpdate.error = '';
  try {
    const r = await launcherApi.checkUpdate();
    if (r.ok) {
      clientUpdate.info = r.value;
      if (r.value.hasUpdate) {
        let dismissedThisSession = false;
        try {
          dismissedThisSession = sessionStorage.getItem(DISMISSED_SESSION_KEY) === r.value.latest;
        } catch {
          dismissedThisSession = false;
        }
        // 无需登录：启动检测到新版本时自动弹出更新通知（本轮点过「稍后提醒」则保留顶栏绿标不重复打扰；手动检查或强更必弹）
        if (r.value.forceUpdate || manual || !dismissedThisSession) {
          clientUpdate.modalOpen = true;
        }
      } else if (manual) {
        app.toast(`当前已是最新官方版本 (v${r.value.current})`);
      }
      return r.value;
    }
    clientUpdate.error = r.error;
    if (manual) app.toast(r.error);
    return null;
  } finally {
    clientUpdate.checking = false;
  }
}

export async function startInAppOnlineUpdate(): Promise<void> {
  const info = clientUpdate.info;
  if (!info || clientUpdate.updating) return;
  const targetUrl = (info.downloadUrl || info.url || '').trim();
  if (!targetUrl) {
    clientUpdate.updateError = '未找到有效的官方更新包下载直链';
    return;
  }

  clientUpdate.updating = true;
  clientUpdate.updateError = '';
  clientUpdate.progressState = 'downloading';
  clientUpdate.downloadedBytes = 0;
  clientUpdate.totalBytes = info.patchUrl && info.patchSizeBytes ? info.patchSizeBytes : info.fileSizeBytes || 0;
  clientUpdate.percent = 0;
  clientUpdate.speedBps = 0;

  const res = await launcherApi.installUpdate({
    url: targetUrl,
    sha256: info.sha256 || '',
    version: info.latest,
    patchUrl: info.patchUrl || '',
    patchSha256: info.patchSha256 || '',
    patchSizeBytes: info.patchSizeBytes || 0,
  });

  if (!res.ok) {
    clientUpdate.updating = false;
    const curState = clientUpdate.progressState as string;
    if (curState !== 'canceled' && curState !== 'idle' && !res.error.includes('已取消')) {
      clientUpdate.progressState = 'failed';
      clientUpdate.updateError = res.error;
    }
  }
}

export async function cancelInAppOnlineUpdate(): Promise<void> {
  if (!clientUpdate.updating) return;
  await launcherApi.cancelUpdate();
  clientUpdate.updating = false;
  clientUpdate.progressState = 'idle';
  clientUpdate.updateError = '';
}

export function initClientUpdateCheck(): () => void {
  if (!desktop || started) return () => {};
  started = true;

  const offProgress = onBridgeEvent((ev) => {
    if (ev.type !== 'client_update_progress') return;
    const p = ev as ClientUpdateProgressEvent;
    clientUpdate.progressState = p.state;
    clientUpdate.downloadedBytes = p.downloadedBytes ?? 0;
    clientUpdate.totalBytes = p.totalBytes || clientUpdate.info?.fileSizeBytes || 0;
    clientUpdate.percent = p.percent ?? 0;
    clientUpdate.speedBps = p.speedBps ?? 0;
    if (p.state === 'failed') {
      clientUpdate.updating = false;
      clientUpdate.updateError = p.error || '在线更新下载失败';
    } else if (p.state === 'canceled') {
      clientUpdate.updating = false;
      clientUpdate.progressState = 'idle';
    }
  });

  // 无需任何账号登录：启动后 2.2 秒自动拉取官方版本公告，不阻塞首屏渲染
  const bootTimer = setTimeout(() => {
    void checkClientUpdate(false);
  }, 2200);
  // 驻留托盘每 2 小时静默巡检一次（游戏运行中不弹窗抢焦点）
  const pollTimer = setInterval(() => {
    if (!app.game?.running) void checkClientUpdate(false);
  }, 2 * 3600_000);

  return () => {
    offProgress();
    clearTimeout(bootTimer);
    clearInterval(pollTimer);
    started = false;
  };
}
