<script lang="ts">
  // 顶栏右上角 B 站式单向互动通知铃铛（回复 / @提及 / 评论获赞合并 / 系统通知）
  // 零 WebSocket 长连接开销：仅在启动器窗口前台可见且未运行游戏时 60 秒轻量轮询未读数，失焦/切后台自动休眠
  import { onMount } from 'svelte';
  import Bell from '@lucide/svelte/icons/bell';
  import MessageSquareReply from '@lucide/svelte/icons/message-square-reply';
  import ThumbsUp from '@lucide/svelte/icons/thumbs-up';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import CheckCheck from '@lucide/svelte/icons/check-check';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import UserRound from '@lucide/svelte/icons/user-round';
  import CommunityAvatar from './CommunityAvatar.svelte';
  import RichCommentText from './RichCommentText.svelte';
  import { openQqGroupModal } from './QqGroupModal.svelte';
  import { app } from '../stores/app.svelte';
  import { windowState } from '../stores/window-state.svelte';
  import {
    communityAccount,
    jumpToCommunityNotification,
    openCommunityUserProfile,
    refreshUnreadNotifications,
  } from '../stores/community-account.svelte';
  import {
    OFFICIAL_QQ_GROUP,
    fetchCommunityNotifications,
    markCommunityNotificationsRead,
    type CommunityNotificationCategory,
    type CommunityNotificationItem,
  } from '../api/community';
  import { errorText } from '../api/bridge';

  let root = $state<HTMLDivElement>();
  let trigger = $state<HTMLButtonElement>();
  let activeTab = $state<Exclude<CommunityNotificationCategory, 'all'>>('interact');
  let items = $state<CommunityNotificationItem[]>([]);
  let loading = $state(false);
  let marking = $state(false);

  const unread = $derived(communityAccount.unread);
  const loggedIn = $derived(!!communityAccount.user);

  const TABS: { id: Exclude<CommunityNotificationCategory, 'all'>; label: string }[] = [
    { id: 'interact', label: '回复与@' },
    { id: 'like', label: '收到的赞' },
    { id: 'system', label: '系统通知' },
  ];

  function tabUnread(id: Exclude<CommunityNotificationCategory, 'all'>): number {
    if (id === 'interact') return unread.interact_unread;
    if (id === 'like') return unread.like_unread;
    return unread.system_unread;
  }

  async function loadList(cat: Exclude<CommunityNotificationCategory, 'all'> = activeTab) {
    if (!loggedIn) {
      items = [];
      return;
    }
    loading = true;
    try {
      const res = await fetchCommunityNotifications(cat, 30);
      items = res.items;
      communityAccount.unread = res.unread;
    } catch (e) {
      app.toast(errorText(e));
    } finally {
      loading = false;
    }
  }

  function switchTab(next: Exclude<CommunityNotificationCategory, 'all'>) {
    if (activeTab === next) return;
    activeTab = next;
    void loadList(next);
  }

  function toggleOpen(e: MouseEvent) {
    e.stopPropagation();
    const next = !communityAccount.notificationsOpen;
    communityAccount.notificationsOpen = next;
    if (next && loggedIn) {
      // 自动跳到优先有未读的分栏
      if (unread.interact_unread > 0) activeTab = 'interact';
      else if (unread.like_unread > 0) activeTab = 'like';
      else if (unread.system_unread > 0) activeTab = 'system';
      void loadList(activeTab);
    }
  }

  async function markAllCurrentRead() {
    if (!loggedIn || marking) return;
    marking = true;
    try {
      const nextUnread = await markCommunityNotificationsRead({ category: 'all' });
      communityAccount.unread = nextUnread;
      items = items.map((it) => ({ ...it, is_read: true }));
    } catch (e) {
      app.toast(errorText(e));
    } finally {
      marking = false;
    }
  }

  async function openItem(it: CommunityNotificationItem) {
    if (!it.is_read) {
      it.is_read = true;
      void markCommunityNotificationsRead({ notification_id: it.id }).then((u) => {
        communityAccount.unread = u;
      }).catch(() => {});
    }
    if (it.mod_id) {
      jumpToCommunityNotification(it.mod_id, it.comment_id, it.root_comment_id);
    } else {
      communityAccount.notificationsOpen = false;
    }
  }

  function onWindowPointerDown(e: PointerEvent) {
    if (!communityAccount.notificationsOpen || app.confirmation) return;
    if (root && !e.composedPath().includes(root)) {
      communityAccount.notificationsOpen = false;
    }
  }

  function onWindowKeyDown(e: KeyboardEvent) {
    if (!communityAccount.notificationsOpen || app.confirmation) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      communityAccount.notificationsOpen = false;
      trigger?.focus();
    }
  }

  onMount(() => {
    void refreshUnreadNotifications();
    const onFocus = () => {
      if (!windowState.suspended && !app.game?.running && communityAccount.user) {
        void refreshUnreadNotifications();
      }
    };
    window.addEventListener('focus', onFocus);
    const timer = setInterval(() => {
      if (!windowState.suspended && !app.game?.running && communityAccount.user) {
        void refreshUnreadNotifications();
      }
    }, 60_000);
    return () => {
      window.removeEventListener('focus', onFocus);
      clearInterval(timer);
    };
  });
