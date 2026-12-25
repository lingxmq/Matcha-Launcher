// 地图社区个人账号全局状态（小黑盒「我的」风格个人中心 + 顶栏实时头像胶囊共享）
import {
  fetchMyProfile,
  getCommunityToken,
  setCommunityToken,
  type CommunityPrivateProfile,
} from '../api/community';
import { app } from './app.svelte';

export const communityAccount = $state<{
  ready: boolean;
  loading: boolean;
  user: CommunityPrivateProfile | null;
  pendingOpenModId: number | null;
}>({
  ready: false,
  loading: false,
  user: null,
  pendingOpenModId: null,
});

let initPromise: Promise<void> | null = null;

export function initCommunityAccount(force = false): Promise<void> {
  if (initPromise && !force) return initPromise;
  const tok = getCommunityToken();
  if (!tok) {
    communityAccount.user = null;
    communityAccount.ready = true;
    return Promise.resolve();
  }
  communityAccount.loading = true;
  initPromise = fetchMyProfile()
    .then((profile) => {
      communityAccount.user = profile;
    })
    .catch(() => {
      setCommunityToken('');
      communityAccount.user = null;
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
}

export function logoutCommunityAccount() {
  setCommunityToken('');
  communityAccount.user = null;
  app.toast('已退出社区账号');
}

export function jumpToCommunityMod(modId: number) {
  communityAccount.pendingOpenModId = modId;
  app.route = 'community';
}
