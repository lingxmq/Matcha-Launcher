// 开源薄壳客户端社区 API 适配层（零密钥，所有鉴权、验证码与限时防盗链签票均在服务端完成）
import { call, desktop } from './bridge';

export const OFFICIAL_QQ_GROUP = '1058075558';

export interface HubPreviewSlide {
  url: string;
  caption: string;
}

export interface HubModSummary {
  id: number;
  category: string;
  map_kind?: 'campaign' | 'short' | 'puzzle';
  hosting_type: 'original_hosted' | 'r2_mirror' | 'workshop_direct';
  hosting_label?: string;
  title_zh: string;
  title_en?: string;
  author_name?: string;
  uploader?: PublicAuthorBadge | null;
  is_claimed?: boolean;
  summary?: string;
  cover_url?: string;
  previews?: HubPreviewSlide[];
  preview_bvid?: string;
  workshop_id?: string;
  gamemaps_id?: string;
  tags: string[];
  has_chinese: boolean;
  no_dependency: boolean;
  has_r2_mirror: boolean;
  chapters_count: number;
  duration_label?: string;
  positive_count?: number;
  negative_count?: number;
  rank_score: number;
  hot_score: number;
  view_count: number;
  valid_download_count: number;
  favorite_count?: number;
  file_name?: string;
  file_size_bytes?: number;
  sha256?: string;
  updated_at?: string;
}

export interface HubModDetail extends HubModSummary {
  description_md: string;
  is_favorited: boolean;
  versions: { id: number; version_name: string; variant_label: string; file_size_bytes: number }[];
  required_dependencies: { dep_mod_id: number; dep_title: string; size_mb: number }[];
  optional_addons: { id: number; dep_title: string; size_mb: number; enabled: boolean }[];
  tag_votes_detail: { tag: string; count: number; voted: boolean }[];
}

export interface HubSearchPage {
  items: HubModSummary[];
  total: number;
  page: number;
  page_size: number;
}

export const MIN_HUB_PAGE_SIZE = 8;
export const MAX_HUB_PAGE_SIZE = 48;
export const DEFAULT_HUB_PAGE_SIZE = 24;

export interface HubQuery {
  q: string;
  category: string;
  map_kind?: string;
  tag: string;
  has_r2_mirror?: boolean;
  has_chinese?: boolean;
  no_dependency?: boolean;
  sort_by: 'hot_score' | 'rank_score' | 'valid_download_count' | 'updated_at';
  page: number;
  page_size?: number;
}

export interface PublicAuthorBadge {
  user_id: number;
  display_name: string;
  avatar?: string | null;
  trust_level: number;
  is_verified_creator?: boolean;
  steam_verified_badge?: boolean;
  l4d2_playtime_hours?: number | null;
  steam_profile_public?: boolean;
  steam_profile_url?: string | null;
}

export interface PublicUserSpace {
  user_id: number;
  display_name: string;
  avatar?: string | null;
  bio: string;
  trust_level: number;
  is_verified_creator: boolean;
  steam_verified_badge: boolean;
  l4d2_playtime_hours: number | null;
  steam_profile_public: boolean;
  steam_profile_url?: string | null;
  joined_at?: string | null;
  stats: {
    uploaded_count: number;
    favorites_count: number;
    comments_count: number;
    likes_received: number;
  };
  uploaded_mods: HubModSummary[];
  favorite_mods: HubModSummary[];
  recent_comments: {
    id: number;
    mod_id: number;
    mod_title: string;
    root_comment_id: number;
    content: string;
    like_count: number;
    created_at: string;
  }[];
}

export interface HubSubReply {
  id: number;
  author: PublicAuthorBadge;
  reply_to?: string | null;
  is_mod_author?: boolean;
  author_liked?: boolean;
  content: string;
  like_count: number;
}

