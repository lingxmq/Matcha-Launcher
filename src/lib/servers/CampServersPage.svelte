<script lang="ts">
  // 服务器页：全网浏览、收藏、历史、好友共用一张列表；自建合集沿用卡片视图（servers/Collections.svelte）。
  import { onMount, untrack } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { fade, scale } from 'svelte/transition';
  import Globe from '@lucide/svelte/icons/globe';
  import Wrench from '@lucide/svelte/icons/wrench';
  import Star from '@lucide/svelte/icons/star';
  import History from '@lucide/svelte/icons/history';
  import Users from '@lucide/svelte/icons/users';
  import Folder from '@lucide/svelte/icons/folder';
  import Search from '@lucide/svelte/icons/search';
  import SearchX from '@lucide/svelte/icons/search-x';
  import WifiOff from '@lucide/svelte/icons/wifi-off';
  import X from '@lucide/svelte/icons/x';
  import Zap from '@lucide/svelte/icons/zap';
  import Plus from '@lucide/svelte/icons/plus';
  import Copy from '@lucide/svelte/icons/copy';
  import Play from '@lucide/svelte/icons/play';
  import Tent from '@lucide/svelte/icons/tent';
  import List from '@lucide/svelte/icons/list';
  import FolderInput from '@lucide/svelte/icons/folder-input';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import Timer from '@lucide/svelte/icons/timer';
  import Menu from '../components/Menu.svelte';
  import CountUp from '../components/CountUp.svelte';
  import LaunchMode from '../components/LaunchMode.svelte';
  import type { MenuItem, MenuState } from '../components/menu';
  import { app } from '../stores/app.svelte';
  import { windowState } from '../stores/window-state.svelte';
  import { errorText } from '../api/bridge';
  import { serverApi, type FriendServer, type ServerInspection } from '../api/servers';
  import type { Server } from '../types';
  import { sfx } from '../sound/sfx.svelte';
  import { reduceMotion } from '../motion';
  import Collections from './Collections.svelte';
  import ServerTable from './ServerTable.svelte';
  import ServerInspector from './ServerInspector.svelte';
  import Camp from './camp/Camp.svelte';
  import { FIRE } from './camp/world';
  import { burst } from './bump';
  import { discovery, type PoolTab } from './discovery.svelte';
  import { asServer, bestRow, filterRows, FLAGS, fromFriends, fromServer, isFull, PRESETS, rowKey, type Flag, type Row } from './rows';
  import { serverPresets, matchesPartnerPreset, type PartnerServerPreset } from './presets.svelte';

  let { onSwitchClassic, onOpenViewPicker }: { onSwitchClassic?: () => void; onOpenViewPicker?: () => void } = $props();

  type Tab = PoolTab | 'friends' | 'collections';
  const TABS: { id: Tab; label: string; icon: typeof Globe }[] = [
    { id: 'internet', label: '互联网', icon: Globe }, { id: 'custom', label: '自定义', icon: Wrench }, { id: 'favorites', label: '喜爱', icon: Star },
    { id: 'history', label: '历史', icon: History }, { id: 'friends', label: '好友', icon: Users }, { id: 'collections', label: '合集', icon: Folder },
  ];

  // ---------- 本机记忆 ----------
  const read = <T,>(key: string, fallback: T): T => { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } };
  const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 本次会话有效 */ } };
  const lastTab = read<Tab>('flare.servers.tab', 'internet');
  let tab = $state<Tab>(TABS.some((t) => t.id === lastTab) ? lastTab : 'internet');
  let flags = $state<Record<Flag, boolean>>({ busy: false, room: false, open: false, near: false, ...read('flare.servers.flags', {}) });
  // 营地是默认视图；显卡画不了时自动用列表
  let view = $state<'camp' | 'list'>(read<string>('flare.servers.view', 'camp') === 'list' ? 'list' : 'camp');
  let noCamp = $state(false);
  $effect(() => { if (!noCamp) write('flare.servers.view', view); });
  const camping = $derived(view === 'camp' && tab !== 'collections');
  let auto = $state(read<boolean>('flare.servers.scanAuto', false));
  $effect(() => {
    write('flare.servers.tab', tab);
    if (tab !== 'internet' && tab !== 'custom' && partnerId) {
      partnerId = '';
      if (discovery.abortedForPartner || discovery.lists.internet.length < 500) {
        void discovery.scan(true);
      }
    }
  });
  $effect(() => write('flare.servers.flags', flags));
  $effect(() => write('flare.servers.scanAuto', auto));

  // ---------- 数据 ----------
  const pool = $derived(tab === 'friends' || tab === 'collections' ? null : tab);
  let friends = $state.raw<FriendServer[]>([]);
  let friendsBusy = $state(false), friendsError = $state(''), friendsReady = $state(false);
  const friendRows = $derived(fromFriends(friends));
  const source = $derived(pool ? discovery.lists[pool] : friendRows);

  let text = $state(''), tags = $state<string[]>([]), partnerId = $state('');
  const selectedPartner = $derived(partnerId ? serverPresets.partnerServers.find((p) => p.id === partnerId) ?? null : null);
  const campPresets = $derived(
    serverPresets.nativeTags.length
      ? serverPresets.nativeTags.map((t) => ({ tag: t.tag, label: t.camp_label || t.label, mode: t.mode || undefined }))
      : PRESETS,
  );
  // 好友页只按文字搜，快捷筛选不作用，免得把好友所在的满员服藏掉
  const NONE: Record<Flag, boolean> = { busy: false, room: false, open: false, near: false };
  const baseRows = $derived(filterRows(source, text, pool ? tags : [], pool ? flags : NONE));
  const rows = $derived(selectedPartner ? baseRows.filter((r) => matchesPartnerPreset(r, selectedPartner)) : baseRows);
  const filtering = $derived(!!text.trim() || !!partnerId || (!!pool && (tags.length > 0 || FLAGS.some((f) => flags[f.id]))));
  const sort = $derived(pool ? discovery.sorts[pool] : null);
  const reset = $derived(JSON.stringify([tab, text, tags, partnerId, flags, sort]));
  const count = (t: Tab) => t === 'friends' ? friends.reduce((n, s) => n + s.friends.length, 0) : t === 'collections' ? app.servers.length : discovery.lists[t].length;
  const streaming = $derived(pool ? discovery.streaming : friendsBusy && !friendsReady);
  const busy = $derived(pool ? discovery.scanning : friendsBusy);
  const failure = $derived(pool ? discovery.error : friendsError);

  // 已保存的服务器按两种地址都能认出来
  const savedBy = $derived.by(() => {
    const m = new Map<string, Server>();
    for (const s of app.servers) { m.set(s.addr, s); if (s.connectAddr) m.set(s.connectAddr, s); }
    return m;
  });
  const savedOf = (r: Row) => savedBy.get(r.addr) ?? savedBy.get(r.connectAddr);
  $effect(() => { const list = app.servers.filter((s) => s.favorite).map(fromServer); untrack(() => discovery.setLocal(list)); });

  async function loadFriends() {
    if (friendsBusy) return;
    friendsBusy = true;
    try {
      const next = await serverApi.friends();
      // 已经查到过详情的先沿用，免得每轮闪成空白
      const known = new Map(friends.map((s) => [s.id, s]));
      friends = next.map((s) => { const old = known.get(s.id); return old && s.status === 'unqueried' ? { ...old, friends: s.friends, avatars: s.avatars } : s; });
      friendsError = ''; friendsReady = true;
      if (tab === 'friends') for (const s of next) if (s.addr) void serverApi.friendInfo(s.id).then((full) => { friends = friends.map((x) => (x.id === full.id ? full : x)); }, () => {});
    } catch (e) { friendsError = errorText(e); friends = []; }
    finally { friendsBusy = false; }
  }
  function togglePartner(p: PartnerServerPreset) {
    const on = partnerId === p.id;
    if (on) {
      partnerId = '';
      if (discovery.abortedForPartner || discovery.lists.internet.length < 500) {
        void discovery.scan(true);
      }
      return;
    }
    partnerId = p.id;
    if (tab !== 'internet' && tab !== 'custom') tab = 'internet';
    discovery.cancelForPartner();
    if (p.ips?.length) void discovery.probePartnerIps(p.ips);
  }

  async function refresh() {
    if (!pool) return loadFriends();
    if (selectedPartner?.ips?.length) {
      if (await discovery.probePartnerIps(selectedPartner.ips)) sfx.play('done');
      return;
    }
    if (await discovery.scan(true)) sfx.play('done');
  }

  // 自动刷新：按钮外圈走一圈 = 30 秒；隐藏窗口、弹着确认框时顺延
  let lap = $state(0);
  $effect(() => {
    if (!auto || tab === 'collections') return;
    void lap;
    const t = setTimeout(async () => {
      if (!windowState.suspended && !app.game?.running && document.visibilityState === 'visible' && !app.confirmation) {
        if (pool && selectedPartner?.ips?.length) await discovery.probePartnerIps(selectedPartner.ips);
        else await (pool ? discovery.scan(true, true) : loadFriends());
      }
      lap++;
    }, 30000);
    return () => clearTimeout(t);
  });

  // ---------- 标签页 ----------
  let nav = $state<HTMLElement>();
  let pill = $state<{ x: number; w: number } | null>(null);
  $effect(() => {
    if (!nav) return;
    const place = () => { const el = nav?.querySelector<HTMLElement>(`[data-tab="${tab}"]`); if (el) pill = { x: el.offsetLeft, w: el.offsetWidth }; };
    place();
    const ro = new ResizeObserver(place);
    nav.querySelectorAll('[data-tab]').forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  });
  function go(next: Tab) {
    if (next === tab) return;
    tab = next; close();
    if (next === 'friends') void loadFriends();
  }
  let addAsk = $state(0);
  function addIp() { go('collections'); addAsk++; }

  // ---------- 筛选 ----------
  let field = $state<HTMLInputElement>();
  function toggleTag(raw: string) {
    const t = raw.trim().toLowerCase();
    if (t) tags = tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t];
  }
  /** 输入 #标签 后按空格或回车，收成一颗标签 */
  function onField(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.stopPropagation(); if (text) text = ''; else field?.blur(); return; }
    if (e.key === 'Backspace' && !text && tags.length) { tags = tags.slice(0, -1); sfx.play('toggleOff'); return; }
    if (e.key === 'ArrowDown' || (e.key === 'Enter' && !text.includes('#'))) { e.preventDefault(); field?.blur(); if (rows.length) { if (camping) camp?.step(0, -1); else step(0); } return; }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const found = [...text.matchAll(/#(\S+)/g)].map((m) => m[1].toLowerCase());
    if (!found.length) return;
    e.preventDefault();
    tags = [...new Set([...tags, ...found])];
    text = text.replace(/#\S+/g, '').replace(/\s+/g, ' ').trimStart();
    sfx.play('toggleOn');
  }
  function clear() { text = ''; tags = []; partnerId = ''; flags = { ...NONE }; }
  /** 预设里没有的标签（从某一行点进来的）放在搜索框里 */
  const loose = $derived(tags.filter((t) => !campPresets.some((p) => p.tag === t)));

  // ---------- 详情抽屉 ----------
  let picked = $state.raw<Row | null>(null);
  let info = $state.raw<ServerInspection | null>(null);
  let inspecting = $state(false), watching = $state(false), beat = $state(0);
  let seq = 0;
  const pickedKey = $derived(picked ? rowKey(picked) : null);
  // 列表里这一行更新了（补测、自动刷新），抽屉跟着更新
  $effect(() => {
    if (!pickedKey) return;
    const fresh = source.find((r) => rowKey(r) === pickedKey);
    if (fresh) untrack(() => { if (fresh !== picked) picked = fresh; });
  });

  function select(r: Row) {
    if (r.joinable === false || pickedKey === rowKey(r)) return;
    picked = r; info = null; watching = false;
    void inspect(r);
  }
  function close() { seq++; picked = null; info = null; watching = false; inspecting = false; }
  async function inspect(r: Row) {
    const mine = ++seq, key = rowKey(r), wasFull = isFull(picked ?? r);
    inspecting = true;
    let next: ServerInspection;
    try { next = await serverApi.inspect(r.addr, r.connectAddr); }
    catch (e) { next = { ...r, status: 'error', error: errorText(e), checkedAt: null, playerList: null }; }
    // 连点几台时只认最后一次
    if (mine !== seq) return;
    inspecting = false; info = next; beat++;
    if (next.status !== 'online') { watching = false; return; }
    const live: Row = { ...(picked ?? r), name: next.name || r.name, gameDesc: next.gameDesc || r.gameDesc, map: next.map || r.map, mode: next.mode, modeId: next.modeId,
      players: next.players ?? r.players, maxPlayers: next.maxPlayers ?? r.maxPlayers, bots: next.bots ?? r.bots, ping: next.ping ?? r.ping,
      tags: next.tags.length ? next.tags : r.tags, vac: next.vac ?? r.vac, password: next.password ?? r.password, responded: true };
    picked = live;
    if (pool) discovery.patch([live]);
    if (watching && wasFull && !isFull(live)) {
      sfx.play('done');
      app.toast(`${live.name} 有空位了`, { label: '连接', run: () => { if (picked && rowKey(picked) === key) connect(picked); else connect(live); } });
    }
  }
  $effect(() => {
    if (!watching) return;
    void beat;
    const t = setTimeout(() => { if (!picked) return; if (document.visibilityState === 'visible') void inspect(picked); else beat++; }, 5000);
    return () => clearTimeout(t);
  });
  function dock(_node: Element) {
    return { duration: reduceMotion() ? 0 : 300, easing: cubicOut, css: (t: number) => `width:${t * 333}px;opacity:${Math.min(1, t * 1.6)}` };
  }

  // ---------- 操作 ----------
  const copyOnly = (r: Row) => app.launchState === 'running' || (r.vac && app.insecureLaunch) || !r.responded;
  const waiting = $derived((app.launchState !== 'idle' && app.launchState !== 'running') || !!app.busy);
  function copy(r: Row) { sfx.cute('pop'); void app.copyServer(asServer(r, savedOf(r))); }
  function connect(r: Row): Promise<void> | void {
    if (r.joinable === false) return;
    if (copyOnly(r)) return copy(r);
    if (waiting) return;
    const server = asServer(r, savedOf(r));
    return app.connectServer(server.id, server);
  }

  // 星标先亮起来，再等后端回执；没存上就退回去
  let pending = $state<Record<string, boolean>>({});
  const starOf = (r: Row) => (pending[rowKey(r)] ?? savedOf(r)?.favorite) ? 'on' as const : r.steamFavorite ? 'steam' as const : 'off' as const;
  async function star(r: Row, el?: HTMLElement) {
    const key = rowKey(r), saved = savedOf(r), on = starOf(r) !== 'on';
    if (key in pending) return;
    pending[key] = on;
    if (on) { sfx.cute('sparkle'); if (el) burst(el); } else sfx.play('toggleOff');
    try {
      if (saved) await app.setServersFavorite([saved.id], on);
      else if (r.friendId) await app.toggleFriendFavorite({ id: r.friendId, addr: r.addr });
      else { await serverApi.favoriteDiscovered(r.addr, r.connectAddr); await app.refresh(); }
    } catch (e) { app.toast(errorText(e)); }
    finally { delete pending[key]; }
  }
  async function toGroup(r: Row, gid: string, name: string) {
    const saved = savedOf(r);
    if (saved) app.moveServers([saved.id], gid);
    else {
      const port = r.connectAddr !== r.addr ? r.connectAddr.split(':').pop() : undefined;
      const { failed } = await app.addServers([r.addr], { gamePort: port, groupId: gid });
      if (failed.length) return app.toast(failed[0].message);
    }
    sfx.cute('pop');
    app.toast(`已放进「${name}」`);
  }

  let table = $state<ReturnType<typeof ServerTable>>();
  let camp = $state<ReturnType<typeof Camp>>();
  let glow = $state<string | null>(null);
  const best = $derived(streaming ? undefined : bestRow(rows));
  /** 快速加入：先滑到选中的那台亮一下，看清是哪台再连 */
  function quickJoin() {
    if (!best) return;
    const r = best, key = rowKey(r);
    // 营地里：镜头跑到那堆火边，坐下，再连
    if (camping) { const near = pickedKey === key; select(r); setTimeout(() => { if (pickedKey === key) camp?.join(); }, reduceMotion() || near ? 0 : 1050); return; }
    sfx.cute('boing');
    select(r); table?.reveal(key, true); glow = key;
    setTimeout(() => { if (glow === key) glow = null; }, 1200);
    setTimeout(() => connect(r), reduceMotion() ? 0 : 520);
  }

  let menu = $state<MenuState>(null);
  function openMenu(e: MouseEvent, r: Row) {
    e.preventDefault(); e.stopPropagation();
    if (r.joinable === false) return;
    const on = starOf(r) === 'on';
    const items: MenuItem[] = [];
    if (!copyOnly(r)) items.push({ label: '连接', icon: Play, disabled: waiting ? '游戏正在启动' : false, run: () => connect(r) });
    items.push(
      { label: '复制连接命令', icon: Copy, run: () => copy(r) },
      { kind: 'sep' },
      { label: on ? '取消收藏' : '收藏', icon: Star, run: () => void star(r) },
      { label: '放进合集', icon: FolderInput, items: [
        ...app.serverLayout.groups.map((g): MenuItem => ({ label: g.name, run: () => void toGroup(r, g.id, g.name) })),
        { label: '新合集', icon: Plus, run: () => { const g = app.createServerGroup(app.freshServerGroupName()); if (g) void toGroup(r, g.id, g.name); } },
      ] },
    );
    menu = { x: e.clientX, y: e.clientY, items };
  }

  // ---------- 键盘：直接打字就是搜索，方向键选行，回车连接，Esc 收起 ----------
  function step(by: number) {
    if (!rows.length) return;
    const at = pickedKey ? rows.findIndex((r) => rowKey(r) === pickedKey) : -1;
    const to = at < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, at + by));
    if (to === at) return;
    sfx.play('hover');
    select(rows[to]); table?.reveal(rowKey(rows[to]));
  }
  function onKey(e: KeyboardEvent) {
    if (tab === 'collections' || app.route !== 'servers' || app.friendsOpen || app.confirmation || menu || e.defaultPrevented) return;
    const el = e.target as Element;
    if (el.closest?.('input, textarea, select, [contenteditable], .ctx-menu, .agent-slot')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); field?.focus(); field?.select(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (camping && !picked) {
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (dir) { e.preventDefault(); camp?.step(dir[0], dir[1]); return; }
      if (e.key === 'Enter' && !el.closest?.('button')) { const r = camp?.current(); if (r) { e.preventDefault(); select(r); } return; }
    }
    if (camping && picked && e.key === 'Enter' && !el.closest?.('button')) { e.preventDefault(); camp?.join(); return; }
    if (camping && picked && e.key.startsWith('Arrow')) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
    else if (e.key === 'Escape') { if (picked) { e.preventDefault(); sfx.play('close'); close(); } else if (filtering) clear(); }
    else if (e.key === 'Enter' && picked && !el.closest?.('button')) { e.preventDefault(); connect(picked); }
    else if ((e.key.length === 1 && e.key !== ' ') || e.key === 'Process') field?.focus();
  }

  onMount(() => {
    void serverPresets.load().then(() => {
      const allPartnerIps = serverPresets.partnerServers.flatMap((p) => p.ips ?? []);
      if (allPartnerIps.length) void discovery.probePartnerIps(allPartnerIps);
    });
    // 刚看过的列表直接接着用；放久了在后台换新
    if (!discovery.loaded) void discovery.scan();
    else if (discovery.age > 60000) void discovery.scan(false, true);
    void loadFriends();
    const t = setInterval(() => { if (!windowState.suspended && !app.game?.running && document.visibilityState === 'visible' && !app.confirmation && (tab !== 'friends' || !auto)) void loadFriends(); }, 30000);
    return () => { clearInterval(t); seq++; };
  });
</script>

<svelte:window onkeydown={onKey} />

{#snippet empty()}
  <div class="empty" in:scale={{ start: 0.94, duration: reduceMotion() ? 0 : 240 }}>
    {#if failure && !source.length}
      <WifiOff size={34} strokeWidth={1.5} /><b>{failure}</b><button type="button" class="btn act" onclick={refresh}>重试</button>
    {:else if source.length}
      <SearchX size={34} strokeWidth={1.5} /><b>没有匹配的服务器</b><button type="button" class="btn act" data-sfx="toggleOff" onclick={clear}>清除筛选</button>
    {:else if tab === 'friends'}<Users size={34} strokeWidth={1.5} /><b>暂无好友在玩</b>
    {:else if tab === 'favorites'}<Star size={34} strokeWidth={1.5} /><b>还没有收藏</b>
    {:else if tab === 'history'}<History size={34} strokeWidth={1.5} /><b>还没有记录</b>
    {:else}<Globe size={34} strokeWidth={1.5} /><b>没有找到服务器</b><button type="button" class="btn act" onclick={refresh}>重新扫描</button>{/if}
  </div>
{/snippet}

<section class="servers" class:night={camping} class:close={camping && !!picked} aria-label="服务器">
  <header>
    <div class="tabs" role="tablist" aria-label="服务器来源" bind:this={nav}>
      {#if pill}<i class="pill" style:width="{pill.w}px" style:transform="translateX({pill.x}px)"></i>{/if}
      {#each TABS as t (t.id)}
        {@const n = count(t.id)}
        <button type="button" role="tab" aria-selected={tab === t.id} class:on={tab === t.id} data-tab={t.id} data-sfx="tab" onclick={() => go(t.id)}>
          <t.icon size={16} strokeWidth={1.9} />{t.label}{#if n}<span class="n"><CountUp value={n} /></span>{/if}
        </button>
      {/each}
    </div>
    <div class="tools">
      {#if onSwitchClassic}
        <button type="button" class="classic-back" data-sfx="tab" title="切回经典千服纯列表模式" onclick={onSwitchClassic}>
          <List size={14} />经典千服
        </button>
      {/if}
      {#if onOpenViewPicker}
        <button type="button" class="classic-back" data-sfx="open" title="配置进入服务器页时的默认显示视图" onclick={onOpenViewPicker}>
          默认视图
        </button>
      {/if}
      <LaunchMode />
      {#if tab !== 'collections'}
        {#if !noCamp}<button type="button" class="ic" data-sfx="tab" aria-label={view === 'camp' ? '换成列表' : '回到营地'} title={view === 'camp' ? '列表' : '营地'} onclick={() => { close(); view = view === 'camp' ? 'list' : 'camp'; }}>{#if view === 'camp'}<List size={17} />{:else}<Tent size={17} />{/if}</button>{/if}
        <button type="button" class="ic" class:on={auto} aria-pressed={auto} aria-label="每 30 秒自动刷新" title="每 30 秒自动刷新" data-sfx={auto ? 'toggleOff' : 'toggleOn'} onclick={() => (auto = !auto)}>
          <Timer size={17} />
          {#if auto}{#key lap}<svg viewBox="0 0 36 36" aria-hidden="true"><rect x="1.25" y="1.25" width="33.5" height="33.5" rx="10.75" pathLength="100" /></svg>{/key}{/if}
        </button>
        <button type="button" class="ic" aria-label="刷新" title="刷新" disabled={busy} onclick={refresh}><RefreshCw size={16} class={busy ? 'spin' : ''} /></button>
      {/if}
      {#if tab !== 'collections'}
        <button type="button" class="ic" aria-label="添加 IP" title="添加 IP" data-sfx="open" onclick={addIp}><Plus size={18} /></button>
        <button type="button" class="join" data-sfx="none" disabled={!best || waiting} onclick={quickJoin}><Zap size={15} fill="currentColor" />快速加入</button>
      {/if}
    </div>
  </header>

  {#if tab === 'collections'}
    <div class="shelf" in:fade={{ duration: reduceMotion() ? 0 : 180 }}><Collections {addAsk} /></div>
  {:else}
    <div class="filters">
      <label class="search">
        <Search size={16} />
        {#each pool ? loose : [] as t (t)}<button type="button" class="token" data-sfx="toggleOff" aria-label="移除标签 {t}" onclick={(e) => { e.preventDefault(); toggleTag(t); }} transition:scale={{ start: 0.7, duration: reduceMotion() ? 0 : 160 }}>{t}<X size={12} /></button>{/each}
        <input bind:this={field} bind:value={text} type="text" spellcheck="false" aria-label="搜索服务器" placeholder="名称、地图、IP、#标签" onkeydown={onField} />
        {#if filtering}
          <span class="hits" aria-live="polite" transition:fade={{ duration: 120 }}>{rows.length}</span>
          <button type="button" class="wipe" data-sfx="toggleOff" aria-label="清除筛选" title="清除筛选" onclick={(e) => { e.preventDefault(); clear(); field?.focus(); }} transition:scale={{ start: 0.5, duration: reduceMotion() ? 0 : 160 }}><X size={15} /></button>
        {/if}
      </label>
      {#if pool}
      <div class="chips" role="group" aria-label="快捷筛选">
        {#each FLAGS as f (f.id)}<button type="button" class="chip" class:on={flags[f.id]} aria-pressed={flags[f.id]} data-sfx={flags[f.id] ? 'toggleOff' : 'toggleOn'} onclick={() => (flags[f.id] = !flags[f.id])}>{f.label}</button>{/each}
      </div>
      <div class="chips tagset" class:any={tags.length > 0} role="group" aria-label="标签">
        {#each campPresets as p (p.tag)}{@const on = tags.includes(p.tag)}<button type="button" class="chip" class:on aria-pressed={on} data-sfx={on ? 'toggleOff' : 'toggleOn'} onclick={() => toggleTag(p.tag)}>{#if camping && p.mode}<i class="ember" style:background="rgb({(FIRE[p.mode as keyof typeof FIRE] ?? [1, .6, .3]).map((v) => Math.round(v * 255)).join(' ')})"></i>{/if}{p.label}</button>{/each}
      </div>
      {#if serverPresets.partnerServers.length > 0}
        <div class="chips partner-set" role="group" aria-label="合作群服">
          {#each serverPresets.partnerServers as p (p.id)}
            {@const on = partnerId === p.id}
            {@const hit = source.reduce((n, r) => n + (matchesPartnerPreset(r, p) ? 1 : 0), 0)}
            <button
              type="button"
              class="chip partner-chip"
              class:on
              aria-pressed={on}
              title={p.note || (p.qq_group ? `QQ群：${p.qq_group}` : p.label)}
              data-sfx={on ? 'toggleOff' : 'toggleOn'}
              onclick={() => togglePartner(p)}
            >
              🔥 {p.label}{#if hit > 0}<span class="pn">{hit}</span>{/if}
            </button>
          {/each}
        </div>
      {/if}
      {/if}
    </div>

    {#if camping}
      <div class="ground" in:fade={{ duration: reduceMotion() ? 0 : 320 }}>
        <Camp bind:this={camp} {rows} stamp={`${reset}|${discovery.epoch}|${streaming}`} sky={!selectedPartner && !text.trim() && (tab === 'internet' || tab === 'custom')} recent={tab === 'history'} {streaming} scanning={busy && !!pool} progress={discovery.progress} {picked} {info} {inspecting} {watching} {beat} {waiting} {starOf} {copyOnly} {empty}
          onselect={select} onconnect={connect} oncopy={copy} onstar={star} onwatch={() => { sfx.play(watching ? 'toggleOff' : 'toggleOn'); watching = !watching; }} onretry={() => picked && void inspect(picked)} onclose={close} onmenu={openMenu}
          onvisible={(seen) => { if (pool) void discovery.probe(seen); }} onfail={() => { noCamp = true; view = 'list'; }} />
      </div>
    {:else}
    <div class="stage">
      <div class="list">
        {#if busy}<i class="scan" class:blind={!pool || !discovery.progress} style:--p={discovery.progress} out:fade={{ duration: 300 }}></i>{/if}
        <ServerTable bind:this={table} {rows} kind={tab === 'history' ? 'history' : tab === 'friends' ? 'friends' : 'pool'} selected={pickedKey} {glow} {sort} {streaming} probing={discovery.probing} {reset} epoch={discovery.epoch} {tags} {starOf} {copyOnly} {empty}
          onsort={(key) => pool && discovery.sortBy(pool, key)} onselect={select} onconnect={connect} oncopy={copy} onstar={star} ontag={toggleTag} onmenu={openMenu}
          onvisible={(seen) => { if (pool) void discovery.probe(seen); }} />
      </div>
      {#if picked}
        <div class="dock" transition:dock>
          <ServerInspector row={picked} {info} loading={inspecting} {watching} {beat} starred={starOf(picked) === 'on'} copyOnly={copyOnly(picked)} busy={waiting} {tags}
            onconnect={() => picked && connect(picked)} oncopy={() => picked && copy(picked)} onstar={(el) => picked && void star(picked, el)} onwatch={() => (watching = !watching)} onretry={() => picked && void inspect(picked)} ontag={toggleTag} onclose={close} />
        </div>
      {/if}
    </div>
    {/if}
  {/if}
</section>

{#if menu}<Menu items={menu.items} x={menu.x} y={menu.y} onclose={() => (menu = null)} />{/if}

<style>
  .servers { position: absolute; inset: 0; display: flex; flex-direction: column; container: page / inline-size; }

  /* ---------- 顶部：来源在左，操作在右 ---------- */
  header { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px 8px; }
  .tabs { position: relative; display: flex; min-width: 0; }
  .pill { position: absolute; inset: 0 auto 0 0; border-radius: 12px; background: var(--md-secondary-container); transition: transform 340ms var(--ease-out), width 340ms var(--ease-out); }
  .tabs button { position: relative; display: inline-flex; align-items: center; gap: 7px; height: 36px; padding: 0 13px; border-radius: 12px; font-size: 14px; white-space: nowrap; color: var(--fg-2); transition: color var(--dur), background var(--dur), transform 160ms var(--ease-out); }
  .tabs button:not(.on):hover { color: var(--fg); background: var(--hover); }
  .tabs button:active { transform: scale(.96); }
  .tabs button.on { color: var(--md-on-secondary-container); }
  .n { font-variant-numeric: tabular-nums; opacity: .72; }

  .tools { display: flex; align-items: center; gap: 6px; flex: none; }
  .classic-back {
    display: inline-flex; align-items: center; gap: 5px; height: 36px; padding: 0 11px;
    border: 0; border-radius: 12px; color: var(--fg-2);
    background: color-mix(in srgb, var(--md-surface-container-high) 80%, transparent);
    font-size: 13px; font-weight: 500; white-space: nowrap; cursor: pointer;
    transition: background var(--dur), color var(--dur), transform 160ms var(--ease-out);
  }
  .classic-back:hover { color: var(--fg); background: var(--md-surface-container-highest); }
  .classic-back:active { transform: scale(.95); }
  .servers.night .classic-back { background: rgba(255,255,255,.09); color: rgba(255,244,232,.86); }
  .servers.night .classic-back:hover { background: rgba(255,255,255,.16); color: #fff; }
  .tools :global(.launch-mode .lb) { display: none; }
  .tools :global(.launch-mode select) { height: 36px; border-color: transparent; font-size: 13px; }
  .ic { position: relative; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 12px; color: var(--fg-2); background: color-mix(in srgb, var(--md-surface-container-high) 80%, transparent); transition: background var(--dur), color var(--dur), transform 160ms var(--ease-out); }
  .ic:hover:not(:disabled) { color: var(--fg); background: var(--md-surface-container-highest); }
  .ic:active:not(:disabled) { transform: scale(.92); }
  .ic.on { color: var(--md-primary); }
  .ic svg { position: absolute; inset: 0; fill: none; stroke: var(--md-primary); stroke-width: 2.2; stroke-dasharray: 100; animation: lap 30s linear both; }
  @keyframes lap { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }
  .join { display: inline-flex; align-items: center; gap: 7px; height: 36px; padding: 0 16px 0 13px; border-radius: 12px; font-size: 14px; white-space: nowrap; color: var(--md-on-primary); background: var(--md-primary); transition: filter var(--dur), transform 160ms var(--ease-out), opacity var(--dur); }
  .join:hover:not(:disabled) { filter: brightness(1.08); }
  .join:active:not(:disabled) { transform: scale(.95); }
  .join:disabled { opacity: .4; cursor: default; }

  /* ---------- 搜索和筛选：宽时一行，窄了标签换到第二行 ---------- */
  .filters { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 0 14px 12px; }
  .search { flex: 1 1 300px; display: flex; align-items: center; gap: 8px; min-width: 0; height: 38px; padding: 0 8px 0 13px; border-radius: 13px; color: var(--fg-3); background: color-mix(in srgb, var(--md-surface-container-high) 88%, transparent); box-shadow: inset 0 0 0 1px transparent; cursor: text; transition: box-shadow var(--dur), background var(--dur), color var(--dur); }
  .search:hover { background: var(--md-surface-container-high); }
  .search:focus-within { color: var(--md-primary); background: var(--md-surface-container-high); box-shadow: inset 0 0 0 1.5px var(--md-primary); }
  .search > :global(svg) { flex: none; }
  .search input { flex: 1; min-width: 60px; height: 100%; padding: 0; border: 0; background: none; font-size: 14px; color: var(--fg); caret-color: var(--md-primary); }
  .search input::placeholder { color: var(--fg-3); }
  .hits { flex: none; font-size: 14px; font-variant-numeric: tabular-nums; color: var(--fg-2); }
  .wipe { flex: none; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 9px; color: var(--fg-3); transition: background var(--dur), color var(--dur); }
  .wipe:hover { background: var(--hover); color: var(--fg); }
  .token { flex: none; display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 8px 0 10px; border-radius: 9px; font-size: 13px; color: var(--md-on-primary-container); background: var(--md-primary-container); }

  .chips { display: flex; gap: 4px; min-width: 0; }
  .tagset { overflow-x: auto; scrollbar-width: none; }
  .chip { flex: none; height: 32px; padding: 0 12px; border: 0; border-radius: 11px; font-size: 13px; color: var(--fg-2); background: none; transition: background var(--dur), color var(--dur), transform 160ms var(--ease-out); }
  .chip:hover { color: var(--fg); background: var(--hover); }
  .chip:active { transform: scale(.93); }
  .chip.on { color: var(--md-on-primary-container); background: var(--md-primary-container); }
  .partner-set { display: flex; flex-wrap: wrap; gap: 6px; }
  .partner-chip {
    display: inline-flex; align-items: center; gap: 5px;
    border: 1px solid rgb(245 158 11 / 0.35); background: rgb(245 158 11 / 0.12); color: #fde68a;
  }
  .partner-chip:hover { background: rgb(245 158 11 / 0.22); color: #fef3c7; }
  .partner-chip.on { background: #f59e0b; border-color: #fbbf24; color: #1c1917; font-weight: 600; }
  .partner-chip .pn { font-size: 11px; opacity: 0.82; font-variant-numeric: tabular-nums; }

  /* ---------- 列表 + 抽屉 ---------- */
  .stage { flex: 1; min-height: 0; display: flex; border-top: 1px solid var(--line-soft); background: color-mix(in srgb, var(--md-surface-container-low) 72%, transparent); }
  .list { position: relative; flex: 1; min-width: 0; }
  .dock { flex: none; width: 333px; overflow: hidden; border-left: 1px solid var(--line-soft); }
  .shelf { position: relative; flex: 1; min-height: 0; border-top: 1px solid var(--line-soft); }

  /* 扫描进度：列表顶上一条细线，还没有进度时来回扫 */
  .scan { position: absolute; z-index: 5; inset: -1px 0 auto; height: 2px; overflow: hidden; pointer-events: none; }
  .scan::before { content: ''; position: absolute; inset: 0; border-radius: 1px; background: var(--md-primary); transform-origin: 0 50%; transform: scaleX(var(--p)); transition: transform 300ms var(--ease-out); }
  .scan.blind::before { transform: none; width: 28%; animation: sweep 1.1s ease-in-out infinite; }
  @keyframes sweep { from { transform: translateX(-100%); } to { transform: translateX(360%); } }

  /* ---------- 营地：画面铺满整页，工具浮在夜空上 ---------- */
  .ground { position: absolute; inset: 0; }
  .night {
    --md-on-surface: #f4efe4; --md-on-surface-variant: #ddd6c9; --md-outline: #a9a394; --md-outline-variant: #4b4c55;
    --md-surface: #12141b; --md-surface-container-low: #14161e; --md-surface-container: #191c25; --md-surface-container-high: #1e212b; --md-surface-container-highest: #2b2f3b;
    --md-primary: #ffb765; --md-on-primary: #3a1a06; --md-primary-container: #ffb765; --md-on-primary-container: #3a1a06; --md-secondary-container: #f4efe4; --md-on-secondary-container: #1b1c22;
    --fg: #f4efe4; --fg-2: #ddd6c9; --fg-3: #c3bdb0; --fg-4: #a9a394; --hover: rgb(244 239 228 / .12);
  }
  .night > header, .night > .filters { position: relative; z-index: 2; pointer-events: none; transition: opacity 260ms, transform 420ms var(--ease-out); }
  .night > header > :global(*), .night > .filters > :global(*) { pointer-events: auto; }
  .night .tabs, .night .chips { border-radius: 14px; background: rgb(16 18 25 / .58); }
  .night .chips { padding: 3px; }
  .night .search { flex: 0 1 330px; background: rgb(16 18 25 / .66); }
  .night .search:focus-within { background: rgb(16 18 25 / .9); }
  .night .ic, .night .tools :global(.launch-mode select) { background-color: rgb(16 18 25 / .62); }
  .night .ic:hover:not(:disabled) { background: rgb(48 50 62 / .92); }
  /* 标签平时收着，点进搜索框才展开 */
  .night .tagset { max-width: 0; padding-inline: 0; opacity: 0; visibility: hidden; transition: max-width 420ms var(--ease-out), opacity 200ms, visibility 0s 200ms; }
  .night .filters:focus-within .tagset, .night .tagset:hover, .night .tagset.any { max-width: 940px; padding-inline: 3px; opacity: 1; visibility: visible; transition-delay: 0s; }
  .ember { display: inline-block; width: 8px; height: 8px; margin-right: 7px; border-radius: 50%; }
  .chip.on .ember { box-shadow: 0 0 0 1.5px rgb(58 26 6 / .55); }
  .night.close > .filters { opacity: 0; transform: translateY(-10px); }
  .night.close > .filters > :global(*) { pointer-events: none; }

  .empty { display: grid; justify-items: center; gap: 14px; color: var(--fg-3); text-align: center; }
  .empty b { max-width: 420px; font-size: 16px; font-weight: 500; color: var(--fg); overflow-wrap: anywhere; }
  .act { height: 36px; padding: 0 16px; border-radius: 12px; border-color: transparent; background: var(--md-secondary-container); color: var(--md-on-secondary-container); font-size: 14px; }
  .act:hover { border-color: transparent; background: color-mix(in srgb, var(--md-secondary-container) 86%, var(--md-on-secondary-container)); }

  .tabs button:focus-visible, .ic:focus-visible, .join:focus-visible, .chip:focus-visible, .wipe:focus-visible, .token:focus-visible { outline: 2px solid var(--md-primary); outline-offset: 2px; }

  @container page (max-width: 1240px) { .tabs button { padding: 0 10px; gap: 6px; } .tools :global(.launch-mode select) { max-width: 132px; } }
  @container page (max-width: 1080px) { .tabs button :global(svg) { display: none; } .join { padding: 0 12px; } }
  @container page (max-width: 900px) { .tabs button:not(.on) .n { display: none; } .tools :global(.launch-mode) { display: none; } }
  @media (prefers-reduced-motion: reduce) { .pill { transition: none; } .scan.blind::before { animation: none; width: 100%; opacity: .5; } }
</style>
