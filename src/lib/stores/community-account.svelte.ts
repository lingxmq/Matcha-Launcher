// 地图社区个人账号与 B 站式单向互动通知状态（顶栏实时头像胶囊 + 右上角通知铃铛共享）
import {
  fetchMyProfile,
  fetchUnreadNotifications,
  getCommunityToken,
  setCommunityToken,
  type CommunityPrivateProfile,
  type CommunityUnreadSummary,
} from '../api/community';
import type { Route } from '../types';
import { app } from './app.svelte';

const EMPTY_UNREAD: CommunityUnreadSummary = {
  unread_total: 0,
  interact_unread: 0,
  like_unread: 0,
  system_unread: 0,
};

export const communityAccount = $state<{
  ready: boolean;
  loading: boolean;
  user: CommunityPrivateProfile | null;
  pendingOpenModId: number | null;
  pendingCommentJump: { modId: number; commentId: number | null; rootCommentId: number | null } | null;
  viewingUser: { userId?: number; nickname?: string; returnRoute: Route; returnLabel: string } | null;
  notificationsOpen: boolean;
  unread: CommunityUnreadSummary;
}>({
  ready: false,
  loading: false,
  user: null,
  pendingOpenModId: null,
  pendingCommentJump: null,
  viewingUser: null,
  notificationsOpen: false,
  unread: { ...EMPTY_UNREAD },
});

let initPromise: Promise<void> | null = null;

export async function refreshUnreadNotifications(): Promise<void> {
  if (!getCommunityToken() || !communityAccount.user) {
    communityAccount.unread = { ...EMPTY_UNREAD };
    return;
  }
  try {
    communityAccount.unread = await fetchUnreadNotifications();
  } catch {
    // keep current unread snapshot on transient network hiccups
  }
}

export function initCommunityAccount(force = false): Promise<void> {
  if (initPromise && !force) return initPromise;
  const tok = getCommunityToken();
  if (!tok) {
    communityAccount.user = null;
    communityAccount.unread = { ...EMPTY_UNREAD };
    communityAccount.ready = true;
    return Promise.resolve();
  }
  communityAccount.loading = true;
  initPromise = fetchMyProfile()
    .then((profile) => {
      communityAccount.user = profile;
      void refreshUnreadNotifications();
    })
    .catch(() => {
      setCommunityToken('');
      communityAccount.user = null;
      communityAccount.unread = { ...EMPTY_UNREAD };
    })
    .finally(() => {
      communityAccount.loading = false;
      communityAccount.ready = true;
      initPromise = null;
    });
  return initPromise;
}

export function acceptCommunityLogin(token: string | undefined, user: CommunityPrivateProfile) {
  if (token) setCommunityToken(token);
  communityAccount.user = user;
  communityAccount.ready = true;
  void refreshUnreadNotifications();
}

export function logoutCommunityAccount() {
  setCommunityToken('');
  communityAccount.user = null;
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