export interface HubRootComment {
  id: number;
  is_pinned?: boolean;
  is_mod_author?: boolean;
  author_liked?: boolean;
  author: PublicAuthorBadge;
  content: string;
  like_count: number;
  viewer_liked?: boolean;
  created_at: string;
  replies: HubSubReply[];
}

export interface CommunityPrivateProfile {
  user_id: number;
  email: string | null;
  email_verified: boolean;
  has_password: boolean;
  nickname: string;
  avatar: string | null;
  bio: string | null;
  trust_level: number;
  is_verified_creator: boolean;
  steam_bound: boolean;
  can_unbind_steam: boolean;
  steam_persona_name: string | null;
  steam_avatar?: string | null;
  l4d2_playtime_minutes: number;
  name_mode: 'custom_only' | 'steam_name';
  show_steam_verified: boolean;
  show_l4d2_playtime: boolean;
  show_steam_profile: boolean;
  created_at?: string;
  favorite_mod_ids?: number[];
  my_comments?: { id: number; mod_id: number; mod_title: string; content: string; like_count: number; created_at: string }[];
  stats?: {
    favorites_count: number;
    collections_count: number;
    comments_count: number;
    likes_received: number;
  };
  public_badge_preview?: PublicAuthorBadge;
}

export interface AvatarPreset {
  id: string;
  name: string;
  role: string;
  bg1: string;
  bg2: string;
  accent: string;
  imgSrc?: string;
  svgKind: 'beam' | 'matcha_img';
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 'avatar:matcha_girl', name: '抹茶猫耳娘', role: 'Matcha 同系治愈风', bg1: '#1e3c30', bg2: '#0f2019', accent: '#6ee7b7', imgSrc: '/avatars/matcha-girl.webp', svgKind: 'matcha_img' },
  { id: 'avatar:mint_gamer', name: '薄荷耳机娘', role: '星眸无线耳机', bg1: '#193b42', bg2: '#0d1f24', accent: '#5eead4', imgSrc: '/avatars/mint-gamer.webp', svgKind: 'matcha_img' },
  { id: 'avatar:cream_neko', name: '茶铃奶油猫', role: '治愈绒毛萌宠', bg1: '#3d2b24', bg2: '#1d1410', accent: '#fdba74', imgSrc: '/avatars/cream-neko.webp', svgKind: 'matcha_img' },
  { id: 'avatar:cozy_shiba', name: '暖阳柴犬', role: '耳机开黑小柴', bg1: '#42301d', bg2: '#1f160d', accent: '#fcd34d', imgSrc: '/avatars/cozy-shiba.webp', svgKind: 'matcha_img' },
  { id: 'avatar:night_hoodie', name: '微光少年', role: '雨夜连帽少年', bg1: '#1e2c3d', bg2: '#0f1722', accent: '#93c5fd', imgSrc: '/avatars/night-hoodie.webp', svgKind: 'matcha_img' },
  { id: 'avatar:mochi_spirit', name: '森系茶团子', role: '新芽微光精灵', bg1: '#1d3f2a', bg2: '#0e2015', accent: '#86efac', imgSrc: '/avatars/mochi-spirit.webp', svgKind: 'matcha_img' },
  { id: 'avatar:matcha', name: '官方看板娘', role: 'Matcha 原版图标', bg1: '#243f35', bg2: '#13221c', accent: '#86efac', imgSrc: '/matcha.png', svgKind: 'matcha_img' },
  { id: 'avatar:beam', name: '微光几何', role: '极简柔和笑脸', bg1: '#234a3c', bg2: '#122620', accent: '#6ee7b7', svgKind: 'beam' },
];

