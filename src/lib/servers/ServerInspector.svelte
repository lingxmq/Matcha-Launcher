<script lang="ts">
  // 右侧抽屉：点一行就开，先用列表里已有的数据垫上，实时结果回来再换。
  import { flip } from 'svelte/animate';
  import { fade, fly } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import X from '@lucide/svelte/icons/x';
  import Star from '@lucide/svelte/icons/star';
  import Copy from '@lucide/svelte/icons/copy';
  import Play from '@lucide/svelte/icons/play';
  import Eye from '@lucide/svelte/icons/eye';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Lock from '@lucide/svelte/icons/lock';
  import Shield from '@lucide/svelte/icons/shield-check';
  import Bot from '@lucide/svelte/icons/bot';
  import Coffee from '@lucide/svelte/icons/coffee';
  import WifiOff from '@lucide/svelte/icons/wifi-off';
  import Signal from '@lucide/svelte/icons/signal';
  import type { ServerInspection } from '../api/servers';
  import type { ServerPlayer } from '../types';
  import { reduceMotion } from '../motion';
  import { coverArt } from './map-cover';
  import { bump } from './bump';
  import { isFull, metaOf, rowKey, type Row } from './rows';

  let { row, info, loading, watching, beat, starred, copyOnly, busy, tags, onconnect, oncopy, onstar, onwatch, onretry, ontag, onclose }: {
    row: Row; info: ServerInspection | null; loading: boolean; watching: boolean;
    /** 每查完一轮加一，盯服的圆环据此重新走 */
    beat: number;
    starred: boolean; copyOnly: boolean; busy: boolean; tags: string[];
    onconnect: () => void; oncopy: () => void; onstar: (el: HTMLElement) => void; onwatch: () => void; onretry: () => void; ontag: (tag: string) => void; onclose: () => void;
  } = $props();

  const meta = $derived(metaOf(row));
  const art = $derived.by(() => { const m = /^(c\d{1,2})m\d_/i.exec(row.map); return coverArt(m ? m[1].toLowerCase() : row.map || row.addr); });
  const dead = $derived(info ? info.status !== 'online' && info.status !== 'querying' : !row.responded);
  const full = $derived(isFull(row));
  const mode = $derived([row.mode === '未知' ? '' : row.mode, info?.difficulty].filter(Boolean).join(' · '));
  const dur = (s: number) => s < 60 ? `${Math.max(0, Math.round(s))} 秒` : s < 3600 ? `${Math.floor(s / 60)} 分` : `${(s / 3600).toFixed(1)} 时`;
  const ms = (n: number) => (reduceMotion() ? 0 : n);

  // 名单按得分排；重名、空名（正在进服）用序号区分，刷新时同一个人不会闪
  type Seat = ServerPlayer & { key: string };
  const list = $derived.by((): Seat[] | null => {
    if (!info?.playerList) return null;
    const seen = new Map<string, number>();
    return [...info.playerList].sort((a, b) => b.score - a.score || b.seconds - a.seconds).map((p) => {
      const n = seen.get(p.name) ?? 0;
      seen.set(p.name, n + 1);
      return { ...p, key: `${p.name}#${n}` };
    });
  });
  const best = $derived(Math.max(1, ...(list ?? []).map((p) => p.score)));
</script>

