<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import Star from '@lucide/svelte/icons/star';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import Search from '@lucide/svelte/icons/search';
  import Lock from '@lucide/svelte/icons/lock';
  import Copy from '@lucide/svelte/icons/copy';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import Plus from '@lucide/svelte/icons/plus';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Layers from '@lucide/svelte/icons/layers';
  import Inbox from '@lucide/svelte/icons/inbox';
  import FolderInput from '@lucide/svelte/icons/folder-input';
  import Folder from '@lucide/svelte/icons/folder';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import ChevronUp from '@lucide/svelte/icons/chevron-up';
  import Check from '@lucide/svelte/icons/check';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Zap from '@lucide/svelte/icons/zap';
  import Play from '@lucide/svelte/icons/play';
  import X from '@lucide/svelte/icons/x';
  import Users from '@lucide/svelte/icons/users';
  import ServerIcon from '@lucide/svelte/icons/server';
  import Globe from '@lucide/svelte/icons/globe';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import History from '@lucide/svelte/icons/history';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import LayoutGrid from '@lucide/svelte/icons/layout-grid';
  import List from '@lucide/svelte/icons/list';
  import Tag from '@lucide/svelte/icons/tag';
  import Menu from '../components/Menu.svelte';
  import Toggle from '../components/Toggle.svelte';
  import type { MenuItem, MenuState } from '../components/menu';
  import LaunchMode from '../components/LaunchMode.svelte';
  import { app, LOOSE, type ServerSection } from '../stores/app.svelte';
  import { serverApi, type FriendServer, type ServerDiscoverySnapshot } from '../api/servers';
  import { errorText } from '../api/bridge';
  import type { DiscoveredServer, Server, ServerBrowserTab, ServerMode } from '../types';
  import { campaignOf } from '../maps';
  import { coverArt } from '../servers/map-cover';

  const ALL = 'all', FAV = 'fav';
  const modes: ('全部' | ServerMode)[] = ['全部', '战役', '写实', '对抗', '生存', '清道夫', '自定义'];
  const statuses: Record<Server['status'], string> = {
    unqueried: '待探测',
    querying: '探测中',
    online: '在线',
    timeout: '查询超时',
    error: '探测失败',
    'wrong-game': '游戏不匹配',
  };
  type Sort = 'ping' | 'players' | 'recent' | 'name' | 'custom';
  const sorts: { id: Sort; label: string }[] = [
    { id: 'ping', label: '延迟低在前' },
    { id: 'players', label: '人数多在前' },
    { id: 'recent', label: '最近游玩' },
    { id: 'name', label: '服务器名称' },
    { id: 'custom', label: '自定义顺序' },
  ];

  const QUICK_TAGS: { id: string; label: string; test: (s: DiscoveredServer) => boolean }[] = [
    { id: 'all', label: '全部标签', test: () => true },
    { id: 'coop', label: '战役 coop', test: (s) => s.mode === '战役' || s.tags.some((t) => /coop/i.test(t)) },
    { id: 'realism', label: '写实写专', test: (s) => s.mode === '写实' || /写实|写专/i.test(`${s.name} ${s.gameDesc}`) || s.tags.some((t) => /realism/i.test(t)) },
    { id: 'versus', label: '对抗 / 药役', test: (s) => s.mode === '对抗' || /药役|对抗|zonemod/i.test(`${s.name} ${s.gameDesc}`) || s.tags.some((t) => /versus/i.test(t)) },
    { id: 'multi', label: '多特 / 改服', test: (s) => /多特|\d+特|死门|happy|l4d3|娱乐|rpg/i.test(`${s.name} ${s.gameDesc}`) || s.maxPlayers > 8 },
    { id: 'anne', label: 'Anne / 高Tick', test: (s) => /anne|100tick|128tick|60tick/i.test(`${s.name} ${s.gameDesc} ${s.tags.join(' ')}`) },
    { id: 'pure', label: '纯净服', test: (s) => /纯净/i.test(`${s.name} ${s.gameDesc}`) || (s.gameDesc === 'Left 4 Dead 2' && s.maxPlayers <= 8) },
    { id: 'vac', label: 'VAC 安全', test: (s) => s.vac },
  ];

  const read = <T,>(key: string, fallback: T): T => {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  };
  const write = (key: string, value: unknown) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
  };

  let browserTab = $state<ServerBrowserTab>(read<ServerBrowserTab>('flare.servers.browserTab', 'internet'));
  let displayStyle = $state<'grid' | 'table'>(read<'grid' | 'table'>('flare.servers.displayStyle', 'grid'));
  const rememberedView = read<string>('flare.servers.view', ALL);
  let view = $state(rememberedView === 'friends-playing' ? ALL : rememberedView);
  let sort = $state<Sort>(read('flare.servers.sort.v2', 'ping'));
  let hideEmpty = $state<boolean>(read('flare.servers.hideEmpty', false));
  let hideFull = $state<boolean>(read('flare.servers.hideFull', false));
  let noPassword = $state<boolean>(read('flare.servers.noPassword', false));
  let lowPing = $state<boolean>(read('flare.servers.lowPing', false));
  let autoRefresh = $state<boolean>(read('flare.servers.auto', false));
  let quickTag = $state('all');
  const collapsed = new SvelteSet<string>(read<string[]>('flare.servers.collapsed', []));

  $effect(() => write('flare.servers.browserTab', browserTab));
  $effect(() => write('flare.servers.displayStyle', displayStyle));
  $effect(() => write('flare.servers.view', view));
  $effect(() => write('flare.servers.sort.v2', sort));
  $effect(() => write('flare.servers.hideEmpty', hideEmpty));
  $effect(() => write('flare.servers.hideFull', hideFull));
  $effect(() => write('flare.servers.noPassword', noPassword));
  $effect(() => write('flare.servers.lowPing', lowPing));
  $effect(() => write('flare.servers.auto', autoRefresh));
  $effect(() => write('flare.servers.collapsed', [...collapsed]));

  let mode = $state<(typeof modes)[number]>('全部');
  let q = $state('');

  // ---------- 游戏同步实时探测（互联网 / 自定义 / 我喜爱的 / 历史记录 / 好友在玩） ----------
  let discovery = $state<ServerDiscoverySnapshot | null>(null);
  let discovering = $state(false);
  let discoverErr = $state('');
  let friendRows = $state<FriendServer[]>([]);
  let friendsLoading = $state(false);
  let starringAddr = $state('');

  async function refreshDiscovery(force = false) {
    if (discovering) return;
    discovering = true;
    discoverErr = '';
    try {
      discovery = await serverApi.discover(force);
    } catch (e) {
      discoverErr = errorText(e);
    } finally {
      discovering = false;
    }
  }

  async function refreshFriends() {
    if (friendsLoading) return;
    friendsLoading = true;
    try {
      const list = await serverApi.friends();
      friendRows = list;
      for (const row of list.filter((r) => r.addr)) {
        void serverApi.friendInfo(row.id).then((detail) => {
          friendRows = friendRows.map((x) => (x.id === row.id ? detail : x));
        }).catch(() => {});
      }
    } catch {
      friendRows = [];
    } finally {
      friendsLoading = false;
    }
  }

  // Saved favorites map for instant star status & merge into "我喜爱的"
  const savedByAddr = $derived(new Map(app.servers.map((s) => [s.addr, s])));
  const savedByConnect = $derived(new Map(app.servers.filter((s) => s.connectAddr).map((s) => [s.connectAddr!, s])));
  function findSaved(d: DiscoveredServer): Server | undefined {
    return savedByAddr.get(d.addr) ?? savedByConnect.get(d.connectAddr);
  }
  function isStarred(d: DiscoveredServer): boolean {
    const sv = findSaved(d);
    return sv ? sv.favorite : !!d.steamFavorite;
  }

  async function toggleDiscoveredStar(d: DiscoveredServer) {
    if (starringAddr) return;
    starringAddr = d.addr;
    try {
      const existing = findSaved(d);
      if (existing) {
        await app.toggleFavorite(existing.id);
      } else {
        await serverApi.favoriteDiscovered(d.addr, d.connectAddr, '');
        await app.refresh();
        app.toast(`已加入收藏 · ${d.name}`);
      }
    } catch (e) {
      app.toast(errorText(e));
    } finally {
      starringAddr = '';
    }
  }

  function toServerModel(d: DiscoveredServer): Server {
    const saved = findSaved(d);
    if (saved && saved.status === 'online') return saved;
    return {
      id: saved?.id ?? `live:${d.addr}`,
      name: d.name,
      addr: d.addr,
      connectAddr: d.connectAddr,
      map: d.map,
      mode: d.mode,
      modeId: d.modeId,
      gameDesc: d.gameDesc,
      players: d.responded ? d.players : null,
      maxPlayers: d.responded ? d.maxPlayers : null,
      bots: d.bots,
      ping: d.ping,
      tags: d.tags,
      vac: d.vac,
      password: d.password,
      favorite: isStarred(d),
      status: d.responded ? 'online' : 'timeout',
      checkedAt: discovery?.refreshedAt ?? null,
      lastSeen: d.lastPlayed ? new Date(d.lastPlayed * 1000).toISOString() : null,
      error: d.responded ? '' : '当前未响应 A2S 探测',
      label: saved?.label ?? '',
      gamePort: null,
      lastPlayed: d.lastPlayed,
    };
  }

  function connectDiscovered(d: DiscoveredServer) {
    const sv = toServerModel(d);
    if (app.launchState === 'running' || (d.vac && app.insecureLaunch) || !d.responded) {
      void app.copyServer(sv);
      return;
    }
    void app.connectServer(sv.id, sv);
  }

  // Merge Steam in-game favorites + Matcha starred servers for "我喜爱的"
  const mergedFavorites = $derived.by((): DiscoveredServer[] => {
    const map = new Map<string, DiscoveredServer>();
    for (const d of discovery?.favorites ?? []) {
      map.set(d.connectAddr || d.addr, d);
    }
    for (const s of app.servers.filter((x) => x.favorite)) {
      const key = s.connectAddr || s.addr;
      if (!map.has(key)) {
        map.set(key, {
          addr: s.addr,
          connectAddr: s.connectAddr ?? s.addr,
          name: s.name,
          gameDesc: s.gameDesc || (s.mode !== '未知' ? s.mode : 'Left 4 Dead 2'),
          map: s.map,
          mode: s.mode,
          modeId: s.modeId,
          players: s.players ?? 0,
          maxPlayers: s.maxPlayers ?? 0,
          bots: s.bots ?? 0,
          ping: s.ping,
          tags: s.tags ?? [],
          vac: !!s.vac,
          password: !!s.password,
          responded: s.status === 'online',
          steamFavorite: true,
        });
      }
    }
    return [...map.values()];
  });

  const activeDiscoveredPool = $derived.by((): DiscoveredServer[] => {
    if (browserTab === 'internet') return discovery?.internet ?? [];
    if (browserTab === 'custom') return discovery?.custom ?? [];
    if (browserTab === 'favorites') return mergedFavorites;
    if (browserTab === 'history') return discovery?.history ?? [];
    if (browserTab === 'friends') {
      return friendRows.filter((f) => f.addr).map((f) => ({
        addr: f.addr,
        connectAddr: f.connectAddr ?? f.addr,
        name: `${f.name}（好友：${f.friends.join('、')}）`,
        gameDesc: f.gameDesc || `好友在玩 (${f.friends.length})`,
        map: f.map,
        mode: f.mode,
        modeId: f.modeId,
        players: f.players ?? f.friends.length,
        maxPlayers: f.maxPlayers ?? 8,
        bots: f.bots ?? 0,
        ping: f.ping,
        tags: f.tags ?? [],
        vac: !!f.vac,
        password: !!f.password,
        responded: f.status === 'online' || f.players !== null,
      }));
    }
    return [];
  });

  function matchDiscovered(s: DiscoveredServer): boolean {
    if (mode !== '全部' && s.mode !== mode) return false;
    if (hideEmpty && s.players <= 0) return false;
    if (hideFull && s.maxPlayers > 0 && s.players >= s.maxPlayers) return false;
    if (noPassword && s.password) return false;
    if (lowPing && (s.ping === null || s.ping > 80)) return false;
    const tagRule = QUICK_TAGS.find((t) => t.id === quickTag);
    if (tagRule && !tagRule.test(s)) return false;

    const kw = q.trim().toLowerCase();
    if (!kw) return true;
    const campName = campaignOf(s.map)?.name ?? '';
    const haystack = `${s.name} ${s.gameDesc} ${s.map} ${campName} ${s.addr} ${s.connectAddr} ${s.tags.join(' ')} ${s.mode}`.toLowerCase();
    return kw.split(/\s+/).every((part) => haystack.includes(part));
  }

  const filteredDiscovered = $derived.by((): DiscoveredServer[] => {
    const list = activeDiscoveredPool.filter(matchDiscovered);
    return [...list].sort((a, b) => {
      if (a.responded !== b.responded) return Number(b.responded) - Number(a.responded);
      if (sort === 'players') return b.players - a.players || (a.ping ?? 9999) - (b.ping ?? 9999);
      if (sort === 'recent') return (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || (a.ping ?? 9999) - (b.ping ?? 9999);
      if (sort === 'name') return a.name.localeCompare(b.name, 'zh');
      return (a.ping ?? 9999) - (b.ping ?? 9999) || b.players - a.players;
    });
  });

  const discoveredOnlineCount = $derived(activeDiscoveredPool.filter((s) => s.responded).length);
  const discoveredPlayerSum = $derived(activeDiscoveredPool.reduce((n, s) => n + (s.responded ? s.players : 0), 0));

  function quickJoinDiscovered() {
    const best = filteredDiscovered
      .filter((s) => s.responded && !s.password && s.maxPlayers > 0 && s.players < s.maxPlayers)
      .sort((a, b) => b.players - a.players || (a.ping ?? 9999) - (b.ping ?? 9999))[0];
    if (!best) {
      app.toast('当前筛选结果里没有在线、有空位且无密码的服务器');
      return;
    }
    connectDiscovered(best);
  }

  function formatLastPlayed(ts?: number): string {
    if (!ts) return '';
    const diffMin = Math.max(0, Math.round((Date.now() - ts * 1000) / 60000));
    if (diffMin < 1) return '刚刚玩过';
    if (diffMin < 60) return `${diffMin} 分钟前`;
    if (diffMin < 1440) return `${Math.round(diffMin / 60)} 小时前`;
    if (diffMin < 43200) return `${Math.round(diffMin / 1440)} 天前`;
    const d = new Date(ts * 1000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // ---------- 原有「我的合集」自定义分组与拖拽逻辑完整保留 ----------
  const group = $derived(view === ALL || view === FAV ? undefined : app.serverSection(view));
  $effect(() => { if (view !== ALL && view !== FAV && !app.serverSection(view)) view = ALL; });
  const custom = $derived(group && !group.loose ? app.serverGroup(group.id) : undefined);
  const multi = $derived(!group && app.serverLayout.groups.length > 0);
  const full = (s: Server) => s.players !== null && s.maxPlayers !== null && s.maxPlayers > 0 && s.players >= s.maxPlayers;
  const filtering = $derived(!!q.trim() || mode !== '全部' || hideEmpty || hideFull || noPassword || lowPing);
  const match = (s: Server) => {
    const k = q.trim().toLowerCase();
    return (
      (mode === '全部' || s.mode === mode) &&
      (!hideEmpty || (s.players ?? 0) > 0) &&
      (!hideFull || !full(s)) &&
      (!noPassword || !s.password) &&
      (!lowPing || (s.ping !== null && s.ping <= 80)) &&
      (!k || `${s.name} ${s.gameDesc ?? ''} ${s.map} ${campaignOf(s.map)?.name ?? ''} ${s.addr} ${(s.tags ?? []).join(' ')} ${s.label}`.toLowerCase().includes(k))
    );
  };
  const sorters: Record<Exclude<Sort, 'custom'>, (a: Server, b: Server) => number> = {
    players: (a, b) => (b.players ?? -1) - (a.players ?? -1) || (a.ping ?? Infinity) - (b.ping ?? Infinity),
    ping: (a, b) => (a.ping ?? Infinity) - (b.ping ?? Infinity),
    recent: (a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || (a.ping ?? Infinity) - (b.ping ?? Infinity),
    name: (a, b) => a.name.localeCompare(b.name, 'zh'),
  };
  type Shown = ServerSection & { shown: Server[] };
  const sections = $derived.by((): Shown[] => {
    const src = group ? [group] : app.serverSections;
    return src
      .map((sec) => {
        let shown = sec.servers.filter((s) => (view !== FAV || s.favorite) && match(s));
        if (sort !== 'custom') shown = [...shown].sort(sorters[sort]);
        return { ...sec, shown };
      })
      .filter((sec) => group || sec.shown.length || (view === ALL && !sec.loose && !filtering));
  });
  const visible = $derived(sections.flatMap((sec) => (multi && collapsed.has(sec.id) ? [] : sec.shown.map((s) => s.id))));
  const pool = $derived(group ? group.servers : view === FAV ? app.servers.filter((s) => s.favorite) : app.servers);
  const stat = (list: Server[]) => ({
    total: list.length,
    online: list.filter((s) => s.status === 'online' || (s.status === 'querying' && s.players !== null)).length,
    players: list.reduce((n, s) => n + (s.players ?? 0), 0),
  });
  const totals = $derived(stat(pool));
  const favCount = $derived(app.servers.filter((s) => s.favorite).length);
  const looseCount = $derived(app.serverSection(LOOSE)?.servers.length ?? 0);
  const title = $derived(group ? group.name : view === FAV ? '已存收藏' : '我的合集服务器');
  function go(next: string) {
    if (next !== view && listEl) listEl.scrollTop = 0;
    view = next; selected = []; edit = null; formError = '';
  }

  const pad = (n: number | undefined) => String(n ?? 0).padStart(2, '0');
  const hasData = (s: Server) => s.status === 'online' || (s.status === 'querying' && s.players !== null);
  const copyOnly = (s: Server) => app.launchState === 'running' || (s.vac === true && app.insecureLaunch);
  const connectBlock = (s: Server): string =>
    s.status !== 'online'
      ? s.status === 'querying' ? '正在探测' : '服务器不在线'
      : app.launchState !== 'idle' ? '游戏正在启动' : app.busy ? `正在${app.busy}` : '';
  function connect(s: Server) {
    if (copyOnly(s)) return app.copyServer(s);
    if (!connectBlock(s)) void app.connectServer(s.id);
  }
  function ago(iso: string) {
    const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    return m < 1 ? '刚刚' : m < 60 ? `${m} 分钟前` : m < 1440 ? `${Math.round(m / 60)} 小时前` : `${Math.round(m / 1440)} 天前`;
  }
  const dur = (sec: number) => (sec < 60 ? `${Math.max(0, Math.round(sec))}s` : sec < 3600 ? `${(sec / 60).toFixed(1)}m` : `${(sec / 3600).toFixed(1)}h`);
  const meta = (s: Server) =>
    hasData(s)
      ? [s.gameDesc && s.gameDesc !== 'Left 4 Dead 2' ? s.gameDesc : '', s.mode !== '未知' ? s.mode : '', s.vac === true ? 'VAC' : s.vac === false ? '非 VAC' : '', s.bots ? `${s.bots} Bot` : ''].filter(Boolean).join(' · ') || s.addr
      : s.addr;
  const artOfMap = (mapCode: string, fallbackAddr: string) => {
    const m = /^(c\d{1,2})m\d_/i.exec(mapCode ?? '');
    return coverArt(m ? m[1].toLowerCase() : mapCode || fallbackAddr);
  };
  const artOf = (s: Server) => artOfMap(s.map, s.addr);
  const bars = (ping: number | null, live: boolean) => (!live || ping === null ? 0 : ping <= 60 ? 3 : ping <= 110 ? 2 : 1);
  const SEATS = 16;
  const tip = (s: Server) => [
    s.name,
    s.addr + (s.connectAddr && s.connectAddr !== s.addr ? ` → ${s.connectAddr}` : ''),
    s.checkedAt ? `探测于 ${new Date(s.checkedAt).toLocaleTimeString('zh-CN', { hour12: false })}` : '',
    s.error,
  ].filter(Boolean).join('\n');
  const listText = (name: string, list: Server[]) => `${name}\n${list.map((s, i) => `${i + 1}. ${s.name}  connect ${s.connectAddr ?? s.addr}`).join('\n')}`;
  function quickJoin(list: Server[]) {
    const best = app.bestServer(list);
    if (!best) return app.toast('没有在线、有空位且无密码的服务器');
    connect(best);
  }

  // ---------- 选择、编辑、菜单、拖拽（我的合集模式） ----------
  let selected = $state<string[]>([]);
  let anchor: string | null = null;
  const selecting = $derived(browserTab === 'collections' && selected.length > 0);
  $effect(() => {
    const alive = new Set(app.servers.map((s) => s.id));
    if (selected.some((id) => !alive.has(id))) selected = selected.filter((id) => alive.has(id));
  });
  function pick(id: string, range = false) {
    if (range && anchor && visible.includes(anchor) && visible.includes(id)) {
      const [a, b] = [visible.indexOf(anchor), visible.indexOf(id)].sort((x, y) => x - y);
      selected = [...new Set([...selected, ...visible.slice(a, b + 1)])];
      return;
    }
    selected = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    anchor = id;
  }
  const targets = (id: string) => (selected.includes(id) ? [...selected] : [id]);
  const serversOf = (ids: string[]) => ids.map((id) => app.servers.find((s) => s.id === id)).filter((s): s is Server => !!s);
  const fromCardControl = (e: Event) => (e.target as Element).closest('button, input, select, a, .roster');
  function onCardClick(e: MouseEvent, id: string) {
    if (suppressClick || fromCardControl(e)) return;
    if (e.shiftKey) pick(id, true);
    else if (e.ctrlKey || e.metaKey || selecting) pick(id);
  }

  type Edit = { kind: 'group' | 'new-group' | 'server' | 'title'; id?: string } | null;
  let edit = $state<Edit>(null);
  let editValue = $state('');
  function startEdit(next: NonNullable<Edit>, value: string) { edit = next; editValue = value; }
  function commit() {
    if (!edit) return;
    const v = editValue.trim();
    const e = edit;
    edit = null;
    if (e.kind === 'server' && e.id) void app.renameServer(e.id, v);
    else if (!v) return;
    else if ((e.kind === 'group' || e.kind === 'title') && e.id) app.renameServerGroup(e.id, v);
    else if (e.kind === 'new-group') { const g = app.createServerGroup(v); if (g) go(g.id); }
  }
  function onEditKey(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === 'Enter') commit();
    if (e.key === 'Escape') edit = null;
  }
  function focus(node: HTMLInputElement) { node.focus(); node.select(); }
  function renameServer(s: Server) { startEdit({ kind: 'server', id: s.id }, s.label); }
  function moveTo(ids: string[], gid: string) {
    const list = ids.filter((id) => app.serverPlace.get(id)?.group !== gid);
    if (!list.length) return;
    app.moveServers(list, gid);
    app.toast(`${list.length} 台服务器移到${gid === LOOSE ? '未分组' : `「${app.serverGroup(gid)?.name}」`}`);
  }
  function newGroupWith(ids: string[]) {
    const g = app.createServerGroup(app.freshServerGroupName(), ids);
    if (g) startEdit({ kind: 'group', id: g.id }, g.name);
  }

  let menu = $state<MenuState>(null);
  const closeMenu = () => (menu = null);
  function menuAt(e: MouseEvent, items: MenuItem[]) {
    e.preventDefault(); e.stopPropagation();
    if (items.length) menu = { x: e.clientX, y: e.clientY, items };
  }
  function menuBelow(el: HTMLElement, items: MenuItem[]) {
    const r = el.getBoundingClientRect();
    menu = { x: r.left, y: r.bottom + 4, items };
  }
  function moveItems(ids: string[]): MenuItem[] {
    const where = new Set(ids.map((id) => app.serverPlace.get(id)?.group));
    const only = where.size === 1 ? [...where][0] : null;
    return [
      ...app.serverLayout.groups.map((g): MenuItem => ({ label: g.name, current: only === g.id, run: () => moveTo(ids, g.id) })),
      { label: '未分组', current: only === LOOSE, run: () => moveTo(ids, LOOSE) },
      { kind: 'sep' },
      { label: '新建合集…', icon: Plus, run: () => newGroupWith(ids) },
    ];
  }
  function serverItems(ids: string[]): MenuItem[] {
    const list = serversOf(ids);
    if (!list.length) return [];
    const one = list.length === 1 ? list[0] : null;
    const allFav = list.every((s) => s.favorite);
    const n = list.length;
    const items: MenuItem[] = [];
    if (one) {
      items.push(copyOnly(one)
        ? { label: '复制连接命令', icon: Copy, hint: '双击', run: () => app.copyServer(one) }
        : { label: full(one) ? '已满 · 仍然连接' : '启动并连接', icon: Play, hint: '双击', disabled: connectBlock(one) || false, run: () => app.connectServer(one.id) });
      if (!copyOnly(one)) items.push({ label: '复制连接命令', icon: Copy, run: () => app.copyServer(one) });
      items.push({ label: '复制查询地址', run: () => app.copyText(one.addr, '已复制地址') });
    } else {
      items.push({ label: `复制 ${n} 条连接命令`, icon: Copy, run: () => app.copyText(listText('服务器', list), `已复制 ${n} 条连接命令`) });
    }
    items.push({ label: one ? '刷新' : `刷新 ${n} 台`, icon: RefreshCw, run: () => app.refreshServers(list.map((s) => s.id)) });
    items.push({ kind: 'sep' });
    items.push({ label: allFav ? '取消收藏' : '收藏', icon: Star, hint: 'F', run: () => app.setServersFavorite(list.map((s) => s.id), !allFav) });
    items.push({ label: '移动到', icon: FolderInput, items: moveItems(list.map((s) => s.id)) });
    if (one) items.push({ label: '编辑备注', icon: Pencil, hint: 'F2', run: () => renameServer(one) });
    if (one?.label) items.push({ label: '清除备注，恢复原名', run: () => app.renameServer(one.id, '', true) });
    if (!one) items.push({ label: '用这些新建合集', icon: Plus, run: () => newGroupWith(list.map((s) => s.id)) });
    items.push({ kind: 'sep' });
    items.push({ label: one ? '从列表移除' : `移除 ${n} 台`, icon: Trash2, hint: 'Del', danger: true, run: () => app.removeServers(list.map((s) => s.id)) });
    return items;
  }
  function groupItems(gid: string, where: 'side' | 'main'): MenuItem[] {
    const sec = app.serverSection(gid);
    if (!sec) return [];
    const g = app.serverGroup(gid);
    const i = app.serverLayout.groups.findIndex((x) => x.id === gid);
    const items: MenuItem[] = [
      { label: '快速加入', icon: Zap, disabled: app.bestServer(sec.servers) ? false : '没有在线、有空位且无密码的服务器', run: () => quickJoin(sec.servers) },
      { label: '刷新本组', icon: RefreshCw, disabled: sec.servers.length ? false : '合集是空的', run: () => app.refreshServers(sec.servers.map((s) => s.id)) },
      { label: '复制全部连接命令', icon: Copy, disabled: sec.servers.length ? false : '合集是空的', run: () => app.copyText(listText(sec.name, sec.servers), `已复制 ${sec.servers.length} 条连接命令`) },
      { label: '全选本组', disabled: sec.servers.length ? false : '合集是空的', run: () => { if (view !== gid && !multi) go(gid); selected = sec.servers.map((s) => s.id); } },
    ];
    if (g) {
      items.push(
        { kind: 'sep' },
        { label: '重命名', icon: Pencil, run: () => startEdit({ kind: where === 'side' || !custom ? 'group' : 'title', id: gid }, g.name) },
        { label: '上移', icon: ChevronUp, disabled: i > 0 ? false : '已在最前', run: () => app.shiftServerGroup(gid, -1) },
        { label: '下移', icon: ChevronDown, disabled: i < app.serverLayout.groups.length - 1 ? false : '已在最后', run: () => app.shiftServerGroup(gid, 1) },
        { kind: 'sep' },
        { label: '删除合集', hint: '服务器移到未分组', icon: Trash2, danger: true, run: () => app.deleteServerGroup(gid) },
        { label: '删除合集和其中的服务器…', danger: true, disabled: sec.servers.length ? false : '合集是空的', run: () => app.deleteServerGroupWithServers(gid) },
      );
    }
    return items;
  }

  type Over = { kind: 'group'; gid: string } | { kind: 'fav' } | { kind: 'slot'; gid: string; card: string | null; after: boolean };
  let drag = $state<{ ids: string[]; x: number; y: number; over: Over | null } | null>(null);
  let press: { id: string; x: number; y: number } | null = null;
  let suppressClick = false;
  function canDropGroup(gid: string) { return !!drag && drag.ids.some((id) => app.serverPlace.get(id)?.group !== gid); }
  function canDropFav() { return !!drag && serversOf(drag.ids).some((s) => !s.favorite); }
  function onPress(e: PointerEvent, id: string) {
    if (browserTab !== 'collections' || e.button !== 0 || edit || fromCardControl(e)) return;
    press = { id, x: e.clientX, y: e.clientY };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onRelease, { once: true });
    window.addEventListener('pointercancel', endDrag, { once: true });
  }
  function onMove(e: PointerEvent) {
    if (!press) return;
    if (!drag) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
      const ids = selected.includes(press.id) ? visible.filter((id) => selected.includes(id)) : [press.id];
      drag = { ids: ids.length ? ids : [press.id], x: 0, y: 0, over: null };
      document.documentElement.classList.add('dragging-servers');
    }
    drag.x = e.clientX; drag.y = e.clientY;
    hit(e.clientX, e.clientY);
    if (!scrollRaf) scrollRaf = requestAnimationFrame(autoScroll);
  }
  let listEl = $state<HTMLDivElement>();
  let scrollRaf = 0;
  function autoScroll() {
    scrollRaf = 0;
    if (!drag || !listEl) return;
    const r = listEl.getBoundingClientRect(), edge = 48, { x, y } = drag;
    if (x < r.left || x > r.right) return;
    const d = y < r.top + edge ? y - (r.top + edge) : y > r.bottom - edge ? y - (r.bottom - edge) : 0;
    if (!d) return;
    const before = listEl.scrollTop;
    listEl.scrollTop += Math.sign(d) * Math.min(20, 4 + Math.abs(d) / 3);
    if (listEl.scrollTop === before) return;
    hit(x, y);
    scrollRaf = requestAnimationFrame(autoScroll);
  }
  function hit(x: number, y: number) {
    if (!drag) return;
    const el = document.elementFromPoint(x, y);
    const key = el?.closest('[data-drop]')?.getAttribute('data-drop');
    let over: Over | null = null;
    if (key === FAV) over = canDropFav() ? { kind: 'fav' } : null;
    else if (key) over = canDropGroup(key.slice(2)) ? { kind: 'group', gid: key.slice(2) } : null;
    else {
      const card = el?.closest<HTMLElement>('[data-card]');
      const zone = card ?? el?.closest<HTMLElement>('[data-zone]');
      const gid = card?.dataset.group ?? zone?.dataset.zone;
      if (gid && sort === 'custom') {
        if (card && drag.ids.includes(card.dataset.card!)) over = null;
        else if (card) { const r = card.getBoundingClientRect(); over = { kind: 'slot', gid, card: card.dataset.card!, after: x > r.left + r.width / 2 }; }
        else over = { kind: 'slot', gid, card: null, after: true };
      } else if (gid) over = canDropGroup(gid) ? { kind: 'group', gid } : null;
    }
    drag.over = over;
  }
  function onRelease() {
    if (drag) {
      suppressClick = true;
      setTimeout(() => (suppressClick = false));
      const { ids, over } = drag;
      if (over?.kind === 'fav') void app.setServersFavorite(ids, true);
      else if (over?.kind === 'group') moveTo(ids, over.gid);
      else if (over?.kind === 'slot') {
        const from = new Set(ids.map((id) => app.serverPlace.get(id)?.group));
        const rest = (app.serverSection(over.gid)?.servers ?? []).map((s) => s.id).filter((id) => !ids.includes(id));
        const index = over.card ? rest.indexOf(over.card) + (over.after ? 1 : 0) : rest.length;
        app.moveServers(ids, over.gid, index);
        if (from.size > 1 || !from.has(over.gid)) app.toast(`${ids.length} 台服务器移到${over.gid === LOOSE ? '未分组' : `「${app.serverGroup(over.gid)?.name}」`}`);
      }
    }
    endDrag();
  }
  function endDrag() {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onRelease);
    window.removeEventListener('pointercancel', endDrag);
    document.documentElement.classList.remove('dragging-servers');
    cancelAnimationFrame(scrollRaf); scrollRaf = 0;
    press = null; drag = null;
  }
  $effect(() => endDrag);
  const groupName = (gid: string) => (gid === LOOSE ? '未分组' : `「${app.serverGroup(gid)?.name}」`);
  const dragLabel = $derived.by(() => {
    if (!drag) return '';
    const what = drag.ids.length === 1 ? serversOf(drag.ids)[0]?.name ?? '1 台' : `${drag.ids.length} 台服务器`;
    const o = drag.over;
    if (!o) return `${what} · 拖到合集、收藏或其他卡片之间`;
    if (o.kind === 'fav') return `${what} 加入收藏`;
    if (o.kind === 'group') return `${what} 移到${groupName(o.gid)}`;
    const same = drag.ids.every((id) => app.serverPlace.get(id)?.group === o.gid);
    return same ? `${what} · 调整顺序` : `${what} 移到${groupName(o.gid)}`;
  });
  const insertAt = (s: Server, gid: string, last: boolean): 'before' | 'after' | null => {
    const o = drag?.over;
    if (!o || o.kind !== 'slot' || o.gid !== gid) return null;
    if (o.card === s.id) return o.after ? 'after' : 'before';
    return o.card === null && last ? 'after' : null;
  };

  // ---------- 手动添加服务器 ----------
  const HOST = String.raw`(?:\d{1,3}(?:\.\d{1,3}){3}|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)`;
  const HOSTPORT = new RegExp(`${HOST}:\\d{1,5}(?:-\\d{1,5})?`, 'gi');
  const BARE = new RegExp(`^${HOST}$`, 'i');
  function parseAddresses(text: string) {
    const list: string[] = [];
    let bad = 0;
    for (const raw of text.split(/[\r\n,;，；]+/)) {
      const line = raw.trim();
      if (!line) continue;
      let found = [...line.matchAll(/connect\s+([^\s;"']+)/gi)].map((m) => m[1]);
      if (!found.length) found = line.match(HOSTPORT) ?? [];
      if (!found.length && BARE.test(line)) found = [line];
      if (!found.length) { bad++; continue; }
      for (const a of found) {
        const r = a.match(/^(.+):(\d{1,5})-(\d{1,5})$/);
        if (!r) { list.push(a); continue; }
        const from = +r[2], to = +r[3];
        if (to < from || to - from >= 32) { bad++; continue; }
        for (let p = from; p <= to; p++) list.push(`${r[1]}:${p}`);
      }
    }
    return { list: [...new Set(list)], bad };
  }
  let address = $state('');
  let label = $state('');
  let gamePort = $state('');
  let advanced = $state(false);
  let multiline = $state(false);
  let adding = $state<{ done: number; total: number } | null>(null);
  let addOpen = $state(false);
  let addressField = $state<HTMLInputElement | HTMLTextAreaElement>();
  const showAdd = $derived(addOpen || (browserTab === 'collections' && !app.servers.length));
  let formError = $state('');
  let target = $state<string>(LOOSE);
  const addTarget = $derived(group ? group.id : app.serverGroup(target) ? target : LOOSE);
  const parsed = $derived(parseAddresses(address));
  const batch = $derived(parsed.list.length > 1);
  async function toggleAdd() {
    addOpen = !addOpen;
    if (addOpen) { await tick(); addressField?.focus(); }
  }
  function onPaste(e: ClipboardEvent) {
    const text = e.clipboardData?.getData('text') ?? '';
    if (!/[\r\n]/.test(text.trim())) return;
    e.preventDefault();
    address = text.trim();
    multiline = true;
  }
  async function add() {
    const addresses = parsed.list.length ? parsed.list : [address.trim()];
    if (adding || !addresses[0]) return;
    const room = 100 - app.servers.length;
    if (addresses.length > room) { formError = `最多保存 100 台服务器，还能添加 ${Math.max(0, room)} 台。`; return; }
    addOpen = true;
    adding = { done: 0, total: addresses.length }; formError = '';
    const { added, failed } = await app.addServers(addresses, { label, gamePort, groupId: addTarget, onProgress: (d) => { if (adding) adding.done = d; } });
    adding = null;
    if (failed.length) {
      address = failed.map((f) => f.address).join('\n');
      multiline = failed.length > 1;
      formError = failed.length === 1 ? failed[0].message : failed.slice(0, 4).map((f) => `${f.address}：${f.message}`).join('\n') + (failed.length > 4 ? `\n…另 ${failed.length - 4} 条` : '');
    } else { address = ''; multiline = false; }
    if (added.length) { label = ''; gamePort = ''; advanced = false; void refreshDiscovery(true); }
    if (addresses.length > 1 && added.length) app.toast(`已添加 ${added.length} 台到${groupName(addTarget)}`);
  }

  function onKey(e: KeyboardEvent) {
    if (browserTab !== 'collections' || app.friendsOpen || menu || app.confirmation || edit || app.route !== 'servers' || (e.target as Element).closest?.('input, select, textarea, .ctx-menu')) return;
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-card]')?.dataset.card;
    const ids = selected.length ? [...selected] : focused ? [focused] : [];
    if (e.key === 'Escape') { if (drag) endDrag(); else selected = []; return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && visible.length) { e.preventDefault(); selected = [...visible]; return; }
    if (!ids.length || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Delete') { e.preventDefault(); void app.removeServers(ids); }
    else if (e.key.toLowerCase() === 'f') { e.preventDefault(); const list = serversOf(ids); void app.setServersFavorite(ids, !list.every((s) => s.favorite)); }
    else if (e.key === 'F2' && ids.length === 1) { e.preventDefault(); const s = serversOf(ids)[0]; if (s) renameServer(s); }
  }
  function onCardKey(e: KeyboardEvent, s: Server) {
    if ((e.target as Element) !== e.currentTarget) return;
    if (e.key === 'Enter') { e.preventDefault(); connect(s); }
    else if (e.key === ' ') { e.preventDefault(); pick(s.id, e.shiftKey); }
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      menu = { x: r.left + 24, y: r.top + 24, items: serverItems(targets(s.id)) };
    }
  }

  function handleRefreshCurrent() {
    if (browserTab === 'collections') void app.refreshServers(pool.map((s) => s.id));
    else if (browserTab === 'friends') void refreshFriends();
    else void refreshDiscovery(true);
  }

  onMount(() => {
    void refreshDiscovery(false);
    void refreshFriends();
    void app.refreshServers();
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (autoRefresh) {
        if (browserTab === 'collections') void app.refreshServers();
        else if (browserTab === 'friends') void refreshFriends();
        else void refreshDiscovery(true);
      }
    }, 30000);
    return () => clearInterval(timer);
  });
</script>

<svelte:window onkeydown={onKey} />

{#snippet discoveredCard(d: DiscoveredServer)}
  {@const live = d.responded}
  {@const isFull = live && d.maxPlayers > 0 && d.players >= d.maxPlayers}
  {@const camp = d.map ? campaignOf(d.map) : null}
  {@const sig = bars(d.ping, live)}
  {@const starred = isStarred(d)}
  {@const copyMode = app.launchState === 'running' || (d.vac && app.insecureLaunch) || !live}
  {@const visibleTags = d.tags.filter((t) => t !== 'empty' && t !== 'full' && t !== 'secure' && t !== 'insecure').slice(0, 4)}
  <div
    class="dcard"
    class:off={!live}
    class:full={isFull}
    class:warm={live && !isFull && d.maxPlayers > 0 && d.players / d.maxPlayers >= 0.75}
    role="button"
    tabindex="0"
    ondblclick={() => connectDiscovered(d)}
    onkeydown={(e) => { if (e.key === 'Enter') connectDiscovered(d); }}
  >
    <i class="beam-line" aria-hidden="true"></i>
    <div class="banner">
      <img src={artOfMap(d.map, d.addr)} alt="" draggable="false" decoding="async" />
      <span class="game-pill" title={`游戏描述：${d.gameDesc}`}>
        {d.gameDesc || 'Left 4 Dead 2'}
      </span>
      <button
        class="star"
        class:on={starred}
        type="button"
        title={starred ? '已收藏' : '加入收藏'}
        aria-label={`收藏 ${d.name}`}
        onclick={(e) => { e.stopPropagation(); void toggleDiscoveredStar(d); }}
      >
        <Star size={13} fill={starred ? 'currentColor' : 'none'} />
      </button>
      <div class="map" title={d.map || d.addr}>
        {#if camp}
          <span class="camp">{camp.name}</span>
          <span class="map-code mono">{d.map}</span>
        {:else if d.map}
          <span class="code mono">{d.map}</span>
        {:else}
          <span class="seen mono">{d.connectAddr}</span>
        {/if}
      </div>
    </div>

    <div class="body">
      <div class="name" title={`${d.name}\nconnect ${d.connectAddr}`}>{d.name}</div>
      <div class="tag-strip">
        {#if d.password}<span class="tchip warn"><Lock size={10} />密码</span>{/if}
        {#if d.vac}<span class="tchip vac"><ShieldCheck size={10} />VAC</span>{/if}
        {#if d.mode !== '未知'}<span class="tchip mode">{d.mode}</span>{/if}
        {#each visibleTags as t (t)}
          <span class="tchip mono">{t}</span>
        {/each}
      </div>

      <div class="stat">
        {#if live}
          <span class="n" class:zero={!d.players}>{d.players}</span><span class="cap">/{d.maxPlayers || '—'}</span>
          {#if browserTab === 'history' && d.lastPlayed}
            <span class="state">{formatLastPlayed(d.lastPlayed)}</span>
          {:else}
            <span class="state" class:live-slot={d.players > 0 && !isFull}>
              {isFull ? '已满员' : !d.players ? '空闲待入' : `余 ${d.maxPlayers - d.players} 位`}
            </span>
          {/if}
        {:else}
          <span class="n zero">—</span>
          <span class="state">{d.lastPlayed ? formatLastPlayed(d.lastPlayed) : '未响应'}</span>
        {/if}
      </div>

      {#if live && d.maxPlayers > 0 && d.maxPlayers <= SEATS}
        <div class="seats" aria-hidden="true">{#each Array(d.maxPlayers) as _, i (i)}<i class:on={i < d.players}></i>{/each}</div>
      {:else}
        <div class="meter" aria-hidden="true"><i style:width={live && d.maxPlayers ? `${Math.min(100, (d.players / d.maxPlayers) * 100)}%` : '0%'}></i></div>
      {/if}

      <div class="foot">
        <span class="ping-badge mono" class:emerald={sig === 3} class:amber={sig === 2} class:coral={sig === 1} title={live && d.ping !== null ? `实测 UDP 延迟 ${d.ping} ms` : '无响应'}>
          <i class="ping-dot"></i>
          {live && d.ping !== null ? `${d.ping} ms` : '离线'}
        </span>
        <span class="go">
          <button
            class="icon-btn"
            type="button"
            title={`复制 connect ${d.connectAddr}`}
            onclick={(e) => { e.stopPropagation(); void app.copyText(`connect ${d.connectAddr}`, '已复制连接命令'); }}
          >
            <Copy size={13} />
          </button>
          <button
            class="btn sm connect"
            type="button"
            title={copyMode ? `复制 connect ${d.connectAddr}` : '启动并直连进入服务器'}
            onclick={(e) => { e.stopPropagation(); connectDiscovered(d); }}
          >
            {#if copyMode}<Copy size={11} />复制命令{:else}<Play size={11} fill="currentColor" />连接{/if}
          </button>
        </span>
      </div>
    </div>
  </div>
{/snippet}

{#snippet savedCard(s: Server, gid: string, last: boolean)}
  {@const place = app.serverPlace.get(s.id)}
  {@const picked = selected.includes(s.id)}
  {@const ins = insertAt(s, gid, last)}
  {@const live = hasData(s)}
  {@const isFull = full(s)}
  {@const camp = live ? campaignOf(s.map) : null}
  {@const n = s.players ?? 0}
  {@const cap = s.maxPlayers ?? 0}
  {@const failed = !live && s.status !== 'querying' && s.status !== 'unqueried'}
  {@const roster = live ? s.playerList : null}
  {@const block = connectBlock(s)}
  {@const sig = bars(s.ping, live)}
  <div class="card" class:off={!live} class:full={live && isFull} class:warm={live && !isFull && cap > 0 && n / cap >= 0.75} class:picked class:moving={drag?.ids.includes(s.id)} class:ins-before={ins === 'before'} class:ins-after={ins === 'after'}
       data-card={s.id} data-group={gid} role="button" tabindex="0" aria-label={`${pad(place?.index)} ${s.name}`} aria-pressed={selecting ? picked : undefined}
       onpointerdown={(e) => onPress(e, s.id)} onclick={(e) => onCardClick(e, s.id)} ondblclick={(e) => { if (!fromCardControl(e)) connect(s); }}
       onkeydown={(e) => onCardKey(e, s)} oncontextmenu={(e) => menuAt(e, serverItems(targets(s.id)))}>
    <div class="banner">
      <img src={artOf(s)} alt="" draggable="false" decoding="async" />
      <button class="idx mono" class:show={selecting} class:on={picked} type="button" title={picked ? '取消选择' : '选择'}
              data-sfx="none" onclick={(e) => { e.stopPropagation(); pick(s.id, e.shiftKey); }}>
        <span class="num">{pad(place?.index)}</span><span class="box">{#if picked}<Check size={11} strokeWidth={3} />{/if}</span>
      </button>
      <button class="star" class:on={s.favorite} type="button" title={s.favorite ? '取消收藏（F）' : '收藏（F）'}
              onclick={(e) => { e.stopPropagation(); void app.toggleFavorite(s.id); }}><Star size={13} fill={s.favorite ? 'currentColor' : 'none'} /></button>
      <div class="map" title={s.map || undefined}>
        {#if camp}
          <span class="camp">{camp.name}</span>
          <span class="chs" title={`第 ${camp.chapter} / ${camp.chapters} 章`}>{#each Array(camp.chapters) as _, i (i)}<i class:on={i < camp.chapter} class:cur={i === camp.chapter - 1}></i>{/each}</span>
        {:else if live}<span class="code mono">{s.map || '未知地图'}</span>
        {:else if s.lastSeen}<span class="seen">上次在线 {ago(s.lastSeen)}</span>{/if}
      </div>
    </div>
    <div class="body">
      {#if edit?.kind === 'server' && edit.id === s.id}
        <input class="rename" bind:value={editValue} maxlength={80} placeholder="留空恢复服务器名称" onkeydown={onEditKey} onblur={commit} use:focus />
      {:else}
        <div class="name" title={tip(s)}>{s.name}</div>
      {/if}
      <div class="meta">{#if s.password}<Lock size={11} />{/if}{meta(s)}</div>
      <div class="stat">
        {#if live}
          <span class="n" class:zero={!n}>{n}</span><span class="cap">/{cap || '—'}</span>
          <span class="state">{isFull ? '已满' : !n ? '空闲' : cap ? `余 ${cap - n} 位` : '在线'}</span>
        {:else}
          <span class="n zero">—</span>
          <span class="state" class:err={failed}>{#if s.status === 'querying'}<i class="pulse"></i>探测中…{:else}{statuses[s.status]}{/if}</span>
        {/if}
      </div>
      {#if live && cap > 0 && cap <= SEATS}
        <div class="seats" aria-hidden="true">{#each Array(cap) as _, i (i)}<i class:on={i < n}></i>{/each}</div>
      {:else}
        <div class="meter" aria-hidden="true"><i style:width={live && cap ? `${Math.min(100, (n / cap) * 100)}%` : '0%'}></i></div>
      {/if}
      {#if roster?.length}
        <details class="roster">
          <summary title="查看在线名单">
            <Users size={13} />
            <span class="roster-names">{roster.slice(0, 2).map(p => p.name || '正在连接…').join(' · ')}</span>
            {#if roster.length > 2}<span class="roster-extra mono">+{roster.length - 2}</span>{/if}
            <span class="roster-arrow"><ChevronDown size={12} /></span>
          </summary>
          <ul class="players" aria-label="在线名单">
            {#each roster as p, i (i)}<li><span class="pn" title={p.name}>{p.name || '正在连接…'}</span><span class="pt mono">{dur(p.seconds)}</span></li>{/each}
          </ul>
        </details>
      {:else if failed && s.error}
        <p class="why" title={s.error}>{s.error}</p>
      {/if}
      <div class="foot">
        <span class="ping-badge mono" class:emerald={sig === 3} class:amber={sig === 2} class:coral={sig === 1}>
          <i class="ping-dot"></i>{live && s.ping !== null ? `${s.ping} ms` : '—'}
        </span>
        <span class="go">
          {#if copyOnly(s)}
            <button class="btn sm tonal" type="button" onclick={(e) => { e.stopPropagation(); void app.copyServer(s); }}><Copy size={12} />复制命令</button>
          {:else}
            <button class="btn sm connect" type="button" disabled={!!block} title={block || '启动并连接'} onclick={(e) => { e.stopPropagation(); connect(s); }}><Play size={11} fill="currentColor" />连接</button>
          {/if}
          <button class="icon-btn" type="button" title="更多" onclick={(e) => { e.stopPropagation(); menuBelow(e.currentTarget, serverItems(targets(s.id))); }}><Ellipsis size={14} /></button>
        </span>
      </div>
    </div>
  </div>
{/snippet}

<section class="servers-hub" aria-label="求生之路 2 服务器浏览器">
  <!-- 顶部游戏内同步六大分类导航岛 -->
  <div class="top-island">
    <i class="beam-top" aria-hidden="true"></i>
    <div class="cat-bar" role="tablist" aria-label="服务器目录来源">
      <button role="tab" aria-selected={browserTab === 'internet'} class="cat-tab" class:on={browserTab === 'internet'} data-sfx="tab" onclick={() => (browserTab = 'internet')}>
        <Globe size={14} /><span>互联网</span>
        {#if discovery}<i class="cnt mono">{discovery.internet.length}</i>{/if}
      </button>
      <button role="tab" aria-selected={browserTab === 'custom'} class="cat-tab" class:on={browserTab === 'custom'} data-sfx="tab" onclick={() => (browserTab = 'custom')}>
        <Sparkles size={14} /><span>自定义</span>
        {#if discovery}<i class="cnt mono">{discovery.custom.length}</i>{/if}
      </button>
      <button role="tab" aria-selected={browserTab === 'favorites'} class="cat-tab" class:on={browserTab === 'favorites'} data-sfx="tab" onclick={() => (browserTab = 'favorites')}>
        <Star size={14} /><span>我喜爱的</span>
        <i class="cnt mono">{mergedFavorites.length}</i>
      </button>
      <button role="tab" aria-selected={browserTab === 'history'} class="cat-tab" class:on={browserTab === 'history'} data-sfx="tab" onclick={() => (browserTab = 'history')}>
        <History size={14} /><span>历史记录</span>
        {#if discovery}<i class="cnt mono">{discovery.history.length}</i>{/if}
      </button>
      <button role="tab" aria-selected={browserTab === 'friends'} class="cat-tab" class:on={browserTab === 'friends'} data-sfx="tab" onclick={() => { browserTab = 'friends'; void refreshFriends(); }}>
        <Users size={14} /><span>好友在玩</span>
        {#if friendRows.filter(r => r.addr).length}<i class="cnt live mono">{friendRows.filter(r => r.addr).length}</i>{/if}
      </button>
      <span class="cat-sep" aria-hidden="true"></span>
      <button role="tab" aria-selected={browserTab === 'collections'} class="cat-tab" class:on={browserTab === 'collections'} data-sfx="tab" onclick={() => (browserTab = 'collections')}>
        <Folder size={14} /><span>我的合集</span>
        <i class="cnt mono">{app.servers.length}</i>
      </button>
    </div>

    <div class="top-right-ops">
      <span class="emerald-status" class:scanning={discovering || app.serversRefreshing}>
        <i class="breath"></i>
        {#if discovering || app.serversRefreshing}
          实时探测中…
        {:else if browserTab === 'collections'}
          {totals.online} 台在线 · {totals.players} 人
        {:else}
          {discoveredOnlineCount} 台在线 · {discoveredPlayerSum} 名玩家
        {/if}
      </span>
      <LaunchMode />
      {#if browserTab !== 'collections'}
        <button class="btn primary sm-h" onclick={quickJoinDiscovered} disabled={!filteredDiscovered.length}>
          <Zap size={13} />快速加入
        </button>
      {/if}
      <button class="btn sm-h" onclick={handleRefreshCurrent} disabled={discovering || app.serversRefreshing}>
        <RefreshCw size={13} class={discovering || app.serversRefreshing ? 'spin' : ''} />
        {discovering || app.serversRefreshing ? '刷新中' : '刷新'}
      </button>
      <button class="btn tonal sm-h" class:on={addOpen} onclick={() => { browserTab = 'collections'; void toggleAdd(); }}>
        <Plus size={13} />添加 IP
      </button>
    </div>
  </div>

  <!-- 搜索与游戏内标签对齐过滤栏 -->
  <div class="filter-island">
    <div class="filter-row-1">
      <label class="search-wide">
        <Search size={14} />
        <input
          aria-label="搜索服务器"
          placeholder="搜索服务器名、游戏列（如电信服 / L4D3 / 药役）、地图代码或中文战役名、标签（Anne / 100tick）或 IP…"
          bind:value={q}
        />
        {#if q}<button class="clear" aria-label="清空搜索" onclick={() => (q = '')}><X size={13} /></button>{/if}
      </label>

      <span class="pick">
        <select aria-label="游戏模式" bind:value={mode}>
          {#each modes as m (m)}<option value={m}>{m === '全部' ? '全部模式' : m}</option>{/each}
        </select>
        <ChevronDown size={13} />
      </span>

      <button class="chip" class:on={hideEmpty} aria-pressed={hideEmpty} onclick={() => (hideEmpty = !hideEmpty)}>有人在玩</button>
      <button class="chip" class:on={hideFull} aria-pressed={hideFull} onclick={() => (hideFull = !hideFull)}>有空位</button>
      <button class="chip" class:on={noPassword} aria-pressed={noPassword} onclick={() => (noPassword = !noPassword)}>无密码</button>
      <button class="chip" class:on={lowPing} aria-pressed={lowPing} onclick={() => (lowPing = !lowPing)}>≤80ms</button>

      <span class="grow"></span>

      <span class="pick">
        <select aria-label="排序" bind:value={sort}>
          {#each sorts.filter((s) => browserTab === 'collections' || s.id !== 'custom') as o (o.id)}
            <option value={o.id}>{o.label}</option>
          {/each}
        </select>
        <ChevronDown size={13} />
      </span>

      {#if browserTab !== 'collections'}
        <div class="view-switch" role="radiogroup" aria-label="展示形式">
          <button class:on={displayStyle === 'grid'} title="流光卡片视图" onclick={() => (displayStyle = 'grid')}><LayoutGrid size={14} /></button>
          <button class:on={displayStyle === 'table'} title="高密度列表视图（对齐游戏内列信息）" onclick={() => (displayStyle = 'table')}><List size={14} /></button>
        </div>
      {/if}

      <span class="auto" title="页面打开时每 30 秒自动刷新">
        <Toggle on={autoRefresh} onchange={() => (autoRefresh = !autoRefresh)} label="每 30 秒自动刷新" />30s
      </span>
    </div>

    {#if browserTab !== 'collections'}
      <div class="tag-pills" role="radiogroup" aria-label="快捷标签筛选">
        <span class="tag-lbl"><Tag size={12} />快捷标签：</span>
        {#each QUICK_TAGS as qt (qt.id)}
          <button class="tpill" class:on={quickTag === qt.id} onclick={() => (quickTag = qt.id)}>{qt.label}</button>
        {/each}
        {#if q || mode !== '全部' || hideEmpty || hideFull || noPassword || lowPing || quickTag !== 'all'}
          <button class="reset-link" onclick={() => { q = ''; mode = '全部'; hideEmpty = false; hideFull = false; noPassword = false; lowPing = false; quickTag = 'all'; }}>
            重置筛选
          </button>
        {/if}
        <span class="match-count mono">匹配 {filteredDiscovered.length} / {activeDiscoveredPool.length} 台</span>
      </div>
    {/if}
  </div>

  {#if browserTab !== 'collections'}
    <!-- 游戏内同步视图：互联网 / 自定义 / 我喜爱的 / 历史记录 / 好友在玩 -->
    <div class="discover-stage" bind:this={listEl}>
      {#if discoverErr}
        <div class="zone-empty pad">{discoverErr}</div>
      {:else if discovering && !discovery}
        <div class="first">
          <span class="first-ic"><ServerIcon size={26} strokeWidth={1.75} /></span>
          <h3>正在同步本机 Steam 服务器目录并测速…</h3>
          <p class="sub-hint">直连探测游戏内真实 A2S 服务器名称、游戏类型、地图、延迟与标签</p>
        </div>
      {:else if !filteredDiscovered.length}
        <div class="first">
          <span class="first-ic"><ServerIcon size={26} strokeWidth={1.75} /></span>
          <h3>{activeDiscoveredPool.length ? '没有符合当前搜索或标签的服务器' : browserTab === 'friends' ? '当前没有 Steam 好友在可直连的服务器中' : '暂未探测到在线服务器'}</h3>
          {#if activeDiscoveredPool.length}
            <button class="btn tonal" onclick={() => { q = ''; mode = '全部'; hideEmpty = false; hideFull = false; noPassword = false; lowPing = false; quickTag = 'all'; }}>清除筛选条件</button>
          {/if}
        </div>
      {:else if displayStyle === 'grid'}
        <div class="grid">
          {#each filteredDiscovered as d (d.connectAddr + '|' + d.addr)}
            {@render discoveredCard(d)}
          {/each}
        </div>
      {:else}
        <div class="modern-table-wrap">
          <table class="modern-table">
            <thead>
              <tr>
                <th class="col-fav"></th>
                <th class="col-name">服务器名称</th>
                <th class="col-game">游戏类型</th>
                <th class="col-players">玩家</th>
                <th class="col-map">当前地图</th>
                <th class="col-tags">服务器标签</th>
                <th class="col-ping">延迟</th>
                <th class="col-act">操作</th>
              </tr>
            </thead>
            <tbody>
              {#each filteredDiscovered as d (d.connectAddr + '|' + d.addr)}
                {@const live = d.responded}
                {@const sig = bars(d.ping, live)}
                {@const starred = isStarred(d)}
                {@const camp = d.map ? campaignOf(d.map) : null}
                {@const copyMode = app.launchState === 'running' || (d.vac && app.insecureLaunch) || !live}
                <tr class:off={!live} ondblclick={() => connectDiscovered(d)}>
                  <td class="col-fav">
                    <button class="tbl-star" class:on={starred} onclick={() => void toggleDiscoveredStar(d)} title="收藏">
                      <Star size={13} fill={starred ? 'currentColor' : 'none'} />
                    </button>
                  </td>
                  <td class="col-name">
                    <div class="t-name">
                      {#if d.password}<Lock size={11} />{/if}
                      {#if d.vac}<span class="mini-vac" title="VAC 安全保护">VAC</span>{/if}
                      <span title={d.name}>{d.name}</span>
                    </div>
                  </td>
                  <td class="col-game"><span class="t-game" title={d.gameDesc}>{d.gameDesc}</span></td>
                  <td class="col-players mono">
                    {#if live}
                      <span class="p-num" class:active={d.players > 0}>{d.players}/{d.maxPlayers}</span>
                    {:else}—{/if}
                  </td>
                  <td class="col-map">
                    {#if camp}
                      <span class="t-camp">{camp.name}</span>
                      <small class="mono">{d.map}</small>
                    {:else}
                      <span class="mono">{d.map || d.connectAddr}</span>
                    {/if}
                  </td>
                  <td class="col-tags">
                    <div class="t-tags">
                      {#each d.tags.filter((t) => t !== 'empty').slice(0, 4) as t (t)}
                        <span class="tchip mono">{t}</span>
                      {/each}
                    </div>
                  </td>
                  <td class="col-ping">
                    <span class="ping-badge mono" class:emerald={sig === 3} class:amber={sig === 2} class:coral={sig === 1}>
                      <i class="ping-dot"></i>{live && d.ping !== null ? `${d.ping} ms` : '离线'}
                    </span>
                  </td>
                  <td class="col-act">
                    <button class="icon-btn" title={`复制 connect ${d.connectAddr}`} onclick={() => void app.copyText(`connect ${d.connectAddr}`, '已复制连接命令')}>
                      <Copy size={12} />
                    </button>
                    <button class="btn sm connect" onclick={() => connectDiscovered(d)}>
                      {#if copyMode}复制{:else}连接{/if}
                    </button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>
  {:else}
    <!-- 我的合集与手动分组管理模式 -->
    <div class="collections-body">
      <aside class="side">
        <div class="group">
          <div class="gh"><span class="section-label">已保存列表</span></div>
          <div class="item" class:on={view === ALL} role="button" tabindex="0" onclick={() => go(ALL)} onkeydown={(e) => e.key === 'Enter' && go(ALL)}>
            <span class="lic"><Layers size={13} /></span><span class="nm">全部已存</span><span class="mono n">{app.servers.length}</span>
          </div>
          <div class="item" class:on={view === FAV} class:target={!!drag && canDropFav()} class:drop={drag?.over?.kind === 'fav'} data-drop={FAV}
               role="button" tabindex="0" onclick={() => go(FAV)} onkeydown={(e) => e.key === 'Enter' && go(FAV)}>
            <span class="lic"><Star size={13} /></span><span class="nm">星标收藏</span><span class="mono n">{favCount}</span>
          </div>
        </div>

        <div class="group">
          <div class="gh">
            <span class="section-label">自建合集</span>
            <button class="icon-btn" title="新建合集" aria-label="新建合集" onclick={() => startEdit({ kind: 'new-group' }, app.freshServerGroupName())}><Plus size={14} /></button>
          </div>
          {#each app.serverSections as sec (sec.id)}
            {#if !sec.loose}
              {#if edit?.kind === 'group' && edit.id === sec.id}
                <input class="inline" bind:value={editValue} maxlength={40} onkeydown={onEditKey} onblur={commit} use:focus />
              {:else}
                {@const st = stat(sec.servers)}
                <div class="item" class:on={view === sec.id} class:target={!!drag && canDropGroup(sec.id)} class:drop={drag?.over?.kind === 'group' && drag.over.gid === sec.id}
                     data-drop={'g:' + sec.id} role="button" tabindex="0" title={`${st.online} 在线 / ${st.total} 台 · ${st.players} 名玩家`}
                     onclick={() => go(sec.id)} onkeydown={(e) => e.key === 'Enter' && go(sec.id)} oncontextmenu={(e) => menuAt(e, groupItems(sec.id, 'side'))}>
                  <span class="lic group-icon"><Folder size={14} /></span>
                  <span class="nm">{sec.name}</span>
                  <span class="mono n">{#if st.online}<i class="live"></i>{/if}{sec.servers.length}</span>
                  <button class="icon-btn group-menu" type="button" title="合集操作" onclick={(e) => { e.stopPropagation(); menuBelow(e.currentTarget, groupItems(sec.id, 'side')); }}><Ellipsis size={15} /></button>
                </div>
              {/if}
            {/if}
          {/each}
          {#if edit?.kind === 'new-group'}
            <input class="inline" bind:value={editValue} maxlength={40} onkeydown={onEditKey} onblur={commit} use:focus />
          {/if}
          <div class="item loose" class:on={view === LOOSE} class:target={!!drag && canDropGroup(LOOSE)} class:drop={drag?.over?.kind === 'group' && drag.over.gid === LOOSE}
               data-drop={'g:' + LOOSE} role="button" tabindex="0" onclick={() => go(LOOSE)} onkeydown={(e) => e.key === 'Enter' && go(LOOSE)}
               oncontextmenu={(e) => menuAt(e, groupItems(LOOSE, 'side'))}>
            <span class="lic"><Inbox size={13} /></span><span class="nm">未分组</span><span class="mono n">{looseCount}</span>
          </div>
        </div>
      </aside>

      <div class="main">
        <div class="coll-head">
          <div class="name-line">
            {#if edit?.kind === 'title' && custom}
              <input class="title-edit" bind:value={editValue} maxlength={40} onkeydown={onEditKey} onblur={commit} use:focus />
            {:else}
              <h3 class="coll-title" ondblclick={() => custom && startEdit({ kind: 'title', id: custom.id }, custom.name)}>{title}</h3>
            {/if}
            {#if group}
              <button class="icon-btn" title="合集操作" onclick={(e) => menuBelow(e.currentTarget, groupItems(group.id, 'main'))}><Ellipsis size={15} /></button>
            {/if}
          </div>
          <div class="coll-tools">
            {#if app.serverLayoutConflict}
              <button class="btn sm-h" onclick={() => app.retryServerLayoutDraft()}>重试分类草稿</button>
              <button class="btn ghost sm-h" onclick={() => app.useSavedServerLayout()}>采用已保存分类</button>
            {/if}
            {#if group}
              <button class="btn primary sm-h" disabled={!app.bestServer(group.servers)} onclick={() => quickJoin(group.servers)}><Zap size={13} />快速加入本组</button>
            {/if}
          </div>
        </div>

        <form class="add" id="server-add" hidden={!showAdd} onsubmit={(e) => { e.preventDefault(); void add(); }}>
          <div class="add-line">
            {#if multiline}
              <textarea class="address mono" aria-label="服务器地址（每行一个）" rows="3" bind:this={addressField} bind:value={address} maxlength={8000}
                        placeholder={'每行一个地址，支持 connect 命令和端口范围\nconnect 1.2.3.4:27015\nexample.com:27015-27022'}></textarea>
            {:else}
              <input class="address mono" aria-label="服务器地址" placeholder="粘贴 IP:端口 或 connect 命令，例如 118.25.143.148:38533" bind:this={addressField} bind:value={address} maxlength={300} onpaste={onPaste} />
            {/if}
            {#if !group && app.serverLayout.groups.length}
              <span class="pick target">
                <select aria-label="添加到合集" bind:value={target}>
                  <option value={LOOSE}>放入：未分组</option>
                  {#each app.serverLayout.groups as g (g.id)}<option value={g.id}>放入：{g.name}</option>{/each}
                </select>
                <ChevronDown size={13} />
              </span>
            {/if}
            <button class="btn tonal" type="submit" disabled={!!adding || !address.trim()}>
              <Plus size={14} /><span>{adding ? `添加中 ${adding.done}/${adding.total}` : batch ? `添加 ${parsed.list.length} 台` : '添加'}</span>
            </button>
            <button class="options" type="button" onclick={() => (advanced = !advanced)} aria-expanded={advanced}>更多选项</button>
          </div>
          {#if advanced}
            <div class="advanced">
              <label>备注<input placeholder="可选，替代服务器名称" maxlength={80} bind:value={label} disabled={batch} /></label>
              <label>连接端口<input class="port mono" placeholder="自动" inputmode="numeric" maxlength={5} bind:value={gamePort} disabled={batch} /></label>
              {#if !multiline}<button type="button" class="link" onclick={() => (multiline = true)}>多行批量粘贴</button>{/if}
            </div>
          {/if}
          {#if formError}<p class="form-error" role="alert">{formError}</p>{/if}
        </form>

        <div class="list" bind:this={listEl} aria-busy={app.serversRefreshing} role="presentation" onclick={(e) => { if (!(e.target as Element).closest('.card') && !e.ctrlKey && !e.shiftKey) selected = []; }}>
          {#if !app.servers.length}
            <div class="first">
              <span class="first-ic"><ServerIcon size={26} strokeWidth={1.75} /></span>
              <h3>还没有自建合集服务器</h3>
              <p class="sub-hint">在「互联网 / 自定义 / 历史记录」页点击星标即可一键收藏到这里，或在上方手动粘贴 IP 添加。</p>
            </div>
          {:else}
            {#each sections as sec (sec.id)}
              {@const st = stat(sec.servers)}
              {@const folded = multi && collapsed.has(sec.id)}
              <div class="sec">
                {#if multi}
                  <div class="sec-head" class:drop={drag?.over?.kind === 'group' && drag.over.gid === sec.id} data-drop={'g:' + sec.id}
                       role="presentation" oncontextmenu={(e) => menuAt(e, groupItems(sec.id, 'main'))}>
                    <button class="fold" type="button" aria-expanded={!folded} onclick={() => (folded ? collapsed.delete(sec.id) : collapsed.add(sec.id))}>
                      <span class:closed={folded}><ChevronDown size={14} /></span>
                    </button>
                    <button class="sec-name" type="button" onclick={() => go(sec.id)}>{sec.name}</button>
                    <span class="sec-stat"><i class="live" class:offline={!st.online}></i>{st.online}/{st.total} 在线 · {st.players} 人</span>
                    <span class="grow"></span>
                    <span class="sec-ops">
                      <button class="icon-btn" title="快速加入" disabled={!app.bestServer(sec.servers)} onclick={() => quickJoin(sec.servers)}><Zap size={13} /></button>
                      <button class="icon-btn" title="刷新本组" disabled={!sec.servers.length} onclick={() => app.refreshServers(sec.servers.map((s) => s.id))}><RefreshCw size={13} /></button>
                      <button class="icon-btn" title="合集操作" onclick={(e) => menuBelow(e.currentTarget, groupItems(sec.id, 'main'))}><Ellipsis size={14} /></button>
                    </span>
                  </div>
                {/if}
                {#if !folded}
                  <div class="grid" data-zone={sec.id} class:zone-drop={drag?.over?.kind === 'slot' && drag.over.gid === sec.id && !sec.shown.length}>
                    {#each sec.shown as s, i (s.id)}{@render savedCard(s, sec.id, i === sec.shown.length - 1)}{/each}
                    {#if !sec.shown.length}
                      <div class="zone-empty">{filtering ? '没有符合筛选条件的服务器。' : '拖入服务器或从互联网标签页点星标收藏。'}</div>
                    {/if}
                  </div>
                {/if}
              </div>
            {/each}
          {/if}
        </div>
      </div>
    </div>
  {/if}

  {#if selecting}
    {@const picked = serversOf(selected)}
    {@const allFav = picked.every((s) => s.favorite)}
    <footer class="bulk fade-in">
      <span class="count">已选 <b class="mono">{selected.length}</b> 台</span>
      <button class="btn sm" onclick={(e) => menuBelow(e.currentTarget, moveItems(selected))}><FolderInput size={13} />移动到</button>
      <button class="btn sm" onclick={() => app.setServersFavorite(selected, !allFav)}><Star size={13} />{allFav ? '取消收藏' : '收藏'}</button>
      <button class="btn sm" onclick={() => app.refreshServers([...selected])}><RefreshCw size={13} />刷新</button>
      <button class="btn sm" onclick={() => app.copyText(listText('服务器', picked), `已复制 ${picked.length} 条连接命令`)}><Copy size={13} />复制命令</button>
      <button class="btn sm danger-btn" onclick={() => app.removeServers([...selected])}><Trash2 size={13} />移除</button>
      <span class="grow"></span>
      <button class="btn sm ghost" onclick={() => (selected = [])}><X size={13} />取消选择 <span class="key mono">Esc</span></button>
    </footer>
  {:else}
    <footer class="hub-foot">
      <span>
        {#if browserTab === 'collections'}
          {app.serversRefreshing ? '正在刷新已保存服务器…' : `合集已保存 ${app.servers.length} 台 · ${stat(app.servers).online} 台在线`}
        {:else}
          已同步游戏内服务器目录（共扫描 {discovery?.scannedCount ?? 0} 个节点 · 双击任意服务器即可直连或复制 connect 命令）
        {/if}
      </span>
      <span>
        {app.launchConfig.mode === 'clean'
          ? '纯净对抗 · 使用 Steam 原版目录'
          : app.insecureLaunch
            ? 'L4N 平台启动 · 当前带 -insecure，VAC 服务器自动复制连接命令'
            : 'L4N 平台启动 · 保持 Steam 在线登录'}
      </span>
    </footer>
  {/if}
</section>

{#if drag}
  <div class="drag-chip" style:left="{drag.x + 14}px" style:top="{drag.y + 14}px">{dragLabel}</div>
{/if}
{#if menu}
  <Menu items={menu.items} x={menu.x} y={menu.y} onclose={closeMenu} />
{/if}

<style>
  .servers-hub {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  /* 顶部液态流光导航条 */
  .top-island {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px 14px;
    padding: 12px 20px 10px;
    background: color-mix(in srgb, var(--md-surface) 45%, rgb(10 22 18 / 0.42));
    backdrop-filter: blur(18px);
    border-bottom: 1px solid rgb(255 255 255 / 0.08);
  }
  .beam-top {
    position: absolute;
    top: 0;
    left: 12%;
    right: 12%;
    height: 1.5px;
    background: linear-gradient(90deg, transparent, rgb(52 211 153 / 0.72), rgb(167 243 208 / 0.9), rgb(52 211 153 / 0.72), transparent);
    pointer-events: none;
  }
  .cat-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    padding: 3px;
    border-radius: 14px;
    background: rgb(0 0 0 / 0.22);
    border: 1px solid rgb(255 255 255 / 0.09);
  }
  .cat-tab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 11px;
    border-radius: 10px;
    font-size: 12.5px;
    font-weight: 550;
    color: var(--fg-2);
    transition: background 160ms, color 160ms;
  }
  .cat-tab:hover {
    color: var(--fg);
    background: rgb(255 255 255 / 0.06);
  }
  .cat-tab.on {
    color: #ecfdf5;
    background: color-mix(in srgb, #10b981 26%, rgb(14 31 24 / 0.85));
    box-shadow: inset 0 0 0 1px rgb(52 211 153 / 0.42);
  }
  .cat-sep {
    width: 1px;
    height: 16px;
    margin: 0 3px;
    background: rgb(255 255 255 / 0.14);
  }
  .cnt {
    height: 17px;
    padding: 0 5.5px;
    border-radius: 99px;
    font-size: 10.5px;
    font-style: normal;
    line-height: 17px;
    background: rgb(255 255 255 / 0.09);
    color: inherit;
    opacity: 0.86;
  }
  .cnt.live {
    background: #10b981;
    color: #022c22;
    font-weight: 700;
    opacity: 1;
  }

  .top-right-ops {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
  }
  .sm-h {
    height: 31px;
    padding: 0 12px;
    border-radius: 11px;
    font-size: 12.5px;
  }
  .emerald-status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 11px;
    border-radius: 99px;
    font-size: 12px;
    font-weight: 550;
    color: #a7f3d0;
    background: rgb(16 185 129 / 0.14);
    border: 1px solid rgb(52 211 153 / 0.28);
  }
  .emerald-status.scanning {
    color: #fde68a;
    background: rgb(245 158 11 / 0.15);
    border-color: rgb(251 191 36 / 0.34);
  }
  .emerald-status .breath {
    width: 6.5px;
    height: 6.5px;
    border-radius: 50%;
    background: #34d399;
    box-shadow: 0 0 8px #34d399;
    animation: pulseBeat 1.8s ease-in-out infinite;
  }
  .emerald-status.scanning .breath {
    background: #fbbf24;
    box-shadow: 0 0 8px #fbbf24;
  }
  @keyframes pulseBeat {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.4; transform: scale(0.84); }
  }

  /* 搜索与快捷标签条 */
  .filter-island {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 20px;
    border-bottom: 1px solid var(--line-soft);
    background: color-mix(in srgb, var(--md-surface) 28%, transparent);
  }
  .filter-row-1 {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
  }
  .search-wide {
    display: flex;
    align-items: center;
    gap: 7px;
    flex: 1 1 320px;
    max-width: 520px;
    height: 32px;
    padding: 0 9px 0 12px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--md-surface-container-high) 78%, rgb(0 0 0 / 0.18));
    border: 1px solid rgb(255 255 255 / 0.09);
    color: var(--fg-3);
    transition: border-color 160ms, background 160ms;
  }
  .search-wide:focus-within {
    border-color: rgb(52 211 153 / 0.55);
    background: color-mix(in srgb, var(--md-surface-bright) 86%, transparent);
  }
  .search-wide input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    padding: 0;
    background: none;
    font-size: 12.5px;
    color: var(--fg);
  }
  .search-wide .clear {
    display: grid;
    place-items: center;
    color: var(--fg-3);
  }

  .view-switch {
    display: inline-flex;
    padding: 2px;
    border-radius: 10px;
    background: rgb(0 0 0 / 0.2);
    border: 1px solid rgb(255 255 255 / 0.08);
  }
  .view-switch button {
    width: 28px;
    height: 26px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    color: var(--fg-3);
  }
  .view-switch button.on {
    color: #ecfdf5;
    background: rgb(16 185 129 / 0.28);
  }

  .tag-pills {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
  }
  .tag-lbl {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11.5px;
    color: var(--fg-3);
    margin-right: 2px;
  }
  .tpill {
    height: 24px;
    padding: 0 10px;
    border-radius: 99px;
    font-size: 11.5px;
    color: var(--fg-2);
    background: rgb(255 255 255 / 0.05);
    border: 1px solid rgb(255 255 255 / 0.08);
    transition: background 150ms, border-color 150ms, color 150ms;
  }
  .tpill:hover {
    color: var(--fg);
    background: rgb(255 255 255 / 0.09);
  }
  .tpill.on {
    color: #ecfdf5;
    background: rgb(16 185 129 / 0.24);
    border-color: rgb(52 211 153 / 0.45);
    font-weight: 600;
  }
  .reset-link {
    font-size: 11.5px;
    color: #6ee7b7;
    padding: 0 6px;
  }
  .reset-link:hover {
    text-decoration: underline;
  }
  .match-count {
    margin-left: auto;
    font-size: 11.5px;
    color: var(--fg-3);
  }

  /* 舞台区 */
  .discover-stage {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-bottom: 18px;
  }
  .collections-body {
    flex: 1;
    min-height: 0;
    display: flex;
  }

  /* 液态流光服务器卡片 */
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(256px, 1fr));
    gap: 13px;
    padding: 14px 20px 20px;
  }
  .dcard, .card {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    outline: none;
    border-radius: 16px;
    background: linear-gradient(165deg, color-mix(in srgb, var(--md-surface-container-high) 76%, rgb(16 32 26 / 0.45)), color-mix(in srgb, var(--md-surface-container) 82%, rgb(10 18 15 / 0.55)));
    backdrop-filter: blur(16px);
    border: 1px solid rgb(255 255 255 / 0.1);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.1);
    transition: transform 180ms var(--ease-out), border-color 180ms, box-shadow 180ms;
  }
  .beam-line {
    position: absolute;
    top: 0;
    left: 16%;
    right: 16%;
    height: 1px;
    background: linear-gradient(90deg, transparent, rgb(52 211 153 / 0.55), transparent);
    z-index: 2;
    pointer-events: none;
    opacity: 0.7;
  }
  @media (hover: hover) and (pointer: fine) {
    .dcard:hover, .card:not(.picked):hover {
      transform: translateY(-2px);
      border-color: rgb(52 211 153 / 0.36);
      box-shadow: 0 14px 28px -16px rgb(0 0 0 / 0.55), inset 0 1px 0 rgb(255 255 255 / 0.18);
    }
    .dcard:hover .banner img, .card:hover .banner img {
      transform: scale(1.05);
    }
  }
  .dcard.off, .card.off {
    opacity: 0.68;
  }
  .card.picked {
    background: var(--md-secondary-container);
    box-shadow: 0 0 0 2px var(--md-primary);
  }
  .card.moving { opacity: .35; }
  .card.ins-before::before, .card.ins-after::after { content: ''; position: absolute; top: 4px; bottom: 4px; width: 3px; border-radius: 2px; background: var(--md-primary); }
  .card.ins-before::before { left: -9px; }
  .card.ins-after::after { right: -9px; }

  .banner {
    position: relative;
    flex: none;
    height: 92px;
    border-radius: 15px 15px 0 0;
    overflow: hidden;
    background: #0b0d12;
    isolation: isolate;
  }
  .banner img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 70%;
    transition: transform 550ms var(--ease-out), filter var(--dur);
  }
  .banner::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(180deg, rgb(0 0 0 / 0.25) 0%, transparent 42%, rgb(0 0 0 / 0.72) 100%);
  }
  .dcard.off .banner img, .card.off .banner img {
    filter: grayscale(1) brightness(0.65);
  }
  .game-pill {
    position: absolute;
    top: 7px;
    left: 8px;
    z-index: 1;
    max-width: calc(100% - 48px);
    height: 21px;
    padding: 0 8px;
    border-radius: 99px;
    font-size: 11px;
    font-weight: 600;
    line-height: 21px;
    color: #ecfdf5;
    background: rgb(12 26 21 / 0.72);
    backdrop-filter: blur(8px);
    border: 1px solid rgb(255 255 255 / 0.16);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .idx, .star, .map { z-index: 1; }
  .idx {
    position: absolute; top: 7px; left: 7px; display: flex; align-items: center; justify-content: center; min-width: 28px; height: 22px; padding: 0 6px;
    border-radius: 8px; color: rgb(255 255 255 / .9); font-size: 11.5px; text-shadow: 0 1px 3px rgb(0 0 0 / .8);
  }
  .idx:hover, .idx.show { background: rgb(0 0 0 / .45); }
  .idx .box { display: none; place-items: center; width: 14px; height: 14px; border: 1.5px solid rgb(255 255 255 / .85); border-radius: 4px; }
  .idx:hover .num, .idx.show .num { display: none; }
  .idx:hover .box, .idx.show .box { display: grid; }
  .idx.on { background: var(--md-primary); color: var(--md-on-primary); }

  .star {
    position: absolute;
    top: 6px;
    right: 6px;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 9px;
    color: rgb(255 255 255 / 0.88);
    background: rgb(0 0 0 / 0.32);
    backdrop-filter: blur(6px);
    transition: color 150ms, background 150ms, transform 150ms;
  }
  .star:hover {
    background: rgb(0 0 0 / 0.56);
    transform: scale(1.06);
  }
  .star.on {
    color: #fbbf24;
    background: rgb(0 0 0 / 0.5);
  }

  .map {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 6px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    color: #fff;
    font-size: 12px;
    white-space: nowrap;
    text-shadow: 0 1px 3px rgb(0 0 0 / 0.7);
  }
  .camp {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-weight: 550;
  }
  .map-code {
    font-size: 10.5px;
    color: rgb(226 232 240 / 0.82);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .chs { display: inline-flex; align-items: center; gap: 3px; flex: none; margin-left: auto; }
  .chs i { width: 10px; height: 3px; border-radius: 2px; background: rgb(255 255 255 / .28); }
  .chs i.on { background: rgb(255 255 255 / .6); }
  .chs i.cur { background: #fff; }
  .code, .seen { min-width: 0; overflow: hidden; text-overflow: ellipsis; }

  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 10px 12px 11px;
  }
  .name {
    min-height: 38px;
    font-size: 13.8px;
    font-weight: 600;
    line-height: 19px;
    color: var(--fg);
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow-wrap: anywhere;
  }
  .tag-strip {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    min-height: 20px;
    margin-top: 5px;
  }
  .tchip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    height: 18px;
    padding: 0 6px;
    border-radius: 6px;
    font-size: 10.5px;
    color: rgb(203 213 225 / 0.82);
    background: rgb(255 255 255 / 0.06);
    border: 1px solid rgb(255 255 255 / 0.08);
  }
  .tchip.vac {
    color: #6ee7b7;
    background: rgb(16 185 129 / 0.14);
    border-color: rgb(52 211 153 / 0.28);
  }
  .tchip.mode {
    color: #bae6fd;
    background: rgb(14 165 233 / 0.14);
    border-color: rgb(56 189 248 / 0.25);
  }
  .tchip.warn {
    color: #fde68a;
    background: rgb(245 158 11 / 0.16);
  }

  .meta { margin-top: 3px; font-size: 12px; color: var(--fg-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .stat { display: flex; align-items: baseline; gap: 2px; margin-top: 10px; }
  .stat .n { font-family: var(--font-display); font-weight: 600; font-size: 20px; line-height: 20px; color: var(--fg); font-variant-numeric: tabular-nums; }
  .stat .n.zero { color: var(--fg-4); }
  .stat .cap { font-size: 12.5px; color: var(--fg-3); }
  .stat .state { margin-left: auto; font-size: 11.5px; color: var(--fg-3); }
  .stat .state.live-slot { color: #6ee7b7; font-weight: 550; }
  .stat .state.err { color: var(--danger); }

  .seats { display: flex; gap: 3px; height: 5px; margin-top: 6px; }
  .seats i { flex: 1; border-radius: 3px; background: color-mix(in srgb, var(--md-on-surface) 12%, transparent); }
  .seats i.on { background: #34d399; box-shadow: 0 0 6px rgb(52 211 153 / 0.45); }
  .meter { height: 5px; margin-top: 6px; border-radius: 3px; background: color-mix(in srgb, var(--md-on-surface) 12%, transparent); overflow: hidden; }
  .meter i { display: block; height: 100%; border-radius: 3px; background: #34d399; }
  .dcard.warm .seats i.on, .card.warm .seats i.on, .dcard.warm .meter i, .card.warm .meter i { background: #fbbf24; }
  .dcard.full .seats i.on, .card.full .seats i.on, .dcard.full .meter i, .card.full .meter i { background: #f87171; }

  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: auto;
    padding-top: 10px;
  }
  .ping-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 22px;
    padding: 0 8px;
    border-radius: 99px;
    font-size: 11.5px;
    color: var(--fg-3);
    background: rgb(255 255 255 / 0.05);
    border: 1px solid rgb(255 255 255 / 0.08);
  }
  .ping-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--fg-4);
  }
  .ping-badge.emerald {
    color: #6ee7b7;
    background: rgb(16 185 129 / 0.14);
    border-color: rgb(52 211 153 / 0.3);
  }
  .ping-badge.emerald .ping-dot {
    background: #34d399;
    box-shadow: 0 0 6px #34d399;
  }
  .ping-badge.amber {
    color: #fde68a;
    background: rgb(245 158 11 / 0.14);
    border-color: rgb(251 191 36 / 0.3);
  }
  .ping-badge.amber .ping-dot { background: #fbbf24; }
  .ping-badge.coral {
    color: #fca5a5;
    background: rgb(239 68 68 / 0.14);
    border-color: rgb(248 113 113 / 0.3);
  }
  .ping-badge.coral .ping-dot { background: #f87171; }

  .go { display: inline-flex; align-items: center; gap: 4px; }
  .go .icon-btn { width: 26px; height: 26px; }
  .go .btn { gap: 4px; height: 26px; padding: 0 11px; border-radius: 9px; font-size: 12px; }
  .connect {
    background: color-mix(in srgb, #10b981 24%, rgb(16 36 28 / 0.85));
    border: 1px solid rgb(52 211 153 / 0.35);
    color: #ecfdf5;
    font-weight: 600;
  }
  .connect:hover:not(:disabled) {
    background: #10b981;
    color: #022c22;
  }

  /* 现代化液态玻璃高密度表格视图 */
  .modern-table-wrap {
    margin: 12px 20px 18px;
    border-radius: 16px;
    border: 1px solid rgb(255 255 255 / 0.1);
    background: color-mix(in srgb, var(--md-surface) 58%, rgb(10 20 16 / 0.55));
    backdrop-filter: blur(16px);
    overflow: hidden;
  }
  .modern-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12.5px;
    text-align: left;
  }
  .modern-table thead th {
    height: 36px;
    padding: 0 10px;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--fg-3);
    background: rgb(0 0 0 / 0.22);
    border-bottom: 1px solid rgb(255 255 255 / 0.08);
    white-space: nowrap;
  }
  .modern-table tbody tr {
    border-bottom: 1px solid rgb(255 255 255 / 0.05);
    transition: background 140ms;
  }
  .modern-table tbody tr:hover {
    background: rgb(16 185 129 / 0.09);
  }
  .modern-table tbody tr.off {
    opacity: 0.58;
  }
  .modern-table td {
    height: 40px;
    padding: 4px 10px;
    vertical-align: middle;
  }
  .col-fav { width: 34px; text-align: center; }
  .tbl-star { color: var(--fg-4); display: inline-grid; place-items: center; }
  .tbl-star.on { color: #fbbf24; }
  .t-name {
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: 320px;
    font-weight: 550;
    color: var(--fg);
  }
  .t-name span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mini-vac {
    height: 16px;
    padding: 0 5px;
    border-radius: 5px;
    font-size: 9.5px;
    line-height: 16px;
    color: #6ee7b7;
    background: rgb(16 185 129 / 0.16);
    border: 1px solid rgb(52 211 153 / 0.28);
    flex: none;
  }
  .t-game {
    display: inline-block;
    max-width: 150px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--fg-2);
  }
  .p-num.active { color: #6ee7b7; font-weight: 600; }
  .col-map small { display: block; font-size: 10.5px; color: var(--fg-3); }
  .t-tags { display: flex; flex-wrap: wrap; gap: 3px; max-width: 220px; }
  .col-act { white-space: nowrap; text-align: right; }
  .col-act .btn { height: 25px; padding: 0 10px; border-radius: 8px; margin-left: 4px; }

  /* 原有合集侧栏与主区样式 */
  .side { width: 192px; flex: none; border-right: 1px solid var(--line-soft); padding: 16px 10px; overflow-y: auto; display: flex; flex-direction: column; gap: 18px; }
  .group { display: flex; flex-direction: column; gap: 2px; }
  .gh { display: flex; align-items: center; justify-content: space-between; height: 26px; padding: 0 2px 0 8px; margin-bottom: 4px; }
  .gh .icon-btn { width: 22px; height: 22px; }
  .item { display: flex; align-items: center; gap: 6px; height: 32px; padding: 0 8px; border-radius: var(--r); color: var(--fg-2); cursor: pointer; outline: 1px dashed transparent; outline-offset: -1px; }
  .item:hover { background: var(--hover); color: var(--fg); }
  .item.on { background: var(--md-secondary-container); color: var(--md-on-secondary-container); }
  .item.target { outline-color: var(--line-strong); }
  .item.drop { outline: 1px solid var(--md-primary); background: var(--md-secondary-container); }
  .item .nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .item .n { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--fg-3); }
  .item .lic { display: grid; place-items: center; width: 16px; color: var(--fg-3); }
  .item.on .lic { color: inherit; }
  .item .group-icon { color: var(--md-primary); }
  .group-menu { width: 23px; height: 24px; margin-right: -4px; }
  .live { width: 6px; height: 6px; border-radius: 50%; background: #34d399; }
  .live.offline { background: var(--fg-4); }
  .inline { height: 32px; padding: 0 8px; font-size: 13px; }

  .main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .coll-head { display: flex; align-items: center; justify-content: space-between; padding: 12px 20px 8px; }
  .name-line { display: flex; align-items: center; gap: 6px; }
  .coll-title { margin: 0; font-size: 17px; font-weight: 650; }
  .coll-tools { display: flex; gap: 6px; }

  .pick { position: relative; display: inline-flex; align-items: center; flex: none; color: var(--fg-3); }
  .pick select { appearance: none; height: 32px; max-width: 160px; padding: 0 28px 0 12px; border: 1px solid rgb(255 255 255 / 0.08); border-radius: 11px; background: color-mix(in srgb, var(--md-surface-container-high) 80%, transparent); color: var(--fg-2); font-size: 12px; cursor: pointer; }
  .pick :global(svg) { position: absolute; right: 10px; pointer-events: none; }
  .tonal { background: var(--md-secondary-container); border-color: transparent; color: var(--md-on-secondary-container); }
  .grow { flex: 1; }
  .auto { display: inline-flex; gap: 6px; align-items: center; font-size: 12px; color: var(--fg-2); white-space: nowrap; }

  .add { padding: 4px 20px 12px; }
  .add-line { display: flex; align-items: flex-start; gap: 8px; }
  .address { flex: 1; min-width: 120px; padding: 7px 14px; height: 34px; border: 1px solid rgb(255 255 255 / 0.1); border-radius: 12px; background: color-mix(in srgb, var(--md-surface-container-high) 80%, transparent); }
  textarea.address { height: auto; min-height: 76px; resize: vertical; }
  .add-line .btn { height: 34px; padding: 0 14px; border-radius: 12px; }
  .options, .link { color: var(--fg-3); font-size: 12px; height: 32px; }
  .advanced { display: flex; gap: 14px; align-items: end; flex-wrap: wrap; margin-top: 10px; }
  .advanced label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: var(--fg-2); }
  .advanced input { height: 30px; border-radius: 9px; padding: 0 10px; background: color-mix(in srgb, var(--md-surface-container-high) 80%, transparent); border: 0; }
  .port { width: 80px; }
  .form-error { margin: 8px 0 0; color: var(--danger); font-size: 12px; white-space: pre-line; }

  .list { flex: 1; min-height: 0; overflow: auto; padding-bottom: 18px; }
  .sec-head { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 7px; min-height: 38px; margin: 8px 20px 0; padding: 0 8px; border-bottom: 1px solid var(--line); background: var(--md-surface-container); border-radius: 8px 8px 0 0; }
  .fold { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 7px; color: var(--fg-3); }
  .fold span.closed { transform: rotate(-90deg); }
  .sec-name { font-size: 13.5px; font-weight: 650; color: var(--fg); }
  .sec-stat { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--fg-2); }
  .sec-ops { display: flex; gap: 2px; }
  .zone-empty { grid-column: 1 / -1; padding: 22px 16px; border: 1.5px dashed var(--line-strong); border-radius: 14px; color: var(--fg-3); font-size: 12px; text-align: center; }
  .zone-empty.pad { margin: 24px; }

  .roster { margin-top: 6px; min-width: 0; }
  .roster summary { display: flex; align-items: center; gap: 5px; min-height: 24px; padding: 0 3px; list-style: none; color: var(--fg-2); font-size: 12px; cursor: pointer; }
  .roster summary::-webkit-details-marker { display: none; }
  .roster-names { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .roster-arrow { margin-left: auto; }
  .players { list-style: none; margin: 3px 0 0; padding: 4px 3px; max-height: 132px; overflow-y: auto; }
  .players li { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; line-height: 20px; }
  .why { margin: 7px 0 0; font-size: 11px; color: var(--fg-3); }
  .rename { width: 100%; height: 28px; padding: 0 6px; font-size: 13.5px; }

  .hub-foot, .bulk {
    padding: 8px 20px;
    min-height: 38px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 16px;
    font-size: 11.5px;
    color: var(--fg-3);
    border-top: 1px solid var(--line-soft);
  }
  .bulk { justify-content: flex-start; gap: 8px; background: color-mix(in srgb, var(--md-secondary-container) 50%, transparent); color: var(--fg-2); }
  .danger-btn { color: var(--danger); }

  .first { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 68px 32px; gap: 8px; }
  .first-ic { display: grid; place-items: center; width: 58px; height: 58px; border-radius: 20px; background: rgb(16 185 129 / 0.18); color: #6ee7b7; border: 1px solid rgb(52 211 153 / 0.3); }
  .first h3 { font-size: 15.5px; font-weight: 600; color: var(--fg); margin: 8px 0 0; }
  .sub-hint { margin: 0; font-size: 12.5px; color: var(--fg-3); max-width: 44ch; }

  .drag-chip { position: fixed; z-index: 50; pointer-events: none; max-width: 360px; overflow: hidden; text-overflow: ellipsis; padding: 6px 12px; border-radius: 10px; background: var(--md-surface-container-high); border: 1px solid var(--island-line); color: var(--fg); font-size: 12px; white-space: nowrap; }
  :global(html.dragging-servers), :global(html.dragging-servers *) { cursor: grabbing !important; }
</style>