export const LEGACY_PRESET_MAP: Record<string, string> = {
  'avatar:default': 'avatar:matcha_girl',
  'preset:bill': 'avatar:matcha_girl',
  'preset:zoey': 'avatar:cream_neko',
  'preset:coach': 'avatar:cozy_shiba',
  'preset:nick': 'avatar:night_hoodie',
  'preset:ellis': 'avatar:mint_gamer',
  'preset:rochelle': 'avatar:matcha',
  'preset:francis': 'avatar:beam',
  'preset:louis': 'avatar:mochi_spirit',
  'avatar:shiba': 'avatar:cozy_shiba',
  'avatar:cat': 'avatar:cream_neko',
  'avatar:headset': 'avatar:mint_gamer',
  'avatar:bear': 'avatar:cozy_shiba',
  'avatar:astro': 'avatar:night_hoodie',
  'avatar:sprout': 'avatar:mochi_spirit',
};

const API_KEY = 'matcha.communityApiBase';
const ORIGIN_STAMP_KEY = 'matcha.communityApiOriginStamp';
const TOKEN_KEY = 'matcha.communityToken';
const USER_CACHE_KEY = 'matcha.communityUserCache';
const LAST_EMAIL_KEY = 'matcha.communityLastEmail';
const PROD_COMMUNITY_API = 'http://api.matchamods.com';

export const communityApiBase = () => {
  try {
    const saved = (localStorage.getItem(API_KEY) || '').trim().replace(/\/$/, '');
    // 自动将旧版本地测速网关地址无缝切至香港正式生产网关（仅在从本地 5181 模拟服迁移时清理旧模拟 Token）
    if (!saved || (saved === 'http://127.0.0.1:5181' && localStorage.getItem('matcha.communityForceLocal') !== '1')) {
      if (saved === 'http://127.0.0.1:5181') {
        localStorage.removeItem(API_KEY);
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_CACHE_KEY);
      }
      if (localStorage.getItem(ORIGIN_STAMP_KEY) !== PROD_COMMUNITY_API) {
        localStorage.setItem(ORIGIN_STAMP_KEY, PROD_COMMUNITY_API);
      }
      return PROD_COMMUNITY_API;
    }
    return saved;
  } catch {
    return PROD_COMMUNITY_API;
  }
};

export const getCommunityToken = (): string => {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
};

export const setCommunityToken = (token: string) => {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage quota errors
  }
};

export const getCachedCommunityUser = (): CommunityPrivateProfile | null => {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CommunityPrivateProfile;
    return parsed && typeof parsed.user_id === 'number' ? parsed : null;
  } catch {
    return null;
  }
};

export const setCachedCommunityUser = (user: CommunityPrivateProfile | null) => {
  try {
    if (user) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_CACHE_KEY);
  } catch {
    // ignore storage quota errors
  }
};

export const getRememberedEmail = (): string => {
  try {
    return localStorage.getItem(LAST_EMAIL_KEY) || '';
  } catch {
    return '';
  }
};

export const setRememberedEmail = (email: string) => {
  try {
    const clean = email.trim();
    if (clean) localStorage.setItem(LAST_EMAIL_KEY, clean);
  } catch {
    // ignore
  }
};

export function isAuthInvalidError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: number; code?: number };
  return e.status === 401 || e.status === 403 || e.code === 401 || e.code === 403;
}

const directCoverCache = new Map<string, string>();

interface DirectHttpReply {
  status: number;
  ok: boolean;
  contentType: string;
  route?: 'direct' | 'proxy';
  text?: string;
  dataUrl?: string;
}

async function fetchViaSmartRouter(
  url: string,
  method: string,
  headers: Record<string, string>,
  rawBody?: string,
): Promise<{ status: number; ok: boolean; text: string }> {
  const res = await call<DirectHttpReply>('community-http', {
    url,
    method,
    headers,
    body: rawBody,
    responseType: 'text',
    timeoutMs: 12000,
  });
  return { status: res.status, ok: res.ok, text: res.text ?? '' };
}

/**
 * 当玩家本机挂了故障系统代理（导致 WebView2 原生 <img> 加载封面图 502/超时）时，
 * 自动通过后端全局智能选路通道（已自动优选直连或可用代理）拉取封面 DataURL，确保封面永不裂图。
 */
