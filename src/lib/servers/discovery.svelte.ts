// 全网扫描的数据池。扫描途中按到达顺序往后追加，已有的行原地更新；扫完再按当前排序整理一次。
// 顺序存在 Map 里：补测延迟、更新人数只换行内容，不会让正在看的行跳走。
import { errorText, onBridgeEvent } from '../api/bridge';
import { serverApi, type DiscoveredServer, type ServerDiscoverProgressEvent, type ServerDiscoverySnapshot } from '../api/servers';
import { naturalDesc, rowKey, sorter, type Row, type Sort, type SortKey } from './rows';

export type PoolTab = 'internet' | 'custom' | 'favorites' | 'history';
const TABS: PoolTab[] = ['internet', 'custom', 'favorites', 'history'];
const each = <T,>(make: (tab: PoolTab) => T) => Object.fromEntries(TABS.map((t) => [t, make(t)])) as Record<PoolTab, T>;

const SORT_KEY = 'flare.servers.sorts';
const KEYS: SortKey[] = ['name', 'game', 'players', 'map', 'ping', 'lastPlayed'];
function readSorts(): Record<PoolTab, Sort> {
  const base = each((t): Sort => ({ key: t === 'history' ? 'lastPlayed' : 'players', desc: true }));
  try {
    const saved = JSON.parse(localStorage.getItem(SORT_KEY) ?? '{}');
    for (const t of TABS) if (KEYS.includes(saved[t]?.key)) base[t] = { key: saved[t].key, desc: !!saved[t].desc };
  } catch { /* 用默认排序 */ }
  return base;
}

class Discovery {
  /** 当前显示顺序的行 */
  lists = $state.raw<Record<PoolTab, Row[]>>(each(() => []));
  sorts = $state(readSorts());
  /** 正在扫描 */
  scanning = $state(false);
  /** 正在扫描，而且结果边到边显示 */
  streaming = $state(false);
  loaded = $state(false);
  error = $state('');
  /** 延迟探测进度 0–1；还没开始时为 0 */
  progress = $state(0);
  /** 列表整体换过一次（扫完、重新排序）就加一，页面据此播放归位动效 */
  epoch = $state(0);
  /** 正在补测延迟的地址，信号格只在这段时间里闪 */
  probing = $state.raw<ReadonlySet<string>>(new Set());

  private pools = each(() => new Map<string, Row>());
  /** Matcha 里加了星标的服务器，并进「喜爱」 */
  private local = new Map<string, Row>();
  private runId = -1;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private refreshedAt = 0;
  private tried = new Set<string>();
  abortedForPartner = false;

  constructor() {
    onBridgeEvent((e) => { if (e.type === 'servers_discover_progress') this.onProgress(e as unknown as ServerDiscoverProgressEvent); });
  }

  get age() { return Date.now() - this.refreshedAt; }

  /** quiet：保留现有列表，扫完一次换上（自动刷新用） */
  async scan(force = false, quiet = false): Promise<boolean> {
    if (this.scanning) return false;
    this.abortedForPartner = false;
    this.scanning = true;
    this.streaming = !(quiet && this.loaded);
    this.error = ''; this.progress = 0; this.runId = -1;
    try {
      const snap = await serverApi.discover(force);
      if (this.abortedForPartner) return false;
      this.accept(snap);
      this.loaded = true;
      return true;
    } catch (e) { this.error = errorText(e); return false; }
    finally { this.flush(); this.scanning = false; this.streaming = false; }
  }

  /** 选中合作群服时立即停止全网 20,000 服等待，仅针对合作群组 IP 秒级直测 */
  cancelForPartner() {
    if (this.scanning || this.streaming) {
      this.abortedForPartner = true;
      this.scanning = false;
      this.streaming = false;
      this.flush();
      void serverApi.cancelDiscover().catch(() => {});
    }
  }

  async probePartnerIps(ips: string[]): Promise<boolean> {
    const clean = [...new Set(ips.map((x) => x.trim()).filter(Boolean))];
    if (!clean.length) return false;
    this.probing = new Set([...this.probing, ...clean]);
    try {
      const liveRows = await serverApi.probePings(clean);
      for (const r of liveRows) {
        const k = rowKey(r);
        const oldInt = this.pools.internet.get(k);
        this.pools.internet.set(k, oldInt ? { ...oldInt, ...r, steamFavorite: oldInt.steamFavorite || r.steamFavorite, lastPlayed: r.lastPlayed ?? oldInt.lastPlayed } : r);
        if (r.isCustom) {
          const oldCus = this.pools.custom.get(k);
          this.pools.custom.set(k, oldCus ? { ...oldCus, ...r, steamFavorite: oldCus.steamFavorite || r.steamFavorite, lastPlayed: r.lastPlayed ?? oldCus.lastPlayed } : r);
        }
        this.merge('favorites', k, r);
        this.merge('history', k, r);
        this.tried.add(r.addr);
      }
      this.arrange('internet');
      this.arrange('custom');
      this.flush();
      this.loaded = true;
      this.epoch++;
      return true;
    } catch {
      return false;
    } finally {
      const done = new Set(clean);
      this.probing = new Set([...this.probing].filter((a) => !done.has(a)));
    }
  }

