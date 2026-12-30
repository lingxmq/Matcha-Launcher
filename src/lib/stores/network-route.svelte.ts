// 全局智能网络线路状态（统一控制客户端热更检测、6线程在线升级下载、地图社区全部 API 与大包下载）
// 自动在启动、本机网卡/代理开关变化、以及每 30 分钟空闲时并发对比「国内直连 vs 本机代理」，也可手动切换策略。
import { call, desktop, onBridgeEvent } from '../api/bridge';

export type NetworkRoutePolicy = 'auto' | 'direct' | 'proxy';

export interface GlobalNetworkRouteState {
  policy: NetworkRoutePolicy;
  proxyDetected: boolean;
  proxyUrl: string;
  apiRoute: 'direct' | 'proxy';
  downloadRoute: 'direct' | 'proxy';
  effectiveApiRoute: 'direct' | 'proxy';
  effectiveDownloadRoute: 'direct' | 'proxy';
  apiDirectMs: number | null;
  apiProxyMs: number | null;
  dlDirectBps: number | null;
  dlProxyBps: number | null;
  probing: boolean;
  reason: string;
  checkedAt: string;
  summary: string;
}

const POLICY_STORAGE_KEY = 'matcha.networkRoutePolicy';

function loadSavedPolicy(): NetworkRoutePolicy {
  try {
    const v = localStorage.getItem(POLICY_STORAGE_KEY);
    if (v === 'direct' || v === 'proxy' || v === 'auto') return v;
  } catch {
    // ignore
  }
  return 'auto';
}

export const globalNetworkRoute = $state<GlobalNetworkRouteState>({
  policy: loadSavedPolicy(),
  proxyDetected: false,
  proxyUrl: '',
  apiRoute: 'direct',
  downloadRoute: 'direct',
  effectiveApiRoute: 'direct',
  effectiveDownloadRoute: 'direct',
  apiDirectMs: null,
  apiProxyMs: null,
  dlDirectBps: null,
  dlProxyBps: null,
  probing: false,
  reason: 'init',
  checkedAt: '',
  summary: '国内直连',
});

function applySnapshot(snap: Partial<GlobalNetworkRouteState> | null | undefined) {
  if (!snap || typeof snap !== 'object') return;
  Object.assign(globalNetworkRoute, snap);
}

export async function probeGlobalNetworkRoute(
  reason = 'manual',
  policy?: NetworkRoutePolicy,
): Promise<GlobalNetworkRouteState> {
  if (policy) {
    globalNetworkRoute.policy = policy;
    try {
      localStorage.setItem(POLICY_STORAGE_KEY, policy);
    } catch {
      // ignore
    }
  }
  if (!desktop) return globalNetworkRoute;
  globalNetworkRoute.probing = true;
  try {
    const snap = await call<GlobalNetworkRouteState>('network-route-probe', {
      reason,
      policy: policy ?? globalNetworkRoute.policy,
    });
    applySnapshot(snap);
  } catch {
    globalNetworkRoute.probing = false;
  }
  return globalNetworkRoute;
}

let routeWatcherStarted = false;

export function initGlobalNetworkRoute(): () => void {
  if (!desktop || routeWatcherStarted) return () => {};
  routeWatcherStarted = true;

  const savedPolicy = loadSavedPolicy();
  if (savedPolicy !== 'auto') {
    void probeGlobalNetworkRoute('startup', savedPolicy);
  } else {
    void call<GlobalNetworkRouteState>('network-route-status', { probe: true })
      .then(applySnapshot)
      .catch(() => {});
  }

  const offBridge = onBridgeEvent((ev) => {
    if (ev.type === 'network_route_updated' && ev.route) {
      applySnapshot(ev.route as Partial<GlobalNetworkRouteState>);
    }
  });

  const onNetworkChange = () => {
    void probeGlobalNetworkRoute('network_changed');
  };
  window.addEventListener('online', onNetworkChange);
  const navConn = (navigator as Navigator & { connection?: EventTarget }).connection;
  navConn?.addEventListener?.('change', onNetworkChange);

  return () => {
    routeWatcherStarted = false;
    offBridge();
    window.removeEventListener('online', onNetworkChange);
    navConn?.removeEventListener?.('change', onNetworkChange);
  };
}

export function formatRouteSpeed(bps: number | null | undefined): string {
  if (!bps || bps <= 0) return '不可用 / 超时';
  const mib = bps / (1024 * 1024);
  return `${mib >= 10 ? mib.toFixed(1) : mib.toFixed(2)} MiB/s`;
}