export async function recoverCoverOnProxyError(ev: Event): Promise<void> {
  if (!desktop) return;
  const img = ev.currentTarget as HTMLImageElement | null;
  if (!img || img.dataset.directRetried === '1') return;
  const rawSrc = img.currentSrc || img.getAttribute('src') || '';
  if (!/^https?:\/\/([a-z0-9-]+\.)*matchamods\.com\//i.test(rawSrc)) return;
  img.dataset.directRetried = '1';

  const cached = directCoverCache.get(rawSrc);
  if (cached) {
    img.src = cached;
    return;
  }
  try {
    const res = await call<DirectHttpReply>('community-http', {
      url: rawSrc,
      method: 'GET',
      responseType: 'dataUrl',
      timeoutMs: 10000,
    });
    if (res.ok && res.dataUrl) {
      if (directCoverCache.size >= 120) {
        const oldest = directCoverCache.keys().next().value;
        if (oldest) directCoverCache.delete(oldest);
      }
      directCoverCache.set(rawSrc, res.dataUrl);
      img.src = res.dataUrl;
    }
  } catch {
    // keep default fallback background if offline
  }
}

async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; auth?: boolean } = {},
): Promise<{ data: T; msg: string }> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const tok = getCommunityToken();
  if (tok && options.auth !== false) headers['Authorization'] = `Bearer ${tok}`;

  const url = `${communityApiBase()}${path}`;
  const method = options.method ?? 'GET';
  const rawBody = options.body !== undefined ? JSON.stringify(options.body) : undefined;

  let status = 0;
  let ok = false;
  let rawText = '';

  if (desktop) {
    // 桌面版统一走全局智能选路通道（自动择优国内直连 vs 本机代理 + 故障秒切，零等待系统坏代理超时）
    const smartRes = await fetchViaSmartRouter(url, method, headers, rawBody);
    status = smartRes.status;
    ok = smartRes.ok;
    rawText = smartRes.text;
  } else {
    const res = await fetch(url, {
      method,
      headers,
      body: rawBody,
    });
    status = res.status;
    ok = res.ok;
    rawText = await res.text();
  }

  let envelope: { code?: number; msg?: string; detail?: unknown; data?: T } | null = null;
  try {
    envelope = rawText ? JSON.parse(rawText) : null;
  } catch {
    envelope = null;
  }

  if (!ok) {
    const detailMsg =
      (typeof envelope?.msg === 'string' && envelope.msg) ||
      (typeof envelope?.detail === 'string' && envelope.detail) ||
      `社区服务连接失败 (HTTP ${status})`;
    const err = new Error(detailMsg) as Error & { status?: number; code?: number };
    err.status = status;
    err.code = typeof envelope?.code === 'number' ? envelope.code : status;
    throw err;
  }

  if (!envelope || envelope.code !== 200) {
    const err = new Error(envelope?.msg || '请求失败') as Error & { status?: number; code?: number };
    err.status = status;
    err.code = envelope?.code;
    throw err;
  }
  return { data: envelope.data as T, msg: envelope.msg || '操作成功' };
}

/* ---------- 地图检索、详情、投票、收藏、评论与高速下载凭证 ---------- */
export async function browseCommunityMods(query: HubQuery): Promise<HubSearchPage> {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.category) params.set('category', query.category);
  if (query.map_kind) params.set('map_kind', query.map_kind);
  if (query.tag) params.set('tag', query.tag);
  if (query.has_r2_mirror !== undefined) params.set('has_r2_mirror', String(query.has_r2_mirror));
  if (query.has_chinese !== undefined) params.set('has_chinese', String(query.has_chinese));
  if (query.no_dependency !== undefined) params.set('no_dependency', String(query.no_dependency));
  const rawSize = Number(query.page_size ?? DEFAULT_HUB_PAGE_SIZE);
  const safeSize = Number.isFinite(rawSize)
    ? Math.min(MAX_HUB_PAGE_SIZE, Math.max(MIN_HUB_PAGE_SIZE, Math.trunc(rawSize)))
    : DEFAULT_HUB_PAGE_SIZE;
  params.set('sort_by', query.sort_by);
  params.set('page', String(query.page));
  params.set('page_size', String(safeSize));
  const { data } = await apiRequest<HubSearchPage>(`/api/v1/mods?${params.toString()}`);
  return data;
}

