import { desktop } from '../api/bridge';

class WindowStateStore {
  docHidden = $state(typeof document !== 'undefined' ? document.hidden : false);
  trayHidden = $state(false);

  get suspended(): boolean {
    return this.docHidden || this.trayHidden;
  }
}

export const windowState = new WindowStateStore();

let initialized = false;

export function initWindowVisibility(): () => void {
  if (initialized) return () => {};
  initialized = true;

  const syncClass = () => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('tray-suspended', windowState.suspended);
    }
  };

  const onVis = () => {
    windowState.docHidden = document.hidden;
    if (!document.hidden) windowState.trayHidden = false;
    syncClass();
  };
  const onFocus = () => {
    windowState.docHidden = false;
    windowState.trayHidden = false;
    syncClass();
  };

  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('focus', onFocus);

  let unlisten: (() => void) | undefined;
  let stopped = false;
  if (desktop) {
    // 同步开机自启 (--tray) 或初始隐藏/最小化状态，防止首帧误判为前台可见而空跑 WebGL / 定时器
    void import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke<{ visible?: boolean }>('window_visibility_get'))
      .then((res) => {
        if (!stopped && res && typeof res.visible === 'boolean') {
          windowState.trayHidden = !res.visible;
          syncClass();
        }
      })
      .catch(() => {});

    void import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen<{ visible?: boolean }>('matcha://window-visibility', (ev) => {
          windowState.trayHidden = ev.payload?.visible === false;
          syncClass();
        }),
      )
      .then((fn) => {
        if (stopped) fn();
        else unlisten = fn;
      })
      .catch(() => {});
  }

  syncClass();
  return () => {
    stopped = true;
    initialized = false;
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('focus', onFocus);
    unlisten?.();
  };
}
