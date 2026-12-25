// 开源薄壳客户端社区 API 适配层（客户端零密钥，所有 R2 15m 直链签票与风控均在服务端完成）

export interface HubModSummary {
  id: number;
  category: string;
  hosting_type: 'original_hosted' | 'r2_mirror' | 'workshop_direct';
  title_zh: string;
  title_en?: string;
  author_name?: string;
  summary?: string;
  cover_url?: string;
  preview_bvid?: string;
  workshop_id?: string;
  gamemaps_id?: string;
  tags: string[];
  has_chinese: boolean;
  no_dependency: boolean;
  has_r2_mirror: boolean;
  chapters_count: number;
  rank_score: number;
  hot_score: number;
  view_count: number;
  valid_download_count: number;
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
  tag: string;
  has_r2_mirror?: boolean;
  has_chinese?: boolean;
  no_dependency?: boolean;
  sort_by: 'hot_score' | 'rank_score' | 'valid_download_count' | 'updated_at';
  page: number;
}

const API_KEY = 'matcha.communityApiBase';
const WEB_KEY = 'matcha.communityWebUrl';

export const communityApiBase = () => {
  try { return (localStorage.getItem(API_KEY) || 'http://127.0.0.1:8001').replace(/\/$/, ''); }
  catch { return 'http://127.0.0.1:8001'; }
};

export const communityWebUrl = () => {
  try { return (localStorage.getItem(WEB_KEY) || 'http://127.0.0.1:5180').replace(/\/$/, ''); }
  catch { return 'http://127.0.0.1:5180'; }
};

export async function browseCommunityMods(query: HubQuery): Promise<HubSearchPage> {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.category) params.set('category', query.category);
  if (query.tag) params.set('tag', query.tag);
  if (query.has_r2_mirror !== undefined) params.set('has_r2_mirror', String(query.has_r2_mirror));
  if (query.has_chinese !== undefined) params.set('has_chinese', String(query.has_chinese));
  if (query.no_dependency !== undefined) params.set('no_dependency', String(query.no_dependency));
  params.set('sort_by', query.sort_by);
  params.set('page', String(query.page));
  params.set('page_size', '20');

  const res = await fetch(`${communityApiBase()}/api/v1/mods?${params.toString()}`);
  if (!res.ok) throw new Error(`社区接口响应异常 (${res.status})`);
  const envelope = await res.json();
  if (envelope.code !== 200 || !envelope.data) {
    throw new Error(envelope.msg || '获取社区资源列表失败');
  }
  return envelope.data as HubSearchPage;
}