export async function fetchCommunityModDetail(modId: number): Promise<HubModDetail> {
  const { data } = await apiRequest<HubModDetail>(`/api/v1/mods/${modId}`);
  return data;
}

export interface MapRequestSubmitResult {
  already_exists: boolean;
  merged: boolean;
  existing_mod_id: number | null;
  existing_title_zh: string | null;
  workshop_id: string | null;
  keyword: string | null;
  request_id: number | null;
  request_count: number;
  status: string;
}

export async function submitCommunityMapRequest(rawInput: string, note?: string) {
  return apiRequest<MapRequestSubmitResult>('/api/v1/mods/requests', {
    method: 'POST',
    body: { raw_input: rawInput, note: note?.trim() || undefined },
  });
}

export async function toggleModFavorite(modId: number) {
  return apiRequest<{ favorited: boolean; favorite_mod_ids: number[] }>(`/api/v1/mods/${modId}/favorite`, {
    method: 'POST',
    body: {},
  });
}

export async function voteModTag(modId: number, tag: string) {
  const { data } = await apiRequest<{ tag_votes_detail: HubModDetail['tag_votes_detail'] }>(
    `/api/v1/mods/${modId}/vote`,
    { method: 'POST', body: { tag } },
  );
  return data.tag_votes_detail;
}

export async function fetchModComments(modId: number, sort: 'hot' | 'latest' = 'hot') {
  const { data } = await apiRequest<{ items: HubRootComment[]; total_count: number }>(
    `/api/v1/mods/${modId}/comments?sort=${sort}`,
  );
  return data;
}

export async function postModComment(
  modId: number,
  payload: { content: string; root_id?: number; reply_to?: string },
) {
  return apiRequest<{ comment_id: number }>(`/api/v1/mods/${modId}/comments`, {
    method: 'POST',
    body: payload,
  });
}

export async function toggleCommentLike(commentId: number) {
  const { data } = await apiRequest<{ liked: boolean; like_count: number }>(
    `/api/v1/comments/${commentId}/like`,
    { method: 'POST', body: {} },
  );
  return data;
}

export interface DownloadTicket {
  mod_id: number;
  version_id?: number;
  version_name?: string;
  source_id?: number;
  source_type?: string;
  download_url: string;
  download_url_alt?: string;
  expires_in_seconds: number;
  supports_range: boolean;
  recommended_threads: number;
  file_name: string;
  local_hub_save_name?: string;
  file_size_bytes: number;
  sha256?: string | null;
  counted_as_valid_download?: boolean;
}

export interface FlattenedDependencyNode {
  dep_key: string;
  dep_mod_id?: number | null;
  dep_workshop_id?: string | null;
  dep_title: string;
  is_shared_lib: boolean;
  latest_version_id?: number | null;
  sha256?: string | null;
  file_size_bytes: number;
  note?: string | null;
}

export interface ModDownloadPlan {
  mod_id: number;
  title_zh: string;
  hosting_type: string;
  target_version: {
    version_id: number;
    version_name: string;
    file_name: string;
    file_size_bytes: number;
    sha256?: string | null;
    access_policy?: string;
  };
  required_dependencies: FlattenedDependencyNode[];
  optional_addons: { id: number; dep_mod_id?: number | null; dep_workshop_id?: string | null; dep_title: string }[];
}

