<script lang="ts">
  // 他人 / UP 主公开个人资料主页（VisionOS 液态流光玻璃 + 严格遵守玩家 4 项隐私开关脱敏展示）
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import Star from '@lucide/svelte/icons/star';
  import Upload from '@lucide/svelte/icons/upload';
  import MessageSquare from '@lucide/svelte/icons/message-square';
  import ThumbsUp from '@lucide/svelte/icons/thumbs-up';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Eye from '@lucide/svelte/icons/eye';
  import Download from '@lucide/svelte/icons/download';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Lock from '@lucide/svelte/icons/lock';
  import Search from '@lucide/svelte/icons/search';
  import CommunityAvatar from '../components/CommunityAvatar.svelte';
  import RichCommentText from '../components/RichCommentText.svelte';
  import {
    fetchUserPublicProfile,
    fetchUserPublicProfileByName,
    type PublicUserSpace,
  } from '../api/community';
  import {
    closeCommunityUserProfile,
    communityAccount,
    jumpToCommunityMod,
    jumpToCommunityNotification,
  } from '../stores/community-account.svelte';
  import { browser } from '../browser/browser.svelte';
  import { app } from '../stores/app.svelte';
  import { errorText } from '../api/bridge';

  let space = $state<PublicUserSpace | null>(null);
  let loading = $state(false);
  let error = $state('');
  let activeTab = $state<'uploaded' | 'favorites' | 'comments'>('uploaded');
  let modFilter = $state('');
  let modPage = $state(1);
  const PAGE_SIZE = 24;
  let reqSeq = 0;

  const isSelf = $derived(
    !!communityAccount.user && !!space && communityAccount.user.user_id === space.user_id,
  );
  const returnLabel = $derived(communityAccount.viewingUser?.returnLabel || '返回上一页');

  const currentModList = $derived.by(() => {
    if (!space) return [];
    const src = activeTab === 'uploaded' ? space.uploaded_mods : space.favorite_mods;
    const kw = modFilter.trim().toLowerCase();
    if (!kw) return src;
    return src.filter((m) =>
      `${m.title_zh} ${m.title_en ?? ''} ${m.author_name ?? ''}`.toLowerCase().includes(kw),
    );
  });
  const totalModPages = $derived(Math.max(1, Math.ceil(currentModList.length / PAGE_SIZE)));
  const pagedMods = $derived.by(() => {
    const safePage = Math.min(modPage, totalModPages);
    const start = (safePage - 1) * PAGE_SIZE;
    return currentModList.slice(start, start + PAGE_SIZE);
  });

  function switchTab(tab: 'uploaded' | 'favorites' | 'comments') {
    activeTab = tab;
    modFilter = '';
    modPage = 1;
  }

  async function loadTarget() {
    const target = communityAccount.viewingUser;
    if (!target) {
      error = '未指定要查看的玩家主页';
      return;
    }
    const id = ++reqSeq;
    loading = true;
    error = '';
    try {
      const data = target.userId
        ? await fetchUserPublicProfile(target.userId)
        : await fetchUserPublicProfileByName(target.nickname || '');
      if (id !== reqSeq) return;
      space = data;
      modFilter = '';
      modPage = 1;
      if (data.uploaded_mods.length > 0) activeTab = 'uploaded';
      else if (data.recent_comments.length > 0) activeTab = 'comments';
      else activeTab = 'favorites';
    } catch (e) {
      if (id === reqSeq) error = errorText(e);
    } finally {
      if (id === reqSeq) loading = false;
    }
  }

  $effect(() => {
    const target = communityAccount.viewingUser;
    if (target?.userId || target?.nickname) {
      void loadTarget();
    }
  });

  function openExternalSteam(url: string) {
    browser.open(url);
    app.route = 'browser';
  }
</script>

