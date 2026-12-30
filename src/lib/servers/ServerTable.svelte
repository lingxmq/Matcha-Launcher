<script lang="ts">
  // 服务器列表：固定行高的虚拟滚动，两万行也只渲染看得见的三十来行。
  // 行的位置写在 transform 上：换排序、改筛选时，还在屏幕里的行会滑到新位置；平时滚动不触发任何过渡。
  import type { Snippet } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import Star from '@lucide/svelte/icons/star';
  import Lock from '@lucide/svelte/icons/lock';
  import Shield from '@lucide/svelte/icons/shield-check';
  import Copy from '@lucide/svelte/icons/copy';
  import Play from '@lucide/svelte/icons/play';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import { reduceMotion } from '../motion';
  import { isFull, metaOf, rowKey, signal, type Row, type Sort, type SortKey } from './rows';
  import { bump } from './bump';

  type Star3 = 'on' | 'steam' | 'off';
  let { rows, kind = 'pool', selected, glow, sort, streaming = false, probing, reset, epoch, tags, starOf, copyOnly, empty, onsort, onselect, onconnect, oncopy, onstar, ontag, onmenu, onvisible }: {
    rows: Row[]; kind?: 'pool' | 'history' | 'friends'; selected: string | null; glow: string | null; sort: Sort | null; streaming?: boolean;
    /** 正在补测延迟的地址 */
    probing: ReadonlySet<string>;
    /** 变了就回到顶部：标签页、筛选、排序 */
    reset: string;
    /** 变了就播放归位动效，滚动位置不动 */
    epoch: number;
    tags: string[]; starOf: (r: Row) => Star3; copyOnly: (r: Row) => boolean; empty: Snippet;
    onsort: (key: SortKey) => void; onselect: (r: Row) => void; onconnect: (r: Row) => void; oncopy: (r: Row) => void;
    onstar: (r: Row, el: HTMLElement) => void; ontag: (tag: string) => void; onmenu: (e: MouseEvent, r: Row) => void; onvisible: (rows: Row[]) => void;
  } = $props();

  const H = 44, HEAD = 36, OVER = 6;
  let box = $state<HTMLDivElement>();
  let top = $state(0), height = $state(0);
  const start = $derived(Math.max(0, Math.floor(top / H) - OVER));
  const view = $derived(rows.slice(start, Math.ceil((top + height) / H) + OVER));

  // 归位动效只开一小会儿，滚动时行的进出不带任何动画
  let settling = $state(true);
  let calm: ReturnType<typeof setTimeout> | undefined;
  $effect.pre(() => {
    void reset; void epoch;
    settling = true;
    clearTimeout(calm);
    calm = setTimeout(() => (settling = false), 420);
  });
  $effect(() => { void reset; if (box) box.scrollTop = 0; });
  $effect(() => () => clearTimeout(calm));

  // 停下来 240ms 后，把看得见的行报给页面去补测延迟
  $effect(() => {
    const seen = rows.slice(Math.floor(top / H), Math.ceil((top + height) / H));
    const t = setTimeout(() => onvisible(seen), 240);
    return () => clearTimeout(t);
  });

  /** 把某一行滚进视野；差得远时先跳到附近再滑过去 */
  export function reveal(key: string, center = false) {
    const i = rows.findIndex((r) => rowKey(r) === key);
    if (i < 0 || !box) return;
    const y = i * H, room = box.clientHeight - HEAD;
    if (!center) {
      if (y < box.scrollTop) box.scrollTop = y;
      else if (y + H > box.scrollTop + room) box.scrollTop = y + H - room;
      return;
    }
    const to = Math.max(0, y - room / 2 + H / 2);
    if (Math.abs(to - box.scrollTop) > 2400) box.scrollTop = to + Math.sign(box.scrollTop - to) * 900;
    box.scrollTo({ top: to, behavior: reduceMotion() ? 'auto' : 'smooth' });
  }

  function appear(_node: Element, i: number) {
    if ((!settling && !streaming) || reduceMotion()) return { duration: 0 };
    return { duration: 260, delay: Math.min(Math.max(0, i - Math.floor(top / H)), 18) * 12, easing: cubicOut, css: (t: number) => `opacity:${t};translate:0 ${(1 - t) * 10}px` };
  }

  const cols = $derived<{ id: string; label: string; key?: SortKey }[]>([
    { id: 'name', label: '服务器', key: 'name' },
    ...(kind === 'friends' ? [] : [{ id: 'game', label: '游戏', key: 'game' as const }]),
    { id: 'seat', label: '玩家', key: 'players' },
    { id: 'map', label: '地图', key: 'map' },
    ...(kind === 'history' ? [{ id: 'when', label: '上次游玩', key: 'lastPlayed' as const }] : []),
    { id: 'tags', label: kind === 'friends' ? '好友' : '标签' },
    { id: 'ping', label: '延迟', key: 'ping' },
  ]);
  const ago = (sec?: number) => {
    if (!sec) return '';
    const m = Math.max(0, Math.round((Date.now() / 1000 - sec) / 60));
    return m < 1 ? '刚刚' : m < 60 ? `${m} 分钟前` : m < 1440 ? `${Math.round(m / 60)} 小时前` : m < 43200 ? `${Math.round(m / 1440)} 天前` : new Date(sec * 1000).toLocaleDateString('zh-CN');
  };
  /** 正在筛的标签排到最前，其余按服务器给的顺序 */
  const chips = (r: Row) => { const m = metaOf(r); const on = (i: number) => tags.some((t) => m.lower[i].startsWith(t)); return m.tags.map((text, i) => ({ text, on: on(i) })).sort((a, b) => Number(b.on) - Number(a.on)).slice(0, 6); };