export async function fetchModDownloadPlan(modId: number, versionId?: number): Promise<ModDownloadPlan> {
  const qs = versionId ? `?version_id=${encodeURIComponent(String(versionId))}` : '';
  const { data } = await apiRequest<ModDownloadPlan>(`/api/v1/mods/${modId}/download-plan${qs}`);
  return data;
}

export async function requestDownloadTicket(
  modId: number,
  options: { versionId?: number; benchmark?: boolean } = {},
): Promise<DownloadTicket> {
  const { data } = await apiRequest<DownloadTicket>('/api/v1/downloads/ticket', {
    method: 'POST',
    body: {
      mod_id: modId,
      ...(options.versionId ? { version_id: options.versionId } : {}),
      benchmark: Boolean(options.benchmark),
    },
  });
  return data;
}

/* ---------- 账号注册、邮箱验证码、本机 Steam 快捷关联与隐私设置 ---------- */
export async function sendEmailCode(email: string, purpose: 'register' | 'bind_email' | 'reset_password' = 'register') {
  return apiRequest<{ expires_in: number; cooldown_seconds: number; dev_code_hint?: string }>(
    '/api/v1/auth/email/send-code',
    { method: 'POST', body: { email, purpose }, auth: false },
  );
}

export async function registerByEmail(payload: {
  email: string;
  code: string;
  password: string;
  nickname?: string;
  avatar?: string;
}) {
  return apiRequest<{ access_token: string; user: CommunityPrivateProfile }>('/api/v1/auth/email/register', {
    method: 'POST',
    body: payload,
    auth: false,
  });
}

export async function loginByEmail(payload: { email: string; password: string }) {
  return apiRequest<{ access_token: string; user: CommunityPrivateProfile }>('/api/v1/auth/email/login', {
    method: 'POST',
    body: payload,
    auth: false,
  });
}

export async function resetPasswordByEmail(payload: { email: string; code: string; new_password: string }) {
  return apiRequest<null>('/api/v1/auth/password/reset', {
    method: 'POST',
    body: payload,
    auth: false,
  });
}

export interface SteamOpenIdStartResponse {
  authorize_url: string;
  state: string;
}

export interface SteamOpenIdPollResult {
  status: 'pending' | 'completed' | 'expired';
  mode?: 'login' | 'bind';
  access_token?: string;
  user?: CommunityPrivateProfile;
}

export async function fetchDesktopSteamOpenIdUrl(mode: 'login' | 'bind' = 'login'): Promise<SteamOpenIdStartResponse> {
  const path = mode === 'bind'
    ? '/api/v1/auth/steam/bind-url?client_mode=desktop'
    : '/api/v1/auth/steam/login-url?client_mode=desktop';
  const { data } = await apiRequest<SteamOpenIdStartResponse>(path, { auth: mode === 'bind' });
  return data;
}

export async function pollDesktopSteamOpenId(state: string): Promise<SteamOpenIdPollResult> {
  const { data } = await apiRequest<SteamOpenIdPollResult>(
    `/api/v1/auth/steam/poll?state=${encodeURIComponent(state)}`,
    { auth: false },
  );
  return data;
}

export async function syncDesktopSteamAccount(payload: {
  steam_id64: string;
  persona_name: string;
  avatar?: string | null;
  l4d2_playtime_minutes?: number;
}) {
  return apiRequest<{ access_token?: string; user: CommunityPrivateProfile }>('/api/v1/auth/steam/desktop-sync', {
    method: 'POST',
    body: payload,
  });
}

export async function bindSecurityEmail(payload: { email: string; code: string; new_password?: string }) {
  return apiRequest<CommunityPrivateProfile>('/api/v1/auth/security/bind-email', {
    method: 'POST',
    body: payload,
  });
}

export async function unbindSteamAccount() {
  return apiRequest<CommunityPrivateProfile>('/api/v1/auth/steam/unbind', {
    method: 'POST',
    body: {},
  });
}

export async function fetchMyProfile() {
  const { data } = await apiRequest<CommunityPrivateProfile>('/api/v1/auth/me');
  return data;
}