<div class="up-scroll">
  <div class="up-stage">
    <!-- 顶部返回导航栏 -->
    <div class="top-nav-row">
      <button type="button" class="back-pill" onclick={closeCommunityUserProfile}>
        <ArrowLeft size={15} />
        <span>{returnLabel}</span>
      </button>

      {#if isSelf}
        <div class="self-banner">
          <span class="preview-hint"><Eye size={13} />当前为他人访问你主页时的公开脱敏视角</span>
          <button type="button" class="edit-self-btn" onclick={() => (app.route = 'account')}>
            <Pencil size={12} />编辑我的资料与隐私
          </button>
        </div>
      {/if}
    </div>

    {#if loading && !space}
      <section class="glass-island state-box">
        <i class="beam-track" aria-hidden="true"></i>
        <Sparkles size={22} />
        <p>正在读取玩家社区档案…</p>
      </section>
    {:else if error}
      <section class="glass-island state-box">
        <i class="beam-track" aria-hidden="true"></i>
        <p>{error}</p>
        <div style="display:flex;gap:10px;">
          <button type="button" class="glass-pill-btn" onclick={closeCommunityUserProfile}>返回</button>
          <button type="button" class="emerald-cta-btn" onclick={loadTarget}>重试</button>
        </div>
      </section>
    {:else if space}
      <!-- 顶部 UP 主 / 玩家身份名片岛 -->
      <section class="glass-island hero-card">
        <i class="beam-track" aria-hidden="true"></i>

        <div class="hero-top">
          <div class="av-wrap">
            <CommunityAvatar
              avatar={space.avatar ?? 'avatar:matcha_girl'}
              name={space.display_name}
              size={78}
              online={space.steam_verified_badge}
            />
          </div>

          <div class="identity-col">
            <div class="name-row">
              <h1>{space.display_name}</h1>
              <span class="emerald-status-pill mono">
                <i class="breathe-dot"></i>Lv.{space.trust_level} {space.trust_level >= 1 ? '认证玩家' : '社区玩家'}
              </span>
              {#if space.stats.uploaded_count > 0}
                <span class="creator-pill">
                  <Upload size={11} />地图分享者
                </span>
              {/if}
              {#if space.steam_verified_badge}
                <span class="emerald-status-pill"><ShieldCheck size={12} />Steam 已认证</span>
              {/if}
            </div>

            <p class="bio-text">{space.bio}</p>

            <div class="meta-line mono">
              <span>UID {space.user_id}</span>
              {#if space.joined_at}
                <span>·</span>
                <span>加入于 {space.joined_at}</span>
              {/if}
            </div>
          </div>

          <div class="hero-actions">
            {#if space.steam_profile_public && space.steam_profile_url}
              {@const steamUrl = space.steam_profile_url}
              <button
                type="button"
                class="glass-pill-btn"
                onclick={() => openExternalSteam(steamUrl)}
              >
                <span>访问 Steam 主页</span>
                <ExternalLink size={13} />
              </button>
            {:else}
              <span class="privacy-guard-pill" title="该玩家已关闭公开 Steam 主页链接，受社区隐私开关保护">
                <Lock size={12} />Steam 主页未公开
              </span>
            {/if}
          </div>
        </div>

        <!-- 四宫格统计胶囊条 -->
        <div class="stats-bar">
          <button
            type="button"
            class="stat-cell"
            class:active={activeTab === 'uploaded'}
            onclick={() => switchTab('uploaded')}
          >
            <b class="mono">{space.stats.uploaded_count}</b>
            <span>投稿地图</span>
          </button>
          <button
            type="button"
            class="stat-cell"
            class:active={activeTab === 'favorites'}
            onclick={() => switchTab('favorites')}
          >
            <b class="mono">{space.stats.favorites_count}</b>
            <span>收藏地图</span>
          </button>
          <button
            type="button"
            class="stat-cell"
            class:active={activeTab === 'comments'}
            onclick={() => switchTab('comments')}
          >
            <b class="mono">{space.stats.comments_count}</b>
            <span>排雷评价</span>
          </button>
          <div class="stat-cell static">
            <b class="mono">{space.stats.likes_received}</b>
            <span>获赞与认同</span>
          </div>
        </div>
      </section>

      <!-- 求生之路 2 公开游戏档案（严格尊重该玩家的时长与认证隐私开关） -->
      <section class="glass-island l4d2-bar">
        <div class="l4d2-left">
          <span class="l4d2-badge mono">L4D2</span>
          <div>
            <div class="l4d2-title-row">
              <b>求生之路 2 · 玩家公开游戏档案</b>
              {#if space.steam_verified_badge}
                <span class="emerald-status-pill"><i class="breathe-dot"></i>Steam 正版校验通过</span>
              {:else}
                <span class="muted-pill">未公开 Steam 认证标识</span>
              {/if}
            </div>
            <div class="l4d2-sub mono">
              <span>
                求生之路 2 游戏时长：
                {#if space.l4d2_playtime_hours != null}
                  <b class="emerald-txt">{space.l4d2_playtime_hours} h</b>
                {:else}
                  <b>玩家已隐藏时长</b>
                {/if}
              </span>
              <span>·</span>
              <span>公开投稿战役：<b>{space.stats.uploaded_count} 部</b></span>
            </div>
          </div>
        </div>
      </section>

      <!-- 底部作品 / 收藏 / 评价面板 -->
      <section class="glass-island content-panel">
        <div class="bottom-tabs">
          <button
            type="button"
            class:on={activeTab === 'uploaded'}
            onclick={() => switchTab('uploaded')}
          >
            <Upload size={14} />TA 投稿的地图 ({space.stats.uploaded_count})
          </button>
          <button
            type="button"
            class:on={activeTab === 'favorites'}
            onclick={() => switchTab('favorites')}
          >
            <Star size={14} />TA 收藏的地图 ({space.stats.favorites_count})
          </button>
          <button
            type="button"
            class:on={activeTab === 'comments'}
            onclick={() => switchTab('comments')}
          >
            <MessageSquare size={14} />TA 的排雷评价 ({space.stats.comments_count})
          </button>

          {#if (activeTab === 'uploaded' && space.uploaded_mods.length > 12) || (activeTab === 'favorites' && space.favorite_mods.length > 12)}
            <label class="up-filter-box">
              <Search size={13} />
              <input
                type="text"
                placeholder="筛选 TA 的地图…"
                bind:value={modFilter}
                oninput={() => (modPage = 1)}
              />
            </label>
          {/if}
        </div>

        {#if activeTab === 'uploaded'}
          {#if space.uploaded_mods.length === 0}
            <div class="empty-mini">
              <p>该玩家暂未投稿发布三方战役地图</p>
            </div>
          {:else if pagedMods.length === 0}
            <div class="empty-mini">
              <p>没有匹配「{modFilter}」的投稿地图</p>
            </div>
          {:else}
            <div class="mod-grid">
              {#each pagedMods as m, idx (m.id)}
                <button
                  type="button"
                  class="mod-card"
                  style:--delay="{30 + Math.min(idx, 11) * 24}ms"
                  onclick={() => jumpToCommunityMod(m.id)}
                >
                  <div class="mod-art">
                    {#if m.cover_url}<img src={m.cover_url} alt={m.title_zh} loading="lazy" />{/if}
                    {#if m.chapters_count > 0}<span class="mod-ch">{m.chapters_count} 章节</span>{/if}
                    <span class="mod-score mono"><ThumbsUp size={11} />{Math.round(m.rank_score * 100)}%</span>
                  </div>
                  <div class="mod-body">
                    <b>{m.title_zh}</b>
                    <span class="muted">{m.title_en || m.author_name}</span>
                    <div class="mod-foot mono">
                      <span><Eye size={11} /> {m.view_count}</span>
                      <span><Download size={11} /> {m.valid_download_count}</span>
                    </div>
                  </div>
                </button>
              {/each}
            </div>
            {#if totalModPages > 1}
              <div class="up-pager">
                <button type="button" class="glass-pill-btn subtle" disabled={modPage <= 1} onclick={() => (modPage = Math.max(1, modPage - 1))}>上一页</button>
                <span class="muted mono">第 {Math.min(modPage, totalModPages)} / {totalModPages} 页 · 共 {currentModList.length} 张</span>
                <button type="button" class="glass-pill-btn subtle" disabled={modPage >= totalModPages} onclick={() => (modPage = Math.min(totalModPages, modPage + 1))}>下一页</button>
              </div>
            {/if}
          {/if}
        {:else if activeTab === 'favorites'}
          {#if space.favorite_mods.length === 0}
            <div class="empty-mini">
              <p>该玩家暂无公开收藏的战役地图</p>
            </div>
          {:else if pagedMods.length === 0}
            <div class="empty-mini">
              <p>没有匹配「{modFilter}」的收藏地图</p>
            </div>
          {:else}
            <div class="mod-grid">
              {#each pagedMods as m, idx (m.id)}
                <button
                  type="button"
                  class="mod-card"
                  style:--delay="{30 + Math.min(idx, 11) * 24}ms"
                  onclick={() => jumpToCommunityMod(m.id)}
                >
                  <div class="mod-art">
                    {#if m.cover_url}<img src={m.cover_url} alt={m.title_zh} loading="lazy" />{/if}
                    {#if m.chapters_count > 0}<span class="mod-ch">{m.chapters_count} 章节</span>{/if}
                    <span class="mod-score mono"><ThumbsUp size={11} />{Math.round(m.rank_score * 100)}%</span>
                  </div>
                  <div class="mod-body">
                    <b>{m.title_zh}</b>
                    <span class="muted">{m.title_en || m.author_name}</span>
                    {#if m.uploader}
                      <div class="mini-up-row">
                        <CommunityAvatar avatar={m.uploader.avatar} name={m.uploader.display_name} size={18} />
                        <span>UP · {m.uploader.display_name}</span>
                      </div>
                    {/if}
                  </div>
                </button>
              {/each}
            </div>
            {#if totalModPages > 1}
              <div class="up-pager">
                <button type="button" class="glass-pill-btn subtle" disabled={modPage <= 1} onclick={() => (modPage = Math.max(1, modPage - 1))}>上一页</button>
                <span class="muted mono">第 {Math.min(modPage, totalModPages)} / {totalModPages} 页 · 共 {currentModList.length} 张</span>
                <button type="button" class="glass-pill-btn subtle" disabled={modPage >= totalModPages} onclick={() => (modPage = Math.min(totalModPages, modPage + 1))}>下一页</button>
              </div>
            {/if}
          {/if}
        {:else}
          {#if space.recent_comments.length === 0}
            <div class="empty-mini">
              <p>该玩家暂未发表过公开排雷评论</p>
            </div>
          {:else}
            <div class="cm-list">
              {#each space.recent_comments as cm, idx (cm.id)}
                <div class="cm-item" style:--delay="{30 + Math.min(idx, 11) * 24}ms">
                  <div class="cm-main">
                    <div class="cm-head">
                      <button type="button" class="cm-mod-link" onclick={() => jumpToCommunityMod(cm.mod_id)}>
                        《{cm.mod_title}》
                      </button>
                      <span class="muted mono">{cm.created_at}</span>
                      <span class="cm-likes mono"><ThumbsUp size={11} /> {cm.like_count}</span>
                    </div>
                    <p class="cm-text"><RichCommentText text={cm.content} size={19} /></p>
                  </div>
                  <button
                    type="button"
                    class="glass-pill-btn subtle"
                    onclick={() => jumpToCommunityNotification(cm.mod_id, cm.id, cm.root_comment_id)}
                  >
                    <span>查看原评</span>
                    <ExternalLink size={12} />
                  </button>
                </div>
              {/each}
            </div>
          {/if}
        {/if}
      </section>
    {/if}
  </div>
</div>

<style>
  .up-scroll {
    height: 100%;
    overflow-y: auto;
    padding: 20px 32px 48px;
  }
  .up-stage {
    max-width: 1020px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .up-filter-box {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 11px;
    border-radius: 999px;
    background: rgb(6 14 11 / 0.45);
    border: 1px solid rgb(255 255 255 / 0.14);
    color: var(--fg-2);
  }
  .up-filter-box input {
    width: 140px;
    background: transparent;
    border: 0;
    outline: 0;
    color: var(--fg);
    font-size: 12.5px;
  }
  .up-pager {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
    margin-top: 16px;
    padding-top: 12px;
    border-top: 1px solid rgb(255 255 255 / 0.08);
  }
  .muted { color: var(--fg-3); font-size: 12px; }
  .emerald-txt { color: #6ee7b7; }

  .top-nav-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
  }
  .back-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 14px;
    border-radius: 99px;
    font-size: 13px;
    color: var(--fg-2);
    background: rgb(255 255 255 / 0.06);
    border: 1px solid rgb(255 255 255 / 0.12);
    backdrop-filter: blur(16px);
    transition: all 180ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .back-pill:hover {
    color: #ecfdf5;
    background: rgb(16 185 129 / 0.2);
    border-color: rgb(52 211 153 / 0.45);
    transform: translateX(-2px);
  }
  .self-banner {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 4px 6px 4px 12px;
    border-radius: 99px;
    background: rgb(16 185 129 / 0.12);
    border: 1px solid rgb(52 211 153 / 0.3);
  }
  .preview-hint {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    color: #a7f3d0;
  }
  .edit-self-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 11px;
    border-radius: 99px;
    font-size: 12px;
    font-weight: 600;
    background: #10b981;
    color: #022c22;
  }
  .edit-self-btn:hover { filter: brightness(1.07); }

  .glass-island {
    position: relative;
    flex: none;
    border-radius: 26px;
    background: linear-gradient(
      145deg,
      rgb(255 255 255 / 0.085) 0%,
      color-mix(in srgb, var(--md-surface-container) 46%, rgb(10 22 17 / 0.44)) 100%
    );
    backdrop-filter: blur(24px) saturate(155%);
    -webkit-backdrop-filter: blur(24px) saturate(155%);
    border: 1px solid rgb(255 255 255 / 0.14);
    box-shadow:
      inset 0 1.5px 0 rgb(255 255 255 / 0.18),
      0 20px 48px -20px rgb(0 0 0 / 0.48);
  }
  .beam-track {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    overflow: hidden;
    pointer-events: none;
  }
  .beam-track::before {
    content: '';
    position: absolute;
    top: 0;
    left: -35%;
    width: 65%;
    height: 1.5px;
    background: linear-gradient(90deg, transparent, rgb(110 231 183 / 0.92), rgb(167 243 208 / 0.95), transparent);
    animation: border-beam-glide 6.2s ease-in-out infinite;
  }
  @keyframes border-beam-glide {
    0%, 100% { transform: translateX(0%); opacity: 0.35; }
    50% { transform: translateX(190%); opacity: 1; }
  }

  .state-box {
    padding: 48px 24px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    color: var(--fg-2);
  }

  .hero-card { padding: 24px 26px 16px; }
  .hero-top {
    display: flex;
    align-items: center;
    gap: 20px;
  }
  .av-wrap { flex: none; }
  .identity-col { flex: 1; min-width: 0; }
  .name-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 9px;
  }
  .name-row h1 {
    margin: 0;
    font-size: 21px;
    font-weight: 700;
  }
  .bio-text {
    margin: 7px 0 6px;
    color: var(--fg-2);
    font-size: 13px;
    line-height: 1.55;
  }
  .meta-line {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11.5px;
    color: var(--fg-3);
  }
  .hero-actions {
    flex: none;
    align-self: flex-start;
  }

  .emerald-status-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 23px;
    padding: 0 10px;
    border-radius: 99px;
    font-size: 11.5px;
    font-weight: 600;
    background: rgb(16 185 129 / 0.18);
    color: #a7f3d0;
    border: 1px solid rgb(52 211 153 / 0.36);
  }
  .creator-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 23px;
    padding: 0 10px;
    border-radius: 99px;
    font-size: 11.5px;
    font-weight: 650;
    background: linear-gradient(135deg, rgb(16 185 129 / 0.34), rgb(45 212 191 / 0.28));
    color: #ecfdf5;
    border: 1px solid rgb(110 231 183 / 0.48);
  }
  .muted-pill, .privacy-guard-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 11px;
    border-radius: 99px;
    font-size: 11.5px;
    color: var(--fg-3);
    background: rgb(255 255 255 / 0.05);
    border: 1px solid rgb(255 255 255 / 0.1);
  }
  .breathe-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #22c55e;
    box-shadow: 0 0 8px rgb(34 197 94 / 0.9);
  }

  .glass-pill-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 13px;
    border-radius: 99px;
    font-size: 12.5px;
    color: var(--fg);
    background: rgb(255 255 255 / 0.07);
    border: 1px solid rgb(255 255 255 / 0.14);
    transition: all 180ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .glass-pill-btn:hover {
    background: rgb(16 185 129 / 0.22);
    border-color: rgb(52 211 153 / 0.5);
    color: #ecfdf5;
    transform: translateY(-1px);
  }
  .glass-pill-btn.subtle { color: var(--fg-2); background: rgb(255 255 255 / 0.04); flex: none; }

  .emerald-cta-btn {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 34px;
    padding: 0 16px;
    border-radius: 99px;
    font-size: 12.5px;
    font-weight: 600;
    color: #032617;
    background: linear-gradient(135deg, #6ee7b7, #34d399);
  }

  .stats-bar {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 10px;
    margin-top: 18px;
    padding-top: 14px;
    border-top: 1px solid rgb(255 255 255 / 0.09);
  }
  .stat-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 9px 8px;
    border-radius: 16px;
    transition: all 180ms ease;
  }
  .stat-cell:not(.static):hover,
  .stat-cell.active {
    background: rgb(255 255 255 / 0.08);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12);
  }
  .stat-cell b { font-size: 19px; color: #fff; }
  .stat-cell span { font-size: 11.5px; color: var(--fg-3); }

  .l4d2-bar {
    padding: 15px 22px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .l4d2-left {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .l4d2-badge {
    width: 44px;
    height: 44px;
    border-radius: 14px;
    display: grid;
    place-items: center;
    font-weight: 800;
    font-size: 13px;
    background: rgb(16 185 129 / 0.18);
    color: #a7f3d0;
    border: 1px solid rgb(52 211 153 / 0.32);
  }
  .l4d2-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 9px;
    margin-bottom: 3px;
  }
  .l4d2-sub {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--fg-3);
  }
  .l4d2-sub b { color: var(--fg); }

  .content-panel { padding: 20px 24px 24px; }
  .bottom-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 16px;
    padding-bottom: 12px;
    border-bottom: 1px solid rgb(255 255 255 / 0.09);
  }
  .bottom-tabs button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 14px;
    border-radius: 99px;
    color: var(--fg-2);
    font-size: 13px;
    transition: all 180ms ease;
  }
  .bottom-tabs button:hover { color: #fff; background: rgb(255 255 255 / 0.06); }
  .bottom-tabs button.on {
    background: rgb(16 185 129 / 0.22);
    color: #ecfdf5;
    border: 1px solid rgb(52 211 153 / 0.38);
    font-weight: 600;
  }

  .empty-mini {
    padding: 36px 16px;
    text-align: center;
    color: var(--fg-3);
    font-size: 13px;
  }

  @keyframes stagger-float {
    from { opacity: 0; transform: translateY(7px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .mod-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: 14px;
  }
  .mod-card {
    text-align: left;
    border-radius: 18px;
    overflow: hidden;
    background: rgb(255 255 255 / 0.05);
    border: 1px solid rgb(255 255 255 / 0.11);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12);
    transition: transform 220ms cubic-bezier(0.16, 1, 0.3, 1), border-color 180ms ease;
    animation: stagger-float 380ms cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: var(--delay, 60ms);
  }
  .mod-card:hover {
    transform: translateY(-3px);
    border-color: rgb(110 231 183 / 0.55);
  }
  .mod-art {
    position: relative;
    aspect-ratio: 16 / 9;
    background: rgb(0 0 0 / 0.25);
  }
  .mod-art img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .mod-ch {
    position: absolute;
    left: 8px;
    top: 8px;
    padding: 2px 8px;
    border-radius: 8px;
    font-size: 11px;
    background: rgb(10 20 16 / 0.78);
  }
  .mod-score {
    position: absolute;
    right: 8px;
    top: 8px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    border-radius: 8px;
    font-size: 11px;
    font-weight: 600;
    color: var(--md-primary);
    background: rgb(10 20 16 / 0.82);
  }
  .mod-body {
    padding: 11px 13px 12px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .mod-body b {
    font-size: 14px;
    color: var(--fg);
  }
  .mod-foot {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 11.5px;
    color: var(--fg-3);
    margin-top: 3px;
  }
  .mod-foot span { display: inline-flex; align-items: center; gap: 4px; }
  .mini-up-row {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: 3px;
    font-size: 11.5px;
    color: var(--fg-2);
  }

  .cm-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .cm-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 13px 16px;
    border-radius: 16px;
    background: rgb(255 255 255 / 0.04);
    border: 1px solid rgb(255 255 255 / 0.09);
    animation: stagger-float 380ms cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: var(--delay, 60ms);
  }
  .cm-main { flex: 1; min-width: 0; }
  .cm-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 5px;
  }
  .cm-mod-link {
    font-weight: 700;
    font-size: 13.5px;
    color: #a7f3d0;
  }
  .cm-mod-link:hover { text-decoration: underline; }
  .cm-likes {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11.5px;
    color: var(--fg-3);
  }
  .cm-text {
    margin: 0;
    font-size: 13px;
    line-height: 1.65;
    color: var(--fg-2);
  }
</style>
