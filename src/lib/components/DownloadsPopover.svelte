<script lang="ts">
  // 右上角液态流光悬浮下载抽屉（DownloadsPopover）：
  // 替代原先占满全屏的空白下载页，采用 Floating Overlay + Curtain Reveal + Staggered Reveal
  import Download from '@lucide/svelte/icons/download';
  import PackageOpen from '@lucide/svelte/icons/package-open';
  import Check from '@lucide/svelte/icons/check';
  import Pause from '@lucide/svelte/icons/pause';
  import Play from '@lucide/svelte/icons/play';
  import X from '@lucide/svelte/icons/x';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import FolderOpen from '@lucide/svelte/icons/folder-open';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import Compass from '@lucide/svelte/icons/compass';
  import History from '@lucide/svelte/icons/history';
  import Gauge from '@lucide/svelte/icons/gauge';
  import { app, mib } from '../stores/app.svelte';
  import { downloads, endAt, ended, needsCommunityImport, ratio, size, streaming, taskLine, webAt, webEnded, webSized } from '../stores/downloads.svelte';
  import { transfer, left, when, type Rate } from '../stores/transfer.svelte';
  import type { BrowserDownload } from '../browser/browser.svelte';
  import { trail, toModCreators, CREATOR_LABEL } from '../browser/trail';
  import { api } from '../api';
  import { errorText } from '../api/bridge';
  import { reduceMotion } from '../motion';
  import ModThumb from './ModThumb.svelte';
  import DownloadLimits from './DownloadLimits.svelte';
  import type { ModTask } from '../types';

  let root = $state<HTMLDivElement>();
  let trigger = $state<HTMLButtonElement>();
  let dlIcon = $state<HTMLSpanElement>();
  let limitsOpen = $state(false);
  let working = $state('');

  const R = 7;
  const C = 2 * Math.PI * R;
  const ring = $derived(downloads.overall ?? 0);
  const activeTotal = $derived(downloads.active.length + downloads.webActive.length);
  const recentTasks = $derived(downloads.recent.slice(0, 6));
  const recentWebs = $derived(downloads.webRecent.slice(0, 4));
  const hasAny = $derived(activeTotal > 0 || recentTasks.length > 0 || recentWebs.length > 0);
  const speedParts = $derived(size(downloads.speed).split(' '));
  const measured = $derived(downloads.streams.some((id) => transfer.rates[id]));

  const busyTitle = $derived(
    downloads.busy
      ? `下载队列 · ${downloads.busy} 个进行中${downloads.overall !== null ? ` · ${Math.floor(downloads.overall * 100)}%` : ''}${downloads.eta !== null && !downloads.waiting ? ` · ${left(downloads.eta)}` : ''}`
      : downloads.unseen
        ? `下载队列 · ${downloads.unseen} 个新完成`
        : '下载与任务队列',
  );

  let lastPulse = downloads.pulse;
  $effect(() => {
    const p = downloads.pulse;
    if (p === lastPulse) return;
    lastPulse = p;
    if (dlIcon && !reduceMotion()) {
      dlIcon.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.26)' }, { transform: 'scale(1)' }],
        { duration: 380, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      );
    }
  });

  $effect(() => {
    if (app.downloadsOpen) {
      downloads.unseen = 0;
      if (!downloads.limits && !downloads.limitsMissing) void downloads.loadLimits();
    } else {
      limitsOpen = false;
    }
  });

  function togglePopover(e: MouseEvent) {
    e.stopPropagation();
    app.downloadsOpen = !app.downloadsOpen;
  }

  function onWindowPointerDown(e: PointerEvent) {
    if (!app.downloadsOpen || app.confirmation) return;
    if (root && !e.composedPath().includes(root)) {
      app.downloadsOpen = false;
    }
  }

  function onWindowKeyDown(e: KeyboardEvent) {
    if (!app.downloadsOpen || app.confirmation) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (limitsOpen) {
        limitsOpen = false;
      } else {
        app.downloadsOpen = false;
        trigger?.focus();
      }
    }
  }

  function rateText(r: Rate) {
    if (r.stalled) return `${r.stalled}s 无数据`;
    if (!r.speed) return '';
    return `${size(r.speed)}/s${r.eta !== null ? ` · ${left(r.eta)}` : ''}`;
  }

  const isMod = (d: BrowserDownload) => /\.(vpk|zip)$/i.test(d.name);
  const ext = (name: string) => (name.match(/\.([a-z0-9]{1,4})$/i)?.[1] ?? 'file').toUpperCase();

  function viewMod(modId: string) {
    app.downloadsOpen = false;
    app.focusMod = modId;
    app.route = 'mods';
  }

  async function quickImportCommunity(t: ModTask) {
    if (working) return;
    if (app.game?.running) {
      app.toast('请先退出求生之路 2 游戏，再点击导入');
      return;
    }
    working = t.taskId;
    try {
      const res = await api.importCommunityDownload(t.taskId);
      await app.refresh();
      app.notify({
        kind: 'ok',
        title: '地图已导入并启用',
        text: `「${t.title}」已自动解压并启用（共 ${res.imported.length} 个 VPK），进游戏即可游玩`,
        modId: res.modId ?? undefined,
        actions: res.modId ? [{ label: '查看', run: () => viewMod(res.modId!) }] : [],
      });
    } catch (e) {
      app.toast(errorText(e));
    } finally {
      working = '';
    }
  }

  async function quickImportWeb(d: BrowserDownload) {
    if (/\.zip$/i.test(d.name)) {
      app.openDownloadsHistoryPage();
      return;
    }
    working = d.id;
    try {
      const info = await api.previewMod(d.path);
      const found = trail.creatorsOf(d);
      const page = d.pageTitle || d.pageUrl;
      const source = found.length
        ? `${found.map((c) => `${CREATOR_LABEL[c.source]} · ${c.title}`).join('、')}${page ? `（${page}）` : ''}`
        : page;
      if (
        !(await app.confirm('导入下载的 VPK', '导入后归入「新下载」并默认启用，下次启动生效。', '导入', {
          layout: 'import',
          facts: [
            { label: 'Mod', value: info.title },
            { label: '内容', value: `${info.sizeMB.toFixed(1)} MiB · ${info.fileCount} 个资源` },
            ...(source ? [{ label: '来源', value: source }] : []),
          ],
          warn: info.warning ? { title: '导入提示', text: info.warning } : undefined,
        }))
      )
        return;
      await api.browserImport(d.id, undefined, toModCreators(found));
      await app.refresh();
      app.notify({ kind: 'ok', text: '已导入「新下载」并启用' });
    } catch (e) {
      app.notify({ kind: 'error', text: errorText(e) });
    } finally {
      working = '';
    }
  }
