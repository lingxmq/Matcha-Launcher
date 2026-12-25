// 开源薄壳客户端社区 API 适配层（零密钥，所有鉴权、验证码与限时防盗链签票均在服务端完成）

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
  glyph: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 'preset:bill', name: '老比尔 Bill', role: '绿色贝雷帽老兵', bg1: '#1d4030', bg2: '#0d1f17', accent: '#7cf3b8', glyph: '🎖️' },
  { id: 'preset:zoey', name: '佐伊 Zoey', role: '恐怖片狂热少女', bg1: '#4d202d', bg2: '#220e14', accent: '#ff9eb5', glyph: '🎬' },
  { id: 'preset:coach', name: '教练 Coach', role: '芝士汉堡战神', bg1: '#3c2952', bg2: '#1a1126', accent: '#d8b4ff', glyph: '🍔' },
  { id: 'preset:nick', name: '尼克 Nick', role: '白西装赌徒', bg1: '#1f354d', bg2: '#0e1824', accent: '#9ed2ff', glyph: '🃏' },
  { id: 'preset:ellis', name: '艾利斯 Ellis', role: '汽修厂故事王', bg1: '#4a3818', bg2: '#211809', accent: '#ffd97d', glyph: '🔧' },
  { id: 'preset:rochelle', name: '罗雪儿 Rochelle', role: '战地新闻导播', bg1: '#47243b', bg2: '#1f0f1a', accent: '#ffb3e6', glyph: '🎙️' },
  { id: 'preset:francis', name: '弗朗西斯 Francis', role: '重机车硬汉', bg1: '#2b323b', bg2: '#13171c', accent: '#b8c7d9', glyph: '🏍️' },
  { id: 'preset:louis', name: '路易斯 Louis', role: '止痛药乐观派', bg1: '#1a3f45', bg2: '#0b1c1f', accent: '#7debf5', glyph: '💊' },
];

const API_KEY = 'matcha.communityApiBase';
const TOKEN_KEY = 'matcha.communityToken';

export const communityApiBase = () => {
  try {
    return (localStorage.getItem(API_KEY) || 'http://127.0.0.1:5181').replace(/\/$/, '');
  } catch {
    return 'http://127.0.0.1:5181';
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

async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; auth?: boolean } = {},
): Promise<{ data: T; msg: string }> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const tok = getCommunityToken();
  if (tok && options.auth !== false) headers['Authorization'] = `Bearer ${tok}`;

  const res = await fetch(`${communityApiBase()}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  if (!res.ok) throw new Error(`社区服务连接失败 (HTTP ${res.status})`);
  const envelope = await res.json();
  if (envelope.code !== 200) {
    const err = new Error(envelope.msg || '请求失败') as Error & { code?: number };
    err.code = envelope.code;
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
  params.set('sort_by', query.sort_by);
  params.set('page', String(query.page));
  params.set('page_size', '20');
  const { data } = await apiRequest<HubSearchPage>(`/api/v1/mods?${params.toString()}`);
  return data;
}

export async function fetchCommunityModDetail(modId: number): Promise<HubModDetail> {
  const { data } = await apiRequest<HubModDetail>(`/api/v1/mods/${modId}`);
  return data;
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
  download_url: string;
  download_url_alt?: string;
  expires_in_seconds: number;
  supports_range: boolean;
  recommended_threads: number;
  file_name: string;
  file_size_bytes: number;
}

export async function requestDownloadTicket(modId: number, profile: 'wan_25m' | 'unlimited' | 'legacy_2m' = 'wan_25m'): Promise<DownloadTicket> {
  const res = await fetch(`${communityApiBase()}/api/sim/ticket`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mod_id: modId, profile }),
  });
  if (!res.ok) throw new Error(`签发下载凭证失败 (${res.status})`);
  return (await res.json()) as DownloadTicket;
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
  nickname: string;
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
