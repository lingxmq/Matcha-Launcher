// 地图社区个人账号与 B 站式单向互动通知状态（顶栏实时头像胶囊 + 右上角通知铃铛共享）
import {
  communityApiBase,
  fetchDesktopSteamOpenIdUrl,
  fetchMyProfile,
  fetchUnreadNotifications,
  getCachedCommunityUser,
  getCommunityToken,
  isAuthInvalidError,
  pollDesktopSteamOpenId,
  setCachedCommunityUser,
  setCommunityToken,
  setRememberedEmail,
  type CommunityPrivateProfile,
  type CommunityUnreadSummary,
} from '../api/community';
import { browser } from '../browser/browser.svelte';
import type { Route } from '../types';
import { app } from './app.svelte';

const EMPTY_UNREAD: CommunityUnreadSummary = {
  unread_total: 0,
  interact_unread: 0,
  like_unread: 0,
  system_unread: 0,
};

// 启动瞬间（0ms）优先从本地持久化快照水合已登录账号，避免开机自启或冷启动闪回未登录态
void communityApiBase();
const bootToken = getCommunityToken();
const bootCachedUser = bootToken ? getCachedCommunityUser() : null;

export const communityAccount = $state<{
  ready: boolean;
  loading: boolean;
  user: CommunityPrivateProfile | null;
  pendingOpenModId: number | null;
  pendingCommentJump: { modId: number; commentId: number | null; rootCommentId: number | null } | null;
  viewingUser: { userId?: number; nickname?: string; returnRoute: Route; returnLabel: string } | null;
  notificationsOpen: boolean;
  unread: CommunityUnreadSummary;
  steamAuthPending: { state: string; authorizeUrl: string; mode: 'login' | 'bind' } | null;
}>({
  ready: Boolean(bootCachedUser),
  loading: false,
  user: bootCachedUser,
  pendingOpenModId: null,
  pendingCommentJump: null,
  viewingUser: null,
  notificationsOpen: false,
  unread: { ...EMPTY_UNREAD },
  steamAuthPending: null,
});

let initPromise: Promise<void> | null = null;
let listenersBound = false;
let needsRevalidateOnOnline = false;

function ensureLifecycleSync() {
  if (listenersBound || typeof window === 'undefined') return;
  listenersBound = true;
  const retryIfNeeded = () => {
    if (getCommunityToken() && (!communityAccount.user || needsRevalidateOnOnline)) {
      void initCommunityAccount(true);
    }
  };
  window.addEventListener('online', retryIfNeeded);
  window.addEventListener('focus', retryIfNeeded);
}

export function syncCommunityUserCache(user: CommunityPrivateProfile | null) {
  communityAccount.user = user;
  setCachedCommunityUser(user);
  if (user?.email) setRememberedEmail(user.email);
}

export async function refreshUnreadNotifications(): Promise<void> {
  if (!getCommunityToken() || !communityAccount.user) {
    communityAccount.unread = { ...EMPTY_UNREAD };
    return;
  }
  try {
    communityAccount.unread = await fetchUnreadNotifications();
  } catch (err) {
    if (isAuthInvalidError(err)) {
      setCommunityToken('');
      syncCommunityUserCache(null);
      communityAccount.unread = { ...EMPTY_UNREAD };
    }
  }
}

export function initCommunityAccount(force = false): Promise<void> {
  ensureLifecycleSync();
  if (initPromise && !force) return initPromise;
  const tok = getCommunityToken();
  if (!tok) {
    syncCommunityUserCache(null);
    communityAccount.unread = { ...EMPTY_UNREAD };
    communityAccount.ready = true;
    return Promise.resolve();
  }
  // 本地已有缓存快照时先立即呈现已登录状态，后台静默刷新最新数据
  if (!communityAccount.user) {
    const cached = getCachedCommunityUser();
    if (cached) communityAccount.user = cached;
  }
  communityAccount.loading = true;
  initPromise = fetchMyProfile()
    .then((profile) => {
      needsRevalidateOnOnline = false;
      syncCommunityUserCache(profile);
      void refreshUnreadNotifications();
    })
    .catch((err) => {
      // 仅当服务端明确返回 401/403（Token 真正过期或被后台吊销）时才退出登录；
      // 开机自启 Wi-Fi 尚未连上或短暂网络波动时保留本地登录缓存，待网络恢复自动静默同步！
      if (isAuthInvalidError(err)) {
        needsRevalidateOnOnline = false;
        setCommunityToken('');
        syncCommunityUserCache(null);
        communityAccount.unread = { ...EMPTY_UNREAD };
      } else {
        needsRevalidateOnOnline = true;
      }
    })
    .finally(() => {
      communityAccount.loading = false;
      communityAccount.ready = true;
      initPromise = null;
    });
  return initPromise;
}

