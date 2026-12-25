<script module lang="ts">
  import type { HubQuery, HubSearchPage } from '../api/community';
  let cache: { query: HubQuery; result: HubSearchPage; search: string; scroll: number } | null = null;
</script>

<script lang="ts">
  import { onMount, onDestroy, tick } from 'svelte';
  import Search from '@lucide/svelte/icons/search';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Eye from '@lucide/svelte/icons/eye';
  import Download from '@lucide/svelte/icons/download';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import DiscoverTabs from '../components/DiscoverTabs.svelte';
  import '../styles/discover.css';
  import { browseCommunityMods, communityWebUrl, type HubModSummary } from '../api/community';
  import { browser } from '../browser/browser.svelte';
  import { errorText } from '../api/bridge';

  const SORTS: [HubQuery['sort_by'], string][] = [
    ['hot_score', '近期综合最热'],
    ['rank_score', '玩家真实口碑榜'],
    ['valid_download_count', '最多玩家下载'],
    ['updated_at', '最近更新'],
  ];

  const CHIPS: [string, string][] = [
    ['', '全部'],
    ['r2', '高速直链'],
    ['zh', '自带汉化'],
    ['nodep', '零前置直装'],
  ];

  let search = $state(cache?.search ?? '');
  let activeChip = $state('');
  let query = $state<HubQuery>(
    cache?.query ?? { q: '', category: 'map', tag: '', sort_by: 'hot_score', page: 1 }
  );
  let result = $state<HubSearchPage | null>(cache?.result ?? null);
  let loading = $state(false);
  let error = $state('');
  let fresh = $state(false);
  let scroller = $state<HTMLDivElement>();
  let seq = 0;

  async function browse(change: Partial<HubQuery> = {}) {
    const id = ++seq;
    query = { ...query, ...change };
    loading = true;
    error = '';
    result = null;
    scroller?.scrollTo({ top: 0 });
    try {
      const data = await browseCommunityMods(query);
      if (id === seq) {
        result = data;
        fresh = true;
      }
    } catch (e) {
      if (id === seq) error = errorText(e);
    } finally {
      if (id === seq) loading = false;
    }
  }

  function applyChip(code: string) {
    activeChip = activeChip === code ? '' : code;
    void browse({
      page: 1,
      has_r2_mirror: activeChip === 'r2' ? true : undefined,
      has_chinese: activeChip === 'zh' ? true : undefined,
      no_dependency: activeChip === 'nodep' ? true : undefined,
    });
  }

  function openWebCommunity(path = '') {
    browser.open(`${communityWebUrl()}${path}`);
    // Jumps seamlessly to Matcha's built-in WebView tab (Stage 1 hybrid mode)
  }

  function hostingLabel(h: HubModSummary['hosting_type']) {
    if (h === 'original_hosted') return '平台首发';
    if (h === 'r2_mirror') return '高速专线';
    return '工坊直连';
  }

  const totalPages = $derived(result ? Math.max(1, Math.ceil(result.total / result.page_size)) : 1);

  onMount(() => {
    if (cache) {
      const top = cache.scroll;
      void tick().then(() => scroller?.scrollTo({ top }));
    } else {
      void browse();
    }
  });

  onDestroy(() => {
    seq++;
    if (result) {
      cache = {
        query: $state.snapshot(query),
        result: $state.snapshot(result) as HubSearchPage,
        search,
        scroll: scroller?.scrollTop ?? 0,
      };
    }
  });
</script>

