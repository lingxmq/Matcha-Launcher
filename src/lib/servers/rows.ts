// 服务器浏览器的纯逻辑：行模型、检索、排序。两万行规模，检索串预先缓存，排序共用一个 Collator。
import type { DiscoveredServer, FriendServer } from '../api/servers';
import type { Server } from '../types';
import { campaignOf, type Campaign } from '../maps';

export interface Person { name: string; avatar: string | null }
export interface Row extends DiscoveredServer {
  /** 好友页：这台服务器上的好友 */
  people?: Person[];
  /** 好友页：连接、收藏用的 friend id */
  friendId?: string;
  /** 好友在大厅或查不到服务器时为 false */
  joinable?: boolean;
}

export const rowKey = (r: Row) => r.connectAddr || r.addr || r.friendId || r.name;

// ---------- 每行的派生信息 ----------
interface Meta { hay: string; addr: string; tags: string[]; lower: string[]; camp: Campaign | null }
const metas = new WeakMap<Row, Meta>();
export function metaOf(r: Row): Meta {
  let m = metas.get(r);
  if (!m) {
    const camp = campaignOf(r.map);
    // sv_tags 里常有重复项，先去重
    const tags = [...new Set(r.tags.map((t) => t.trim()).filter(Boolean))];
    const people = r.people?.map((p) => p.name).join('\n') ?? '';
    m = { camp, tags, lower: tags.map((t) => t.toLowerCase()), hay: `${r.name}\n${r.gameDesc}\n${camp?.name ?? ''}\n${r.map}\n${people}`.toLowerCase(), addr: `${r.addr}\n${r.connectAddr}`.toLowerCase() };
    metas.set(r, m);
  }
  return m;
}

export const isFull = (r: Pick<Row, 'players' | 'maxPlayers'>) => r.maxPlayers > 0 && r.players >= r.maxPlayers;
/** 延迟信号格：≤60ms 三格，≤100ms 两格，更慢一格 */
export const signal = (ping: number | null | undefined) => (ping == null ? 0 : ping <= 60 ? 3 : ping <= 100 ? 2 : 1);

// ---------- 筛选 ----------
export interface Preset { tag: string; label: string; mode?: Row['mode'] }
export const PRESETS: Preset[] = [
  { tag: 'coop', label: '战役', mode: '战役' }, { tag: 'realism', label: '写实', mode: '写实' }, { tag: 'versus', label: '对抗', mode: '对抗' },
  { tag: 'survival', label: '生存', mode: '生存' }, { tag: 'scavenge', label: '清道夫', mode: '清道夫' },
  { tag: 'multislots', label: '多特' }, { tag: 'anne', label: 'Anne' }, { tag: 'purecoop', label: 'PureCoop' },
  { tag: '100tick', label: '100tick' }, { tag: 'rpg', label: 'RPG' }, { tag: 'gravity', label: 'gravity' }, { tag: 'secure', label: 'VAC' },
];
const presetOf = new Map(PRESETS.map((p) => [p.tag, p]));

export type Flag = 'busy' | 'room' | 'open' | 'near';
export const FLAGS: { id: Flag; label: string }[] = [
  { id: 'busy', label: '有人' }, { id: 'room', label: '有空位' }, { id: 'open', label: '无密码' }, { id: 'near', label: '≤80ms' },
];
const FLAG_TEST: Record<Flag, (r: Row) => boolean> = {
  busy: (r) => r.players > 0,
  room: (r) => r.responded && !isFull(r),
  open: (r) => !r.password,
  near: (r) => r.ping !== null && r.ping <= 80,
};

function hasTag(r: Row, tag: string) {
  const p = presetOf.get(tag);
  if (p?.mode && r.mode === p.mode) return true;
  if (tag === 'secure' && r.vac) return true;
  return metaOf(r).lower.some((t) => t.startsWith(tag));
}

/** 像地址的词（带点、冒号，或四位以上数字）才去比对 IP 和端口，搜「58」不会带出一堆 IP 里含 58 的服 */
const likeAddr = (k: string) => /[.:]/.test(k) || /^\d{4,}$/.test(k);
const hit = (r: Row, k: string) => { const m = metaOf(r); return m.hay.includes(k) || (likeAddr(k) && m.addr.includes(k)); };

/** 关键词之间、标签之间都是「同时满足」；输入里 # 开头的词按标签匹配 */
export function filterRows(rows: Row[], text: string, tags: string[], flags: Record<Flag, boolean>): Row[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const keys = words.filter((w) => !w.startsWith('#'));
  const wanted = [...tags, ...words.filter((w) => w.length > 1 && w.startsWith('#')).map((w) => w.slice(1))];
  const tests = FLAGS.filter((f) => flags[f.id]).map((f) => FLAG_TEST[f.id]);
  if (!keys.length && !wanted.length && !tests.length) return rows;
  return rows.filter((r) => tests.every((t) => t(r)) && wanted.every((t) => hasTag(r, t)) && keys.every((k) => hit(r, k)));
}

