// Oopz 风格自有版本更新状态管理（100% 以 matchamods.com 权威版本清单为准，支持启动静默检查、顶栏温和提醒与最低兼容强更保护）
import { desktop } from '../api/bridge';
import { launcherApi, type UpdateInfo } from '../api/launcher';
import { app } from './app.svelte';

export const clientUpdate = $state<{
  checking: boolean;
  info: UpdateInfo | null;
  error: string;
  modalOpen: boolean;
}>({
  checking: false,
  info: null,
  error: '',
  modalOpen: false,
});

let started = false;

export async function checkClientUpdate(manual = false): Promise<UpdateInfo | null> {
  if (!desktop || clientUpdate.checking) return clientUpdate.info;
  clientUpdate.checking = true;
  clientUpdate.error = '';
  try {
    const r = await launcherApi.checkUpdate();
    if (r.ok) {
      clientUpdate.info = r.value;
      if (r.value.forceUpdate) {
        clientUpdate.modalOpen = true;
      } else if (manual) {
        if (r.value.hasUpdate) clientUpdate.modalOpen = true;
        else app.toast(`当前已是最新官方版本 (v${r.value.current})`);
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

export function initClientUpdateCheck(): () => void {
  if (!desktop || started) return () => {};
  started = true;
  // 启动后延迟 3.5 秒后台静默检查，不抢首屏渲染与本地网关冷启动
  const bootTimer = setTimeout(() => {
    void checkClientUpdate(false);
  }, 3500);
  // 长驻托盘每 6 小时静默巡检一次（游戏运行中不弹窗打扰）
  const pollTimer = setInterval(() => {
    if (!app.game?.running) void checkClientUpdate(false);
  }, 6 * 3600_000);
  return () => {
    clearTimeout(bootTimer);
    clearInterval(pollTimer);
    started = false;
  };
}
