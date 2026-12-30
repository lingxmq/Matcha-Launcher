// 云端热更新服务器标签与合作群服字典（双视图共用，断网自动回退本地默认，零发版新增合作群服）
import {
  fetchServerPresets,
  type PartnerServerPreset,
  type ServerNativeTagPreset,
  type ServerPresetsPayload,
} from '../api/community';

const CACHE_KEY = 'flare.servers.cloudPresets.v1';

export const DEFAULT_NATIVE_TAGS: ServerNativeTagPreset[] = [
  { tag: 'coop', label: '战役 coop', camp_label: '战役', mode: '战役' },
  { tag: 'realism', label: '写实 realism', camp_label: '写实', mode: '写实' },
  { tag: 'versus', label: '对抗 versus', camp_label: '对抗', mode: '对抗' },
  { tag: 'survival', label: '生还 survival', camp_label: '生存', mode: '生存' },
  { tag: 'scavenge', label: '清道夫 scavenge', camp_label: '清道夫', mode: '清道夫' },
  { tag: 'multislots', label: '多人/多特', camp_label: '多特', mode: null },
  { tag: 'Anne', label: 'Anne / 药役', camp_label: 'Anne', mode: null },
  { tag: 'PureCoop', label: 'PureCoop 纯净', camp_label: 'PureCoop', mode: null },
  { tag: '100tick', label: '100tick 高刷', camp_label: '100tick', mode: null },
  { tag: 'rpg', label: 'RPG 改服', camp_label: 'RPG', mode: null },
  { tag: 'gravity', label: 'gravity', camp_label: 'gravity', mode: null },
  { tag: 'secure', label: 'VAC 安全', camp_label: 'VAC', mode: null },
];

function readCache(): Partial<ServerPresetsPayload> | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCache(data: ServerPresetsPayload) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

/**
 * 判断单台服务器是否归属于某个合作群组（支持多关键词、多 IP/端口前缀、多原生标签聚合匹配群组下全部多台分服）
 */
export function matchesPartnerPreset(
  item: {
    name?: string;
    label?: string;
    addr?: string;
    connectAddr?: string;
    tags?: string[];
  },
  partner: PartnerServerPreset,
): boolean {
  const nameBlob = `${item.name ?? ''} ${item.label ?? ''}`.toLowerCase();
  if (partner.keywords?.length) {
    for (const kw of partner.keywords) {
      const k = kw.trim().toLowerCase();
      if (k && nameBlob.includes(k)) return true;
    }
  }
  const addr1 = (item.addr ?? '').trim().toLowerCase();
  const addr2 = (item.connectAddr ?? '').trim().toLowerCase();
  if (partner.ips?.length) {
    for (const ip of partner.ips) {
      const p = ip.trim().toLowerCase();
      if (!p) continue;
      if ((addr1 && addr1.startsWith(p)) || (addr2 && addr2.startsWith(p))) return true;
    }
  }
  if (partner.tags?.length && item.tags?.length) {
    const tagSet = new Set(item.tags.map((t) => t.toLowerCase()));
    for (const t of partner.tags) {
      if (tagSet.has(t.trim().toLowerCase())) return true;
    }
  }
  return false;
}

class ServerPresetsStore {
  private cached = readCache();
  nativeTags = $state<ServerNativeTagPreset[]>(
    Array.isArray(this.cached?.native_tags) && this.cached!.native_tags.length > 0
      ? this.cached!.native_tags
      : DEFAULT_NATIVE_TAGS,
  );
  partnerServers = $state<PartnerServerPreset[]>(
    Array.isArray(this.cached?.partner_servers) ? this.cached!.partner_servers : [],
  );
  loadedAt = $state(0);
  private inflight: Promise<void> | null = null;

  async load(force = false) {
    if (!force && this.loadedAt && Date.now() - this.loadedAt < 120_000) return;
    if (this.inflight) return this.inflight;
    this.inflight = (async () => {
      try {
        const data = await fetchServerPresets();
        if (Array.isArray(data.native_tags) && data.native_tags.length > 0) {
          this.nativeTags = data.native_tags;
        }
        if (Array.isArray(data.partner_servers)) {
          this.partnerServers = data.partner_servers;
        }
        this.loadedAt = Date.now();
        writeCache(data);
      } catch {
        /* 断网或超时时静默保留本地缓存/默认字典，绝不阻塞服务器页 */
      } finally {
        this.inflight = null;
      }
    })();
    return this.inflight;
  }
}

export const serverPresets = new ServerPresetsStore();
export type { PartnerServerPreset, ServerNativeTagPreset };