</script>

<svelte:window onpointerdown={onWindowPointerDown} onkeydown={onWindowKeyDown} />

<div class="dl-wrap" bind:this={root}>
  <button
    bind:this={trigger}
    class="tb dl-btn"
    class:on={app.downloadsOpen || app.route === 'downloads'}
    class:busy={downloads.busy > 0}
    data-rail="downloads"
    data-sfx={app.downloadsOpen ? 'close' : 'open'}
    title={busyTitle}
    aria-label={busyTitle}
    aria-expanded={app.downloadsOpen}
    onclick={togglePopover}
  >
    <span class="ic" bind:this={dlIcon}>
      {#if downloads.busy}
        <svg class="ring" viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="9" cy="9" r={R} class="track" />
          <circle
            cx="9"
            cy="9"
            r={R}
            class="fill"
            class:indet={downloads.overall === null}
            stroke-dasharray={C}
            stroke-dashoffset={downloads.overall === null ? C * 0.75 : C * (1 - ring)}
          />
        </svg>
      {:else}
        <Download size={15} strokeWidth={1.85} />
      {/if}
    </span>
    {#if downloads.busy}
      <i class="badge live mono">{downloads.busy}</i>
    {:else if downloads.unseen}
      <i class="dot-emerald" aria-hidden="true"></i>
    {/if}
  </button>

  {#if app.downloadsOpen}
    <div
      class="dl-pop"
      role="dialog"
      aria-label="下载与任务队列"
      tabindex="-1"
      onclick={(e) => e.stopPropagation()}
      onkeydown={() => {}}
    >
      <i class="beam-top" aria-hidden="true"></i>

      <header class="pop-head stagger-1">
        <div class="title-col">
          <div class="title-row">
            <span class="status-pill" class:active={downloads.busy > 0}>
              <i class="breath"></i>
              {downloads.busy > 0 ? `高速传输中 (${downloads.busy})` : '传输就绪'}
            </span>
            <strong>下载队列</strong>
          </div>
          {#if downloads.measuring && measured}
            <span class="speed-line mono">
              <b>{speedParts[0]}</b> {speedParts[1]}/s
              {#if downloads.eta !== null && !downloads.waiting} · 剩余 {left(downloads.eta)}{/if}
            </span>
          {:else}
            <span class="sub-line">地图社区、创意工坊与内置网页下载实时汇总</span>
          {/if}
        </div>

        <div class="head-ops">
          {#if !downloads.limitsMissing}
            <button
              class="mini-btn"
              class:on={limitsOpen}
              title="并发与限速设置"
              onclick={() => (limitsOpen = !limitsOpen)}
            >
              <Gauge size={13} />
            </button>
          {/if}
          {#if downloads.recent.length > 0}
            <button class="mini-txt" title="将已完成项归档到历史记录" onclick={() => downloads.clearEnded()}>
              清空已完成
            </button>
          {/if}
        </div>
      </header>

      {#if limitsOpen}
        <div class="limits-box stagger-2">
          <DownloadLimits compact />
        </div>
      {/if}

      <div class="pop-body stagger-2">
        {#if !hasAny}
          <div class="empty-box">
            <span class="empty-orb"><Download size={20} strokeWidth={1.8} /></span>
            <p class="empty-title">当前没有下载任务</p>
            <p class="empty-desc">在发现页下载地图包或工坊 Mod 后，进度将在此处悬浮呈现，不打断浏览。</p>
            <button
              class="go-discover"
              onclick={() => {
                app.downloadsOpen = false;
                app.route = app.discoverRoute;
              }}
            >
              <Compass size={13} />去发现页找地图
            </button>
          </div>
        {:else}
          {#if activeTotal > 0}
            <div class="sec-label">进行中 · <span class="mono">{activeTotal}</span></div>
            <div class="item-list">
              {#each downloads.active as t (t.taskId)}
                {@const r = ratio(t)}
                {@const rate = streaming(t) ? transfer.rates[t.taskId] : undefined}
                <div class="dl-item active">
                  <span class="thumb">
                    {#if t.kind === 'download'}<Download size={14} />{:else}<PackageOpen size={14} />{/if}
                  </span>
                  <div class="meta">
                    <div class="row-1">
                      <span class="nm" title={t.title}>{t.title}</span>
                      {#if r !== null}<span class="pct mono">{Math.floor(r * 100)}%</span>{/if}
                    </div>
                    <div class="row-2">
                      <span class="st">{taskLine(t)}</span>
                      {#if rate}<span class="rt mono">{rateText(rate)}</span>{/if}
                    </div>
                    <span class="bar" class:indet={r === null && t.state !== 'queued' && t.state !== 'paused'}>
                      <i style:transform="scaleX({r ?? 0.28})"></i>
                    </span>
                  </div>
                  <div class="row-ops">
                    {#if t.state === 'paused'}
                      <button class="ic-act" title="继续" onclick={() => app.resumeTask(t.taskId)}><Play size={12} /></button>
                    {:else if t.pausable}
                      <button class="ic-act" title="暂停" onclick={() => app.pauseTask(t.taskId)}><Pause size={12} /></button>
                    {/if}
                    {#if t.cancelable}
                      <button class="ic-act danger" title="取消" onclick={() => app.cancelTask(t.taskId)}><X size={13} /></button>
                    {/if}
                  </div>
                </div>
              {/each}

              {#each downloads.webActive as d (d.id)}
                {@const wr = d.received !== undefined && d.total ? Math.min(1, d.received / d.total) : null}
                {@const rate = webSized(d) ? transfer.rates[d.id] : undefined}
                <div class="dl-item active">
                  <span class="thumb ext mono">{ext(d.name)}</span>
                  <div class="meta">
                    <div class="row-1">
                      <span class="nm" title={d.name}>{d.name}</span>
                      {#if wr !== null}<span class="pct mono">{Math.floor(wr * 100)}%</span>{/if}
                    </div>
                    <div class="row-2">
                      <span class="st">{d.received ? size(d.received) : '连接中…'}</span>
                      {#if rate}<span class="rt mono">{rateText(rate)}</span>{/if}
                    </div>
                    <span class="bar" class:indet={wr === null}>
                      <i style:transform="scaleX({wr ?? 0.28})"></i>
                    </span>
                  </div>
                  <div class="row-ops">
                    {#if d.controllable}
                      <button class="ic-act danger" title="取消" onclick={() => downloads.controlWeb(d, 'cancel')}><X size={13} /></button>
                    {/if}
                  </div>
                </div>
              {/each}
            </div>
          {/if}

          {#if recentWebs.length > 0 || recentTasks.length > 0}
            <div class="sec-label">最近完成</div>
            <div class="item-list">
              {#each recentWebs as d (d.id)}
                {@const done = webEnded(d)}
                <div class="dl-item" class:err={d.state === 'failed' || d.state === 'interrupted'}>
                  <span class="thumb ext mono">
                    {ext(d.name)}
                    {#if d.state === 'done'}<i class="ok-dot"><Check size={9} strokeWidth={3} /></i>{/if}
                  </span>
                  <div class="meta">
                    <div class="row-1">
                      <span class="nm" title={d.name}>{d.name}</span>
                      {#if done && webAt(d)}<span class="tm mono">{when(webAt(d)!)}</span>{/if}
                    </div>
                    <div class="row-2">
                      <span class="st">
                        {#if d.cleaned}已导入
                        {:else if d.state === 'done'}{mib(d.size ?? 0)}
                        {:else}未完成{/if}
                      </span>
                    </div>
                  </div>
                  <div class="row-ops">
                    {#if d.state === 'done' && !d.cleaned}
                      <button class="ic-act" title="在资源管理器中查看" onclick={() => app.reveal(d.path)}><FolderOpen size={13} /></button>
                      {#if isMod(d)}
                        <button
                          class="pill-act"
                          disabled={!!working || app.game?.running}
                          onclick={() => quickImportWeb(d)}
                        >
                          {d.name.toLowerCase().endsWith('.zip') ? '选包' : '导入'}
                        </button>
                      {/if}
                    {/if}
                  </div>
                </div>
              {/each}

              {#each recentTasks as t (t.taskId)}
                {@const mod = t.modId ? app.mod(t.modId) : undefined}
                {@const pendingImport = needsCommunityImport(t)}
                <div class="dl-item" class:err={t.state === 'failed'} class:warn-item={pendingImport}>
                  <span class="thumb">
                    {#if mod}<ModThumb {mod} />{:else}<Download size={14} />{/if}
                    {#if pendingImport}
                      <i class="ok-dot warn-dot" title={t.warning || '尚未导入游戏'}>!</i>
                    {:else if t.state === 'done'}
                      <i class="ok-dot"><Check size={9} strokeWidth={3} /></i>
                    {/if}
                  </span>
                  <div class="meta">
                    <div class="row-1">
                      <span class="nm" title={t.title}>{t.title}</span>
                      {#if ended(t)}<span class="tm mono">{when(endAt(t))}</span>{/if}
                    </div>
                    <div class="row-2">
                      <span class="st" class:st-warn={pendingImport} title={t.warning || undefined}>{taskLine(t)}</span>
                    </div>
                  </div>
                  <div class="row-ops">
                    {#if t.state === 'done' && (t.output || t.dir)}
                      <button
                        class="ic-act"
                        title="在资源管理器中打开下载文件夹"
                        onclick={() => app.reveal((t.output || t.dir)!)}
                      >
                        <FolderOpen size={13} />
                      </button>
                    {/if}
                    {#if pendingImport}
                      <button
                        class="pill-act pill-warn"
                        disabled={!!working || app.game?.running || !app.game?.installed}
                        title={app.game?.running ? '请先退出游戏后再点击导入' : '自动解压导入 Mod 库并启用'}
                        onclick={() => quickImportCommunity(t)}
                      >
                        {working === t.taskId ? '导入中' : '导入'}
                      </button>
                    {:else if t.state === 'done' && t.modId}
                      <button class="pill-act" onclick={() => viewMod(t.modId!)}>查看</button>
                    {:else if t.state === 'failed' || t.state === 'canceled'}
                      <button class="ic-act" title="重试" onclick={() => app.retryTask(t.taskId)}><RotateCcw size={13} /></button>
                    {/if}
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        {/if}
      </div>

      <footer class="pop-foot stagger-3">
        <button class="foot-link" onclick={() => app.openDownloadsHistoryPage()}>
          <History size={13} />
          <span>全部下载记录与压缩包导入（{downloads.historyCount}）</span>
          <ArrowRight size={12} />
        </button>
      </footer>
    </div>
  {/if}
</div>

<style>
  .dl-wrap {
    position: relative;
    display: grid;
    place-items: center;
  }
  .tb {
    position: relative;
    width: 36px;
    height: 30px;
    border-radius: 10px;
    display: grid;
    place-items: center;
    color: var(--bar-ink, var(--fg));
    transition: color var(--dur), background var(--dur), transform 160ms var(--ease-out);
  }
  .tb:hover {
    color: var(--fg);
    background: color-mix(in srgb, var(--md-surface) 72%, transparent);
  }
  .tb.on {
    color: #ecfdf5;
    background: color-mix(in srgb, #10b981 24%, rgb(14 30 23 / 0.72));
    box-shadow: inset 0 0 0 1px rgb(52 211 153 / 0.38);
  }
  .tb.busy {
    color: #6ee7b7;
  }
  .ic {
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
  }
  .ring {
    width: 16px;
    height: 16px;
    transform: rotate(-90deg);
  }
  .ring circle {
    fill: none;
    stroke-width: 2;
  }
  .ring .track {
    stroke: rgb(255 255 255 / 0.2);
  }
  .ring .fill {
    stroke: #34d399;
    stroke-linecap: round;
    transition: stroke-dashoffset 360ms var(--ease-out);
  }
  .ring .fill.indet {
    transform-origin: 9px 9px;
    animation: spin 1.1s linear infinite;
  }
  .badge.live {
    position: absolute;
    top: 1px;
    right: 1px;
    min-width: 14px;
    height: 14px;
    padding: 0 3.5px;
    border-radius: 99px;
    background: #10b981;
    color: #042f2e;
    font-size: 9.5px;
    font-weight: 700;
    font-style: normal;
    line-height: 14px;
    text-align: center;
    box-shadow: 0 0 8px rgb(16 185 129 / 0.65);
  }
  .dot-emerald {
    position: absolute;
    top: 4px;
    right: 5px;
    width: 6.5px;
    height: 6.5px;
    border-radius: 50%;
    background: #34d399;
    box-shadow: 0 0 8px rgb(52 211 153 / 0.85);
  }

  /* 液态通透玻璃 + Curtain Reveal 遮罩缓出展开 */
  .dl-pop {
    position: absolute;
    right: 0;
    top: calc(100% + 10px);
    width: 392px;
    max-height: min(540px, calc(100vh - 76px));
    display: flex;
    flex-direction: column;
    border-radius: 20px;
    background: linear-gradient(165deg, rgb(16 28 24 / 0.86), rgb(11 19 17 / 0.91));
    backdrop-filter: blur(26px) saturate(145%);
    border: 1px solid rgb(255 255 255 / 0.14);
    box-shadow:
      0 24px 56px -14px rgb(0 0 0 / 0.62),
      inset 0 1px 0 rgb(255 255 255 / 0.16);
    overflow: hidden;
    z-index: 95;
    transform-origin: top right;
    animation: curtainUnfold 420ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }

  .beam-top {
    position: absolute;
    top: 0;
    left: 10%;
    right: 10%;
    height: 1.5px;
    background: linear-gradient(90deg, transparent, rgb(52 211 153 / 0.85), rgb(167 243 208 / 0.95), rgb(52 211 153 / 0.85), transparent);
    pointer-events: none;
  }

  @keyframes curtainUnfold {
    0% {
      opacity: 0;
      clip-path: inset(0 0 88% 0 round 20px);
      filter: blur(8px);
      transform: translateY(-6px) scale(0.985);
    }
    100% {
      opacity: 1;
      clip-path: inset(0 0 0% 0 round 20px);
      filter: blur(0);
      transform: translateY(0) scale(1);
    }
  }

  @keyframes staggerRise {
    from {
      opacity: 0;
      transform: translateY(7px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  .stagger-1 { animation: staggerRise 360ms 60ms cubic-bezier(0.16, 1, 0.3, 1) both; }
  .stagger-2 { animation: staggerRise 380ms 125ms cubic-bezier(0.16, 1, 0.3, 1) both; }
  .stagger-3 { animation: staggerRise 380ms 190ms cubic-bezier(0.16, 1, 0.3, 1) both; }

  .pop-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
    padding: 14px 16px 12px;
    border-bottom: 1px solid rgb(255 255 255 / 0.08);
  }
  .title-col {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .title-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .title-row strong {
    font-size: 14px;
    color: #f0fdf4;
    font-weight: 650;
  }
  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 20px;
    padding: 0 8px;
    border-radius: 99px;
    font-size: 11px;
    font-weight: 600;
    color: #a7f3d0;
    background: rgb(16 185 129 / 0.16);
    border: 1px solid rgb(52 211 153 / 0.3);
  }
  .status-pill.active {
    background: rgb(16 185 129 / 0.26);
    color: #ecfdf5;
    border-color: rgb(52 211 153 / 0.55);
  }
  .breath {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #34d399;
    box-shadow: 0 0 7px #34d399;
    animation: pulseEmerald 2s ease-in-out infinite;
  }
  @keyframes pulseEmerald {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.45; transform: scale(0.86); }
  }
  .speed-line {
    font-size: 12px;
    color: #6ee7b7;
  }
  .speed-line b {
    font-size: 14px;
    color: #ecfdf5;
  }
  .sub-line {
    font-size: 11.5px;
    color: rgb(226 232 240 / 0.65);
  }

  .head-ops {
    display: flex;
    align-items: center;
    gap: 5px;
    flex: none;
  }
  .mini-btn {
    width: 28px;
    height: 28px;
    border-radius: 9px;
    display: grid;
    place-items: center;
    color: rgb(226 232 240 / 0.78);
    background: rgb(255 255 255 / 0.05);
    border: 1px solid rgb(255 255 255 / 0.08);
    transition: background 150ms, color 150ms;
  }
  .mini-btn:hover, .mini-btn.on {
    color: #ecfdf5;
    background: rgb(16 185 129 / 0.22);
    border-color: rgb(52 211 153 / 0.36);
  }
  .mini-txt {
    height: 26px;
    padding: 0 9px;
    border-radius: 8px;
    font-size: 11.5px;
    color: rgb(226 232 240 / 0.72);
    background: rgb(255 255 255 / 0.05);
  }
  .mini-txt:hover {
    color: #fff;
    background: rgb(255 255 255 / 0.1);
  }

  .limits-box {
    border-bottom: 1px solid rgb(255 255 255 / 0.08);
    background: rgb(0 0 0 / 0.18);
  }

  .pop-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 10px 12px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .sec-label {
    font-size: 11px;
    font-weight: 600;
    color: rgb(203 213 225 / 0.68);
    padding: 2px 4px 0;
  }
  .item-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .dl-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 13px;
    background: rgb(255 255 255 / 0.045);
    border: 1px solid rgb(255 255 255 / 0.07);
    transition: background 150ms, border-color 150ms;
  }
  .dl-item:hover {
    background: rgb(255 255 255 / 0.075);
    border-color: rgb(255 255 255 / 0.13);
  }
  .dl-item.active {
    background: rgb(16 185 129 / 0.09);
    border-color: rgb(52 211 153 / 0.22);
  }
  .dl-item.err {
    border-color: rgb(248 113 113 / 0.32);
  }
  .thumb {
    position: relative;
    width: 36px;
    height: 36px;
    flex: none;
    border-radius: 10px;
    display: grid;
    place-items: center;
    background: rgb(255 255 255 / 0.07);
    color: #a7f3d0;
  }
  .thumb :global(.thumb) {
    border-radius: 9px;
  }
  .thumb.ext {
    font-size: 9.5px;
    font-weight: 700;
    color: #6ee7b7;
  }
  .ok-dot {
    position: absolute;
    right: -3px;
    bottom: -3px;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: #10b981;
    color: #022c22;
    box-shadow: 0 0 0 2px rgb(13 24 20);
  }
  .meta {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .row-1, .row-2 {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  .nm {
    font-size: 12.5px;
    font-weight: 550;
    color: #f1f5f9;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pct {
    font-size: 11.5px;
    color: #34d399;
    flex: none;
  }
  .tm {
    font-size: 10.5px;
    color: rgb(148 163 184 / 0.8);
    flex: none;
  }
  .st {
    font-size: 11px;
    color: rgb(203 213 225 / 0.68);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dl-item.err .st {
    color: #fca5a5;
  }
  .rt {
    font-size: 11px;
    color: #6ee7b7;
    flex: none;
  }
  .bar {
    height: 3px;
    margin-top: 3px;
    border-radius: 99px;
    background: rgb(255 255 255 / 0.12);
    overflow: hidden;
  }
  .bar i {
    display: block;
    height: 100%;
    background: linear-gradient(90deg, #10b981, #34d399);
    transform-origin: left;
    transition: transform 300ms var(--ease-out);
  }
  .bar.indet i {
    animation: sweep 1.3s ease-in-out infinite;
  }

  .row-ops {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }
  .ic-act {
    width: 26px;
    height: 26px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    color: rgb(226 232 240 / 0.78);
    background: rgb(255 255 255 / 0.05);
  }
  .ic-act:hover {
    color: #fff;
    background: rgb(255 255 255 / 0.14);
  }
  .ic-act.danger:hover {
    color: #fecaca;
    background: rgb(239 68 68 / 0.24);
  }
  .pill-act {
    height: 25px;
    padding: 0 10px;
    border-radius: 8px;
    font-size: 11.5px;
    font-weight: 600;
    color: #022c22;
    background: #34d399;
  }
  .pill-act:hover:not(:disabled) {
    background: #6ee7b7;
  }
  .warn-dot {
    background: #f59e0b !important;
    color: #1c1917 !important;
    font-style: normal;
    font-weight: 800;
    font-size: 10px;
    line-height: 1;
  }
  .st-warn {
    color: #fbbf24 !important;
  }
  .pill-act.pill-warn {
    background: #f59e0b;
    color: #1c1917;
  }
  .pill-act.pill-warn:hover:not(:disabled) {
    background: #fbbf24;
  }

  .empty-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    padding: 26px 18px 20px;
    gap: 6px;
  }
  .empty-orb {
    width: 44px;
    height: 44px;
    border-radius: 15px;
    display: grid;
    place-items: center;
    color: #6ee7b7;
    background: rgb(16 185 129 / 0.16);
    border: 1px solid rgb(52 211 153 / 0.28);
    margin-bottom: 4px;
  }
  .empty-title {
    margin: 0;
    font-size: 13.5px;
    font-weight: 600;
    color: #f1f5f9;
  }
  .empty-desc {
    margin: 0;
    font-size: 12px;
    line-height: 1.55;
    color: rgb(203 213 225 / 0.68);
    max-width: 28ch;
  }
  .go-discover {
    margin-top: 8px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 14px;
    border-radius: 99px;
    font-size: 12px;
    font-weight: 600;
    color: #ecfdf5;
    background: rgb(16 185 129 / 0.24);
    border: 1px solid rgb(52 211 153 / 0.38);
  }
  .go-discover:hover {
    background: rgb(16 185 129 / 0.36);
  }

  .pop-foot {
    padding: 8px 12px 10px;
    border-top: 1px solid rgb(255 255 255 / 0.08);
    background: rgb(0 0 0 / 0.16);
  }
  .foot-link {
    width: 100%;
    height: 30px;
    padding: 0 10px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 12px;
    color: rgb(226 232 240 / 0.78);
    transition: background 150ms, color 150ms;
  }
  .foot-link span {
    flex: 1;
    text-align: left;
  }
  .foot-link:hover {
    background: rgb(255 255 255 / 0.08);
    color: #ecfdf5;
  }

  @media (prefers-reduced-motion: reduce) {
    .dl-pop, .stagger-1, .stagger-2, .stagger-3, .breath, .ring .fill.indet {
      animation: none;
    }
  }
</style>