  private onProgress(e: ServerDiscoverProgressEvent) {
    if (!this.scanning) return;
    if (e.phase === 'start') {
      this.runId = e.runId;
      if (this.streaming) { this.pools.internet.clear(); this.pools.custom.clear(); this.flush(); }
      return;
    }
    if (this.runId === -1) this.runId = e.runId;
    if (e.runId !== this.runId) return;
    if (e.probeTotal) this.progress = Math.max(this.progress, Math.min(1, e.probedCount / e.probeTotal));
    if (!this.streaming) return;
    for (const r of e.upserts ?? []) {
      const k = rowKey(r);
      this.pools.internet.set(k, r);
      if (r.isCustom) this.pools.custom.set(k, r);
      this.merge('favorites', k, r); this.merge('history', k, r);
    }
    if (e.favorites) this.replace('favorites', e.favorites);
    if (e.history) this.replace('history', e.history);
    this.timer ??= setTimeout(() => this.flush(), 100);
  }

  private accept(s: ServerDiscoverySnapshot) {
    for (const t of TABS) this.pools[t] = new Map(s[t].map((r) => [rowKey(r), r]));
    this.addLocal();
    for (const t of TABS) this.arrange(t);
    this.tried.clear();
    this.refreshedAt = Date.parse(s.refreshedAt) || Date.now();
    this.epoch++;
  }

  /** 保留收藏、历史自带的字段，其余用新数据 */
  private merge(tab: PoolTab, k: string, r: DiscoveredServer) {
    const old = this.pools[tab].get(k);
    if (old) this.pools[tab].set(k, { ...old, ...r, steamFavorite: old.steamFavorite || r.steamFavorite, lastPlayed: r.lastPlayed ?? old.lastPlayed });
  }
  /** 换成新列表，但已有的行留在原位 */
  private replace(tab: PoolTab, rows: Row[]) {
    const incoming = new Map(rows.map((r) => [rowKey(r), r]));
    const next = new Map<string, Row>();
    for (const k of this.pools[tab].keys()) { const r = incoming.get(k); if (r) next.set(k, r); }
    for (const [k, r] of incoming) if (!next.has(k)) next.set(k, r);
    this.pools[tab] = next;
    if (tab === 'favorites') this.addLocal();
  }
  private addLocal() { for (const [k, r] of this.local) if (!this.pools.favorites.has(k)) this.pools.favorites.set(k, r); }
  private arrange(tab: PoolTab) {
    const by = sorter(this.sorts[tab]);
    this.pools[tab] = new Map([...this.pools[tab]].sort((a, b) => by(a[1], b[1])));
  }
  private flush() {
    clearTimeout(this.timer); this.timer = undefined;
    this.lists = each((t) => [...this.pools[t].values()]);
  }

  /** Matcha 星标变了：并进「喜爱」，取消的拿掉 */
  setLocal(rows: Row[]) {
    const next = new Map(rows.map((r) => [rowKey(r), r]));
    const fav = this.pools.favorites;
    for (const k of this.local.keys()) if (!next.has(k) && !fav.get(k)?.steamFavorite) fav.delete(k);
    this.local = next;
    this.addLocal();
    this.flush();
  }

  /** 点表头：同一列翻转方向，换列用自然方向。扫描途中也可以排，后到的继续往后追加 */
  sortBy(tab: PoolTab, key: SortKey) {
    const now = this.sorts[tab];
    this.sorts[tab] = now.key === key ? { key, desc: !now.desc } : { key, desc: naturalDesc(key) };
    try { localStorage.setItem(SORT_KEY, JSON.stringify(this.sorts)); } catch { /* 本次会话有效 */ }
    this.arrange(tab);
    this.flush();
    this.epoch++;
  }

  /** 原地更新，不改变顺序 */
  patch(rows: Row[]) {
    for (const r of rows) for (const t of TABS) this.merge(t, rowKey(r), r);
    this.flush();
  }

  /** 补测可见行的延迟；同一轮扫描里每台只补一次，测不到的不反复打扰 */
  async probe(rows: Row[]) {
    const addrs = rows.filter((r) => r.ping === null && r.responded && r.addr && !this.tried.has(r.addr)).slice(0, 48).map((r) => r.addr);
    if (!addrs.length) return;
    addrs.forEach((a) => this.tried.add(a));
    this.probing = new Set([...this.probing, ...addrs]);
    try { this.patch(await serverApi.probePings(addrs)); }
    catch { addrs.forEach((a) => this.tried.delete(a)); /* 整批没测成，下次看到再测 */ }
    finally { const done = new Set(addrs); this.probing = new Set([...this.probing].filter((a) => !done.has(a))); }
  }
}

export const discovery = new Discovery();