export async function fetchUserPublicProfile(userId: number): Promise<PublicUserSpace> {
  const { data } = await apiRequest<PublicUserSpace>(`/api/v1/users/${userId}/profile`, { auth: false });
  return data;
}

export async function fetchUserPublicProfileByName(nickname: string): Promise<PublicUserSpace> {
  const clean = nickname.trim().replace(/^@+/, '');
  const { data } = await apiRequest<PublicUserSpace>(
    `/api/v1/users/by-name?nickname=${encodeURIComponent(clean)}`,
    { auth: false },
  );
  return data;
}

export async function updateMyProfileAndPrivacy(payload: {
  nickname?: string;
  avatar?: string;
  bio?: string;
  name_mode?: 'custom_only' | 'steam_name';
  show_steam_verified?: boolean;
  show_l4d2_playtime?: boolean;
  show_steam_profile?: boolean;
}) {
  return apiRequest<CommunityPrivateProfile>('/api/v1/auth/privacy', {
    method: 'PATCH',
    body: payload,
  });
}

/* ---------- B 站式单向互动通知盒子（回复 / @提及 / 点赞合并 / 系统通知） ---------- */
export type CommunityNotificationType = 'reply' | 'mention' | 'comment_like' | 'system';
export type CommunityNotificationCategory = 'all' | 'interact' | 'like' | 'system';

export interface CommunityUnreadSummary {
  unread_total: number;
  interact_unread: number;
  like_unread: number;
  system_unread: number;
}

export interface CommunityNotificationItem {
  id: number;
  notif_type: CommunityNotificationType;
  actor_id: number | null;
  actor_nickname: string;
  actor_avatar: string | null;
  mod_id: number | null;
  mod_title: string;
  root_comment_id: number | null;
  comment_id: number | null;
  agg_count: number;
  content_preview: string;
  target_excerpt: string;
  is_read: boolean;
  updated_at: string;
}

export async function fetchUnreadNotifications(): Promise<CommunityUnreadSummary> {
  if (!getCommunityToken()) {
    return { unread_total: 0, interact_unread: 0, like_unread: 0, system_unread: 0 };
  }
  const { data } = await apiRequest<CommunityUnreadSummary>('/api/v1/notifications/unread-count');
  return data;
}

export async function fetchCommunityNotifications(
  category: CommunityNotificationCategory = 'all',
  limit = 30,
): Promise<{ items: CommunityNotificationItem[]; unread: CommunityUnreadSummary }> {
  const { data } = await apiRequest<{ items: CommunityNotificationItem[]; unread: CommunityUnreadSummary }>(
    `/api/v1/notifications?category=${category}&limit=${limit}`,
  );
  return data;
}

export async function markCommunityNotificationsRead(payload: {
  notification_id?: number;
  category?: CommunityNotificationCategory;
}): Promise<CommunityUnreadSummary> {
  const { data } = await apiRequest<{ unread: CommunityUnreadSummary }>('/api/v1/notifications/read', {
    method: 'POST',
    body: payload,
  });
  return data.unread;
}

/* ---------- 云端热更新服务器玩法标签与合作群服字典 ---------- */
export interface ServerNativeTagPreset {
  tag: string;
  label: string;
  camp_label?: string | null;
  mode?: string | null;
}

export interface PartnerServerPreset {
  id: string;
  label: string;
  keywords: string[];
  ips: string[];
  tags: string[];
  qq_group?: string;
  note?: string;
  badge?: string;
  sort?: number;
}

export interface ServerPresetsPayload {
  version: number;
  updated_at: string;
  native_tags: ServerNativeTagPreset[];
  partner_servers: PartnerServerPreset[];
}

export async function fetchServerPresets(): Promise<ServerPresetsPayload> {
  const { data } = await apiRequest<ServerPresetsPayload>('/api/v1/client/server-presets');
  return data;
}
