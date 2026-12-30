<script lang="ts">
  // 求生之路 2 原生 openserverbrowser 同源千服浏览器 + Steam 数据同步列表
  // 1. 零图片纯列展示：1000+ 台服务器丝滑高帧率滚动，不占显存不掉帧；
  // 2. 突破游戏内只能搜标签的限制：支持自由关键词穿透搜索「服务器名称 / 游戏列 / 中文地图名 / 地图代码 / IP」，同时保留原生 sv_tags 标签映射过滤；
  // 3. 全标签页（互联网 / 自定义 / 我喜爱的 / 历史记录 / 好友在玩 / 我的合集）统一支持按「当前在线人数 / 延迟 / 名称 / 游戏 / 地图」正序 ▲ 与倒序 ▼ 排列；
  // 4. 点击任意服务器即可在右侧液态玻璃悬浮抽屉实时查看服务器内每位在线玩家的详细状态（昵称、得分/击杀、已在线时长、5 秒自动盯位）。
  import { onMount, tick } from 'svelte';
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
  import ArrowUpDown from '@lucide/svelte/icons/arrow-up-down';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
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
  import Tag from '@lucide/svelte/icons/tag';
  import SafehouseTip from '../components/SafehouseTip.svelte';
  import Eye from '@lucide/svelte/icons/eye';
  import Tent from '@lucide/svelte/icons/tent';
  import Menu from '../components/Menu.svelte';
  import Toggle from '../components/Toggle.svelte';
  import type { MenuItem, MenuState } from '../components/menu';
  import LaunchMode from '../components/LaunchMode.svelte';
  import CampServersPage from '../servers/CampServersPage.svelte';
  import { serverPresets, matchesPartnerPreset, type PartnerServerPreset } from '../servers/presets.svelte';
  import { app, LOOSE } from '../stores/app.svelte';
  import { windowState } from '../stores/window-state.svelte';
  import { prefs } from '../stores/prefs.svelte';
  import {
    serverApi,
    type FriendServer,
    type ServerDiscoverProgressEvent,
    type ServerDiscoverySnapshot,
  } from '../api/servers';
  import { errorText, onBridgeEvent } from '../api/bridge';
  import type {
    DiscoveredServer,
    Server,
    ServerBrowserTab,
    ServerInspection,
    ServerMode,
    ServerPlayer,
  } from '../types';
  import { campaignOf } from '../maps';

  const ALL = 'all', FAV = 'fav';
  const modes: ('全部' | ServerMode)[] = ['全部', '战役', '写实', '对抗', '生存', '清道夫', '自定义'];

  type SortField = 'ping' | 'players' | 'name' | 'game' | 'map' | 'recent';
  type SortDir = 'asc' | 'desc';

  // 1:1 映射 openserverbrowser 常用原生标签（支持云端热更新字典）
  const nativeTagChips = $derived([
    { tag: '', label: '全部标签' },
    ...serverPresets.nativeTags.map((t) => ({ tag: t.tag, label: t.label })),
  ]);
  let selectedPartnerId = $state('');
  const selectedPartner = $derived(
    selectedPartnerId ? serverPresets.partnerServers.find((p) => p.id === selectedPartnerId) ?? null : null,
  );

  const read = <T,>(key: string, fallback: T): T => {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  };
  const write = (key: string, value: unknown) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
  };

  let uiMode = $state<'classic' | 'camp'>(prefs.serverDefaultView === 'camp' ? 'camp' : 'classic');
  let viewPickerOpen = $state(!prefs.serverViewPrompted);
  function chooseDefaultView(next: 'classic' | 'camp') {
    prefs.serverDefaultView = next;
    prefs.serverViewPrompted = true;
    uiMode = next;
    viewPickerOpen = false;
  }
  function dismissViewPicker() {
    prefs.serverViewPrompted = true;
    viewPickerOpen = false;
  }
  let browserTab = $state<ServerBrowserTab>(read<ServerBrowserTab>('flare.servers.browserTab.v3', 'internet'));
  let view = $state<string>(read<string>('flare.servers.collView', ALL));
  let sortField = $state<SortField>(read<SortField>('flare.servers.sortField.v3', 'players'));
  let sortDir = $state<SortDir>(read<SortDir>('flare.servers.sortDir.v3', 'desc'));
  let hideEmpty = $state<boolean>(read('flare.servers.hideEmpty', false));
  let hideFull = $state<boolean>(read('flare.servers.hideFull', false));
  let noPassword = $state<boolean>(read('flare.servers.noPassword', false));
  let lowPing = $state<boolean>(read('flare.servers.lowPing', false));
  let autoRefresh = $state<boolean>(read('flare.servers.auto', false));

  $effect(() => {
    write('flare.servers.browserTab.v3', browserTab);
    if (browserTab !== 'internet' && browserTab !== 'custom' && selectedPartnerId) {
      selectedPartnerId = '';
      if (fullScanAbortedForPartner || !discovery || discovery.internet.length < 500) {
        fullScanAbortedForPartner = false;
        void refreshDiscovery(true);
      }
    }
  });
  $effect(() => write('flare.servers.collView', view));
  $effect(() => write('flare.servers.sortField.v3', sortField));
  $effect(() => write('flare.servers.sortDir.v3', sortDir));
  $effect(() => write('flare.servers.hideEmpty', hideEmpty));
  $effect(() => write('flare.servers.hideFull', hideFull));
  $effect(() => write('flare.servers.noPassword', noPassword));
  $effect(() => write('flare.servers.lowPing', lowPing));
  $effect(() => write('flare.servers.auto', autoRefresh));

  let mode = $state<(typeof modes)[number]>('全部');
  /** 突破原生限制的全字段自由搜索词（名称 / 游戏列 / 中文地图 / IP） */
  let q = $state('');
  /** 对应游戏内 openserverbrowser 的原生标签过滤（支持逗号或空格分隔多标签） */
  let tagFilter = $state('');

  // 分批流式渲染上限：保证 1100+ 行列表滚动零掉帧
  const PAGE_STEP = 140;
  let renderLimit = $state(PAGE_STEP);
  let tableScroller = $state<HTMLDivElement>();

  $effect(() => {
    void browserTab; void view; void q; void tagFilter; void mode;
    void hideEmpty; void hideFull; void noPassword; void lowPing;
    void sortField; void sortDir;
    renderLimit = PAGE_STEP;
    tableScroller?.scrollTo({ top: 0 });
  });

  function onTableScroll(e: Event) {
    const el = e.currentTarget as HTMLDivElement;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 280) {
      if (renderLimit < unifiedSortedRows.length) {
        renderLimit += PAGE_STEP;
      }
    }
  }

  /** 点击任意表头列：同列切换 正序 ▲ / 倒序 ▼；换列时「玩家」与「最近游玩」默认倒序，「延迟/名称/游戏/地图」默认正序 */
  function toggleSort(field: SortField) {
    if (sortField === field) {
      sortDir = sortDir === 'desc' ? 'asc' : 'desc';
    } else {
      sortField = field;
      sortDir = field === 'players' || field === 'recent' ? 'desc' : 'asc';
    }
    if (streaming) {
      reanchorStreamingOrder();
    }
  }

  function toggleTagChip(tag: string) {
    if (!tag) {
      tagFilter = '';
      return;
    }
    const current = tagFilter.trim();
    if (current.toLowerCase() === tag.toLowerCase()) {
      tagFilter = '';
    } else {
      tagFilter = tag;
    }
  }

  // ---------- 实时流式数据抓取状态（120ms 微批刷出 + 扫描期防跳行 + 完成后汇总刷新） ----------
  // 使用 $state.raw 避免对 20,000+ 台服务器对象与 tags 数组做深层 Proxy 包装（减少 ~30 万个响应式信号分配）
  let discovery = $state.raw<ServerDiscoverySnapshot | null>(null);
  let discovering = $state(false);
  let partnerProbing = $state(false);
  let fullScanAbortedForPartner = false;
  let streaming = $state(false);
  let discoverErr = $state('');
  let scanProgress = $state<{ probed: number; probeTotal: number; online: number }>({
    probed: 0,
    probeTotal: 0,
    online: 0,
  });
  let activeRunId = 0;
  // 利用 JS Map 原生保留首次插入顺序的特性：已上屏服务器原地刷新延迟/人数不跳行，新到达服务器顺滑往后追加
  const streamInternetMap = new Map<string, DiscoveredServer>();
  const streamCustomMap = new Map<string, DiscoveredServer>();
  const streamFavMap = new Map<string, DiscoveredServer>();
  // 单例中文排序器（20,000+ 行中文排序从 ~1800ms 提速至 ~18ms）+ 可视区本机按需补测延迟记录
  const zhCollator = new Intl.Collator('zh-CN');
  const probedVisibleAddrs = new Set<string>();

  let friendRows = $state.raw<FriendServer[]>([]);
  let friendsLoading = $state(false);
  let starringAddr = $state('');

  function reanchorStreamingOrder() {
    if (!discovery || !streamInternetMap.size) return;
    const sortedRows = [...streamInternetMap.values()]
      .map(fromDiscovered)
      .sort(compareUnifiedRows);
    const byKey = new Map<string, DiscoveredServer>();
    for (const item of streamInternetMap.values()) {
      byKey.set(`${item.connectAddr}|${item.addr}`, item);
    }
    streamInternetMap.clear();
    for (const r of sortedRows) {
      const orig = byKey.get(r.key);
      if (orig) streamInternetMap.set(orig.connectAddr || orig.addr, orig);
    }
    const nextInternet = [...streamInternetMap.values()];
    discovery = {
      ...discovery,
      internet: nextInternet,
      custom: nextInternet.filter((s) => s.isCustom),
    };
  }

  function handleDiscoverProgress(ev: ServerDiscoverProgressEvent) {
    // 选中合作群服且已切入群组直测模式时，忽略被中断的全网 20,000 服残余批次，避免重新锁表等待
    if (selectedPartner && fullScanAbortedForPartner) return;
    if (ev.phase === 'start') {
      activeRunId = ev.runId;
      streaming = true;
      discovering = true;
      discoverErr = '';
      scanProgress = { probed: 0, probeTotal: 0, online: 0 };
      streamInternetMap.clear();
      streamCustomMap.clear();
      streamFavMap.clear();
      probedVisibleAddrs.clear();
      discovery = {
        internet: [],
        custom: [],
        favorites: [],
        history: [],
        scannedCount: 0,
        onlineCount: 0,
        refreshedAt: new Date().toISOString(),
      };
      return;
    }

    if (activeRunId && ev.runId !== activeRunId) return;
    activeRunId = ev.runId;

    if (ev.phase === 'batch') {
      streaming = true;
      scanProgress = {
        probed: ev.probedCount ?? 0,
        probeTotal: ev.probeTotal ?? 0,
        online: ev.onlineCount ?? 0,
      };

      for (const srv of ev.upserts ?? []) {
        const k = srv.connectAddr || srv.addr;
        streamInternetMap.set(k, srv);
        if (srv.isCustom) streamCustomMap.set(k, srv);
        else streamCustomMap.delete(k);
        if (
          activeInspectRow &&
          (activeInspectRow.connectAddr === srv.connectAddr || activeInspectRow.addr === srv.addr)
        ) {
          activeInspectRow = fromDiscovered(srv);
        }
      }

      if (ev.favorites) {
        for (const fav of ev.favorites) {
          streamFavMap.set(fav.connectAddr || fav.addr, fav);
        }
      }

      const nextInternet = [...streamInternetMap.values()];
      const nextCustom = [...streamCustomMap.values()];
      const nextFavorites = ev.favorites ? [...streamFavMap.values()] : (discovery?.favorites ?? []);
      const nextHistory = ev.history ?? (discovery?.history ?? []);

      discovery = {
        internet: nextInternet,
        custom: nextCustom,
        favorites: nextFavorites,
        history: nextHistory,
        scannedCount: Math.max(nextInternet.length, ev.probeTotal ?? 0),
        onlineCount: nextInternet.length,
        refreshedAt: new Date().toISOString(),
      };
      return;
    }

    if (ev.phase === 'done') {
      scanProgress = {
        probed: ev.probedCount ?? scanProgress.probed,
        probeTotal: ev.probeTotal ?? scanProgress.probeTotal,
        online: ev.onlineCount ?? scanProgress.online,
      };
    }
  }

  function upsertLiveRowsIntoPool(liveRows: DiscoveredServer[]) {
    if (!liveRows.length) return;
    const byConn = new Map(liveRows.map((x) => [x.connectAddr, x]));
    const byAddr = new Map(liveRows.map((x) => [x.addr, x]));
    for (const lr of liveRows) {
      const k = lr.connectAddr || lr.addr;
      const prev = streamInternetMap.get(k);
      const merged: DiscoveredServer = prev
        ? {
            ...prev,
            ...lr,
            ...(prev.lastPlayed ? { lastPlayed: prev.lastPlayed } : {}),
            ...(prev.steamFavorite ? { steamFavorite: true } : {}),
          }
        : lr;
      streamInternetMap.set(k, merged);
      if (merged.isCustom) streamCustomMap.set(k, merged);
      probedVisibleAddrs.add(lr.addr);
      if (
        activeInspectRow &&
        (activeInspectRow.connectAddr === lr.connectAddr || activeInspectRow.addr === lr.addr)
      ) {
        activeInspectRow = fromDiscovered(merged);
      }
    }

    const base = discovery ?? {
      internet: [],
      custom: [],
      favorites: [],
      history: [],
      scannedCount: 0,
      onlineCount: 0,
      refreshedAt: new Date().toISOString(),
    };
    const upsertArr = (arr: DiscoveredServer[], onlyCustom = false) => {
      const matched = new Set<string>();
      const next = arr.map((it) => {
        const hit = byConn.get(it.connectAddr) ?? byAddr.get(it.addr);
        if (!hit) return it;
        matched.add(hit.connectAddr);
        return {
          ...it,
          ...hit,
          ...(it.lastPlayed ? { lastPlayed: it.lastPlayed } : {}),
          ...(it.steamFavorite ? { steamFavorite: true } : {}),
        };
      });
      for (const lr of liveRows) {
        if (!matched.has(lr.connectAddr) && (!onlyCustom || lr.isCustom)) {
          next.push(lr);
        }
      }
      return next;
    };

    const nextInternet = upsertArr(base.internet, false);
    discovery = {
      ...base,
      internet: nextInternet,
      custom: upsertArr(base.custom, true),
      scannedCount: Math.max(base.scannedCount, nextInternet.length),
      onlineCount: nextInternet.length,
      refreshedAt: new Date().toISOString(),
    };
  }

  async function probePartnerIps(ips: string[]) {
    const clean = [...new Set(ips.map((x) => x.trim()).filter(Boolean))];
    if (!clean.length) return;
    partnerProbing = true;
    try {
      const liveRows = await serverApi.probePings(clean);
      upsertLiveRowsIntoPool(liveRows);
    } catch {
      // ignore transient UDP probe error
    } finally {
      partnerProbing = false;
    }
  }

  function togglePartnerPreset(p: PartnerServerPreset) {
    const active = selectedPartnerId === p.id;
    if (active) {
      selectedPartnerId = '';
      // 若此前为了秒查群服中断了全网 20,000 服扫描，取消选中时自动在后台补齐完整列表
      if (fullScanAbortedForPartner || !discovery || discovery.internet.length < 500) {
        fullScanAbortedForPartner = false;
        void refreshDiscovery(true);
      }
      return;
    }

    selectedPartnerId = p.id;
    if (browserTab !== 'internet' && browserTab !== 'custom') {
      browserTab = 'internet';
    }
    // 正在刷 20,000 服时立即停止全网等待，仅针对该合作群服发起 ~40ms 直连探测
    if (streaming || discovering) {
      fullScanAbortedForPartner = true;
      streaming = false;
      discovering = false;
      void serverApi.cancelDiscover().catch(() => {});
    }
    if (p.ips?.length) {
      void probePartnerIps(p.ips);
    }
  }

  async function refreshDiscovery(force = false) {
    if (discovering) return;
    fullScanAbortedForPartner = false;
    discovering = true;
    discoverErr = '';
    try {
      const finalSnap = await serverApi.discover(force);
      if (fullScanAbortedForPartner && selectedPartner) return;
      // 全部探测完成：切换 streaming = false 触发全局最终汇总排序刷新
      streaming = false;
      discovery = finalSnap;
      if (activeInspectRow) {
        const hit = finalSnap.internet.find(
          (it) => it.connectAddr === activeInspectRow?.connectAddr || it.addr === activeInspectRow?.addr,
        );
        if (hit) activeInspectRow = fromDiscovered(hit);
      }
    } catch (e) {
      streaming = false;
      discoverErr = errorText(e);
    } finally {
      streaming = false;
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

  // ---------- 右侧悬浮「服务器与在线玩家详细状态」抽屉（独立快速通道，流式扫描途中随时可点） ----------
  let activeInspectRow = $state.raw<UnifiedRow | null>(null);
  let inspection = $state.raw<ServerInspection | null>(null);
  let inspecting = $state(false);
  let inspectSeq = 0;
  let watchLive = $state(false);
  let playerSortField = $state<'score' | 'seconds' | 'name'>('score');
  let playerSortDir = $state<SortDir>('desc');

  async function inspectRow(row: UnifiedRow, keepDrawer = false) {
    if (keepDrawer && inspecting) return;
    const seq = ++inspectSeq;
    if (!keepDrawer) {
      activeInspectRow = row;
      inspection = null;
    }
    inspecting = true;
    try {
      const res = await serverApi.inspect(row.addr, row.connectAddr);
      if (seq !== inspectSeq) return;
      inspection = {
        ...res,
        name: res.status === 'online' && res.name ? res.name : row.name,
        gameDesc: res.status === 'online' && res.gameDesc ? res.gameDesc : row.gameDesc,
        map: res.status === 'online' && res.map ? res.map : row.map,
      };
      // 把实时探测到的最新人数、延迟、标签同步回列表行快照（保持原地更新不跳行）
      if (res.status === 'online' && discovery) {
        const patchOne = (it: DiscoveredServer): DiscoveredServer =>
          it.addr === row.addr || it.connectAddr === row.connectAddr
            ? {
                ...it,
                name: res.name || it.name,
                gameDesc: res.gameDesc || it.gameDesc,
                map: res.map || it.map,
                players: res.players ?? it.players,
                maxPlayers: res.maxPlayers ?? it.maxPlayers,
                bots: res.bots ?? it.bots,
                ping: res.ping ?? it.ping,
                tags: res.tags?.length ? res.tags : it.tags,
                responded: true,
              }
            : it;
        for (const m of [streamInternetMap, streamCustomMap, streamFavMap]) {
          for (const [k, v] of m.entries()) {
            if (v.addr === row.addr || v.connectAddr === row.connectAddr) {
              m.set(k, patchOne(v));
            }
          }
        }
        const patchList = (arr: DiscoveredServer[]) => arr.map(patchOne);
        discovery = {
          ...discovery,
          internet: patchList(discovery.internet),
          custom: patchList(discovery.custom),
          favorites: patchList(discovery.favorites),
          history: patchList(discovery.history),
        };
      }
    } catch (e) {
      if (seq !== inspectSeq) return;
      inspection = {
        addr: row.addr,
        connectAddr: row.connectAddr,
        name: row.name,
        gameDesc: row.gameDesc,
        map: row.map,
        mode: row.mode,
        modeId: row.modeId,
        players: row.players,
        maxPlayers: row.maxPlayers,
        bots: row.bots,
        ping: row.ping,
        tags: row.tags,
        vac: row.vac,
        password: row.password,
        status: 'error',
        error: errorText(e),
        checkedAt: new Date().toISOString(),
        playerList: null,
      };
    } finally {
      if (seq === inspectSeq) inspecting = false;
    }
  }

  function closeInspector() {
    activeInspectRow = null;
    inspection = null;
    watchLive = false;
  }

  $effect(() => {
    if (!watchLive || !activeInspectRow) return;
    const targetRow = activeInspectRow;
    const timer = setInterval(() => {
      if (!windowState.suspended && !document.hidden && activeInspectRow) {
        void inspectRow(targetRow, true);
      }
    }, 5000);
    return () => clearInterval(timer);
  });

  const sortedPlayers = $derived.by((): ServerPlayer[] => {
    const list = inspection?.playerList ?? [];
    const mult = playerSortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (playerSortField === 'name') return mult * (a.name || '').localeCompare(b.name || '', 'zh');
      if (playerSortField === 'seconds') return mult * (a.seconds - b.seconds);
      return mult * (a.score - b.score) || b.seconds - a.seconds;
    });
  });

  function togglePlayerSort(f: 'score' | 'seconds' | 'name') {
    if (playerSortField === f) playerSortDir = playerSortDir === 'desc' ? 'asc' : 'desc';
    else {
      playerSortField = f;
      playerSortDir = f === 'name' ? 'asc' : 'desc';
    }
  }

  // ---------- 统一行数据模型（原生 openserverbrowser 数据 + Steam 数据 + 我的合集） ----------
  interface UnifiedRow {
    key: string;
    savedId?: string;
    addr: string;
    connectAddr: string;
    name: string;
    gameDesc: string;
    map: string;
    campName: string;
    mode: ServerMode;
    modeId: string;
    players: number;
    maxPlayers: number;
    bots: number;
    ping: number | null;
    tags: string[];
    vac: boolean;
    password: boolean;
    responded: boolean;
    lastPlayed?: number;
    starred: boolean;
    _tagBlob?: string;
    _searchBlob?: string;
  }

  interface DiscoveredStaticMeta {
    campName: string;
    tags: string[];
    tagBlob: string;
    searchBlob: string;
  }
  const discoveredMetaCache = new WeakMap<DiscoveredServer, DiscoveredStaticMeta>();

  function getDiscoveredMeta(d: DiscoveredServer): DiscoveredStaticMeta {
    let hit = discoveredMetaCache.get(d);
    if (!hit) {
      const campName = d.map ? campaignOf(d.map)?.name ?? '' : '';
      const tags = dedupeTags(d.tags);
      const tagStr = tags.join(' ');
      const gameDesc = d.gameDesc || 'Left 4 Dead 2';
      hit = {
        campName,
        tags,
        tagBlob: `${tagStr} ${gameDesc} ${d.name} ${d.modeId}`.toLowerCase(),
        searchBlob: `${d.name} ${gameDesc} ${campName} ${d.map} ${d.connectAddr} ${d.addr} ${tagStr} ${d.mode}`.toLowerCase(),
      };
      discoveredMetaCache.set(d, hit);
    }
    return hit;
  }

  const savedByAddr = $derived(new Map(app.servers.map((s) => [s.addr, s])));
  const savedByConnect = $derived(new Map(app.servers.filter((s) => s.connectAddr).map((s) => [s.connectAddr!, s])));
  function findSavedAddr(addr: string, connectAddr: string): Server | undefined {
    return savedByAddr.get(addr) ?? savedByConnect.get(connectAddr);
  }

  function dedupeTags(raw: string[] | undefined | null): string[] {
    if (!raw?.length) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of raw) {
      const t = typeof item === 'string' ? item.trim() : '';
      if (!t) continue;
      const low = t.toLowerCase();
      if (seen.has(low)) continue;
      seen.add(low);
      out.push(t);
    }
    return out;
  }

  function dedupeRows(rows: UnifiedRow[]): UnifiedRow[] {
    const seen = new Set<string>();
    const out: UnifiedRow[] = [];
    for (const r of rows) {
      if (seen.has(r.key)) continue;
      seen.add(r.key);
      out.push(r);
    }
    return out;
  }

  const plainRowCache = new WeakMap<DiscoveredServer, UnifiedRow>();

  function fromDiscovered(d: DiscoveredServer): UnifiedRow {
    const sv = findSavedAddr(d.addr, d.connectAddr);
    if (!sv) {
      const cached = plainRowCache.get(d);
      if (cached) return cached;
    }
    const meta = getDiscoveredMeta(d);
    const customLabel = sv?.label || '';
    const row: UnifiedRow = {
      key: `${d.connectAddr}|${d.addr}`,
      savedId: sv?.id,
      addr: d.addr,
      connectAddr: d.connectAddr,
      name: customLabel || d.name,
      gameDesc: d.gameDesc || 'Left 4 Dead 2',
      map: d.map,
      campName: meta.campName,
      mode: d.mode,
      modeId: d.modeId,
      players: d.players ?? 0,
      maxPlayers: d.maxPlayers ?? 0,
      bots: d.bots ?? 0,
      ping: d.ping,
      tags: meta.tags,
      vac: d.vac,
      password: d.password,
      responded: d.responded,
      lastPlayed: d.lastPlayed,
      starred: sv ? sv.favorite : !!d.steamFavorite,
      _tagBlob: meta.tagBlob,
      _searchBlob: customLabel ? `${customLabel.toLowerCase()} ${meta.searchBlob}` : meta.searchBlob,
    };
    if (!sv) plainRowCache.set(d, row);
    return row;
  }

  function fromSavedServer(s: Server): UnifiedRow {
    const live = s.status === 'online' || (s.status === 'querying' && s.players !== null);
    const camp = s.map ? campaignOf(s.map)?.name ?? '' : '';
    return {
      key: `saved:${s.id}`,
      savedId: s.id,
      addr: s.addr,
      connectAddr: s.connectAddr ?? s.addr,
      name: s.name || s.addr,
      gameDesc: s.gameDesc || (s.mode !== '未知' ? s.mode : 'Left 4 Dead 2'),
      map: s.map || '',
      campName: camp,
      mode: s.mode,
      modeId: s.modeId,
      players: s.players ?? 0,
      maxPlayers: s.maxPlayers ?? 0,
      bots: s.bots ?? 0,
      ping: s.ping,
      tags: dedupeTags(s.tags),
      vac: !!s.vac,
      password: !!s.password,
      responded: live,
      lastPlayed: s.lastPlayed,
      starred: s.favorite,
    };
  }

  // 合并 Steam 游戏内收藏 + Matcha 收藏
  const mergedFavorites = $derived.by((): UnifiedRow[] => {
    const map = new Map<string, UnifiedRow>();
    for (const d of discovery?.favorites ?? []) {
      const r = fromDiscovered(d);
      map.set(r.connectAddr || r.addr, { ...r, starred: true });
    }
    for (const s of app.servers.filter((x) => x.favorite)) {
      const r = fromSavedServer(s);
      const k = r.connectAddr || r.addr;
      if (!map.has(k)) map.set(k, r);
    }
    return [...map.values()];
  });

  const group = $derived(view === ALL || view === FAV ? undefined : app.serverSection(view));
  $effect(() => { if (view !== ALL && view !== FAV && !app.serverSection(view)) view = ALL; });
  const customGroup = $derived(group && !group.loose ? app.serverGroup(group.id) : undefined);

  const rawTabPool = $derived.by((): UnifiedRow[] => {
    if (browserTab === 'internet') return dedupeRows((discovery?.internet ?? []).map(fromDiscovered));
    if (browserTab === 'custom') return dedupeRows((discovery?.custom ?? []).map(fromDiscovered));
    if (browserTab === 'favorites') return dedupeRows(mergedFavorites);
    if (browserTab === 'history') return dedupeRows((discovery?.history ?? []).map(fromDiscovered));
    if (browserTab === 'friends') {
      return dedupeRows(
        friendRows.filter((f) => f.addr).map((f) => ({
          key: `friend:${f.id}`,
          addr: f.addr,
          connectAddr: f.connectAddr ?? f.addr,
          name: `${f.name}（好友：${f.friends.join('、')}）`,
          gameDesc: f.gameDesc || `好友在玩 (${f.friends.length})`,
          map: f.map || '',
          campName: f.map ? campaignOf(f.map)?.name ?? '' : '',
          mode: f.mode,
          modeId: f.modeId,
          players: f.players ?? f.friends.length,
          maxPlayers: f.maxPlayers ?? 8,
          bots: f.bots ?? 0,
          ping: f.ping,
          tags: dedupeTags(f.tags),
          vac: !!f.vac,
          password: !!f.password,
          responded: f.status === 'online' || f.players !== null,
          starred: !!findSavedAddr(f.addr, f.connectAddr ?? f.addr)?.favorite,
        })),
      );
    }
    // 我的合集
    const src = group
      ? group.servers
      : view === FAV
        ? app.servers.filter((s) => s.favorite)
        : app.servers;
    return dedupeRows(src.map(fromSavedServer));
  });

  function matchRow(r: UnifiedRow): boolean {
    if (selectedPartner && !matchesPartnerPreset(r, selectedPartner)) return false;
    if (mode !== '全部' && r.mode !== mode) return false;
    if (hideEmpty && r.players <= 0) return false;
    if (hideFull && r.maxPlayers > 0 && r.players >= r.maxPlayers) return false;
    if (noPassword && r.password) return false;
    if (lowPing && (r.ping === null || r.ping > 80)) return false;

    // 1. 原生 sv_tags 标签过滤（兼容逗号/空格多标签组合，复用预计算小写缓存支撑 20,000+ 行毫秒检索）
    const rawTags = tagFilter.trim().toLowerCase();
    if (rawTags) {
      const wantedTags = rawTags.split(/[,，\s]+/).filter(Boolean);
      const tagBlob = r._tagBlob ?? `${r.tags.join(' ')} ${r.gameDesc} ${r.name} ${r.modeId}`.toLowerCase();
      if (!wantedTags.every((wt) => tagBlob.includes(wt))) return false;
    }

    // 2. 突破游戏内限制的全字段自由搜索（名称 / 游戏列 / 中文战役名 / 地图代码 / IP:端口 / 标签）
    const kw = q.trim().toLowerCase();
    if (!kw) return true;
    const haystack = r._searchBlob ?? `${r.name} ${r.gameDesc} ${r.campName} ${r.map} ${r.connectAddr} ${r.addr} ${r.tags.join(' ')} ${r.mode}`.toLowerCase();
    return kw.split(/\s+/).every((part) => haystack.includes(part));
  }

  function compareUnifiedRows(a: UnifiedRow, b: UnifiedRow): number {
    const mult = sortDir === 'asc' ? 1 : -1;
    // 未响应离线节点始终垫底，不干扰有效排序
    if (a.responded !== b.responded) return Number(b.responded) - Number(a.responded);

    if (sortField === 'players') {
      const diff = (a.players - b.players) * mult;
      if (diff !== 0) return diff;
      return (a.ping ?? 9999) - (b.ping ?? 9999);
    }
    if (sortField === 'ping') {
      const aHas = a.ping !== null;
      const bHas = b.ping !== null;
      if (aHas !== bHas) return aHas ? -1 : 1;
      const diff = ((a.ping ?? 9999) - (b.ping ?? 9999)) * mult;
      if (diff !== 0) return diff;
      return b.players - a.players;
    }
    if (sortField === 'recent') {
      const diff = ((a.lastPlayed ?? 0) - (b.lastPlayed ?? 0)) * mult;
      if (diff !== 0) return diff;
      return b.players - a.players;
    }
    if (sortField === 'game') {
      return mult * zhCollator.compare(a.gameDesc, b.gameDesc) || b.players - a.players;
    }
    if (sortField === 'map') {
      const am = a.campName || a.map;
      const bm = b.campName || b.map;
      return mult * zhCollator.compare(am, bm) || b.players - a.players;
    }
    return mult * zhCollator.compare(a.name, b.name) || (a.ping ?? 9999) - (b.ping ?? 9999);
  }

  const isStreamingTab = $derived(
    !selectedPartner && streaming && (browserTab === 'internet' || browserTab === 'custom' || browserTab === 'favorites'),
  );

  const unifiedSortedRows = $derived.by((): UnifiedRow[] => {
    const filtered = rawTabPool.filter(matchRow);
    // 流式扫描途中锁定已上屏行顺序（仅把未响应离线行置底），杜绝鼠标瞄准点击时列表乱跳；扫描完成瞬间自动全局汇总排序
    if (isStreamingTab) {
      const online: UnifiedRow[] = [];
      const offline: UnifiedRow[] = [];
      for (const r of filtered) {
        if (r.responded) online.push(r);
        else offline.push(r);
      }
      return online.length === filtered.length ? filtered : [...online, ...offline];
    }
    return [...filtered].sort(compareUnifiedRows);
  });

  const scanProgressPct = $derived.by((): number => {
    if (!streaming) return 0;
    const dirPct = Math.min(96, Math.round((onlineTotal / 20500) * 100));
    const udpPct =
      scanProgress.probeTotal > 0 ? Math.min(45, Math.round((scanProgress.probed / scanProgress.probeTotal) * 45)) : 8;
    return Math.min(96, Math.max(8, dirPct, udpPct));
  });

  const visibleRows = $derived(unifiedSortedRows.slice(0, renderLimit));
  const onlineTotal = $derived(rawTabPool.filter((r) => r.responded).length);
  const activePlayersTotal = $derived(rawTabPool.reduce((n, r) => n + (r.responded ? r.players : 0), 0));

  // 可视区本机按需补测延迟（100% 由玩家本机电脑直接发 UDP 测延迟，不占用我们任何后端服务器性能）
  let visibleProbeBusy = false;
  $effect(() => {
    if (!discovery || (streaming && !q.trim() && !tagFilter.trim() && discovery.internet.length < 1200)) return;
    if (browserTab === 'collections' || browserTab === 'friends') return;
    const candidates: string[] = [];
    for (const r of visibleRows) {
      if (r.responded && r.ping === null && !probedVisibleAddrs.has(r.addr)) {
        candidates.push(r.addr);
        if (candidates.length >= 48) break;
      }
    }
    if (!candidates.length || visibleProbeBusy) return;

    const timer = setTimeout(async () => {
      if (visibleProbeBusy) return;
      visibleProbeBusy = true;
      for (const a of candidates) probedVisibleAddrs.add(a);
      try {
        const liveRows = await serverApi.probePings(candidates);
        if (liveRows.length && discovery) {
          const byConn = new Map(liveRows.map((x) => [x.connectAddr, x]));
          const byAddr = new Map(liveRows.map((x) => [x.addr, x]));
          for (const lr of liveRows) {
            const k = lr.connectAddr || lr.addr;
            for (const m of [streamInternetMap, streamCustomMap, streamFavMap]) {
              if (m.has(k)) {
                const prev = m.get(k)!;
                m.set(k, {
                  ...prev,
                  ...lr,
                  ...(prev.lastPlayed ? { lastPlayed: prev.lastPlayed } : {}),
                  ...(prev.steamFavorite ? { steamFavorite: true } : {}),
                });
              }
            }
          }
          const patchArr = (arr: DiscoveredServer[]) =>
            arr.map((it) => {
              const hit = byConn.get(it.connectAddr) ?? byAddr.get(it.addr);
              if (!hit) return it;
              return {
                ...it,
                ...hit,
                ...(it.lastPlayed ? { lastPlayed: it.lastPlayed } : {}),
                ...(it.steamFavorite ? { steamFavorite: true } : {}),
              };
            });
          discovery = {
            ...discovery,
            internet: patchArr(discovery.internet),
            custom: patchArr(discovery.custom),
            favorites: patchArr(discovery.favorites),
            history: patchArr(discovery.history),
          };
        }
      } catch {
        // ignore transient local UDP errors
      } finally {
        visibleProbeBusy = false;
      }
    }, 240);

    return () => clearTimeout(timer);
  });

  // ---------- 操作：收藏、连接、快速加入 ----------
  async function toggleRowStar(r: UnifiedRow) {
    if (starringAddr) return;
    starringAddr = r.addr;
    try {
      const existing = findSavedAddr(r.addr, r.connectAddr);
      if (existing) {
        await app.toggleFavorite(existing.id);
      } else {
        await serverApi.favoriteDiscovered(r.addr, r.connectAddr, '');
        await app.refresh();
        app.toast(`已加入收藏 · ${r.name}`);
      }
      if (
        activeInspectRow &&
        (activeInspectRow.addr === r.addr || activeInspectRow.connectAddr === r.connectAddr)
      ) {
        const latestSaved = findSavedAddr(r.addr, r.connectAddr);
        activeInspectRow = {
          ...activeInspectRow,
          savedId: latestSaved?.id,
          starred: latestSaved ? latestSaved.favorite : !r.starred,
        };
      }
    } catch (e) {
      app.toast(errorText(e));
    } finally {
      starringAddr = '';
    }
  }

  function toServerModel(r: UnifiedRow): Server {
    const saved = findSavedAddr(r.addr, r.connectAddr);
    if (saved && saved.status === 'online') return saved;
    return {
      id: saved?.id ?? `live:${r.addr}`,
      name: r.name,
      addr: r.addr,
      connectAddr: r.connectAddr,
      map: r.map,
      mode: r.mode,
      modeId: r.modeId,
      gameDesc: r.gameDesc,
      players: r.responded ? r.players : null,
      maxPlayers: r.responded ? r.maxPlayers : null,
      bots: r.bots,
      ping: r.ping,
      tags: r.tags,
      vac: r.vac,
      password: r.password,
      favorite: r.starred,
      status: r.responded ? 'online' : 'timeout',
      checkedAt: discovery?.refreshedAt ?? null,
      lastSeen: r.lastPlayed ? new Date(r.lastPlayed * 1000).toISOString() : null,
      error: r.responded ? '' : '当前未响应 A2S 探测',
      label: saved?.label ?? '',
      gamePort: null,
      lastPlayed: r.lastPlayed,
    };
  }

  function connectRow(r: UnifiedRow) {
    const sv = toServerModel(r);
    if (app.launchState === 'running' || (r.vac && app.insecureLaunch) || !r.responded) {
      void app.copyServer(sv);
      return;
    }
    void app.connectServer(sv.id, sv);
  }

  function quickJoinCurrent() {
    const best = unifiedSortedRows
      .filter((s) => s.responded && !s.password && s.maxPlayers > 0 && s.players < s.maxPlayers)
      .sort((a, b) => b.players - a.players || (a.ping ?? 9999) - (b.ping ?? 9999))[0];
    if (!best) {
      app.toast('当前筛选结果里没有在线、有空位且无密码的服务器');
      return;
    }
    connectRow(best);
  }

  const pingTone = (ping: number | null, live: boolean): 'emerald' | 'amber' | 'coral' | 'none' =>
    !live || ping === null ? 'none' : ping <= 65 ? 'emerald' : ping <= 115 ? 'amber' : 'coral';

  function formatDuration(sec: number): string {
    const s = Math.max(0, Math.round(sec));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const remS = s % 60;
    if (m < 60) return `${m}m ${String(remS).padStart(2, '0')}s`;
    const h = Math.floor(m / 60);
    const remM = m % 60;
    return `${h}h ${String(remM).padStart(2, '0')}m`;
  }

  function formatLastPlayed(ts?: number): string {
    if (!ts) return '—';
    const diffMin = Math.max(0, Math.round((Date.now() - ts * 1000) / 60000));
    if (diffMin < 1) return '刚刚';
    if (diffMin < 60) return `${diffMin} 分钟前`;
    if (diffMin < 1440) return `${Math.round(diffMin / 60)} 小时前`;
    if (diffMin < 43200) return `${Math.round(diffMin / 1440)} 天前`;
    const d = new Date(ts * 1000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // ---------- 我的合集管理（新建合集、手动添加 IP、右键菜单） ----------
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

  type Edit = { kind: 'group' | 'new-group' | 'server'; id?: string } | null;
  let edit = $state<Edit>(null);
  let editValue = $state('');
  function startEdit(next: NonNullable<Edit>, value: string) { edit = next; editValue = value; }
  function commitEdit() {
    if (!edit) return;
    const v = editValue.trim();
    const e = edit;
    edit = null;
    if (e.kind === 'server' && e.id) void app.renameServer(e.id, v);
    else if (!v) return;
    else if (e.kind === 'group' && e.id) app.renameServerGroup(e.id, v);
    else if (e.kind === 'new-group') { const g = app.createServerGroup(v); if (g) view = g.id; }
  }
  function onEditKey(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === 'Enter') commitEdit();
    if (e.key === 'Escape') edit = null;
  }
  function focusInput(node: HTMLInputElement) { node.focus(); node.select(); }

  function rowMenuItems(r: UnifiedRow): MenuItem[] {
    const copyMode = app.launchState === 'running' || (r.vac && app.insecureLaunch) || !r.responded;
    const items: MenuItem[] = [
      { label: '查看服务器与在线玩家详情', icon: Users, run: () => void inspectRow(r) },
      copyMode
        ? { label: `复制 connect ${r.connectAddr}`, icon: Copy, run: () => void app.copyText(`connect ${r.connectAddr}`, '已复制连接命令') }
        : { label: '启动并直连进入服务器', icon: Play, run: () => connectRow(r) },
      { label: '复制 connect 连接命令', icon: Copy, run: () => void app.copyText(`connect ${r.connectAddr}`, '已复制连接命令') },
      { label: '复制 IP:端口', run: () => void app.copyText(r.connectAddr, '已复制服务器地址') },
      { kind: 'sep' },
      { label: r.starred ? '取消收藏' : '加入收藏', icon: Star, run: () => void toggleRowStar(r) },
    ];
    if (r.savedId) {
      const sid = r.savedId;
      const sv = app.servers.find((x) => x.id === sid);
      if (sv) {
        items.push({
          label: '移动到合集',
          icon: FolderInput,
          items: [
            ...app.serverLayout.groups.map((g): MenuItem => ({
              label: g.name,
              current: app.serverPlace.get(sid)?.group === g.id,
              run: () => app.moveServers([sid], g.id),
            })),
            { label: '未分组', current: app.serverPlace.get(sid)?.group === LOOSE, run: () => app.moveServers([sid], LOOSE) },
          ],
        });
        items.push({ label: '编辑自定义备注', icon: Pencil, run: () => startEdit({ kind: 'server', id: sid }, sv.label) });
        items.push({ kind: 'sep' });
        items.push({ label: '从我的合集移除', icon: Trash2, danger: true, run: () => void app.removeServers([sid]) });
      }
    }
    return items;
  }

  function groupMenuItems(gid: string): MenuItem[] {
    const sec = app.serverSection(gid);
    const g = app.serverGroup(gid);
    if (!sec || !g) return [];
    return [
      { label: '重命名合集', icon: Pencil, run: () => startEdit({ kind: 'group', id: gid }, g.name) },
      { kind: 'sep' },
      { label: '删除合集（服务器保留在未分组）', icon: Trash2, danger: true, run: () => app.deleteServerGroup(gid) },
    ];
  }

  // 手动添加 IP 表单
  const HOST = String.raw`(?:\d{1,3}(?:\.\d{1,3}){3}|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)`;
  const HOSTPORT = new RegExp(`${HOST}:\\d{1,5}(?:-\\d{1,5})?`, 'gi');
  const BARE = new RegExp(`^${HOST}$`, 'i');
  function parseAddresses(text: string) {
    const list: string[] = [];
    for (const raw of text.split(/[\r\n,;，；]+/)) {
      const line = raw.trim();
      if (!line) continue;
      let found = [...line.matchAll(/connect\s+([^\s;"']+)/gi)].map((m) => m[1]);
      if (!found.length) found = line.match(HOSTPORT) ?? [];
      if (!found.length && BARE.test(line)) found = [line];
      for (const a of found) {
        const r = a.match(/^(.+):(\d{1,5})-(\d{1,5})$/);
        if (!r) { list.push(a); continue; }
        const from = +r[2], to = +r[3];
        if (to >= from && to - from < 32) for (let p = from; p <= to; p++) list.push(`${r[1]}:${p}`);
      }
    }
    return [...new Set(list)];
  }
  let addOpen = $state(false);
  let address = $state('');
  let targetGroup = $state<string>(LOOSE);
  let adding = $state(false);
  let formError = $state('');
  let addressInput = $state<HTMLInputElement>();

  async function toggleAddBar() {
    addOpen = !addOpen;
    if (addOpen) {
      await tick();
      addressInput?.focus();
    }
  }

  async function submitAddIp() {
    const list = parseAddresses(address);
    const targets = list.length ? list : [address.trim()];
    if (adding || !targets[0]) return;
    adding = true;
    formError = '';
    const { added, failed } = await app.addServers(targets, { groupId: group ? group.id : targetGroup });
    adding = false;
    if (failed.length) {
      formError = failed[0].message;
    } else {
      address = '';
      addOpen = false;
      browserTab = 'collections';
      if (added.length) app.toast(`已添加 ${added.length} 台服务器到我的合集`);
    }
  }

  function handleRefreshCurrent() {
    if (browserTab === 'collections') void app.refreshServers();
    else if (browserTab === 'friends') void refreshFriends();
    else if (selectedPartner?.ips?.length) void probePartnerIps(selectedPartner.ips);
    else void refreshDiscovery(true);
    if (activeInspectRow) void inspectRow(activeInspectRow, true);
  }

  function resetAllFilters() {
    const resumeFull = Boolean(selectedPartnerId && (fullScanAbortedForPartner || !discovery || discovery.internet.length < 500));
    q = '';
    tagFilter = '';
    selectedPartnerId = '';
    mode = '全部';
    hideEmpty = false;
    hideFull = false;
    noPassword = false;
    lowPing = false;
    if (resumeFull) {
      fullScanAbortedForPartner = false;
      void refreshDiscovery(true);
    }
  }

  function onWindowKeydown(e: KeyboardEvent) {
    if (uiMode === 'camp') return;
    if (e.key === 'Escape' && activeInspectRow && !menu && !app.confirmation) {
      e.preventDefault();
      closeInspector();
    }
  }

  onMount(() => {
    void serverPresets.load().then(() => {
      const allPartnerIps = serverPresets.partnerServers.flatMap((p) => p.ips ?? []);
      if (allPartnerIps.length) void probePartnerIps(allPartnerIps);
    });
    const offProgress = onBridgeEvent((event) => {
      if (event.type === 'servers_discover_progress') {
        handleDiscoverProgress(event as ServerDiscoverProgressEvent);
      }
    });
    void refreshDiscovery(false);
    void refreshFriends();
    void app.refreshServers();
    const timer = setInterval(() => {
      if (windowState.suspended || app.game?.running || document.visibilityState !== 'visible') return;
      if (autoRefresh) handleRefreshCurrent();
    }, 30000);
    return () => {
      offProgress();
      clearInterval(timer);
    };
  });
</script>

<svelte:window onkeydown={onWindowKeydown} />

{#if uiMode === 'camp'}
  <CampServersPage onSwitchClassic={() => (uiMode = 'classic')} onOpenViewPicker={() => (viewPickerOpen = true)} />
{:else}
<section class="servers-hub" aria-label="求生之路 2 原生同源服务器浏览器">
  <!-- 顶部六大来源导航条 -->
  <div class="top-island">
    <i class="beam-top" aria-hidden="true"></i>
    <div class="cat-bar" role="tablist" aria-label="服务器目录分类">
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
        {#if friendRows.filter((r) => r.addr).length}<i class="cnt live mono">{friendRows.filter((r) => r.addr).length}</i>{/if}
      </button>
      <span class="cat-sep" aria-hidden="true"></span>
      <button role="tab" aria-selected={browserTab === 'collections'} class="cat-tab" class:on={browserTab === 'collections'} data-sfx="tab" onclick={() => (browserTab = 'collections')}>
        <Folder size={14} /><span>我的合集</span>
        <i class="cnt mono">{app.servers.length}</i>
      </button>
    </div>

    <div class="top-right-ops">
      <span class="emerald-status" class:scanning={discovering || partnerProbing || app.serversRefreshing}>
        <i class="breath"></i>
        {#if selectedPartner}
          {selectedPartner.label} · {unifiedSortedRows.length} 台在线 · {unifiedSortedRows.reduce((n, r) => n + (r.responded ? r.players : 0), 0)} 名玩家
        {:else if streaming && onlineTotal > 0}
          实时刷出 {onlineTotal} 台 · 测速 {scanProgress.probed}/{scanProgress.probeTotal || '…'} · {activePlayersTotal} 人
        {:else if discovering || app.serversRefreshing}
          正在发起原生服务器扫描…
        {:else}
          {onlineTotal} 台在线 · {activePlayersTotal} 名玩家
        {/if}
      </span>
      <LaunchMode />
      <button class="btn tonal sm-h" title="切换至 3D 篝火营地服务器视图" data-sfx="tab" onclick={() => (uiMode = 'camp')}>
        <Tent size={13} />篝火营地
      </button>
      <button class="btn sm-h" title="配置进入服务器页时的默认显示视图" data-sfx="open" onclick={() => (viewPickerOpen = true)}>
        默认视图
      </button>
      <button class="btn primary sm-h" onclick={quickJoinCurrent} disabled={!unifiedSortedRows.length}>
        <Zap size={13} />快速加入
      </button>
      <button class="btn sm-h" onclick={handleRefreshCurrent} disabled={discovering || partnerProbing || app.serversRefreshing}>
        <RefreshCw size={13} class={discovering || partnerProbing || app.serversRefreshing ? 'spin' : ''} />
        {discovering || partnerProbing || app.serversRefreshing ? '刷新中' : '刷新'}
      </button>
      <button class="btn tonal sm-h" class:on={addOpen} onclick={toggleAddBar}>
        {#if addOpen}<ChevronUp size={13} />收起{:else}<Plus size={13} />添加 IP{/if}
      </button>
    </div>
  </div>

  {#if addOpen}
    <form class="add-bar" onsubmit={(e) => { e.preventDefault(); void submitAddIp(); }}>
      <input
        bind:this={addressInput}
        bind:value={address}
        class="add-input mono"
        placeholder="输入 IP:端口、端口段（如 1.2.3.4:27015-27020）或 connect 命令收藏至我的合集…"
      />
      {#if app.serverLayout.groups.length}
        <span class="pick">
          <select aria-label="目标合集" bind:value={targetGroup}>
            <option value={LOOSE}>未分组</option>
            {#each app.serverLayout.groups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
          </select>
          <ChevronDown size={13} />
        </span>
      {/if}
      <button class="btn primary sm-h" type="submit" disabled={adding || !address.trim()}>
        <Plus size={13} />{adding ? '添加中…' : '保存服务器'}
      </button>
      {#if formError}<span class="err-inline">{formError}</span>{/if}
    </form>
  {/if}

  <!-- 双重检索栏：自由名称搜索（突破游戏内限制） + 原生 openserverbrowser 标签过滤 + 快捷人数正倒序 -->
  <div class="filter-island">
    <div class="filter-row-1">
      <label class="search-wide" title="突破游戏原生浏览器仅限标签的限制：可直接输入任意服务器名称关键字、地图中文名或 IP 搜索">
        <Search size={14} />
        <input
          aria-label="搜索服务器名称、地图或地址"
          placeholder="搜任意字直达服名（如 广州入口 / 黑喵 / 天域 / Anne / PureCoop / 10特）、中文地图或 IP…"
          bind:value={q}
        />
        {#if q}<button class="clear" type="button" aria-label="清空名称搜索" onclick={() => (q = '')}><X size={13} /></button>{/if}
      </label>

      <label class="tag-input-box" title="对应求生之路 2 openserverbrowser 原生标签过滤（支持逗号分隔多标签）">
        <Tag size={13} />
        <input
          aria-label="按原生标签过滤"
          placeholder="原生标签过滤 (如 coop,gravity)"
          bind:value={tagFilter}
        />
        {#if tagFilter}<button class="clear" type="button" aria-label="清空标签" onclick={() => (tagFilter = '')}><X size={12} /></button>{/if}
      </label>

      <span class="pick">
        <select aria-label="游戏模式" bind:value={mode}>
          {#each modes as m (m)}<option value={m}>{m === '全部' ? '全部模式' : m}</option>{/each}
        </select>
        <ChevronDown size={13} />
      </span>

      <button class="chip" class:on={hideEmpty} aria-pressed={hideEmpty} onclick={() => (hideEmpty = !hideEmpty)}>有人在玩</button>
      <button class="chip" class:on={hideFull} aria-pressed={hideFull} onclick={() => (hideFull = !hideFull)}>未满员</button>
      <button class="chip" class:on={noPassword} aria-pressed={noPassword} onclick={() => (noPassword = !noPassword)}>无密码</button>
      <button class="chip" class:on={lowPing} aria-pressed={lowPing} onclick={() => (lowPing = !lowPing)}>≤80ms</button>

      <span class="grow"></span>

      <!-- 一键在线人数 / 延迟 正序与倒序切换按钮 -->
      <button
        type="button"
        class="sort-pill"
        class:on={sortField === 'players'}
        title="点击切换在线人数从多到少（倒序）或从少到多（正序）"
        onclick={() => toggleSort('players')}
      >
        <Users size={12} />
        <span>在线人数</span>
        {#if sortField === 'players'}
          {#if sortDir === 'desc'}<ArrowDown size={12} />{:else}<ArrowUp size={12} />{/if}
        {:else}
          <ArrowUpDown size={11} />
        {/if}
      </button>

      <button
        type="button"
        class="sort-pill"
        class:on={sortField === 'ping'}
        title="点击切换延迟从低到高（正序）或从高到低（倒序）"
        onclick={() => toggleSort('ping')}
      >
        <span>延迟</span>
        {#if sortField === 'ping'}
          {#if sortDir === 'asc'}<ArrowUp size={12} />{:else}<ArrowDown size={12} />{/if}
        {:else}
          <ArrowUpDown size={11} />
        {/if}
      </button>

      <span class="auto" title="每 30 秒自动刷新列表">
        <Toggle on={autoRefresh} onchange={() => (autoRefresh = !autoRefresh)} label="每 30 秒自动刷新" />30s
      </span>
    </div>

    <div class="tag-pills">
      {#each nativeTagChips as tc (tc.tag || 'all')}
        {@const active = tc.tag === '' ? !tagFilter.trim() : tagFilter.trim().toLowerCase() === tc.tag.toLowerCase()}
        <button type="button" class="tpill" class:on={active} onclick={() => toggleTagChip(tc.tag)}>{tc.label}</button>
      {/each}

      {#if q || tagFilter || selectedPartnerId || mode !== '全部' || hideEmpty || hideFull || noPassword || lowPing}
        <button type="button" class="reset-link" onclick={resetAllFilters}>重置全部筛选</button>
      {/if}
      <span class="match-count mono">
        {#if selectedPartner}
          显示 {visibleRows.length} / {unifiedSortedRows.length} 台
        {:else if isStreamingTab}
          实时刷出中（防跳行锁定，扫完自动汇总排序） · 显示 {visibleRows.length} / {unifiedSortedRows.length} 台
        {:else}
          显示 {visibleRows.length} / 匹配 {unifiedSortedRows.length} 台（总池 {rawTabPool.length}）
        {/if}
      </span>
    </div>
    {#if serverPresets.partnerServers.length > 0}
      <div class="partner-pills">
        <span class="partner-lbl">🔥 合作群服</span>
        {#each serverPresets.partnerServers as p (p.id)}
          {@const active = selectedPartnerId === p.id}
          {@const hitCount = rawTabPool.reduce((n, r) => n + (matchesPartnerPreset(r, p) ? 1 : 0), 0)}
          <button
            type="button"
            class="ppill"
            class:on={active}
            title={p.note || (p.qq_group ? `QQ群：${p.qq_group}` : `一键筛选「${p.label}」全部在线服务器`)}
            onclick={() => togglePartnerPreset(p)}
          >
            <span>{p.label}</span>
            {#if hitCount > 0}<i class="pcnt mono">{hitCount}</i>{/if}
          </button>
        {/each}
      </div>
    {/if}
    {#if streaming && !selectedPartner}
      <div class="stream-track" aria-hidden="true">
        <i class="stream-fill" style:width={`${scanProgressPct}%`}></i>
      </div>
    {/if}
  </div>

  <!-- 主体区：左侧（仅在「我的合集」显示分组侧栏） + 纯无图高帧率列表 + 右侧实时玩家详情悬浮抽屉 -->
  <div class="stage-wrap">
    {#if browserTab === 'collections'}
      <aside class="side">
        <div class="group">
          <div class="gh"><span class="section-label">我的列表</span></div>
          <button type="button" class="item" class:on={view === ALL} onclick={() => (view = ALL)}>
            <span class="lic"><Layers size={13} /></span><span class="nm">全部已存</span><span class="mono n">{app.servers.length}</span>
          </button>
          <button type="button" class="item" class:on={view === FAV} onclick={() => (view = FAV)}>
            <span class="lic"><Star size={13} /></span><span class="nm">星标收藏</span><span class="mono n">{app.servers.filter((s) => s.favorite).length}</span>
          </button>
        </div>

        <div class="group">
          <div class="gh">
            <span class="section-label">自建合集</span>
            <button class="icon-btn" title="新建合集" onclick={() => startEdit({ kind: 'new-group' }, app.freshServerGroupName())}><Plus size={14} /></button>
          </div>
          {#each app.serverSections.filter((s) => !s.loose) as sec (sec.id)}
            {#if edit?.kind === 'group' && edit.id === sec.id}
              <input class="inline" bind:value={editValue} maxlength={40} onkeydown={onEditKey} onblur={commitEdit} use:focusInput />
            {:else}
              <div class="item" class:on={view === sec.id} role="button" tabindex="0" onclick={() => (view = sec.id)} onkeydown={(e) => e.key === 'Enter' && (view = sec.id)} oncontextmenu={(e) => menuAt(e, groupMenuItems(sec.id))}>
                <span class="lic group-icon"><Folder size={13} /></span>
                <span class="nm">{sec.name}</span>
                <span class="mono n">{sec.servers.length}</span>
                <button class="icon-btn group-menu" type="button" onclick={(e) => { e.stopPropagation(); menuBelow(e.currentTarget, groupMenuItems(sec.id)); }}><Ellipsis size={14} /></button>
              </div>
            {/if}
          {/each}
          {#if edit?.kind === 'new-group'}
            <input class="inline" bind:value={editValue} maxlength={40} onkeydown={onEditKey} onblur={commitEdit} use:focusInput />
          {/if}
          <button type="button" class="item loose" class:on={view === LOOSE} onclick={() => (view = LOOSE)}>
            <span class="lic"><Inbox size={13} /></span><span class="nm">未分组</span><span class="mono n">{app.serverSection(LOOSE)?.servers.length ?? 0}</span>
          </button>
        </div>
      </aside>
    {/if}

    <div class="table-container" bind:this={tableScroller} onscroll={onTableScroll}>
      {#if discoverErr && browserTab !== 'collections'}
        <div class="empty-state">
          <p>{discoverErr}</p>
          <button class="btn tonal" onclick={() => refreshDiscovery(true)}>重新连接</button>
        </div>
      {:else if discovering && !rawTabPool.length && browserTab !== 'collections' && browserTab !== 'friends'}
        <div class="empty-state">
          <span class="orb"><ServerIcon size={24} /></span>
          <h3>正在实时连接求生之路 2 服务器…</h3>
          <p>首屏低延迟服务器即将逐批刷出，扫描途中即可随时点看服内玩家或直连进服</p>
          <SafehouseTip variant="inline" intervalMs={7500} />
        </div>
      {:else if !unifiedSortedRows.length}
        <div class="empty-state">
          <span class="orb"><ServerIcon size={24} /></span>
          <h3>
            {#if discovering && browserTab !== 'collections' && browserTab !== 'friends'}
              正在实时扫描符合筛选条件的服务器（已刷出 {rawTabPool.length} 台）…
            {:else if rawTabPool.length}
              没有匹配当前搜索词或标签的服务器
            {:else if browserTab === 'collections'}
              {customGroup ? `合集「${customGroup.name}」还没有服务器` : '我的合集还没有保存服务器'}
            {:else if browserTab === 'friends'}
              当前没有 Steam 好友在可直连的求生之路 2 服务器中
            {:else}
              暂未读取到服务器列表
            {/if}
          </h3>
          {#if rawTabPool.length && !discovering}
            <button class="btn tonal" onclick={resetAllFilters}>清除筛选条件</button>
          {/if}
        </div>
      {:else}
        <table class="srv-table">
          <thead>
            <tr>
              <th class="c-fav" aria-label="收藏"></th>
              <th class="c-name sortable-th" onclick={() => toggleSort('name')}>
                <button type="button" class="th-sort" class:active={sortField === 'name'}>
                  <span>服务器名称</span>
                  {#if sortField === 'name'}
                    {#if sortDir === 'asc'}<ArrowUp size={12} />{:else}<ArrowDown size={12} />{/if}
                  {:else}<ArrowUpDown size={11} class="dim-ic" />{/if}
                </button>
              </th>
              <th class="c-game sortable-th" onclick={() => toggleSort('game')}>
                <button type="button" class="th-sort" class:active={sortField === 'game'}>
                  <span>游戏</span>
                  {#if sortField === 'game'}
                    {#if sortDir === 'asc'}<ArrowUp size={12} />{:else}<ArrowDown size={12} />{/if}
                  {:else}<ArrowUpDown size={11} class="dim-ic" />{/if}
                </button>
              </th>
              <th class="c-players sortable-th" onclick={() => toggleSort('players')}>
                <button type="button" class="th-sort" class:active={sortField === 'players'}>
                  <span>玩家</span>
                  {#if sortField === 'players'}
                    {#if sortDir === 'desc'}<ArrowDown size={12} />{:else}<ArrowUp size={12} />{/if}
                  {:else}<ArrowUpDown size={11} class="dim-ic" />{/if}
                </button>
              </th>
              <th class="c-map sortable-th" onclick={() => toggleSort('map')}>
                <button type="button" class="th-sort" class:active={sortField === 'map'}>
                  <span>地图</span>
                  {#if sortField === 'map'}
                    {#if sortDir === 'asc'}<ArrowUp size={12} />{:else}<ArrowDown size={12} />{/if}
                  {:else}<ArrowUpDown size={11} class="dim-ic" />{/if}
                </button>
              </th>
              <th class="c-tags">标签 (点击标签可过滤)</th>
              {#if browserTab === 'history'}
                <th class="c-recent sortable-th" onclick={() => toggleSort('recent')}>
                  <button type="button" class="th-sort" class:active={sortField === 'recent'}>
                    <span>上次游玩</span>
                    {#if sortField === 'recent'}
                      {#if sortDir === 'desc'}<ArrowDown size={12} />{:else}<ArrowUp size={12} />{/if}
                    {:else}<ArrowUpDown size={11} class="dim-ic" />{/if}
                  </button>
                </th>
              {/if}
              <th class="c-ping sortable-th" onclick={() => toggleSort('ping')}>
                <button type="button" class="th-sort" class:active={sortField === 'ping'}>
                  <span>延迟</span>
                  {#if sortField === 'ping'}
                    {#if sortDir === 'asc'}<ArrowUp size={12} />{:else}<ArrowDown size={12} />{/if}
                  {:else}<ArrowUpDown size={11} class="dim-ic" />{/if}
                </button>
              </th>
              <th class="c-ops">操作</th>
            </tr>
          </thead>

          <tbody>
            {#each visibleRows as r (r.key)}
              {@const live = r.responded}
              {@const isFull = live && r.maxPlayers > 0 && r.players >= r.maxPlayers}
              {@const tone = pingTone(r.ping, live)}
              {@const selected = activeInspectRow?.connectAddr === r.connectAddr}
              {@const copyMode = app.launchState === 'running' || (r.vac && app.insecureLaunch) || !live}
              {@const displayTags = r.tags.filter((t) => t !== 'empty' && t !== 'full' && t !== 'secure' && t !== 'insecure').slice(0, 4)}
              <tr
                class:off={!live}
                class:selected
                onclick={() => void inspectRow(r)}
                ondblclick={() => connectRow(r)}
                oncontextmenu={(e) => menuAt(e, rowMenuItems(r))}
              >
                <td class="c-fav">
                  <button
                    type="button"
                    class="star-btn"
                    class:on={r.starred}
                    title={r.starred ? '取消收藏' : '收藏服务器'}
                    onclick={(e) => { e.stopPropagation(); void toggleRowStar(r); }}
                  >
                    <Star size={13} fill={r.starred ? 'currentColor' : 'none'} />
                  </button>
                </td>

                <td class="c-name">
                  {#if edit?.kind === 'server' && edit.id === r.savedId}
                    <input
                      class="rename-inline"
                      bind:value={editValue}
                      maxlength={80}
                      onclick={(e) => e.stopPropagation()}
                      onkeydown={onEditKey}
                      onblur={commitEdit}
                      use:focusInput
                    />
                  {:else}
                    <div class="name-cell">
                      {#if r.password}<span class="lock-ic" title="需要密码"><Lock size={11} /></span>{/if}
                      {#if r.vac}<span class="vac-pill" title="VAC 反作弊保护">VAC</span>{/if}
                      <span class="srv-title" title={`${r.name}\nconnect ${r.connectAddr}`}>{r.name}</span>
                    </div>
                  {/if}
                </td>

                <td class="c-game">
                  <span class="game-txt" title={r.gameDesc}>{r.gameDesc}</span>
                </td>

                <td class="c-players mono">
                  {#if live}
                    <div class="p-cell">
                      <span class="p-text" class:populated={r.players > 0 && !isFull} class:full={isFull}>
                        <b>{r.players}</b>/{r.maxPlayers || '—'}
                      </span>
                      {#if r.maxPlayers > 0}
                        <span class="p-bar" aria-hidden="true">
                          <i
                            class:full={isFull}
                            class:warm={!isFull && r.players / r.maxPlayers >= 0.75}
                            style:width={`${Math.min(100, (r.players / r.maxPlayers) * 100)}%`}
                          ></i>
                        </span>
                      {/if}
                    </div>
                  {:else}
                    <span class="dim">—</span>
                  {/if}
                </td>

                <td class="c-map">
                  {#if r.campName}
                    <span class="camp-txt" title={`${r.campName} (${r.map})`}>{r.campName}</span>
                    <small class="map-sub mono">{r.map}</small>
                  {:else}
                    <span class="mono map-raw" title={r.map || r.connectAddr}>{r.map || r.connectAddr}</span>
                  {/if}
                </td>

                <td class="c-tags">
                  <div class="tags-wrap">
                    {#each displayTags as t, tidx (`${tidx}:${t}`)}
                      <button
                        type="button"
                        class="tchip mono"
                        class:on={tagFilter.trim().toLowerCase() === t.toLowerCase()}
                        title={`点击按标签 ${t} 筛选`}
                        onclick={(e) => { e.stopPropagation(); toggleTagChip(t); }}
                      >
                        {t}
                      </button>
                    {/each}
                  </div>
                </td>

                {#if browserTab === 'history'}
                  <td class="c-recent mono">{formatLastPlayed(r.lastPlayed)}</td>
                {/if}

                <td class="c-ping">
                  {#if live && r.ping !== null}
                    <span class="ping-pill mono {tone}">
                      <i class="pdot"></i>{r.ping} ms
                    </span>
                  {:else if live}
                    <span class="ping-pill mono">待测</span>
                  {:else}
                    <span class="ping-pill mono off">离线</span>
                  {/if}
                </td>

                <td class="c-ops" onclick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    class="act-ic"
                    class:on={selected}
                    title="查看服务器内在线玩家详细状态"
                    onclick={() => void inspectRow(r)}
                  >
                    <Eye size={13} />
                  </button>
                  <button
                    type="button"
                    class="act-ic"
                    title={`复制 connect ${r.connectAddr}`}
                    onclick={() => void app.copyText(`connect ${r.connectAddr}`, '已复制连接命令')}
                  >
                    <Copy size={12} />
                  </button>
                  <button
                    type="button"
                    class="join-btn"
                    title={copyMode ? `复制 connect ${r.connectAddr}` : '启动并直连进入服务器'}
                    onclick={() => connectRow(r)}
                  >
                    {copyMode ? '复制' : '连接'}
                  </button>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>

        {#if renderLimit < unifiedSortedRows.length}
          <div class="more-bar">
            <button type="button" class="btn sm ghost" onclick={() => (renderLimit += PAGE_STEP)}>
              继续加载剩余 {unifiedSortedRows.length - renderLimit} 台服务器…
            </button>
          </div>
        {/if}
      {/if}
    </div>

    <!-- 右侧液态玻璃悬浮抽屉：查看服务器内玩家详细状态（脱离文档流零抖动，Curtain Reveal 缓出展开） -->
    {#if activeInspectRow}
      {@const row = activeInspectRow}
      {@const info = inspection}
      {@const live = info ? info.status === 'online' : row.responded}
      {@const playersCount = info?.players ?? row.players}
      {@const maxCount = info?.maxPlayers ?? row.maxPlayers}
      {@const botsCount = info?.bots ?? row.bots}
      {@const curPing = info?.ping ?? row.ping}
      {@const curMap = info?.map || row.map}
      {@const curCamp = curMap ? campaignOf(curMap)?.name ?? '' : ''}
      {@const curTags = dedupeTags(info?.tags?.length ? info.tags : row.tags)}
      {@const tone = pingTone(curPing, live)}
      {@const copyMode = app.launchState === 'running' || ((info?.vac ?? row.vac) && app.insecureLaunch) || !live}
      <aside class="inspector-drawer" aria-label="服务器与在线玩家实时详情">
        <i class="beam-top" aria-hidden="true"></i>

        <header class="insp-head">
          <div class="insp-title-wrap">
            <div class="insp-badges">
              <span class="g-badge">{info?.gameDesc || row.gameDesc}</span>
              {#if info?.difficulty}<span class="d-badge">{info.difficulty}</span>{/if}
              {#if curPing !== null}
                <span class="ping-pill mono {tone}"><i class="pdot"></i>{curPing} ms</span>
              {/if}
            </div>
            <h3 title={info?.name || row.name}>{info?.name || row.name}</h3>
          </div>
          <button type="button" class="close-btn" aria-label="关闭详情面板" onclick={closeInspector}><X size={15} /></button>
        </header>

        <div class="insp-kpis">
          <div class="kpi">
            <span>当前在线</span>
            <b class="mono">{playersCount} / {maxCount || '—'}{#if botsCount} <small>(+{botsCount} Bot)</small>{/if}</b>
          </div>
          <div class="kpi">
            <span>当前地图</span>
            <b title={curMap}>{curCamp || curMap || '未知'}</b>
            {#if curCamp && curMap}<small class="mono">{curMap}</small>{/if}
          </div>
          <div class="kpi wide">
            <span>直连地址</span>
            <div class="addr-row">
              <code class="mono">connect {info?.connectAddr || row.connectAddr}</code>
              <button
                type="button"
                class="mini-copy"
                onclick={() => void app.copyText(`connect ${info?.connectAddr || row.connectAddr}`, '已复制连接命令')}
              >
                <Copy size={11} />复制
              </button>
            </div>
          </div>
        </div>

        <div class="roster-head">
          <div class="rh-left">
            <Users size={14} />
            <strong>服务器内玩家实时状态</strong>
            {#if info?.playerList}<span class="cnt mono">{info.playerList.length}</span>{/if}
          </div>
          <div class="rh-ops">
            <label class="watch-toggle" title="每 5 秒自动刷新该服务器人数与玩家状态，方便满员服盯空位">
              <input type="checkbox" bind:checked={watchLive} />
              <span>5s 盯服</span>
            </label>
            <button
              type="button"
              class="mini-refresh"
              disabled={inspecting}
              onclick={() => void inspectRow(row, true)}
              title="立即刷新玩家列表"
            >
              <RefreshCw size={12} class={inspecting ? 'spin' : ''} />
            </button>
          </div>
        </div>

        <div class="roster-body">
          {#if inspecting && !info}
            <p class="insp-hint">正在向服务器请求 A2S_PLAYER 实时玩家名单与得分…</p>
          {:else if info?.status === 'timeout' || info?.status === 'error'}
            <p class="insp-hint warn">{info.error || '服务器暂未响应实时查询，可能是防火墙限制或已离线。'}</p>
          {:else if !sortedPlayers.length}
            <p class="insp-hint">
              {playersCount > 0
                ? '该服务器已开启玩家名单隐私保护或全部为连接中状态。'
                : '当前服务器内暂无真人玩家（空服待入），可直接点击下方连接开房！'}
            </p>
          {:else}
            <table class="player-table">
              <thead>
                <tr>
                  <th class="p-idx">#</th>
                  <th>
                    <button type="button" class="pth" onclick={() => togglePlayerSort('name')}>
                      玩家昵称 {#if playerSortField === 'name'}{playerSortDir === 'asc' ? '▲' : '▼'}{/if}
                    </button>
                  </th>
                  <th class="p-score">
                    <button type="button" class="pth" onclick={() => togglePlayerSort('score')}>
                      得分 {#if playerSortField === 'score'}{playerSortDir === 'desc' ? '▼' : '▲'}{/if}
                    </button>
                  </th>
                  <th class="p-time">
                    <button type="button" class="pth" onclick={() => togglePlayerSort('seconds')}>
                      在线时长 {#if playerSortField === 'seconds'}{playerSortDir === 'desc' ? '▼' : '▲'}{/if}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {#each sortedPlayers as p, idx (`${idx}-${p.name}`)}
                  <tr>
                    <td class="p-idx mono">{idx + 1}</td>
                    <td class="p-nm" title={p.name || '正在载入游戏…'}>
                      {p.name || '正在载入游戏…'}
                    </td>
                    <td class="p-score mono">{p.score}</td>
                    <td class="p-time mono">{formatDuration(p.seconds)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          {/if}

          {#if curTags.length}
            <div class="insp-tags">
              <div class="t-lbl">服务器原生标签 (点击过滤同类服)</div>
              <div class="tags-wrap">
                {#each curTags as t, tidx (`${tidx}:${t}`)}
                  <button type="button" class="tchip mono" onclick={() => toggleTagChip(t)}>{t}</button>
                {/each}
              </div>
            </div>
          {/if}
        </div>

        <footer class="insp-foot">
          <button
            type="button"
            class="btn ghost sm-h"
            onclick={() => void toggleRowStar(row)}
          >
            <Star size={13} fill={row.starred ? 'currentColor' : 'none'} />
            {row.starred ? '已收藏' : '收藏'}
          </button>
          <button
            type="button"
            class="btn primary sm-h go-wide"
            onclick={() => connectRow(row)}
          >
            {#if copyMode}
              <Copy size={13} />复制 connect 命令
            {:else}
              <Play size={13} fill="currentColor" />立即启动并直连
            {/if}
          </button>
        </footer>
      </aside>
    {/if}
  </div>

  <footer class="hub-foot">
    <span>
      单击任意行查看服务器内玩家实时状态 · 双击直接连接 · 点击「玩家 / 延迟 / 名称 / 游戏 / 地图」列头均可切换正序 ▲ 与倒序 ▼
    </span>
    <span>
      {app.launchConfig.mode === 'clean'
        ? '纯净对抗 · 使用 Steam 原版目录'
        : app.insecureLaunch
          ? 'L4N 平台启动 · 当前带 -insecure，VAC 服务器自动复制连接命令'
          : 'L4N 平台启动 · 保持 Steam 在线登录'}
    </span>
  </footer>
</section>

{#if menu}
  <Menu items={menu.items} x={menu.x} y={menu.y} onclose={closeMenu} />
{/if}
{/if}

{#if viewPickerOpen}
  <div class="vp-mask" role="dialog" aria-modal="true" aria-label="选择服务器页默认展示形式">
    <div class="vp-card">
      <div class="vp-head">
        <div>
          <h3>选择进入「服务器」页的默认展示</h3>
          <p>随时可在页面右上角一键切换，或在「设置 → 启动器」里修改默认值。</p>
        </div>
        <button type="button" class="vp-close" aria-label="保持默认经典千服" onclick={dismissViewPicker}><X size={15} /></button>
      </div>
      <div class="vp-grid">
        <button type="button" class="vp-opt" class:active={prefs.serverDefaultView === 'classic'} onclick={() => chooseDefaultView('classic')}>
          <span class="vp-ic"><ServerIcon size={20} /></span>
          <b>经典千服列表（默认）</b>
          <span>零图片高帧率纯列表，原生标签与全字段穿透搜索，一眼扫千服。</span>
        </button>
        <button type="button" class="vp-opt camp" class:active={prefs.serverDefaultView === 'camp'} onclick={() => chooseDefaultView('camp')}>
          <span class="vp-ic"><Tent size={20} /></span>
          <b>3D 篝火营地</b>
          <span>月夜营地实景，每堆篝火是一台在线服，走近围炉看实时玩家。</span>
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .servers-hub {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  /* 顶部导航栏 */
  .top-island {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 10px 18px;
    background: color-mix(in srgb, var(--md-surface) 46%, rgb(10 22 18 / 0.45));
    backdrop-filter: blur(18px);
    border-bottom: 1px solid rgb(255 255 255 / 0.08);
    flex: none;
  }
  .beam-top {
    position: absolute;
    top: 0;
    left: 10%;
    right: 10%;
    height: 1.5px;
    background: linear-gradient(90deg, transparent, rgb(52 211 153 / 0.78), rgb(167 243 208 / 0.92), rgb(52 211 153 / 0.78), transparent);
    pointer-events: none;
  }
  .cat-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 3px;
    padding: 3px;
    border-radius: 13px;
    background: rgb(0 0 0 / 0.24);
    border: 1px solid rgb(255 255 255 / 0.09);
  }
  .cat-tab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 29px;
    padding: 0 10px;
    border-radius: 9px;
    font-size: 12.5px;
    font-weight: 550;
    color: var(--fg-2);
    transition: background 150ms, color 150ms;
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
    height: 15px;
    margin: 0 3px;
    background: rgb(255 255 255 / 0.14);
  }
  .cnt {
    height: 16px;
    padding: 0 5px;
    border-radius: 99px;
    font-size: 10.5px;
    font-style: normal;
    line-height: 16px;
    background: rgb(255 255 255 / 0.09);
  }
  .cnt.live {
    background: #10b981;
    color: #022c22;
    font-weight: 700;
  }

  .top-right-ops {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .sm-h {
    height: 30px;
    padding: 0 11px;
    border-radius: 10px;
    font-size: 12px;
  }
  .emerald-status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 27px;
    padding: 0 10px;
    border-radius: 99px;
    font-size: 12px;
    font-weight: 550;
    color: #a7f3d0;
    background: rgb(16 185 129 / 0.14);
    border: 1px solid rgb(52 211 153 / 0.28);
  }
  .emerald-status.scanning {
    color: #fde68a;
    background: rgb(245 158 11 / 0.16);
    border-color: rgb(251 191 36 / 0.34);
  }
  .emerald-status .breath {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #34d399;
    box-shadow: 0 0 7px #34d399;
    animation: pulseBeat 1.8s ease-in-out infinite;
  }
  .emerald-status.scanning .breath {
    background: #fbbf24;
    box-shadow: 0 0 7px #fbbf24;
  }
  @keyframes pulseBeat {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.4; }
  }

  .add-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 18px;
    background: rgb(0 0 0 / 0.22);
    border-bottom: 1px solid var(--line-soft);
    flex: none;
  }
  .add-input {
    flex: 1;
    height: 31px;
    padding: 0 12px;
    border-radius: 10px;
    border: 1px solid rgb(255 255 255 / 0.12);
    background: rgb(0 0 0 / 0.26);
    font-size: 12.5px;
  }
  .err-inline {
    font-size: 12px;
    color: #fca5a5;
  }

  /* 双检索与快捷标签条 */
  .filter-island {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 8px 18px;
    border-bottom: 1px solid var(--line-soft);
    background: color-mix(in srgb, var(--md-surface) 28%, transparent);
    flex: none;
  }
  .stream-track {
    position: absolute;
    left: 0;
    right: 0;
    bottom: -1px;
    height: 2px;
    background: rgb(52 211 153 / 0.12);
    overflow: hidden;
    pointer-events: none;
  }
  .stream-fill {
    display: block;
    height: 100%;
    background: linear-gradient(90deg, #10b981, #6ee7b7, #fde68a);
    box-shadow: 0 0 8px rgb(52 211 153 / 0.65);
    transition: width 130ms linear;
  }
  .filter-row-1 {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .search-wide {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1 1 280px;
    max-width: 440px;
    height: 31px;
    padding: 0 8px 0 11px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--md-surface-container-high) 78%, rgb(0 0 0 / 0.2));
    border: 1px solid rgb(255 255 255 / 0.1);
    color: var(--fg-3);
  }
  .search-wide:focus-within, .tag-input-box:focus-within {
    border-color: rgb(52 211 153 / 0.55);
  }
  .search-wide input, .tag-input-box input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    padding: 0;
    background: none;
    font-size: 12.5px;
    color: var(--fg);
  }
  .tag-input-box {
    display: flex;
    align-items: center;
    gap: 5px;
    width: 185px;
    height: 31px;
    padding: 0 8px 0 10px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--md-surface-container-high) 78%, rgb(0 0 0 / 0.2));
    border: 1px solid rgb(255 255 255 / 0.1);
    color: #6ee7b7;
  }
  .clear {
    display: grid;
    place-items: center;
    color: var(--fg-3);
  }

  .pick {
    position: relative;
    display: inline-flex;
    align-items: center;
    color: var(--fg-3);
  }
  .pick select {
    appearance: none;
    height: 31px;
    padding: 0 25px 0 10px;
    border-radius: 10px;
    border: 1px solid rgb(255 255 255 / 0.09);
    background: color-mix(in srgb, var(--md-surface-container-high) 80%, transparent);
    color: var(--fg-2);
    font-size: 12px;
    cursor: pointer;
  }
  .pick :global(svg) {
    position: absolute;
    right: 8px;
    pointer-events: none;
  }

  .sort-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 29px;
    padding: 0 10px;
    border-radius: 9px;
    font-size: 12px;
    color: var(--fg-2);
    background: rgb(255 255 255 / 0.05);
    border: 1px solid rgb(255 255 255 / 0.09);
  }
  .sort-pill:hover {
    color: var(--fg);
    background: rgb(255 255 255 / 0.1);
  }
  .sort-pill.on {
    color: #ecfdf5;
    background: rgb(16 185 129 / 0.22);
    border-color: rgb(52 211 153 / 0.42);
    font-weight: 600;
  }

  .grow { flex: 1; }
  .auto { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--fg-2); }

  .tag-pills {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
  }
  .tpill {
    height: 22px;
    padding: 0 9px;
    border-radius: 99px;
    font-size: 11.5px;
    color: var(--fg-2);
    background: rgb(255 255 255 / 0.045);
    border: 1px solid rgb(255 255 255 / 0.07);
    transition: background 140ms, border-color 140ms;
  }
  .tpill:hover {
    color: var(--fg);
    background: rgb(255 255 255 / 0.1);
  }
  .tpill.on {
    color: #ecfdf5;
    background: rgb(16 185 129 / 0.24);
    border-color: rgb(52 211 153 / 0.48);
    font-weight: 600;
  }
  .reset-link {
    font-size: 11.5px;
    color: #6ee7b7;
    padding: 0 6px;
  }
  .match-count {
    margin-left: auto;
    font-size: 11px;
    color: var(--fg-3);
  }

  /* 主体容器 */
  .stage-wrap {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    overflow: hidden;
  }

  /* 我的合集左侧栏 */
  .side {
    width: 178px;
    flex: none;
    border-right: 1px solid var(--line-soft);
    padding: 12px 8px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .group { display: flex; flex-direction: column; gap: 2px; }
  .gh { display: flex; align-items: center; justify-content: space-between; height: 24px; padding: 0 4px 0 8px; }
  .item {
    width: 100%;
    text-align: left;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 8px;
    border-radius: 9px;
    font-size: 12.5px;
    color: var(--fg-2);
    cursor: pointer;
  }
  .item:hover { background: var(--hover); color: var(--fg); }
  .item.on { background: var(--md-secondary-container); color: var(--md-on-secondary-container); font-weight: 600; }
  .item .nm { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .item .n { font-size: 11.5px; color: var(--fg-3); }
  .item .lic { display: grid; place-items: center; width: 15px; }
  .group-menu { width: 22px; height: 22px; margin-right: -4px; }
  .inline { height: 29px; padding: 0 8px; font-size: 12.5px; }

  /* 无图片高帧率服务器列表 */
  .table-container {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    overflow-x: auto;
  }
  .srv-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12.5px;
    text-align: left;
    table-layout: fixed;
  }
  .srv-table thead th {
    position: sticky;
    top: 0;
    z-index: 5;
    height: 34px;
    padding: 0 8px;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--fg-3);
    background: rgb(12 22 18 / 0.92);
    backdrop-filter: blur(12px);
    border-bottom: 1px solid rgb(255 255 255 / 0.09);
    white-space: nowrap;
    user-select: none;
  }
  .sortable-th {
    cursor: pointer;
    transition: background 140ms ease;
  }
  .sortable-th:hover {
    background: rgb(255 255 255 / 0.055);
  }
  .sortable-th:hover .th-sort {
    color: var(--fg);
  }
  .th-sort {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    width: 100%;
    height: 28px;
    padding: 0 4px;
    margin-left: -4px;
    border-radius: 6px;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--fg-3);
    pointer-events: none;
  }
  .th-sort.active {
    color: #6ee7b7;
  }
  .th-sort :global(.dim-ic) {
    opacity: 0.42;
  }

  .c-fav { width: 34px; text-align: center; }
  .c-name { width: 28%; min-width: 210px; }
  .c-game { width: 13%; min-width: 110px; }
  .c-players { width: 88px; }
  .c-map { width: 16%; min-width: 135px; }
  .c-tags { width: 19%; min-width: 150px; }
  .c-recent { width: 92px; }
  .c-ping { width: 78px; }
  .c-ops { width: 118px; text-align: right; padding-right: 14px !important; }

  .srv-table tbody tr {
    border-bottom: 1px solid rgb(255 255 255 / 0.045);
    cursor: pointer;
    animation: srvRowIn 140ms ease-out;
  }
  @keyframes srvRowIn {
    from { opacity: 0.35; }
    to { opacity: 1; }
  }
  .srv-table tbody tr:hover {
    background: rgb(255 255 255 / 0.055);
  }
  .srv-table tbody tr.selected {
    background: rgb(16 185 129 / 0.14);
  }
  .srv-table tbody tr.off {
    opacity: 0.52;
  }
  .srv-table td {
    height: 36px;
    padding: 3px 8px;
    vertical-align: middle;
    overflow: hidden;
  }

  .star-btn {
    color: rgb(255 255 255 / 0.28);
    display: inline-grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 6px;
  }
  .star-btn:hover { color: #fde68a; background: rgb(255 255 255 / 0.06); }
  .star-btn.on { color: #fbbf24; }

  .name-cell {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }
  .lock-ic { color: #fbbf24; display: inline-grid; flex: none; }
  .vac-pill {
    height: 15px;
    padding: 0 4.5px;
    border-radius: 4px;
    font-size: 9.5px;
    line-height: 15px;
    color: #6ee7b7;
    background: rgb(16 185 129 / 0.15);
    border: 1px solid rgb(52 211 153 / 0.26);
    flex: none;
  }
  .srv-title {
    font-weight: 550;
    color: var(--fg);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rename-inline {
    width: 100%;
    height: 26px;
    padding: 0 6px;
    font-size: 12.5px;
  }
  .game-txt {
    display: block;
    color: var(--fg-2);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .p-cell {
    display: flex;
    flex-direction: column;
    gap: 3px;
    width: 66px;
  }
  .p-text {
    font-size: 12px;
    color: var(--fg-3);
    line-height: 1;
  }
  .p-text.populated {
    color: #6ee7b7;
  }
  .p-text.populated b {
    color: #ecfdf5;
    font-weight: 700;
  }
  .p-text.full {
    color: #fca5a5;
  }
  .p-bar {
    height: 3px;
    border-radius: 99px;
    background: rgb(255 255 255 / 0.1);
    overflow: hidden;
  }
  .p-bar i {
    display: block;
    height: 100%;
    background: #34d399;
  }
  .p-bar i.warm { background: #fbbf24; }
  .p-bar i.full { background: #f87171; }

  .camp-txt {
    display: block;
    font-size: 12px;
    color: var(--fg);
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .map-sub {
    display: block;
    font-size: 10px;
    color: var(--fg-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .map-raw {
    display: block;
    font-size: 11.5px;
    color: var(--fg-2);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tags-wrap {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 3px;
  }
  .tchip {
    height: 18px;
    padding: 0 5.5px;
    border-radius: 5px;
    font-size: 10.5px;
    color: rgb(203 213 225 / 0.82);
    background: rgb(255 255 255 / 0.055);
    border: 1px solid rgb(255 255 255 / 0.08);
  }
  .tchip:hover, .tchip.on {
    color: #ecfdf5;
    background: rgb(16 185 129 / 0.24);
    border-color: rgb(52 211 153 / 0.45);
  }

  .ping-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 20px;
    padding: 0 7px;
    border-radius: 99px;
    font-size: 11px;
    color: var(--fg-3);
    background: rgb(255 255 255 / 0.05);
  }
  .pdot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--fg-4);
  }
  .ping-pill.emerald {
    color: #6ee7b7;
    background: rgb(16 185 129 / 0.14);
  }
  .ping-pill.emerald .pdot { background: #34d399; }
  .ping-pill.amber {
    color: #fde68a;
    background: rgb(245 158 11 / 0.14);
  }
  .ping-pill.amber .pdot { background: #fbbf24; }
  .ping-pill.coral {
    color: #fca5a5;
    background: rgb(239 68 68 / 0.14);
  }
  .ping-pill.coral .pdot { background: #f87171; }

  .act-ic {
    width: 24px;
    height: 24px;
    border-radius: 6px;
    display: inline-grid;
    place-items: center;
    color: var(--fg-3);
    vertical-align: middle;
  }
  .act-ic:hover, .act-ic.on {
    color: #ecfdf5;
    background: rgb(16 185 129 / 0.22);
  }
  .join-btn {
    height: 24px;
    padding: 0 9px;
    margin-left: 2px;
    border-radius: 7px;
    font-size: 11.5px;
    font-weight: 600;
    color: #ecfdf5;
    background: color-mix(in srgb, #10b981 24%, rgb(16 36 28 / 0.85));
    border: 1px solid rgb(52 211 153 / 0.35);
    vertical-align: middle;
  }
  .join-btn:hover {
    background: #10b981;
    color: #022c22;
  }

  .more-bar {
    display: flex;
    justify-content: center;
    padding: 12px;
  }

  /* 右侧悬浮玩家详情抽屉（Floating Overlay + Curtain Reveal） */
  .inspector-drawer {
    position: absolute;
    top: 8px;
    right: 10px;
    bottom: 8px;
    width: min(384px, 92vw);
    z-index: 25;
    display: flex;
    flex-direction: column;
    border-radius: 18px;
    background: linear-gradient(165deg, rgb(14 27 23 / 0.94), rgb(9 17 14 / 0.97));
    backdrop-filter: blur(26px);
    border: 1px solid rgb(255 255 255 / 0.15);
    box-shadow: -18px 0 48px -12px rgb(0 0 0 / 0.65), inset 0 1px 0 rgb(255 255 255 / 0.16);
    overflow: hidden;
    animation: drawerReveal 320ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  @keyframes drawerReveal {
    from { opacity: 0; transform: translateX(18px); }
    to { opacity: 1; transform: translateX(0); }
  }

  .insp-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
    padding: 14px 15px 11px;
    border-bottom: 1px solid rgb(255 255 255 / 0.08);
  }
  .insp-title-wrap {
    min-width: 0;
    flex: 1;
  }
  .insp-badges {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 6px;
  }
  .g-badge, .d-badge {
    height: 19px;
    padding: 0 7px;
    border-radius: 6px;
    font-size: 11px;
    line-height: 19px;
    font-weight: 600;
  }
  .g-badge {
    color: #a7f3d0;
    background: rgb(16 185 129 / 0.18);
    border: 1px solid rgb(52 211 153 / 0.3);
  }
  .d-badge {
    color: #fde68a;
    background: rgb(245 158 11 / 0.18);
  }
  .insp-head h3 {
    margin: 0;
    font-size: 14.5px;
    font-weight: 650;
    line-height: 1.4;
    color: #f0fdf4;
    overflow-wrap: anywhere;
  }
  .close-btn {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    color: var(--fg-3);
    flex: none;
  }
  .close-btn:hover { background: rgb(255 255 255 / 0.09); color: #fff; }

  .insp-kpis {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 7px;
    padding: 10px 14px;
    border-bottom: 1px solid rgb(255 255 255 / 0.07);
  }
  .kpi {
    padding: 7px 10px;
    border-radius: 10px;
    background: rgb(255 255 255 / 0.04);
    border: 1px solid rgb(255 255 255 / 0.06);
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .kpi.wide {
    grid-column: 1 / -1;
  }
  .kpi > span {
    font-size: 10.5px;
    color: var(--fg-3);
  }
  .kpi > b {
    font-size: 13px;
    color: #ecfdf5;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .kpi > b small, .kpi > small {
    font-size: 10.5px;
    font-weight: 400;
    color: var(--fg-3);
  }
  .addr-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .addr-row code {
    font-size: 11.5px;
    color: #a7f3d0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mini-copy {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 11px;
    color: #6ee7b7;
    flex: none;
  }

  .roster-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 9px 14px 6px;
  }
  .rh-left {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12.5px;
    color: #ecfdf5;
  }
  .rh-ops {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .watch-toggle {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    color: #a7f3d0;
    cursor: pointer;
  }
  .mini-refresh {
    width: 24px;
    height: 24px;
    border-radius: 7px;
    display: grid;
    place-items: center;
    color: var(--fg-2);
    background: rgb(255 255 255 / 0.06);
  }
  .mini-refresh:hover { background: rgb(255 255 255 / 0.14); color: #fff; }

  .roster-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 4px 14px 12px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .insp-hint {
    margin: 0;
    padding: 20px 12px;
    border-radius: 11px;
    background: rgb(255 255 255 / 0.035);
    text-align: center;
    font-size: 12px;
    line-height: 1.6;
    color: var(--fg-3);
  }
  .insp-hint.warn {
    color: #fde68a;
  }

  .player-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }
  .player-table thead th {
    height: 28px;
    padding: 0 6px;
    font-size: 11px;
    color: var(--fg-3);
    border-bottom: 1px solid rgb(255 255 255 / 0.08);
    text-align: left;
  }
  .pth {
    font-size: 11px;
    font-weight: 600;
    color: inherit;
    padding: 0;
  }
  .pth:hover { color: #6ee7b7; }
  .player-table td {
    height: 30px;
    padding: 2px 6px;
    border-bottom: 1px solid rgb(255 255 255 / 0.04);
  }
  .p-idx { width: 26px; color: var(--fg-4); }
  .p-nm {
    max-width: 170px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #f1f5f9;
    font-weight: 550;
  }
  .p-score { width: 54px; text-align: right !important; color: #6ee7b7; }
  .p-time { width: 78px; text-align: right !important; color: var(--fg-3); }

  .insp-tags {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 6px;
    border-top: 1px solid rgb(255 255 255 / 0.07);
  }
  .t-lbl {
    font-size: 11px;
    color: var(--fg-3);
  }

  .insp-foot {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 14px 12px;
    border-top: 1px solid rgb(255 255 255 / 0.08);
    background: rgb(0 0 0 / 0.22);
  }
  .go-wide {
    flex: 1;
    justify-content: center;
  }

  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    padding: 72px 24px;
    gap: 8px;
  }
  .orb {
    width: 52px;
    height: 52px;
    border-radius: 17px;
    display: grid;
    place-items: center;
    color: #6ee7b7;
    background: rgb(16 185 129 / 0.16);
    border: 1px solid rgb(52 211 153 / 0.28);
  }
  .empty-state h3 { margin: 6px 0 0; font-size: 15px; color: var(--fg); }
  .empty-state p { margin: 0; font-size: 12.5px; color: var(--fg-3); }

  .hub-foot {
    padding: 7px 18px;
    min-height: 34px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 16px;
    font-size: 11.5px;
    color: var(--fg-3);
    border-top: 1px solid var(--line-soft);
    flex: none;
  }

  .vp-mask {
    position: fixed;
    inset: 0;
    z-index: 90;
    display: grid;
    place-items: center;
    padding: 20px;
    background: rgb(6 12 10 / 0.56);
    backdrop-filter: blur(8px);
  }
  .vp-card {
    width: min(520px, 100%);
    padding: 20px 22px 22px;
    border-radius: 18px;
    border: 1px solid rgb(255 255 255 / 0.14);
    background: color-mix(in srgb, var(--bg-1) 88%, rgb(14 24 20 / 0.92));
    box-shadow: 0 24px 64px rgb(0 0 0 / 0.45);
  }
  .vp-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 16px;
  }
  .vp-head h3 { margin: 0 0 4px; font-size: 15.5px; font-weight: 600; color: var(--fg); }
  .vp-head p { margin: 0; font-size: 12px; color: var(--fg-3); }
  .vp-close {
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    border-radius: 8px;
    color: var(--fg-3);
    cursor: pointer;
  }
  .vp-close:hover { background: var(--hover); color: var(--fg); }
  .vp-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .vp-opt {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 7px;
    padding: 15px 15px 16px;
    border-radius: 14px;
    border: 1px solid rgb(255 255 255 / 0.12);
    background: rgb(255 255 255 / 0.04);
    text-align: left;
    cursor: pointer;
    transition: border-color 160ms ease, background 160ms ease, transform 160ms ease;
  }
  .vp-opt:hover {
    border-color: color-mix(in srgb, var(--md-primary) 60%, transparent);
    background: color-mix(in srgb, var(--md-primary) 10%, transparent);
    transform: translateY(-1px);
  }
  .vp-opt.active {
    border-color: var(--md-primary);
    background: color-mix(in srgb, var(--md-primary) 14%, transparent);
  }
  .vp-opt.camp:hover, .vp-opt.camp.active {
    border-color: #f59e0b;
    background: rgb(245 158 11 / 0.12);
  }
  .vp-ic {
    width: 36px;
    height: 36px;
    display: grid;
    place-items: center;
    border-radius: 10px;
    background: rgb(255 255 255 / 0.08);
    color: var(--fg);
  }
  .vp-opt.camp .vp-ic { color: #fbbf24; background: rgb(245 158 11 / 0.16); }
  .vp-opt b { font-size: 13.5px; font-weight: 600; color: var(--fg); }
  .vp-opt span:last-child { font-size: 12px; line-height: 1.5; color: var(--fg-3); }

  .partner-pills {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding-top: 2px;
  }
  .partner-lbl {
    font-size: 11.5px;
    font-weight: 600;
    color: #fbbf24;
    letter-spacing: 0.02em;
    margin-right: 2px;
  }
  .ppill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 25px;
    padding: 0 10px;
    border-radius: 999px;
    border: 1px solid rgb(245 158 11 / 0.32);
    background: rgb(245 158 11 / 0.1);
    color: #fde68a;
    font-size: 11.5px;
    font-weight: 550;
    cursor: pointer;
    transition: background 140ms ease, border-color 140ms ease, transform 140ms ease;
  }
  .ppill:hover {
    background: rgb(245 158 11 / 0.2);
    border-color: rgb(251 191 36 / 0.6);
  }
  .ppill.on {
    background: #f59e0b;
    border-color: #fbbf24;
    color: #1c1917;
  }
  .pcnt {
    font-style: normal;
    font-size: 10.5px;
    padding: 0 5px;
    border-radius: 999px;
    background: rgb(0 0 0 / 0.24);
    color: inherit;
  }
</style>