export function acceptCommunityLogin(token: string | undefined, user: CommunityPrivateProfile) {
  ensureLifecycleSync();
  if (token) setCommunityToken(token);
  needsRevalidateOnOnline = false;
  syncCommunityUserCache(user);
  communityAccount.ready = true;
  void refreshUnreadNotifications();
}

export function logoutCommunityAccount() {
  needsRevalidateOnOnline = false;
  setCommunityToken('');
  syncCommunityUserCache(null);
  communityAccount.notificationsOpen = false;
  communityAccount.unread = { ...EMPTY_UNREAD };
  app.toast('已退出社区账号');
}

export function jumpToCommunityMod(modId: number) {
  communityAccount.pendingOpenModId = modId;
  app.route = 'community';
}

export function jumpToCommunityNotification(
  modId: number,
  commentId: number | null = null,
  rootCommentId: number | null = null,
) {
  communityAccount.notificationsOpen = false;
  communityAccount.pendingCommentJump = { modId, commentId, rootCommentId };
  app.route = 'community';
}

export function openCommunityUserProfile(userId: number, returnLabel = '返回上一页') {
  if (!userId) return;
  const fallbackReturn: Route =
    app.route === 'user-profile'
      ? (communityAccount.viewingUser?.returnRoute ?? 'community')
      : app.route;
  const label =
    app.route === 'user-profile'
      ? (communityAccount.viewingUser?.returnLabel ?? returnLabel)
      : returnLabel;
  communityAccount.notificationsOpen = false;
  communityAccount.viewingUser = { userId, returnRoute: fallbackReturn, returnLabel: label };
  app.route = 'user-profile';
}

export function openCommunityUserByName(nickname: string, returnLabel = '返回上一页') {
  const clean = nickname.trim().replace(/^@+/, '');
  if (!clean) return;
  const fallbackReturn: Route =
    app.route === 'user-profile'
      ? (communityAccount.viewingUser?.returnRoute ?? 'community')
      : app.route;
  const label =
    app.route === 'user-profile'
      ? (communityAccount.viewingUser?.returnLabel ?? returnLabel)
      : returnLabel;
  communityAccount.notificationsOpen = false;
  communityAccount.viewingUser = { nickname: clean, returnRoute: fallbackReturn, returnLabel: label };
  app.route = 'user-profile';
}

export function closeCommunityUserProfile() {
  const backRoute = communityAccount.viewingUser?.returnRoute ?? 'community';
  app.route = backRoute === 'user-profile' ? 'community' : backRoute;
}

let steamPollTimer: ReturnType<typeof setInterval> | null = null;

export function cancelDesktopSteamOpenId() {
  if (steamPollTimer) {
    clearInterval(steamPollTimer);
    steamPollTimer = null;
  }
  communityAccount.steamAuthPending = null;
}

export function reopenPendingSteamOpenId() {
  const pending = communityAccount.steamAuthPending;
  if (!pending) return;
  browser.open(pending.authorizeUrl);
  app.route = 'browser';
}

export async function beginDesktopSteamOpenId(mode: 'login' | 'bind' = 'login', openBuiltIn = true): Promise<string | null> {
  cancelDesktopSteamOpenId();
  const started = await fetchDesktopSteamOpenIdUrl(mode);
  communityAccount.steamAuthPending = {
    state: started.state,
    authorizeUrl: started.authorize_url,
    mode,
  };
  if (openBuiltIn) {
    browser.open(started.authorize_url);
    app.route = 'browser';
  }
  let ticks = 0;
  steamPollTimer = setInterval(async () => {
    const cur = communityAccount.steamAuthPending;
    if (!cur || cur.state !== started.state) {
      cancelDesktopSteamOpenId();
      return;
    }
    ticks += 1;
    if (ticks > 180) {
      cancelDesktopSteamOpenId();
      app.toast('Steam 官方授权等待超时，请重新发起');
      return;
    }
    try {
      const res = await pollDesktopSteamOpenId(started.state);
      if (res.status === 'completed' && res.user) {
        cancelDesktopSteamOpenId();
        acceptCommunityLogin(res.access_token, res.user);
        if (app.route === 'browser') app.route = 'account';
        app.toast(mode === 'bind' ? 'Steam 官方安全绑定成功！' : 'Steam 官方安全验证已通过，欢迎回来！');
      } else if (res.status === 'expired') {
        cancelDesktopSteamOpenId();
        app.toast('Steam 授权会话已过期，请重新点击授权');
      }
    } catch {
      // ignore transient network jitter during polling
    }
  }, 2000);
  return started.authorize_url;
}