// ---------- 排序 ----------
export type SortKey = 'name' | 'game' | 'players' | 'map' | 'ping' | 'lastPlayed';
export interface Sort { key: SortKey; desc: boolean }
/** 第一次点这一列时的方向：人数、上次游玩从大到小，其余从小到大 */
export const naturalDesc = (key: SortKey) => key === 'players' || key === 'lastPlayed';

const zh = new Intl.Collator('zh-CN');
const byPing = (a: Row, b: Row) => (a.ping ?? Infinity) - (b.ping ?? Infinity) || 0;
const mapLabel = (r: Row) => { const c = metaOf(r).camp; return c ? `${c.name}${c.chapter}` : r.map; };
export function sorter({ key, desc }: Sort): (a: Row, b: Row) => number {
  const dir = desc ? -1 : 1;
  const compare: Record<SortKey, (a: Row, b: Row) => number> = {
    name: (a, b) => dir * zh.compare(a.name, b.name),
    game: (a, b) => dir * zh.compare(a.gameDesc, b.gameDesc),
    map: (a, b) => dir * zh.compare(mapLabel(a), mapLabel(b)),
    players: (a, b) => dir * (a.players - b.players),
    // 没有数值的始终在后面，不随方向翻转
    ping: (a, b) => (a.ping === null || b.ping === null ? byPing(a, b) : dir * (a.ping - b.ping)),
    lastPlayed: (a, b) => (!a.lastPlayed || !b.lastPlayed ? (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) : dir * (a.lastPlayed - b.lastPlayed)),
  };
  const main = compare[key];
  return (a, b) => Number(b.responded) - Number(a.responded) || main(a, b) || (key === 'players' ? 0 : b.players - a.players) || byPing(a, b);
}

/** 快速加入：有空位、无密码、测过延迟；先分延迟档，再看人数 */
export function bestRow(rows: Row[]): Row | undefined {
  const tier = (r: Row) => (r.ping! <= 80 ? 0 : r.ping! <= 150 ? 1 : 2);
  let best: Row | undefined;
  for (const r of rows) {
    if (!r.responded || r.joinable === false || r.password || r.ping === null || isFull(r)) continue;
    if (!best || tier(r) - tier(best) < 0 || (tier(r) === tier(best) && (r.players - best.players || best.ping! - r.ping!) > 0)) best = r;
  }
  return best;
}

// ---------- 和已保存服务器互转 ----------
export const fromServer = (s: Server): Row => ({
  addr: s.addr, connectAddr: s.connectAddr ?? s.addr, name: s.name, gameDesc: '', map: s.map, mode: s.mode, modeId: s.modeId,
  players: s.players ?? 0, maxPlayers: s.maxPlayers ?? 0, bots: s.bots ?? 0, ping: s.ping, tags: s.tags, vac: s.vac === true, password: s.password === true,
  responded: s.status !== 'timeout' && s.status !== 'error' && s.status !== 'wrong-game',
});

/** 好友列表：同服的合成一行；在大厅或查不到服务器的各占一行 */
export function fromFriends(list: FriendServer[]): Row[] {
  return list.flatMap((s) => {
    const people = s.friends.map((name, i): Person => ({ name, avatar: s.avatars?.[i] ?? null }));
    if (s.addr) return [{ ...fromServer(s), people, friendId: s.id, joinable: true }];
    return people.map((p, i): Row => ({ ...fromServer(s), connectAddr: '', addr: '', name: s.name === '游戏大厅' ? '游戏大厅' : '游戏中', people: [p], friendId: `${s.id}:${p.name}:${i}`, joinable: false, vac: false, password: false }));
  });
}

export const asServer = (r: Row, saved?: Server): Server => ({
  id: saved?.id ?? r.friendId ?? `live:${r.addr}`, name: r.name, addr: r.addr, map: r.map, mode: r.mode, modeId: r.modeId,
  players: r.players, maxPlayers: r.maxPlayers, bots: r.bots, ping: r.ping, tags: r.tags, vac: r.vac, password: r.password,
  favorite: saved?.favorite ?? false, status: r.responded ? 'online' : 'timeout', checkedAt: null, lastSeen: null, error: '',
  connectAddr: r.connectAddr, label: saved?.label ?? '', gamePort: saved?.gamePort ?? null,
});