</script>

<div class="table {kind}" class:settling role="grid" aria-label="服务器列表" aria-rowcount={rows.length} aria-busy={streaming} tabindex="0"
     bind:this={box} bind:clientHeight={height} onscroll={() => { if (box) top = box.scrollTop; }}>
  <div class="head line" role="row">
    <span class="c-star"></span>
    {#each cols as c (c.id)}
      {@const on = !!c.key && sort?.key === c.key}
      <div class="th c-{c.id}" role="columnheader" aria-sort={on ? (sort?.desc ? 'descending' : 'ascending') : undefined}>
        {#if c.key && sort}
          <button type="button" class:on data-sfx="tab" onclick={() => onsort(c.key!)}>{c.label}<span class="arrow" class:down={on && sort.desc}><ArrowUp size={13} strokeWidth={2.4} /></span></button>
        {:else}{c.label}{/if}
      </div>
    {/each}
    <span></span>
  </div>

  {#if rows.length}
    <div class="body" role="rowgroup" style:height="{rows.length * H}px">
      {#each view as r, n (rowKey(r))}
        {@const i = start + n}
        {@const key = rowKey(r)}
        {@const camp = metaOf(r).camp}
        {@const star = starOf(r)}
        {@const join = r.joinable !== false}
        {@const bars = signal(r.ping)}
        <!-- svelte-ignore a11y_click_events_have_key_events (方向键、回车由页面统一处理) -->
        <div class="row line" class:picked={selected === key} class:glow={glow === key} class:off={!r.responded} class:idle={!join} role="row" tabindex="-1" aria-selected={selected === key} aria-rowindex={i + 1}
             data-sfx={!join ? 'none' : selected ? 'click' : 'open'} style:transform="translateY({i * H}px)" in:appear|global={i}
             onclick={() => join && onselect(r)} ondblclick={() => join && onconnect(r)} oncontextmenu={(e) => onmenu(e, r)}>
          <span role="gridcell" class="c-star">
            {#if join}
              <button type="button" class="star {star}" data-sfx="none" aria-pressed={star === 'on'} aria-label={star === 'on' ? `取消收藏 ${r.name}` : `收藏 ${r.name}`}
                      onclick={(e) => { e.stopPropagation(); onstar(r, e.currentTarget); }} ondblclick={(e) => e.stopPropagation()}><Star size={15} fill={star === 'off' ? 'none' : 'currentColor'} /></button>
            {/if}
          </span>
          <span role="gridcell" class="c-name" title={r.name}><b>{r.name}</b>{#if r.password}<Lock size={13} aria-label="需要密码" />{/if}{#if r.vac}<Shield size={13} class="vac" aria-label="VAC" />{/if}</span>
          {#if kind !== 'friends'}<span role="gridcell" class="c-game" title={r.gameDesc}>{r.gameDesc}</span>{/if}
          <span role="gridcell" class="c-seat" class:none={!r.players} class:full={r.responded && isFull(r)}>
            {#if join && r.maxPlayers}
              <span class="num"><b use:bump={r.players}>{r.players}</b>/{r.maxPlayers}</span><i class="fill"><i style:transform="scaleX({Math.min(1, r.players / r.maxPlayers)})"></i></i>
            {/if}
          </span>
          <span role="gridcell" class="c-map" title={r.map}><span class="m">{camp?.name ?? r.map}</span>{#if camp}<span class="pips" role="img" aria-label="第 {camp.chapter} 章，共 {camp.chapters} 章">{#each { length: camp.chapters } as _, p (p)}<i class:on={p < camp.chapter}></i>{/each}</span>{/if}</span>
          {#if kind === 'history'}<span role="gridcell" class="c-when">{ago(r.lastPlayed)}</span>{/if}
          <span role="gridcell" class="c-tags">
            {#if r.people}
              <span class="faces">{#each r.people.slice(0, 3) as p, n (n)}<span class="face">{#if p.avatar}<img src={p.avatar} alt="" draggable="false" />{:else}{[...p.name.trim()][0] ?? '友'}{/if}</span>{/each}</span>
              <span class="who">{r.people.map((p) => p.name).join('、')}</span>
            {:else}
              {#each chips(r) as t, n (`${n}:${t.text}`)}
                <button type="button" class="tagchip" class:on={t.on} data-sfx={t.on ? 'toggleOff' : 'toggleOn'} onclick={(e) => { e.stopPropagation(); ontag(t.text); }} ondblclick={(e) => e.stopPropagation()}>{t.text}</button>
              {/each}
            {/if}
          </span>
          <span role="gridcell" class="c-ping q{bars}" class:wait={join && r.responded && r.ping === null && (streaming || probing.has(r.addr))}>
            {#if join}
              {#if r.responded}<span class="sig" aria-hidden="true"><i></i><i></i><i></i></span>{#if r.ping !== null}<b>{r.ping}</b>{/if}{:else}离线{/if}
            {/if}
          </span>
          <span role="gridcell" class="c-act">
            {#if join}
              {#if copyOnly(r)}
                <button type="button" class="go" data-sfx="none" onclick={(e) => { e.stopPropagation(); oncopy(r); }} ondblclick={(e) => e.stopPropagation()}><Copy size={13} />复制</button>
              {:else}
                <button type="button" class="copy" data-sfx="none" title="复制连接命令" aria-label="复制 {r.name} 的连接命令" onclick={(e) => { e.stopPropagation(); oncopy(r); }} ondblclick={(e) => e.stopPropagation()}><Copy size={14} /></button>
                <button type="button" class="go" onclick={(e) => { e.stopPropagation(); onconnect(r); }} ondblclick={(e) => e.stopPropagation()}><Play size={11} fill="currentColor" />连接</button>
              {/if}
            {/if}
          </span>
        </div>
      {/each}
    </div>
  {:else if streaming}
    <div class="ghosts" aria-hidden="true">{#each { length: 14 } as _, i (i)}<div class="line" style:--i={i}><i></i><i></i><i></i><i></i><i></i><i></i></div>{/each}</div>
  {:else}
    <div class="blank">{@render empty()}</div>
  {/if}
</div>

<style>
  .table { position: relative; height: 100%; overflow: hidden auto; outline: none; container: tbl / inline-size; scrollbar-gutter: stable; overscroll-behavior: contain; }
  .line {
    display: grid; align-items: center; column-gap: 14px; padding: 0 12px 0 8px;
    grid-template-columns: 30px minmax(180px, 2.3fr) minmax(90px, 1fr) 112px minmax(120px, 1.15fr) minmax(130px, 1.5fr) 66px 104px;
  }
  .history .line { grid-template-columns: 30px minmax(180px, 2.3fr) minmax(90px, 1fr) 112px minmax(120px, 1.15fr) 88px minmax(110px, 1.2fr) 66px 104px; }
  /* 好友页先看人，再看在哪 */
  .friends .line { grid-template-columns: 30px minmax(150px, 1.2fr) minmax(180px, 2.2fr) 112px minmax(120px, 1.2fr) 66px 104px; }
  .friends .c-star { order: -2; }
  .friends .c-tags { order: -1; }

  /* ---------- 表头 ---------- */
  .head { position: sticky; top: 0; z-index: 3; height: 36px; background: var(--md-surface-container); border-bottom: 1px solid var(--line-soft); font-size: 13px; color: var(--fg-2); }
  .th { height: 100%; display: flex; align-items: center; }
  .th button { display: flex; align-items: center; gap: 4px; width: 100%; height: 100%; color: inherit; transition: color var(--dur); }
  .th button:hover { color: var(--fg); }
  .th button.on { color: var(--md-primary); }
  .arrow { display: grid; opacity: 0; transform: translateY(3px); transition: opacity var(--dur), transform 260ms var(--ease-out); }
  .th button:hover .arrow { opacity: .5; transform: none; }
  .th button.on .arrow { opacity: 1; transform: none; }
  .th button.on .arrow.down { transform: rotate(180deg); }
  .th button:focus-visible { outline: 2px solid var(--md-primary); outline-offset: -4px; border-radius: 8px; }

  /* ---------- 行 ---------- */
  .body { position: relative; }
  .row { position: absolute; inset: 0 0 auto; height: 44px; font-size: 13.5px; color: var(--fg-2); cursor: default; outline: none; box-shadow: inset 0 -1px var(--line-soft); transition: background var(--dur); }
  .settling .row { transition: background var(--dur), transform 360ms var(--ease-out); }
  .row > span { min-width: 0; }
  .row:not(.idle, .picked):hover { background: color-mix(in srgb, var(--md-on-surface) 6%, transparent); }
  .row.picked { background: color-mix(in srgb, var(--md-secondary-container) 78%, transparent); color: var(--md-on-secondary-container); }
  .row.off > :not(.c-star, .c-act) { opacity: .5; }
  .row.glow::before { content: ''; position: absolute; inset: 2px 4px; border-radius: 10px; pointer-events: none; box-shadow: inset 0 0 0 2px var(--md-primary); animation: glow 1.1s var(--ease-out) both; }
  @keyframes glow { 0% { opacity: 0; scale: 1.02 1.3; } 25% { opacity: 1; scale: 1; } 100% { opacity: 0; } }

  .star { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 10px; color: var(--fg-4); transition: color var(--dur), background var(--dur), transform 160ms var(--ease-out); }
  .star.off { opacity: .55; }
  .row:hover .star { opacity: 1; }
  .star:hover { background: var(--hover); color: var(--fg); }
  .star:active { transform: scale(.82); }
  .star.steam { color: var(--fg-3); opacity: 1; }
  .star.on { color: var(--md-primary); opacity: 1; }

  .row .c-name { display: flex; align-items: center; gap: 7px; color: var(--fg-4); }
  .c-name b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; font-size: 14.5px; color: var(--fg); }
  .c-name :global(svg) { flex: none; }
  .row.picked .c-name, .picked .c-name b { color: inherit; }
  .c-game, .c-when, .m, .who { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  /* 人数：数字右对齐，后面一条容量。有空位的亮，满员的压暗 */
  .c-seat { display: flex; align-items: center; gap: 9px; font-variant-numeric: tabular-nums; }
  .num { width: 46px; text-align: right; white-space: nowrap; color: var(--fg-3); }
  .num b { display: inline-block; font-weight: 500; font-size: 15px; color: var(--fg); }
  .picked .num, .picked .num b { color: inherit; }
  .none .num b { color: var(--fg-4); }
  .full .num b { color: var(--fg-3); }
  .fill { flex: 1; height: 4px; border-radius: 2px; overflow: hidden; background: color-mix(in srgb, var(--md-on-surface) 12%, transparent); }
  .fill i { display: block; height: 100%; border-radius: 2px; background: var(--md-primary); transform-origin: 0 50%; transition: transform 420ms var(--ease-out); }
  .full .fill i { background: color-mix(in srgb, var(--md-on-surface) 34%, transparent); }

  .c-map { display: flex; align-items: center; gap: 9px; }
  .m { min-width: 0; }
  .pips { flex: none; display: flex; gap: 3px; }
  .pips i { width: 4px; height: 10px; border-radius: 2px; background: color-mix(in srgb, currentColor 22%, transparent); }
  .pips i.on { background: currentColor; }

  /* 放不下的标签整颗换行后被裁掉，不会露半截 */
  .c-tags { display: flex; flex-wrap: wrap; gap: 6px; height: 24px; overflow: hidden; }
  .friends .c-tags { flex-wrap: nowrap; align-items: center; height: 28px; }
  .tagchip { height: 24px; padding: 0 9px; border-radius: 8px; font-size: 12.5px; color: var(--fg-2); background: color-mix(in srgb, var(--md-on-surface) 7%, transparent); transition: background var(--dur), color var(--dur), transform 160ms var(--ease-out); }
  .tagchip:hover { color: var(--fg); background: color-mix(in srgb, var(--md-on-surface) 15%, transparent); }
  .tagchip:active { transform: scale(.94); }
  .tagchip.on { background: var(--md-primary-container); color: var(--md-on-primary-container); }
  .faces { display: flex; flex: none; }
  .face { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; overflow: hidden; font-size: 13px; background: var(--md-tertiary-container); color: var(--md-on-tertiary-container); box-shadow: 0 0 0 2px var(--md-surface-container); }
  .face + .face { margin-left: -8px; }
  .face img { width: 100%; height: 100%; object-fit: cover; }

  .c-ping { display: flex; align-items: center; gap: 7px; font-variant-numeric: tabular-nums; }
  .c-ping b { font-weight: 500; }
  .sig { display: flex; align-items: flex-end; gap: 2px; }
  .sig i { width: 3px; border-radius: 1px; background: color-mix(in srgb, var(--md-on-surface) 18%, transparent); transition: background 260ms; }
  .sig i:nth-child(1) { height: 5px; } .sig i:nth-child(2) { height: 9px; } .sig i:nth-child(3) { height: 13px; }
  .q3 .sig i, .q2 .sig i:nth-child(-n + 2) { background: var(--md-primary); }
  .q1 .sig i:nth-child(1) { background: var(--md-tertiary); }
  .q1 b { color: var(--fg-3); }
  .wait .sig i { animation: wait 1.1s ease-in-out infinite; }
  .wait .sig i:nth-child(2) { animation-delay: .14s; } .wait .sig i:nth-child(3) { animation-delay: .28s; }
  @keyframes wait { 40% { background: var(--md-primary); transform: scaleY(1.15); } }

  .c-act { display: flex; justify-content: flex-end; align-items: center; gap: 4px; }
  .copy { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 9px; color: var(--fg-3); opacity: 0; transform: translateX(8px); transition: opacity var(--dur), transform 220ms var(--ease-out), background var(--dur), color var(--dur); }
  .row:hover .copy, .row.picked .copy, .copy:focus-visible { opacity: 1; transform: none; }
  .copy:hover { background: var(--hover); color: var(--fg); }
  .go { display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 28px; padding: 0 11px; border-radius: 10px; font-size: 13px; white-space: nowrap; color: var(--fg-2); background: color-mix(in srgb, var(--md-on-surface) 7%, transparent); transition: background var(--dur), color var(--dur), transform 160ms var(--ease-out); }
  .row:hover .go, .row.picked .go { background: var(--md-primary); color: var(--md-on-primary); }
  .go:hover { filter: brightness(1.08); }
  .go:active { transform: scale(.94); }
  .star:focus-visible, .copy:focus-visible, .go:focus-visible, .tagchip:focus-visible { outline: 2px solid var(--md-primary); outline-offset: -2px; }

  /* ---------- 骨架、空状态 ---------- */
  .ghosts .line { height: 44px; animation: ghost 1.3s ease-in-out calc(var(--i) * 70ms) infinite alternate; }
  .ghosts i { height: 12px; border-radius: 6px; background: color-mix(in srgb, var(--md-on-surface) 10%, transparent); }
  .ghosts i:nth-child(1) { width: 14px; margin: 0 auto; } .ghosts i:nth-child(2) { width: 62%; } .ghosts i:nth-child(3) { width: 70%; } .ghosts i:nth-child(5) { width: 55%; }
  @keyframes ghost { from { opacity: .35; } to { opacity: 1; } }
  .blank { display: grid; place-items: center; height: calc(100% - 36px); }

  /* 窄了先收「游戏」，再收「标签」 */
  @container tbl (max-width: 1010px) {
    .c-game { display: none; }
    .pool .line { grid-template-columns: 30px minmax(160px, 2.2fr) 112px minmax(110px, 1.1fr) minmax(110px, 1.2fr) 66px 104px; }
    .history .line { grid-template-columns: 30px minmax(160px, 2.2fr) 112px minmax(110px, 1.1fr) 88px minmax(90px, 1fr) 66px 104px; }
  }
  @container tbl (max-width: 800px) {
    .table:not(.friends) .c-tags { display: none; }
    .pool .line { grid-template-columns: 30px minmax(140px, 2fr) 104px minmax(100px, 1fr) 66px 104px; }
    .history .line { grid-template-columns: 30px minmax(140px, 2fr) 104px minmax(90px, 1fr) 84px 66px 104px; }
    .friends .line { grid-template-columns: 30px minmax(90px, 1fr) minmax(130px, 1.6fr) 104px minmax(90px, 1fr) 66px 104px; }
  }
  @media (prefers-reduced-motion: reduce) { .wait .sig i, .ghosts .line, .row.glow::before { animation: none; } .settling .row { transition: none; } }
</style>