<aside class="panel" aria-label="服务器详情">
  {#key rowKey(row)}
    <div class="inner" in:fade={{ duration: ms(200) }}>
      <div class="cover" class:dead>
        <img src={art} alt="" draggable="false" />
        <div class="where"><span title={row.map}>{meta.camp?.name ?? row.map}</span>{#if meta.camp}<span class="pips" role="img" aria-label="第 {meta.camp.chapter} 章，共 {meta.camp.chapters} 章">{#each { length: meta.camp.chapters } as _, i (i)}<i class:on={i < meta.camp.chapter}></i>{/each}</span>{/if}</div>
      </div>

      <div class="top">
        <h3>{row.name}</h3>
        <button type="button" class="addr" data-sfx="none" title="复制连接命令" onclick={oncopy}><span class="mono">{row.connectAddr}</span><Copy size={14} /></button>
        <div class="acts">
          {#if copyOnly || dead}
            <button type="button" class="join" data-sfx="none" onclick={oncopy}><Copy size={15} />复制命令</button>
          {:else}
            <button type="button" class="join" disabled={busy} onclick={onconnect}><Play size={14} fill="currentColor" />连接</button>
          {/if}
          <button type="button" class="sq" class:on={starred} data-sfx="none" aria-pressed={starred} aria-label={starred ? '取消收藏' : '收藏'} title={starred ? '取消收藏' : '收藏'} onclick={(e) => onstar(e.currentTarget)}><Star size={17} fill={starred ? 'currentColor' : 'none'} /></button>
          <button type="button" class="sq watch" class:on={watching} data-sfx={watching ? 'toggleOff' : 'toggleOn'} aria-pressed={watching} aria-label="盯服" title="盯服" disabled={dead} onclick={onwatch}>
            <Eye size={17} />
            {#if watching}{#key beat}<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="1.5" y="1.5" width="37" height="37" rx="11" pathLength="100" /></svg>{/key}{/if}
          </button>
        </div>
        <div class="facts">
          {#if mode}<span>{mode}</span>{/if}
          {#if row.ping !== null && !dead}<span><Signal size={14} />{row.ping} ms</span>{/if}
          {#if row.vac}<span><Shield size={14} />VAC</span>{/if}
          {#if row.password}<span><Lock size={14} />密码</span>{/if}
          {#if row.bots}<span><Bot size={14} />{row.bots}</span>{/if}
        </div>
        {#if meta.tags.length}
          <div class="tags">{#each meta.tags as t, i (`${i}:${t}`)}{@const on = tags.some((x) => t.toLowerCase().startsWith(x))}<button type="button" class:on data-sfx={on ? 'toggleOff' : 'toggleOn'} onclick={() => ontag(t)}>{t}</button>{/each}</div>
        {/if}
      </div>

      {#if !dead}
        <div class="seats" class:full>
          <span class="count"><b use:bump={row.players}>{row.players}</b>/{row.maxPlayers}</span>
          <span class="slots" aria-hidden="true">{#if row.maxPlayers <= 16}{#each { length: row.maxPlayers } as _, i (i)}<i class:on={i < row.players} style:--i={i}></i>{/each}{:else}<i class="bar"><i style:width="{Math.min(100, (row.players / row.maxPlayers) * 100)}%"></i></i>{/if}</span>
        </div>
      {/if}

      <div class="roster">
        {#if dead}
          <div class="none"><WifiOff size={26} strokeWidth={1.6} /><b>{info?.error || '连不上这台服务器'}</b><button type="button" class="retry" disabled={loading} onclick={onretry}>重试</button></div>
        {:else if loading && !info}
          <div class="wait" aria-hidden="true">{#each { length: Math.max(3, Math.min(8, row.players)) } as _, i (i)}<i style:--i={i}></i>{/each}</div>
        {:else if list?.length}
          <ul>
            {#each list as p, i (p.key)}
              <li animate:flip={{ duration: ms(320), easing: cubicOut }} in:fly={{ x: 16, duration: ms(260), delay: ms(Math.min(i, 10) * 24), easing: cubicOut }} out:fade={{ duration: ms(140) }}>
                <i class="score" style:transform="scaleX({Math.max(0, p.score) / best})"></i>
                <span class="who" class:joining={!p.name} title={p.name}>{p.name || '正在进服'}</span>
                <span class="time">{dur(p.seconds)}</span>
                <b use:bump={p.score}>{p.score}</b>
              </li>
            {/each}
          </ul>
        {:else if list}
          <div class="none"><Coffee size={26} strokeWidth={1.6} /><b>空服</b></div>
        {:else}
          <div class="none"><EyeOff size={26} strokeWidth={1.6} /><b>名单已隐藏</b></div>
        {/if}
      </div>
    </div>
  {/key}
  <button type="button" class="close" data-sfx="close" aria-label="关闭详情" title="关闭（Esc）" onclick={onclose}><X size={16} /></button>
</aside>

<style>
  .panel { position: relative; width: 332px; height: 100%; background: var(--md-surface-container); }
  .inner { display: flex; flex-direction: column; height: 100%; min-height: 0; }

  .cover { position: relative; flex: none; height: 116px; overflow: hidden; background: #0b0d12; }
  .cover img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 74%; animation: drift 900ms var(--ease-out); }
  @keyframes drift { from { transform: scale(1.12); } }
  .cover.dead img { filter: grayscale(1) brightness(.6); }
  .cover::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, transparent 45%, rgb(0 0 0 / .66)); }
  .where { position: absolute; z-index: 1; left: 16px; right: 16px; bottom: 11px; display: flex; align-items: center; justify-content: space-between; gap: 10px; color: #fff; font-size: 16px; text-shadow: 0 1px 4px rgb(0 0 0 / .6); }
  .where > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pips { flex: none; display: flex; gap: 4px; }
  .pips i { width: 14px; height: 4px; border-radius: 2px; background: rgb(255 255 255 / .3); }
  .pips i.on { background: #fff; }
  .close { position: absolute; z-index: 2; top: 10px; right: 10px; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 10px; color: #fff; background: rgb(0 0 0 / .42); transition: background var(--dur), transform 160ms var(--ease-out); }
  .close:hover { background: rgb(0 0 0 / .68); transform: rotate(90deg); }

  .top { flex: none; display: grid; gap: 12px; padding: 14px 16px 16px; }
  h3 { margin: 0; font-size: 18px; font-weight: 500; line-height: 1.4; color: var(--fg); overflow: hidden; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; }
  .addr { display: flex; align-items: center; justify-content: space-between; height: 34px; padding: 0 12px; border-radius: 11px; font-size: 13px; color: var(--fg-2); background: color-mix(in srgb, var(--md-on-surface) 6%, transparent); transition: background var(--dur), color var(--dur), transform 160ms var(--ease-out); }
  .addr:hover { color: var(--fg); background: color-mix(in srgb, var(--md-on-surface) 12%, transparent); }
  .addr:active { transform: scale(.98); }
  .acts { display: flex; gap: 8px; }
  .join { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 40px; border-radius: 13px; font-size: 15px; color: var(--md-on-primary); background: var(--md-primary); transition: filter var(--dur), transform 160ms var(--ease-out); }
  .join:hover:not(:disabled) { filter: brightness(1.08); }
  .join:active:not(:disabled) { transform: scale(.97); }
  .join:disabled, .sq:disabled { opacity: .45; cursor: default; }
  .sq { position: relative; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 13px; color: var(--fg-2); background: color-mix(in srgb, var(--md-on-surface) 7%, transparent); transition: background var(--dur), color var(--dur), transform 160ms var(--ease-out); }
  .sq:hover:not(:disabled) { color: var(--fg); background: color-mix(in srgb, var(--md-on-surface) 14%, transparent); }
  .sq:active:not(:disabled) { transform: scale(.92); }
  .sq.on { color: var(--md-primary); }
  /* 盯服：绕按钮走一圈 = 5 秒 */
  .watch svg { position: absolute; inset: 0; fill: none; stroke: var(--md-primary); stroke-width: 2.5; stroke-dasharray: 100; animation: lap 5s linear both; }
  @keyframes lap { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }

  .facts { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 13.5px; color: var(--fg-2); }
  .facts span { display: inline-flex; align-items: center; gap: 5px; }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; max-height: 84px; overflow: auto; }
  .tags button { height: 26px; padding: 0 10px; border-radius: 9px; font-size: 13px; color: var(--fg-2); background: color-mix(in srgb, var(--md-on-surface) 7%, transparent); transition: background var(--dur), color var(--dur), transform 160ms var(--ease-out); }
  .tags button:hover { color: var(--fg); background: color-mix(in srgb, var(--md-on-surface) 15%, transparent); }
  .tags button:active { transform: scale(.94); }
  .tags button.on { background: var(--md-primary-container); color: var(--md-on-primary-container); }

  .seats { flex: none; display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-top: 1px solid var(--line-soft); }
  .count { font-size: 15px; color: var(--fg-3); font-variant-numeric: tabular-nums; }
  .count b { display: inline-block; font-size: 26px; line-height: 1; font-weight: 500; color: var(--fg); }
  .slots { flex: 1; display: flex; gap: 4px; height: 8px; }
  .slots > i { flex: 1; border-radius: 4px; overflow: hidden; background: color-mix(in srgb, var(--md-on-surface) 12%, transparent); transition: background 260ms calc(var(--i, 0) * 28ms); }
  .slots > i.on, .bar i { background: var(--md-primary); }
  .bar i { display: block; height: 100%; border-radius: 4px; transition: width 420ms var(--ease-out); }
  .full .slots > i.on, .full .bar i { background: color-mix(in srgb, var(--md-on-surface) 38%, transparent); }

  .roster { flex: 1; min-height: 0; overflow: hidden auto; padding: 0 8px 10px; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto 44px; align-items: center; gap: 10px; height: 36px; padding: 0 10px; border-radius: 10px; font-size: 13.5px; overflow: hidden; }
  .score { position: absolute; inset: 3px 0; border-radius: 9px; background: color-mix(in srgb, var(--md-primary) 9%, transparent); transform-origin: 0 50%; transition: transform 420ms var(--ease-out); }
  .who { position: relative; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--fg); }
  .joining { color: var(--fg-4); animation: joining 1.1s ease-in-out infinite alternate; }
  @keyframes joining { from { opacity: .45; } }
  .time { position: relative; color: var(--fg-3); font-variant-numeric: tabular-nums; }
  li b { position: relative; text-align: right; font-weight: 500; font-size: 14.5px; color: var(--fg); font-variant-numeric: tabular-nums; }

  .none { height: 100%; min-height: 120px; display: grid; place-content: center; justify-items: center; gap: 10px; color: var(--fg-3); text-align: center; }
  .none b { max-width: 240px; font-size: 14.5px; font-weight: 500; color: var(--fg-2); overflow-wrap: anywhere; }
  .retry { height: 34px; padding: 0 16px; border-radius: 11px; font-size: 14px; color: var(--md-on-secondary-container); background: var(--md-secondary-container); transition: opacity var(--dur), transform 160ms var(--ease-out); }
  .retry:active { transform: scale(.95); }
  .retry:disabled { opacity: .5; cursor: default; }
  .wait { display: grid; gap: 6px; padding: 4px 2px; }
  .wait i { height: 30px; border-radius: 9px; background: color-mix(in srgb, var(--md-on-surface) 8%, transparent); animation: joining 900ms ease-in-out calc(var(--i) * 80ms) infinite alternate; }

  button:focus-visible { outline: 2px solid var(--md-primary); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { .cover img, .joining, .wait i { animation: none; } }
</style>
