<script lang="ts">
  // 营地视图：画面在 world.ts，这里管名字、座位上的人和入座按钮。
  import { onMount, untrack, type Snippet } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { fade, fly, scale } from 'svelte/transition';
  import Star from '@lucide/svelte/icons/star';
  import Lock from '@lucide/svelte/icons/lock';
  import Shield from '@lucide/svelte/icons/shield-check';
  import Copy from '@lucide/svelte/icons/copy';
  import Flame from '@lucide/svelte/icons/flame';
  import Eye from '@lucide/svelte/icons/eye';
  import Crown from '@lucide/svelte/icons/crown';
  import RotateCw from '@lucide/svelte/icons/rotate-cw';
  import X from '@lucide/svelte/icons/x';
  import type { ServerInspection } from '../../api/servers';
  import { app } from '../../stores/app.svelte';
  import { windowState } from '../../stores/window-state.svelte';
  import { sfx } from '../../sound/sfx.svelte';
  import { reduceMotion } from '../../motion';
  import { bump } from '../bump';
  import { isFull, metaOf, rowKey, signal, type Row } from '../rows';
  import { CampWorld, FIRE, seatOrder, seatsOf } from './world';

  type Star3 = 'on' | 'steam' | 'off';
  let { rows, stamp, sky, recent, streaming, scanning, progress, picked, info, inspecting, watching, beat, waiting, starOf, copyOnly, empty, onselect, onconnect, oncopy, onstar, onwatch, onretry, onclose, onmenu, onvisible, onfail }: {
    rows: Row[]; stamp: string; sky: boolean; recent: boolean; streaming: boolean; scanning: boolean; progress: number;
    picked: Row | null; info: ServerInspection | null; inspecting: boolean; watching: boolean; beat: number; waiting: boolean;
    starOf: (r: Row) => Star3; copyOnly: (r: Row) => boolean; empty: Snippet;
    onselect: (r: Row) => void; onconnect: (r: Row) => Promise<void> | void; oncopy: (r: Row) => void; onstar: (r: Row, el: HTMLElement) => void;
    onwatch: () => void; onretry: () => void; onclose: () => void; onmenu: (e: MouseEvent, r: Row) => void; onvisible: (rows: Row[]) => void; onfail: () => void;
  } = $props();

  let host: HTMLDivElement, canvas: HTMLCanvasElement;
  let world = $state.raw<CampWorld | null>(null);
  let labels = $state.raw<string[]>([]);
  let hover = $state<string | null>(null);
  let dragging = $state(false);
  const byKey = $derived(new Map(rows.map((r) => [rowKey(r), r])));
  const rowOf = (k: string) => byKey.get(k) ?? world?.rowOf(k);

  // ---------- 每帧把名字和座位摆到画面上 ----------
  const pins = new Map<string, HTMLElement>(), tags = new Map<number, HTMLElement>();
  const pin = (el: HTMLElement, key: string) => { pins.set(key, el); lay(key, el); return { destroy: () => { if (pins.get(key) === el) pins.delete(key); } }; };
  const tag = (el: HTMLElement, seat: number) => { tags.set(seat, el); return { update: (n: number) => { if (tags.get(seat) === el) tags.delete(seat); seat = n; tags.set(n, el); }, destroy: () => { if (tags.get(seat) === el) tags.delete(seat); } }; };
  let thumb = $state<HTMLElement>(), chair = $state<HTMLElement>();
  function lay(key: string, el: HTMLElement) {
    const a = world?.anchor(key); if (!a) return;
    const half = el.offsetWidth / 2 + 10, x = Math.max(half, Math.min(host.clientWidth - half, a.x));
    el.style.transform = `translate3d(${x.toFixed(1)}px,${a.y.toFixed(1)}px,0)`;
  }
  function place() {
    const w = world; if (!w) return;
    for (const [k, el] of pins) lay(k, el);
    if (thumb) { const t = w.travel; thumb.style.transform = `translateY(${(t.max ? t.at / t.max : 0) * 100}%)`; }
    if (!picked) return;
    const boxes: number[][] = [];
    for (const p of crowd) {
      const el = tags.get(p.seat), s = w.seatAt(p.seat); if (!el || !s) continue;
      const y = s.back ? s.foot + 4 : s.top - 25, hw = el.offsetWidth / 2, b = [s.x - hw - 2, y, s.x + hw + 2, y + 23];
      const show = w.opened > 0.72 && y < host.clientHeight - 112 && (p.seat === near || !boxes.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]));
      if (show) boxes.push(b);
      el.style.transform = `translate3d(${s.x.toFixed(1)}px,${y.toFixed(1)}px,0)`; el.style.opacity = show ? '1' : '0';
    }
    if (chair) { const s = w.mySeat >= 0 ? w.seatAt(w.mySeat) : null; chair.style.visibility = s && w.opened > 0.6 ? 'visible' : 'hidden'; if (s) { chair.style.width = `${s.scale * 1.05}px`; chair.style.height = `${s.scale * 1.15}px`; chair.style.transform = `translate3d(${s.x}px,${s.foot + s.scale * 0.12}px,0) translate(-50%,-100%)`; } }
  }

  let ready = $state(false);
  const broken = (e: unknown) => { console.warn('营地画面不可用，改用列表', e); onfail(); };
  onMount(() => {
    try {
      world = new CampWorld(canvas, {
        onhover: (k) => { hover = k; if (k) sfx.play('hover'); },
        onlabels: (k) => (labels = k),
        onplace: place,
        onland: () => sfx.camp('land'),
        onignite: () => sfx.camp('ignite'),
        onready: () => (ready = true),
        onfail: broken,
      });
    } catch (e) { broken(e); return; }
    const w = world, ro = new ResizeObserver(() => w.resize(host.clientWidth, host.clientHeight));
    ro.observe(host); w.resize(host.clientWidth, host.clientHeight);
    // 换壁纸、换深浅色时重新取色
    let t: ReturnType<typeof setTimeout>; const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => w.repaint(), 120); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme'] });
    const onVis = () => (pageHidden = document.hidden);
    document.addEventListener('visibilitychange', onVis);
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).camp = w;
    return () => { ro.disconnect(); mo.disconnect(); document.removeEventListener('visibilitychange', onVis); clearTimeout(t); sfx.hearth(false); w.destroy(); world = null; };
  });

  let pageHidden = $state(document.hidden);
  $effect(() => {
    const w = world; if (!w) return;
    const sleep = windowState.suspended || !!app.game?.running;
    w.setPaused(sleep);
    if (sleep) sfx.hearth(false);
  });

  let before = 0;
  $effect(() => {
    const w = world; if (!w) return;
    const n = rows.length;
    w.setRows(rows, { stamp, sky, recent, streaming, starred: (r) => untrack(() => starOf(r)) === 'on' });
    if (!streaming && before - n > 12) sfx.camp('douse');
    before = n;
  });
  $effect(() => { world?.setMoon(scanning ? Math.max(0.05, progress) : 1); });
  $effect(() => { const w = world, r = picked; if (!w) return; const falls = !!r && r.players <= 0 && sky; if (r && untrack(() => lastKey) !== rowKey(r)) { sfx.camp(falls ? 'fall' : 'walk'); } lastKey = r ? rowKey(r) : null; w.focus(r); });
  $effect(() => { if (world) sfx.hearth(!!picked && !dead); });
  let lastKey: string | null = null;

  // 停下脚步 240ms 后，给眼前还没测过的补测延迟
  let still: ReturnType<typeof setTimeout> | undefined;
  const settle = () => { clearTimeout(still); still = setTimeout(() => { if (world) onvisible(world.ahead(56)); }, 240); };
  $effect(() => { void rows; void stamp; if (world) settle(); return () => clearTimeout(still); });

  // ---------- 火边的人 ----------
  interface Guest { key: string; seat: number; name: string | null; score: number; seconds: number; top: boolean }
  let crowd = $state.raw<Guest[]>([]);
  let near = $state(-1), sat = $state(false);
  let seated = new Map<string, number>(), seatedFor = '';
  $effect(() => {
    const r = picked, w = world, list = info?.playerList ?? null;
    if (!r || !w) { crowd = []; seatedFor = ''; sat = false; connecting = false; near = -1; return; }
    const key = rowKey(r), order = seatOrder(r.maxPlayers), total = order.length;
    if (key !== seatedFor) { seatedFor = key; seated = new Map(); sat = false; connecting = false; near = -1; }
    const seen = new Map<string, number>();
    const guests = (list && list.length ? [...list].sort((a, b) => b.score - a.score) : Array.from({ length: Math.min(r.players, total) }, () => null)).slice(0, total).map((p, i) => {
      const base = p ? p.name || '…' : '?', n = seen.get(base) ?? 0; seen.set(base, n + 1);
      return { key: `${base}#${n}`, name: p ? p.name : null, score: p?.score ?? 0, seconds: p?.seconds ?? 0, top: !!p && i === 0 && p.score > 0 };
    });
    // 名单回来前坐着的影子就地换成真人，之后各坐各的位置
    const next = new Map<string, number>(), spare = [...seated].filter(([k]) => !guests.some((g) => g.key === k)).map(([, s]) => s), ghosts = [...seated.keys()].some((k) => k.startsWith('?')) ? spare : [];
    for (const g of guests) { const s = seated.get(g.key); if (s !== undefined) next.set(g.key, s); }
    const used = new Set(next.values()), free = [...ghosts, ...order].filter((s) => !used.has(s));
    for (const g of guests) if (!next.has(g.key)) { const s = free.find((x) => !used.has(x)); if (s === undefined) break; used.add(s); next.set(g.key, s); }
    seated = next;
    w.focus(r); w.setSeats(used, !dead);
    crowd = guests.filter((g) => next.has(g.key)).map((g) => ({ ...g, seat: next.get(g.key)! }));
  });
  const dead = $derived(!!picked && (info ? info.status !== 'online' && info.status !== 'querying' : !picked.responded));
  const full = $derived(!!picked && isFull(picked));
  const copying = $derived(!!picked && copyOnly(picked));
  const camp = $derived(picked ? metaOf(picked).camp : null);
  const mode = $derived(picked ? [picked.mode === '未知' ? '' : picked.mode, info?.difficulty].filter(Boolean).join(' · ') : '');
  const flame = (r: Row) => { const c = FIRE[r.mode] ?? [1, 0.62, 0.3]; return `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`; };
  const stay = (s: number) => (s < 60 ? `${Math.max(0, Math.round(s))} 秒` : s < 3600 ? `${Math.floor(s / 60)} 分` : `${(s / 3600).toFixed(1)} 时`);
  const ms = (n: number) => (reduceMotion() ? 0 : n);

  /** 先坐下，再连服 */
  export function join() {
    const r = picked; if (!r || !world) return;
    if (dead) return onretry();
    if (copying) return oncopy(r);
    if (full) return onwatch();
    if (waiting || sat) return;
    sat = true; world.sit(true); sfx.camp('sit');
    const key = rowKey(r);
    setTimeout(async () => {
      if (!picked || rowKey(picked) !== key) return;
      connecting = true; await onconnect(picked); connecting = false;
    }, ms(560));
    connecting = true;
  }
  let connecting = $state(false);
  // 确认框里点了取消、或者没连成，就站起来
  $effect(() => { if (sat && !connecting && !waiting) { sat = false; world?.sit(false); } });
  export function step(dx: number, dy: number) { return !!world?.step(dx, dy); }
  /** 键盘或鼠标正指着的那一台 */
  export function current(): Row | null { return hover ? (rowOf(hover) ?? null) : null; }

  // ---------- 指针 ----------
  let down: { x: number; y: number; at: number; moved: boolean } | null = null;
  const at = (e: MouseEvent) => { const b = host.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] as const; };
  const onUi = (e: Event) => !!(e.target as Element).closest('button, .bar, .title');
  function move(e: PointerEvent) {
    if (!world) return; const [x, y] = at(e);
    if (down) { const dy = y - down.y; if (!down.moved && Math.hypot(x - down.x, dy) > 6) { down.moved = true; dragging = !picked; host.setPointerCapture(e.pointerId); } if (down.moved && !picked) { world.walk(dy * 0.045); down.y = y; down.x = x; walked(Math.abs(dy)); } }
    world.point(x, y);
    if (picked) { let best = -1, d = 1; for (const g of crowd) { const s = world.seatAt(g.seat); if (!s) continue; const q = Math.hypot((s.x - x) / (s.scale * 0.5), ((s.top + s.foot) / 2 - y) / (s.scale * 0.62)); if (q < d) { d = q; best = g.seat; } } if (best !== near) { near = best; if (best >= 0) sfx.play('hover'); } }
  }
  function press(e: PointerEvent) { if (e.button || onUi(e)) return; const [x, y] = at(e); down = { x, y, at: performance.now(), moved: false }; }
  function release(e: PointerEvent) {
    const d = down; down = null; dragging = false; if (!d || d.moved || onUi(e) || !world) return;
    const [x, y] = at(e);
    if (picked) { if (near < 0) { sfx.play('close'); onclose(); } return; }
    const k = world.pick(x, y), r = k && rowOf(k); if (r) onselect(r);
  }
  let paced = 0, dist = 0;
  /** 踩草声跟着走的距离来 */
  function walked(d: number) { dist += d; const now = performance.now(); if (dist > 90 && now - paced > 150) { dist = 0; paced = now; sfx.camp('step'); } settle(); }
  function wheel(e: WheelEvent) {
    if ((e.target as Element).closest('.scrolls')) return; e.preventDefault(); if (!world || picked) return;
    const px = e.deltaMode ? e.deltaY * 32 : e.deltaY; world.walk(px * 0.075); walked(Math.abs(px));
  }
  function menu(e: MouseEvent) { e.preventDefault(); if (!world) return; const [x, y] = at(e), k = picked ? rowKey(picked) : world.pick(x, y), r = k && rowOf(k); if (r) onmenu(e, r); }
  function twice(e: MouseEvent) { if (onUi(e) || !picked) return; join(); }
  function rail(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId);
    const go = (ev: PointerEvent) => { const b = el.getBoundingClientRect(); world?.walkTo(((ev.clientY - b.top) / b.height) * world.travel.max); walked(30); };
    go(e); el.onpointermove = go; el.onpointerup = () => { el.onpointermove = null; el.onpointerup = null; };
  }
  const long = $derived((sky ? rows.reduce((n, r) => n + (r.players > 0 ? 1 : 0), 0) : rows.length) > 24);
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (键盘操作在页面统一处理) -->
<div class="camp" class:grab={dragging} class:point={!!hover || near >= 0} role="application" aria-label="服务器营地" bind:this={host}
     onpointermove={move} onpointerdown={press} onpointerup={release} onpointercancel={() => { down = null; dragging = false; }} onpointerleave={() => { world?.leave(); near = -1; }} onwheel={wheel} oncontextmenu={menu} ondblclick={twice}>
  <canvas bind:this={canvas} class:ready aria-hidden="true"></canvas>

  {#each labels as k (k)}
    {@const r = rowOf(k)}
    {#if r}
      {@const on = hover === k}
      {@const star = starOf(r)}
      <div class="pin" class:on use:pin={k}>
        <div class="name" in:scale={{ start: 0.7, duration: ms(220), easing: cubicOut }} out:fade={{ duration: ms(120) }}>
          {#if r.people}<span class="faces">{#each r.people.slice(0, 3) as p, i (i)}<span class="face">{#if p.avatar}<img src={p.avatar} alt="" draggable="false" />{:else}{[...p.name.trim()][0] ?? '友'}{/if}</span>{/each}</span>{/if}
          {#if star === 'on'}<Star size={12} fill="currentColor" class="fav" />{/if}{#if r.password}<Lock size={12} />{/if}
          <b>{r.people ? r.people.map((p) => p.name).join('、') : r.name}</b>
          {#if r.maxPlayers && r.joinable !== false}<span class="n" class:full={isFull(r)}>{r.players}/{r.maxPlayers}</span>{/if}
          {#if on && r.joinable !== false}
            <span class="more" in:fade={{ duration: ms(140) }}>{metaOf(r).camp?.name ?? r.map}</span>
            {#if r.ping !== null}<span class="more ping q{signal(r.ping)}">{r.ping}</span>{/if}
          {/if}
        </div>
      </div>
    {/if}
  {/each}

  {#if long && !picked}<div class="rail" role="presentation" onpointerdown={rail} transition:fade={{ duration: ms(200) }}><i><b bind:this={thumb}></b></i></div>{/if}

  {#if picked}
    {#each crowd as g (g.key)}
      <div class="guest" class:on={near === g.seat} use:tag={g.seat}>
        {#if g.name}<span in:fade={{ duration: ms(240) }}>{#if g.top}<Crown size={13} fill="currentColor" />{/if}{g.name}{#if near === g.seat}<em>{g.score}</em><em>{stay(g.seconds)}</em>{/if}</span>{/if}
      </div>
    {/each}
    {#if !dead && !copying && !full && !sat}
      <button type="button" class="chair" bind:this={chair} data-sfx="none" aria-label="坐下加入" onpointerenter={() => { world?.ghost(true); sfx.play('hover'); }} onpointerleave={() => world?.ghost(false)} onclick={join}></button>
    {/if}
    <div class="title" in:fly={{ y: -14, duration: ms(420), delay: ms(260), easing: cubicOut }} out:fade={{ duration: ms(140) }}>
      <h2>{picked.name}</h2>
      <p>
        {#if camp || picked.map}<span title={picked.map}>{camp?.name ?? picked.map}{#if camp}<i class="pips" role="img" aria-label="第 {camp.chapter} 章，共 {camp.chapters} 章">{#each { length: camp.chapters } as _, i (i)}<i class:on={i < camp.chapter}></i>{/each}</i>{/if}</span>{/if}
        {#if mode}<span><i class="dot" style:background={flame(picked)}></i>{mode}</span>{/if}
        {#if picked.ping !== null && !dead}<span class="ping q{signal(picked.ping)}">{picked.ping} ms</span>{/if}
        {#if !dead}<span class="tally"><b use:bump={picked.players}>{picked.players}</b>/{picked.maxPlayers}</span>{/if}
        {#if picked.password}<Lock size={15} aria-label="需要密码" />{/if}{#if picked.vac}<Shield size={15} aria-label="VAC" />{/if}
      </p>
    </div>
    <div class="bar" in:fly={{ y: 26, duration: ms(420), delay: ms(320), easing: cubicOut }} out:fade={{ duration: ms(140) }}>
      {#key rowKey(picked)}
        <button type="button" class="round" class:on={starOf(picked) === 'on'} data-sfx="none" aria-pressed={starOf(picked) === 'on'} aria-label={starOf(picked) === 'on' ? '取消收藏' : '收藏'} title={starOf(picked) === 'on' ? '取消收藏' : '收藏'} onclick={(e) => picked && onstar(picked, e.currentTarget)}><Star size={19} fill={starOf(picked) === 'on' ? 'currentColor' : 'none'} /></button>
      {/key}
      <button type="button" class="main" class:hold={full && !dead && !copying} data-sfx="none" disabled={(waiting && !copying && !dead) || (dead && inspecting) || sat} onclick={join} onpointerenter={() => world?.ghost(!full && !dead && !copying)} onpointerleave={() => world?.ghost(false)}>
        {#if dead}<RotateCw size={18} class={inspecting ? 'spin' : ''} />重试{:else if copying}<Copy size={18} />复制命令{:else if full}<Eye size={19} />{watching ? '等着呢' : '等空位'}{#if watching}{#key beat}<i class="lap"></i>{/key}{/if}{:else}<Flame size={19} fill="currentColor" />加入{/if}
      </button>
      {#if !copying || dead}<button type="button" class="round" data-sfx="none" aria-label="复制连接命令" title="复制连接命令" onclick={() => picked && oncopy(picked)}><Copy size={18} /></button>{/if}
      <button type="button" class="round" data-sfx="close" aria-label="离开" title="离开（Esc）" onclick={onclose}><X size={19} /></button>
    </div>
  {:else if !rows.length && !streaming}
    <div class="void">{@render empty()}</div>
  {/if}
  <span class="sr" aria-live="polite">{hover ? (rowOf(hover)?.name ?? '') : ''}</span>
</div>

<style>
  .camp { position: absolute; inset: 0; overflow: hidden; touch-action: none; user-select: none; background: #0a0d12; color: #f4efe4; }
  .camp.point { cursor: pointer; }
  .camp.grab { cursor: grabbing; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; opacity: 0; transition: opacity .7s ease-out; }
  canvas.ready { opacity: 1; }

  /* ---------- 火上的名字 ---------- */
  .pin { position: absolute; left: 0; top: 0; pointer-events: none; will-change: transform; }
  .pin.on { z-index: 3; }
  .name { position: absolute; left: 0; bottom: 4px; display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 15px; translate: -50% 0; border-radius: 17px; white-space: nowrap; font-size: 15px; text-shadow: 0 1px 2px rgb(0 0 0 / .85), 0 0 12px rgb(0 0 0 / .75); transform-origin: 50% 100%; transition: scale 260ms var(--ease-spring, cubic-bezier(.3, 1.5, .5, 1)); }
  /* 名字后面只衬一团柔影，没有框 */
  .name::before, .name::after { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; transition: opacity 180ms; }
  .name::before { inset: -3px -14px; background: radial-gradient(50% 50% at 50% 50%, rgb(6 8 12 / .74), rgb(6 8 12 / .44) 55%, transparent); }
  .name::after { opacity: 0; background: #fff6e4; box-shadow: 0 10px 30px -8px rgb(0 0 0 / .7), 0 0 34px -4px rgb(255 170 80 / .6); }
  .name b { max-width: 210px; overflow: hidden; text-overflow: ellipsis; font-weight: 500; }
  .on .name { scale: 1.1; color: #2b1a10; text-shadow: none; }
  .on .name::before { opacity: 0; } .on .name::after { opacity: 1; }
  .on .n { color: #b4500f; } .on .more { color: rgb(43 26 16 / .72); } .on .name :global(.fav) { color: #d88a10; }
  .on .ping.q3 { color: #1c7a43; } .on .ping.q2 { color: #8a6410; } .on .ping.q1 { color: #b13a22; }
  .on .name b { max-width: 340px; }
  .name :global(.fav) { color: #ffd479; }
  .n { font-variant-numeric: tabular-nums; color: #ffce8f; }
  .n.full { color: rgb(244 239 228 / .74); }
  .more { color: rgb(244 239 228 / .74); }
  .ping { font-variant-numeric: tabular-nums; }
  .ping.q3 { color: #9fe3b4; } .ping.q2 { color: #f3d58a; } .ping.q1 { color: #f1a08c; }
  .faces { display: flex; margin-left: -4px; }
  .face { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; overflow: hidden; font-size: 12px; color: #2b1a10; background: #ffce8f; box-shadow: 0 0 0 1.5px rgb(10 12 17 / .8); }
  .face + .face { margin-left: -7px; }
  .face img { width: 100%; height: 100%; object-fit: cover; }

  /* ---------- 走了多远 ---------- */
  .rail { position: absolute; right: 6px; top: 40%; bottom: 14%; width: 22px; display: grid; justify-items: center; cursor: grab; opacity: .55; transition: opacity 160ms; }
  .rail:hover { opacity: 1; }
  .rail i { position: relative; width: 3px; height: 100%; border-radius: 2px; background: rgb(244 239 228 / .2); }
  .rail b { position: absolute; inset: 0; pointer-events: none; }
  .rail b::after { content: ''; position: absolute; left: 50%; top: 0; width: 11px; height: 11px; border-radius: 50%; translate: -50% -50%; background: #ffb765; box-shadow: 0 0 12px 3px rgb(255 160 70 / .55); }

  /* ---------- 坐在火边 ---------- */
  .guest { position: absolute; left: 0; top: 0; opacity: 0; pointer-events: none; transition: opacity 200ms; }
  .guest.on { z-index: 3; }
  .guest span { position: absolute; left: 0; top: 0; translate: -50% 0; display: inline-flex; align-items: center; gap: 6px; height: 23px; padding: 0 8px; border-radius: 9px; white-space: nowrap; font-size: 14px; text-shadow: 0 1px 3px rgb(0 0 0 / .9), 0 0 10px rgb(0 0 0 / .6); }
  .guest.on span { background: rgb(10 12 17 / .84); text-shadow: none; }
  .guest :global(svg) { color: #ffd479; }
  .guest em { font-style: normal; font-variant-numeric: tabular-nums; color: #ffce8f; }
  .guest em + em { color: rgb(244 239 228 / .7); }
  .chair { position: absolute; left: 0; top: 0; border-radius: 40% 40% 46% 46%; cursor: pointer; }
  .chair:focus-visible { outline: 2px solid #ffce8f; }

  .title { position: absolute; left: 50%; top: max(92px, 10.5%); translate: -50% 0; display: grid; justify-items: center; gap: 7px; max-width: min(760px, 80%); text-align: center; text-shadow: 0 2px 14px rgb(0 0 0 / .55); cursor: default; }
  .title::before { content: ''; position: absolute; inset: -80px -240px -70px; z-index: -1; background: radial-gradient(50% 50% at 50% 50%, rgb(5 8 16 / .34), rgb(5 8 16 / .2) 45%, transparent); }
  h2 { margin: 0; font-size: 36px; font-weight: 500; line-height: 1.25; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  .title p { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 4px 22px; margin: 0; font-size: 17px; color: rgb(244 239 228 / .86); }
  .title p > span { display: inline-flex; align-items: center; gap: 8px; }
  .tally { font-variant-numeric: tabular-nums; }
  .tally b { display: inline-block; margin-right: -6px; font-weight: 500; color: #ffce8f; }
  .tally { gap: 7px !important; }
  .dot { width: 9px; height: 9px; border-radius: 50%; box-shadow: 0 0 9px currentColor; }
  .pips { display: inline-flex; gap: 3px; }
  .pips i { width: 4px; height: 11px; border-radius: 2px; background: rgb(244 239 228 / .3); }
  .pips i.on { background: #ffce8f; }

  /* 主按钮不用渐变底：浏览器第一次画渐变要现编译，镜头正飞着会卡一下 */
  .bar { position: absolute; left: 50%; bottom: 26px; translate: -50% 0; display: flex; align-items: center; gap: 12px; }
  .main { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 9px; min-width: 168px; height: 54px; padding: 0 30px; border-radius: 27px; overflow: hidden; font-size: 18px; color: #3a1a06; background: #ffb868; box-shadow: 0 10px 34px -8px rgb(255 140 50 / .65), inset 0 1px 0 rgb(255 255 255 / .5), inset 0 -16px 20px -12px rgb(255 112 30 / .6), inset 0 14px 18px -12px rgb(255 232 180 / .7); transition: transform 180ms var(--ease-out), filter 160ms, opacity 160ms; }
  .main:hover:not(:disabled) { transform: translateY(-2px) scale(1.03); filter: brightness(1.06); }
  .main:active:not(:disabled) { transform: scale(.95); }
  .main:disabled { opacity: .55; cursor: default; }
  .main.hold { color: #f4efe4; background: rgb(24 26 34 / .86); box-shadow: inset 0 0 0 1.5px rgb(255 206 143 / .5); }
  .lap { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: #ffb765; transform-origin: 0 50%; animation: lap 5s linear both; }
  @keyframes lap { from { transform: scaleX(0); } }
  .round { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 50%; color: #f4efe4; background: rgb(24 26 34 / .72); transition: transform 180ms var(--ease-out), background 160ms, color 160ms; }
  .round:hover { background: rgb(48 50 62 / .9); transform: translateY(-2px); }
  .round:active { transform: scale(.9); }
  .round.on { color: #ffd479; }
  .main:focus-visible, .round:focus-visible { outline: 2px solid #ffce8f; outline-offset: 3px; }

  .void { position: absolute; inset: 40% 0 auto; display: grid; justify-items: center; }
  .void > :global(*) { padding: 26px 34px; border-radius: 22px; background: rgb(10 12 17 / .6); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  @container page (max-width: 1080px) { h2 { font-size: 29px; } }
</style>