<div class="hub discover">
  <DiscoverTabs />

  <div class="controls">
    <div class="top">
      <form class="search" onsubmit={(e) => { e.preventDefault(); void browse({ q: search.trim(), page: 1 }); }}>
        <Search size={15} />
        <input aria-label="搜索地图社区" bind:value={search} maxlength="120" placeholder="搜中文名、英文原名、民间外号、工坊ID 或 GameMaps ID" />
        {#if search}<kbd class="mono">Enter</kbd>{/if}
      </form>
      <button class="btn ghost" onclick={() => openWebCommunity()}>
        <ExternalLink size={14} />打开完整排雷社区页
      </button>
    </div>

    <div class="filters">
      <div class="seg" role="radiogroup" aria-label="地图分类">
        <button class:on={!query.tag} onclick={() => browse({ category: 'map', tag: '', page: 1 })}>全部地图</button>
        <button class:on={query.tag === 'campaign'} onclick={() => browse({ category: 'map', tag: 'campaign', page: 1 })}>长流程战役</button>
        <button class:on={query.tag === 'short'} onclick={() => browse({ category: 'map', tag: 'short', page: 1 })}>中短程爽图</button>
      </div>

      <nav class="cats" aria-label="快捷筛选">
        {#each CHIPS as [code, label] (code)}
          <button class="chip" class:on={activeChip === code} onclick={() => applyChip(code)}>{label}</button>
        {/each}
      </nav>

      <span class="sort">
        <select aria-label="排序" value={query.sort_by} onchange={(e) => browse({ sort_by: e.currentTarget.value as HubQuery['sort_by'], page: 1 })}>
          {#each SORTS as [val, label] (val)}<option value={val}>{label}</option>{/each}
        </select>
        <ChevronDown size={13} />
      </span>
    </div>
  </div>

  <div class="results" bind:this={scroller} aria-busy={loading}>
    {#if loading}
      <p class="result-line" role="status"><span>正在检索高速排雷地图库…</span></p>
      <div class="grid" aria-hidden="true">
        {#each Array(8) as _, i (i)}<div class="card skeleton"><span class="art"></span><span class="line w80"></span><span class="line w40"></span></div>{/each}
      </div>
    {:else if error}
      <div class="empty">
        <span class="empty-ic"><Sparkles size={22} strokeWidth={1.5} /></span>
        <h2>正在等待连接地图社区服务</h2>
        <p>服务连接就绪后，此处直接展示精选战役地图、中文避坑攻略与高速断点续传下载；也可以一键打开社区网页体验。</p>
        <div class="empty-acts">
          <button class="btn" onclick={() => browse()}>重新连接</button>
          <button class="btn primary" onclick={() => openWebCommunity()}><ExternalLink size={14} />打开 Web 社区预览</button>
        </div>
      </div>
    {:else if result}
      <div class="result-line">
        <span>精选三方战役地图库（独立存放不与创意工坊冲突）· 共 {result.total} 张地图</span>
        <span class="muted mono">{result.page} / {totalPages}</span>
      </div>
      {#if !result.items.length}
        <div class="empty">
          <Search size={28} strokeWidth={1.25} />
          <h2>暂无匹配的地图条目</h2>
          <p>换个关键词，或点击右上角前往完整社区投稿补镜像。</p>
        </div>
      {:else}
        <div class="grid" class:fresh>
          {#each result.items as item, i (item.id)}
            <article class="card" style:--i={Math.min(i, 11)}>
              <button class="art" onclick={() => openWebCommunity(`/?mod=${item.id}`)}>
                {#if item.cover_url}<img src={item.cover_url} alt={item.title_zh} />{/if}
                <span class="badges">
                  <i class="r2">{hostingLabel(item.hosting_type)}</i>
                  {#if item.chapters_count}<i>{item.chapters_count} 章节</i>{/if}
                </span>
              </button>
              <div class="info">
                <button class="title" onclick={() => openWebCommunity(`/?mod=${item.id}`)}><span>{item.title_zh}</span></button>
                <p class="byline">{item.title_en || item.author_name || '社区收录'}</p>
                <div class="foot">
                  <span class="stats mono">
                    <Eye size={11} />{item.view_count}
                    <span class="score">👍 {Math.round(item.rank_score * 100)}%</span>
                  </span>
                  <button class="dl" onclick={() => openWebCommunity(`/?mod=${item.id}`)}><Download size={13} />详情下载</button>
                </div>
              </div>
            </article>
          {/each}
        </div>
        <div class="pagination">
          <button class="btn" disabled={result.page <= 1} onclick={() => browse({ page: query.page - 1 })}><ArrowLeft size={14} />上一页</button>
          <span class="mono">{result.page} / {totalPages}</span>
          <button class="btn" disabled={result.page >= totalPages} onclick={() => browse({ page: query.page + 1 })}>下一页<ArrowRight size={14} /></button>
        </div>
      {/if}
    {/if}
  </div>
</div>

<style>
  .muted { color: var(--fg-3); }
  .results { flex: 1; min-height: 0; overflow-y: auto; padding: 0 24px 28px; }
  .result-line { display: flex; justify-content: space-between; gap: 12px; margin: 0; padding: 14px 0 12px; font-size: 12px; color: var(--fg-2); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; }
  .grid.fresh .card { animation: rise 320ms var(--ease-out) backwards; animation-delay: calc(var(--i) * 35ms); }
  .art { position: relative; display: block; width: 100%; aspect-ratio: 16 / 9; overflow: hidden; background: var(--md-surface-container-high); }
  .art img { width: 100%; height: 100%; object-fit: cover; }
  .badges { position: absolute; inset: 8px 8px auto; display: flex; flex-wrap: wrap; gap: 4px; pointer-events: none; }
  .badges i { height: 22px; padding: 0 8px; border-radius: 8px; color: var(--fg); background: color-mix(in srgb, var(--md-surface) 88%, transparent); font-size: 11px; font-style: normal; line-height: 22px; }
  .badges i.r2 { background: var(--md-primary-container); color: var(--md-on-primary-container); }
  .stats { display: inline-flex; align-items: center; gap: 6px; }
  .score { color: var(--md-primary); }
  .empty { display: flex; align-items: center; flex-direction: column; justify-content: center; min-height: 300px; padding: 40px 20px; text-align: center; color: var(--fg-3); }
  .empty-ic { display: grid; place-items: center; width: 52px; height: 52px; border: 1px solid var(--line-strong); border-radius: 50%; color: var(--fg-2); }
  .empty h2 { font-size: 15px; font-weight: 500; margin: 16px 0 6px; color: var(--fg); }
  .empty p { margin: 0 0 20px; max-width: 500px; font-size: 13px; line-height: 1.7; }
  .empty-acts { display: flex; gap: 8px; }
  .pagination { display: flex; align-items: center; justify-content: center; gap: 20px; margin: 30px 0 8px; color: var(--fg-2); font-size: 12px; }
</style>