</script>

<svelte:window onpointerdown={onWindowPointerDown} onkeydown={onWindowKeyDown} />

<div class="notif-wrap" bind:this={root}>
  <button
    bind:this={trigger}
    class="tb notif-btn"
    class:on={communityAccount.notificationsOpen}
    class:has-unread={loggedIn && unread.unread_total > 0}
    data-sfx={communityAccount.notificationsOpen ? 'close' : 'open'}
    title={loggedIn
      ? unread.unread_total > 0
        ? `互动消息 · ${unread.unread_total} 条未读`
        : '互动消息 · 回复、@提醒与收到的赞'
      : '互动消息（登录后查看回复与点赞）'}
    aria-label="互动消息通知"
    aria-expanded={communityAccount.notificationsOpen}
    onclick={toggleOpen}
  >
    <Bell size={15} strokeWidth={1.85} />
    {#if loggedIn && unread.unread_total > 0}
      <i class="badge mono">{unread.unread_total > 99 ? '99+' : unread.unread_total}</i>
    {/if}
  </button>

  {#if communityAccount.notificationsOpen}
    <div
      class="notif-pop"
      role="dialog"
      aria-label="互动消息盒子"
      tabindex="-1"
      onclick={(e) => e.stopPropagation()}
      onkeydown={() => {}}
    >
      <i class="beam-top" aria-hidden="true"></i>

      <header class="pop-head stagger-1">
        <div class="head-left">
          <span class="status-pill" class:active={unread.unread_total > 0}>
            <i class="breath"></i>
            {unread.unread_total > 0 ? `${unread.unread_total} 条新动态` : '互动消息'}
          </span>
          <strong>消息盒子</strong>
        </div>

        {#if loggedIn && unread.unread_total > 0}
          <button class="read-all" disabled={marking} onclick={markAllCurrentRead}>
            <CheckCheck size={13} />一键已读
          </button>
        {/if}
      </header>

      {#if !loggedIn}
        <div class="guest-box stagger-2">
          <span class="guest-orb"><UserRound size={20} strokeWidth={1.8} /></span>
          <p class="guest-title">登录后接收互动提醒</p>
          <p class="guest-desc">他人回复你的排雷评论、在讨论中 @你、或为你的评论点赞时，都会在这里汇总提醒。</p>
          <button
            class="login-jump"
            onclick={() => {
              communityAccount.notificationsOpen = false;
              app.route = 'account';
            }}
          >
            前往登录 / 注册
          </button>
          <button
            type="button"
            class="read-all"
            style="margin-top:4px;"
            onclick={() => openQqGroupModal(true)}
          >
            求生之路2Matcha交流群：{OFFICIAL_QQ_GROUP}（扫码 / 复制）
          </button>
        </div>
      {:else}
        <div class="sub-tabs stagger-1" role="tablist" aria-label="通知分类">
          {#each TABS as t (t.id)}
            {@const cnt = tabUnread(t.id)}
            <button
              role="tab"
              aria-selected={activeTab === t.id}
              class="stab"
              class:on={activeTab === t.id}
              onclick={() => switchTab(t.id)}
            >
              <span>{t.label}</span>
              {#if cnt > 0}<i class="cnt mono">{cnt}</i>{/if}
            </button>
          {/each}
        </div>

        <div class="pop-body stagger-2">
          {#if loading}
            <p class="state-line">正在同步互动消息…</p>
          {:else if !items.length}
            <div class="empty-box">
              <span class="empty-orb">
                {#if activeTab === 'interact'}<MessageSquareReply size={19} />
                {:else if activeTab === 'like'}<ThumbsUp size={19} />
                {:else}<Sparkles size={19} />{/if}
              </span>
              <p class="empty-title">
                {activeTab === 'interact' ? '还没有新的回复或 @提醒' : activeTab === 'like' ? '还没有收到新的赞' : '暂无系统通知'}
              </p>
              <p class="empty-desc">在地图社区分享通关感受或排雷建议，收到互动后会第一时间出现在这里。</p>
            </div>
          {:else}
            <div class="list">
              {#each items as it (it.id)}
                <div class="n-row" class:unread={!it.is_read}>
                  {#if it.actor_id}
                    <button
                      type="button"
                      class="av-col av-btn"
                      title={`查看 ${it.actor_nickname} 的个人主页`}
                      onclick={() => openCommunityUserProfile(it.actor_id!, '返回上一页')}
                    >
                      <CommunityAvatar
                        avatar={it.actor_avatar ?? 'avatar:matcha_girl'}
                        name={it.actor_nickname || 'Matcha'}
                        size={34}
                      />
                      {#if !it.is_read}<i class="unread-dot" aria-label="未读"></i>{/if}
                    </button>
                  {:else}
                    <div class="av-col">
                      <CommunityAvatar
                        avatar={it.actor_avatar ?? 'avatar:matcha_girl'}
                        name={it.actor_nickname || 'Matcha'}
                        size={34}
                      />
                      {#if !it.is_read}<i class="unread-dot" aria-label="未读"></i>{/if}
                    </div>
                  {/if}

                  <button type="button" class="n-main n-main-btn" onclick={() => openItem(it)}>
                    <div class="n-top">
                      <span class="actor">
                        <b>{it.actor_nickname || 'Matcha 社区'}</b>
                        {#if it.notif_type === 'comment_like'}
                          {#if it.agg_count > 1}
                            <span class="act-verb">等 <em class="mono">{it.agg_count}</em> 人赞了你的评论</span>
                          {:else}
                            <span class="act-verb">赞了你的评论</span>
                          {/if}
                        {:else if it.notif_type === 'reply'}
                          <span class="act-verb">回复了你的评论</span>
                        {:else if it.notif_type === 'mention'}
                          <span class="act-verb">在评论中 @了你</span>
                        {:else}
                          <span class="sys-tag">官方通知</span>
                        {/if}
                      </span>
                      <time class="tm mono">{it.updated_at}</time>
                    </div>

                    {#if it.notif_type !== 'comment_like' && it.content_preview}
                      <p class="n-content"><RichCommentText text={it.content_preview} size={17} interactiveMentions={false} /></p>
                    {/if}

                    {#if it.target_excerpt}
                      <blockquote class="n-quote">{it.target_excerpt}</blockquote>
                    {/if}

                    {#if it.mod_title}
                      <div class="n-mod">
                        <span>来自《{it.mod_title}》</span>
                        <ArrowUpRight size={11} />
                      </div>
                    {/if}
                  </button>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .av-btn {
    cursor: pointer;
    border-radius: 50%;
    transition: transform 160ms ease;
  }
  .av-btn:hover { transform: scale(1.08); }
  .n-main-btn {
    text-align: left;
    cursor: pointer;
  }
  .notif-wrap {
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
    transition: color var(--dur), background var(--dur);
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
  .tb.has-unread {
    color: #a7f3d0;
  }
  .badge {
    position: absolute;
    top: 1px;
    right: 0;
    min-width: 15px;
    height: 14px;
    padding: 0 3.5px;
    border-radius: 99px;
    background: #10b981;
    color: #022c22;
    font-size: 9.5px;
    font-weight: 700;
    font-style: normal;
    line-height: 14px;
    text-align: center;
    box-shadow: 0 0 8px rgb(16 185 129 / 0.7);
  }

  .notif-pop {
    position: absolute;
    right: 0;
    top: calc(100% + 10px);
    width: 396px;
    max-height: min(540px, calc(100vh - 76px));
    display: flex;
    flex-direction: column;
    border-radius: 20px;
    background: linear-gradient(165deg, rgb(16 28 24 / 0.88), rgb(11 19 17 / 0.93));
    backdrop-filter: blur(26px) saturate(145%);
    border: 1px solid rgb(255 255 255 / 0.14);
    box-shadow:
      0 24px 56px -14px rgb(0 0 0 / 0.65),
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
    from { opacity: 0; transform: translateY(7px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .stagger-1 { animation: staggerRise 350ms 60ms cubic-bezier(0.16, 1, 0.3, 1) both; }
  .stagger-2 { animation: staggerRise 380ms 125ms cubic-bezier(0.16, 1, 0.3, 1) both; }

  .pop-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 13px 16px 10px;
  }
  .head-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .head-left strong {
    font-size: 14px;
    font-weight: 650;
    color: #f0fdf4;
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
    background: rgb(16 185 129 / 0.14);
    border: 1px solid rgb(52 211 153 / 0.28);
  }
  .status-pill.active {
    background: rgb(16 185 129 / 0.26);
    color: #ecfdf5;
    border-color: rgb(52 211 153 / 0.52);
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
    50% { opacity: 0.45; transform: scale(0.85); }
  }
  .read-all {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 9px;
    border-radius: 8px;
    font-size: 11.5px;
    color: #a7f3d0;
    background: rgb(16 185 129 / 0.14);
    border: 1px solid rgb(52 211 153 / 0.25);
  }
  .read-all:hover:not(:disabled) {
    background: rgb(16 185 129 / 0.26);
    color: #ecfdf5;
  }

  .sub-tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
    margin: 0 14px 8px;
    padding: 3px;
    border-radius: 12px;
    background: rgb(0 0 0 / 0.26);
    border: 1px solid rgb(255 255 255 / 0.08);
  }
  .stab {
    height: 28px;
    border-radius: 9px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    font-size: 12px;
    font-weight: 550;
    color: rgb(203 213 225 / 0.78);
    transition: background 150ms, color 150ms;
  }
  .stab:hover {
    color: #fff;
  }
  .stab.on {
    color: #ecfdf5;
    background: color-mix(in srgb, #10b981 26%, rgb(15 32 25 / 0.85));
    box-shadow: inset 0 0 0 1px rgb(52 211 153 / 0.4);
  }
  .stab .cnt {
    min-width: 16px;
    height: 15px;
    padding: 0 4px;
    border-radius: 99px;
    font-size: 10px;
    font-style: normal;
    line-height: 15px;
    background: #10b981;
    color: #022c22;
    font-weight: 700;
  }

  .pop-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 4px 12px 14px;
  }
  .state-line {
    text-align: center;
    font-size: 12px;
    color: rgb(203 213 225 / 0.65);
    padding: 28px 0;
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .n-row {
    width: 100%;
    text-align: left;
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 10px 11px;
    border-radius: 13px;
    background: rgb(255 255 255 / 0.04);
    border: 1px solid rgb(255 255 255 / 0.06);
    transition: background 150ms, border-color 150ms;
  }
  .n-row:hover {
    background: rgb(255 255 255 / 0.08);
    border-color: rgb(255 255 255 / 0.14);
  }
  .n-row.unread {
    background: rgb(16 185 129 / 0.09);
    border-color: rgb(52 211 153 / 0.24);
  }
  .av-col {
    position: relative;
    flex: none;
    padding-top: 1px;
  }
  .unread-dot {
    position: absolute;
    top: 0;
    right: -2px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #34d399;
    box-shadow: 0 0 6px #34d399;
  }
  .n-main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .n-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 6px;
  }
  .actor {
    font-size: 12px;
    color: #f1f5f9;
    min-width: 0;
  }
  .actor b {
    color: #ecfdf5;
    font-weight: 600;
    margin-right: 4px;
  }
  .act-verb {
    color: rgb(203 213 225 / 0.76);
  }
  .act-verb em {
    font-style: normal;
    color: #6ee7b7;
    font-weight: 600;
  }
  .sys-tag {
    height: 16px;
    padding: 0 5px;
    border-radius: 5px;
    font-size: 10px;
    color: #6ee7b7;
    background: rgb(16 185 129 / 0.18);
  }
  .tm {
    font-size: 10.5px;
    color: rgb(148 163 184 / 0.75);
    flex: none;
  }
  .n-content {
    margin: 0;
    font-size: 12.5px;
    line-height: 1.5;
    color: #e2e8f0;
    overflow-wrap: anywhere;
  }
  .n-quote {
    margin: 1px 0 0;
    padding: 4px 8px;
    border-left: 2px solid rgb(52 211 153 / 0.45);
    background: rgb(0 0 0 / 0.22);
    border-radius: 0 7px 7px 0;
    font-size: 11.5px;
    color: rgb(203 213 225 / 0.68);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .n-mod {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 11px;
    color: #6ee7b7;
    margin-top: 1px;
  }

  .empty-box, .guest-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    padding: 28px 18px 22px;
    gap: 6px;
  }
  .empty-orb, .guest-orb {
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
  .empty-title, .guest-title {
    margin: 0;
    font-size: 13.5px;
    font-weight: 600;
    color: #f1f5f9;
  }
  .empty-desc, .guest-desc {
    margin: 0;
    font-size: 12px;
    line-height: 1.55;
    color: rgb(203 213 225 / 0.68);
    max-width: 28ch;
  }
  .login-jump {
    margin-top: 8px;
    height: 30px;
    padding: 0 15px;
    border-radius: 99px;
    font-size: 12px;
    font-weight: 600;
    color: #022c22;
    background: #34d399;
  }
  .login-jump:hover {
    background: #6ee7b7;
  }

  @media (prefers-reduced-motion: reduce) {
    .notif-pop, .stagger-1, .stagger-2, .breath { animation: none; }
  }
</style>
