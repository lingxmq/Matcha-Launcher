<script lang="ts">
  // 顶栏 = 标题栏 + 主导航（参考 PCL：导航直接放在标题栏里）。
  // 左：标志 + 一组导航胶囊；中间空白可拖动窗口；右：助手、设置、音效、窗口按钮。
  import { onMount } from 'svelte';
  import { desktop, errorText, onFileDrop, windowAction } from '../api/bridge';
  import Minus from '@lucide/svelte/icons/minus';
  import Square from '@lucide/svelte/icons/square';
  import X from '@lucide/svelte/icons/x';
  import Volume from '@lucide/svelte/icons/volume-2';
  import VolumeX from '@lucide/svelte/icons/volume-x';
  import House from '@lucide/svelte/icons/house';
  import Puzzle from '@lucide/svelte/icons/puzzle';
  import Compass from '@lucide/svelte/icons/compass';
  import Server from '@lucide/svelte/icons/server';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import Snowflake from '@lucide/svelte/icons/snowflake';
  import Cog from '@lucide/svelte/icons/settings';
  import UserRound from '@lucide/svelte/icons/user-round';
  import Toggle from './Toggle.svelte';
  import FriendServers from './FriendServers.svelte';
  import DownloadsPopover from './DownloadsPopover.svelte';
  import NotificationsPopover from './NotificationsPopover.svelte';
  import CommunityAvatar from './CommunityAvatar.svelte';
  import WallpaperQuickSwitch from './WallpaperQuickSwitch.svelte';
  import { app } from '../stores/app.svelte';
  import { communityAccount } from '../stores/community-account.svelte';
  import { clientUpdate } from '../stores/client-update.svelte';
  import ArrowUpCircle from '@lucide/svelte/icons/circle-arrow-up';
  import { loadSteamProfile } from '../stores/steam.svelte';
  import { theme } from '../theme/theme.svelte';
  import { sfx } from '../sound/sfx.svelte';
  import { prefs } from '../stores/prefs.svelte';
  import { getActiveHoliday } from '../holiday';
  import type { Route } from '../types';

  const activeHoliday = $derived(getActiveHoliday());

  let logo: HTMLButtonElement;
  let vpkOver = $state(false);
  const accUser = $derived(communityAccount.user);
  const accName = $derived(
    accUser
      ? (accUser.steam_bound && accUser.name_mode === 'steam_name' && accUser.steam_persona_name
          ? accUser.steam_persona_name
          : accUser.nickname)
      : '登录',
  );
  const accAvatar = $derived(accUser?.avatar ?? 'avatar:default');
  onMount(() => {
    void loadSteamProfile();
    if (!desktop) return;
    const listener = onFileDrop(event => {
      vpkOver = event.type === 'enter' || event.type === 'over';
      if (event.type === 'drop') void app.vpkDrop(event.paths);
    }, () => logo);
    void listener.catch(e => app.toast(errorText(e)));
    return () => { void listener.then(unlisten => unlisten(), () => {}); };
  });

  let soundOpen = $state(false);
  const s = sfx.settings;
  function toggleSound(key: 'muted' | 'ui' | 'ambient') {
    s[key] = !s[key];
    sfx.play((key === 'muted' ? !s.muted : s[key]) ? 'menuOn' : 'menuOff');
  }

  type Item = { id: Route; label: string; title?: string; icon: typeof House; match?: Route[] };
  const items: Item[] = [
    { id: 'home', label: '主页', icon: House },
    { id: 'mods', label: 'Mod', title: 'Mod · VPK 模组方案与本机 DLL 模组管理', icon: Puzzle, match: ['mods', 'plugins'] },
    { id: 'workshop', label: '发现', title: '发现 · 地图社区、创意工坊、DLL 模组库、B站、GameMaps 与网页', icon: Compass, match: ['community', 'workshop', 'discover-dll', 'bilibili', 'gamemaps', 'browser'] },
    { id: 'servers', label: '服务器', icon: Server },
  ];

  const isOn = (it: Item) => (it.match ?? [it.id]).includes(app.route);
  function go(it: Item) {
    if (isOn(it)) return;
    if (it.id === 'workshop') app.route = app.discoverRoute;
    else if (it.id === 'mods') app.route = app.modSubTab === 'dll' ? 'plugins' : 'mods';
    else app.route = it.id;
  }
</script>

<svelte:window onclick={() => (soundOpen = false)} />

<!-- Tauri 无边框窗口：data-tauri-drag-region 让空白处可以拖动窗口 -->
<header class:photo={app.route === 'home' && !!theme.wallpaper} data-tauri-drag-region>
  <div class="side left" data-tauri-drag-region>
  <button bind:this={logo} class="logo" class:vpk-over={vpkOver} title={desktop ? 'Matcha · 主页\n拖入 VPK 解包，拖入素材文件夹打包' : 'Matcha · 主页'} aria-label="Matcha 主页" data-sfx="tab" onclick={() => (app.route = 'home')}>
    <img src="/matcha.png" alt="" width="32" height="32" draggable="false" />
  </button>
  <span class="word" data-tauri-drag-region>Matcha</span>
  {#if app.game?.running}
    <span class="run"><i class="live"></i>游戏运行中</span>
  {/if}
  </div>

  <nav class="tabs" aria-label="主导航">
    {#each items as it (it.id)}
      {@const on = isOn(it)}
      <button class:on class="tab" data-sfx="tab" onclick={() => go(it)} title={it.title ?? it.label} aria-current={on ? 'page' : undefined}>
        <it.icon size={16} strokeWidth={1.8} />{it.label}
        {#if it.id === 'mods' && app.dllUpdates.length}<i class="dot" title="{app.dllUpdates.length} 项 DLL 模组可以更新"></i>{/if}
      </button>
    {/each}
  </nav>

  <div class="side right" data-tauri-drag-region>
  <div class="tools">
    {#if clientUpdate.info?.hasUpdate}
      <button
        class="upd-top-pill"
        title={`发现官方新版本 v${clientUpdate.info.latest}，点击查看更新内容与高速下载`}
        onclick={() => (clientUpdate.modalOpen = true)}
      >
        <ArrowUpCircle size={13} />
        <span>新版本 v{clientUpdate.info.latest}</span>
      </button>
    {/if}
    <button
      class="acc-pill"
      class:on={app.route === 'account'}
      title={accUser ? `我的社区主页 · ${accName}` : '登录地图社区账号'}
      data-sfx="tab"
      onclick={() => (app.route = 'account')}
    >
      {#if accUser}
        <CommunityAvatar avatar={accAvatar} name={accName} size={21} online />
      {:else}
        <span class="guest-ic"><UserRound size={13} strokeWidth={2} /></span>
      {/if}
      <span class="acc-name">{accName}</span>
      {#if accUser}<i class="acc-lv mono">Lv.{accUser.trust_level}</i>{/if}
    </button>
    <NotificationsPopover />
    <DownloadsPopover />
    {#if app.ready && app.capabilities.servers}<FriendServers bind:open={app.friendsOpen} />{/if}
    <WallpaperQuickSwitch />
    {#if activeHoliday}
      <button
        class="tb"
        class:on={prefs.holidayEffects}
        title={prefs.holidayEffects ? `${activeHoliday.badge} · 点击关闭节日微雪特效` : `${activeHoliday.badge} · 点击开启节日微雪特效`}
        aria-label="节假日微雪氛围开关"
        data-sfx={prefs.holidayEffects ? 'menuOff' : 'menuOn'}
        onclick={() => (prefs.holidayEffects = !prefs.holidayEffects)}
      ><Snowflake size={15} /></button>
    {/if}
    <button class="tb" class:on={app.agentOpen} title="茶茶（Ctrl+K）" aria-label="茶茶" data-sfx={app.agentOpen ? 'close' : 'open'} onclick={() => (app.agentOpen = !app.agentOpen)}><Sparkles size={15} /></button>
    <button class="tb" class:on={app.route === 'settings'} title="设置" aria-label="设置" data-sfx="tab" onclick={() => (app.route = 'settings')}><Cog size={15} /></button>
    <div class="sound">
      <button class="tb" aria-label="音效" title="音效" data-sfx={soundOpen ? 'close' : 'open'} onclick={(e) => { e.stopPropagation(); soundOpen = !soundOpen; }}>
        {#if s.muted}<VolumeX size={15} />{:else}<Volume size={15} />{/if}
      </button>
      {#if soundOpen}
        <div class="pop fade-in" role="dialog" aria-label="音效设置" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
          <div class="row">
            <span>音量</span>
            <input type="range" min="0" max="1" step="0.05" bind:value={s.volume} aria-label="音量" />
            <span class="mono v">{Math.round(s.volume * 100)}</span>
          </div>
          <div class="row"><span>静音</span><Toggle silent on={s.muted} onchange={() => toggleSound('muted')} label="静音" /></div>
          <div class="row"><span>界面音效</span><Toggle silent on={s.ui} onchange={() => toggleSound('ui')} label="界面音效" /></div>
          <div class="row"><span>背景音乐</span><Toggle silent on={s.ambient} onchange={() => toggleSound('ambient')} label="背景音乐" /></div>
        </div>
      {/if}
    </div>
  </div>

  <div class="win">
    <button aria-label="最小化" disabled={!desktop} data-sfx="none" onclick={() => windowAction('minimize')}><Minus size={14} /></button>
    <button aria-label="最大化" disabled={!desktop} data-sfx="none" onclick={() => windowAction('maximize')}><Square size={12} /></button>
    <button class="close" title="收起到系统托盘" aria-label="收起到系统托盘" disabled={!desktop} data-sfx="none" onclick={() => windowAction('close')}><X size={14} /></button>
  </div>
  </div>
</header>

<style>
  /* 三栏：左（标志）· 中（导航，永远居中）· 右（工具 + 窗口按钮），左右两栏等宽，视觉重心落在正中 */
  header {
    --bar-ink: var(--fg);
    --bar-halo: color-mix(in srgb, var(--md-surface) 90%, transparent);
    height: 46px;
    flex: none;
    display: grid;
    /* 使用 max-content 保底防止右侧账号胶囊与工具栏反压遮挡中间导航栏「服务器」按钮 */
    grid-template-columns: minmax(max-content, 1fr) auto minmax(max-content, 1fr);
    align-items: center;
    gap: 14px;
    padding: 0 2px 0 6px;
    position: relative;
    z-index: 30;
  }
  header.photo { --bar-ink: white; --bar-halo: rgb(0 0 0 / .8); }
  .side { display: flex; align-items: center; gap: 8px; min-width: max-content; height: 100%; }
  .side.right { justify-content: flex-end; gap: 6px; }
  .word { font-size: 14px; font-weight: 700; letter-spacing: 0.02em; color: var(--bar-ink); white-space: nowrap; text-shadow: 0 1px 3px var(--bar-halo); }

  .logo { position: relative; width: 34px; height: 34px; flex: none; display: grid; place-items: center; border-radius: 11px; transition: transform 240ms var(--ease-out); }
  .logo img { width: 30px; height: 30px; filter: drop-shadow(0 4px 10px rgb(0 0 0 / .22)); }
  .logo:hover { transform: rotate(-6deg) scale(1.05); }
  .logo.vpk-over::after { content: ''; position: absolute; inset: auto 1px -2px; height: 3px; border-radius: 45% 70% 40% 60%; background: var(--md-primary); transform: rotate(-4deg); }

  /* 导航：一条浮起来的胶囊，选中项是 M3 的色块 */
  .tabs {
    display: flex; align-items: center; gap: 2px; padding: 4px; flex: none;
    border-radius: 16px; background: color-mix(in srgb, var(--md-surface) 62%, transparent); border: 1px solid var(--island-line);
  }
  .tab {
    position: relative; display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 13px 0 11px; border-radius: 12px;
    font-size: 13px; color: var(--fg-2); white-space: nowrap;
    transition: background var(--dur), color var(--dur), transform 160ms var(--ease-out);
  }
  .tab:hover { color: var(--fg); background: var(--hover); }
  .tab:active { transform: scale(0.96); }
  .tab.on { color: var(--md-on-secondary-container); background: var(--md-secondary-container); font-weight: 600; }

  /* 菜单更新小圆点 */
  .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--md-primary); animation: rise 240ms var(--ease-out); }

  /* 游戏运行时，标志旁边多一个小胶囊 */
  .run { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 12px; border-radius: 13px; font-size: 12px; color: var(--md-on-primary-container); background: color-mix(in srgb, var(--md-primary-container) 88%, transparent); }
  .live { width: 6px; height: 6px; border-radius: 50%; background: var(--md-primary); animation: beat 1.6s ease-in-out infinite; }
  @keyframes beat { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }

  /* 右侧工具和窗口按钮同一种样式：不加底，只在悬停时出底色；中间一道细线隔开 */
  .tools { display: flex; align-items: center; gap: 3px; padding-right: 6px; margin-right: 2px; border-right: 1px solid color-mix(in srgb, var(--md-on-surface) 18%, transparent); flex: none; }
  .upd-top-pill {
    display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 9px; margin-right: 3px;
    border-radius: 99px; font-size: 11.5px; font-weight: 600; color: #022c22; background: #34d399;
    box-shadow: 0 0 12px rgb(52 211 153 / 0.45); transition: transform 150ms, background 150ms;
  }
  .upd-top-pill:hover { background: #6ee7b7; transform: translateY(-1px); }
  .acc-pill {
    display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 9px 0 5px;
    border-radius: 15px; background: color-mix(in srgb, var(--md-surface) 58%, rgb(16 32 24 / 0.45));
    backdrop-filter: blur(14px);
    border: 1px solid rgb(255 255 255 / 0.12); color: var(--fg); font-size: 12.5px; max-width: 168px; flex: none;
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12);
    transition: background var(--dur), border-color var(--dur), transform 150ms var(--ease-out);
  }
  .acc-pill:hover { background: color-mix(in srgb, var(--bg-2) 76%, transparent); border-color: rgb(255 255 255 / 0.22); }
  .acc-pill.on {
    background: color-mix(in srgb, #10b981 20%, rgb(14 30 23 / 0.72));
    color: #ecfdf5;
    border-color: rgb(52 211 153 / 0.48);
    font-weight: 600;
  }
  .acc-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 86px; }
  .acc-lv {
    height: 18px; padding: 0 6px; border-radius: 9px; font-style: normal; font-size: 10.5px; line-height: 18px;
    background: rgb(16 185 129 / 0.22); color: #6ee7b7; border: 1px solid rgb(52 211 153 / 0.32); flex: none;
  }
  .tb :global(svg) { filter: drop-shadow(0 1px 2px var(--bar-halo)); }
  .sound { position: relative; display: grid; place-items: center; }
  .tb { width: 36px; height: 30px; border-radius: 10px; display: grid; place-items: center; color: var(--bar-ink); transition: color var(--dur), background var(--dur); }
  .tb:hover { color: var(--fg); background: color-mix(in srgb, var(--md-surface) 70%, transparent); }
  .tb.on { color: var(--md-on-secondary-container); background: var(--md-secondary-container); }
  .pop { position: absolute; right: 0; top: 100%; margin-top: 10px; width: 240px; background: var(--bg-1); border: 1px solid var(--line-strong); border-radius: 14px; padding: 6px 12px; box-shadow: 0 12px 32px -12px rgb(0 0 0 / .4); }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; height: 34px; color: var(--fg-2); }
  .row + .row { border-top: 1px solid var(--line-soft); }
  .row input[type='range'] { flex: 1; padding: 0; border: 0; background: none; accent-color: var(--md-primary); }
  .v { width: 24px; text-align: right; font-size: 11px; }

  .win { display: flex; align-items: center; gap: 2px; height: 100%; }
  .win button { width: 40px; height: 30px; border-radius: 10px; display: grid; place-items: center; color: var(--bar-ink); transition: background var(--dur), color var(--dur); }
  .win button:hover { background: color-mix(in srgb, var(--md-surface) 70%, transparent); color: var(--fg); }
  /* 窗口按钮直接压在壁纸上，图标带一圈底色光晕，亮壁纸暗壁纸都看得见 */
  .win :global(svg) { filter: drop-shadow(0 1px 2px var(--bar-halo)); }
  .tb:hover :global(svg), .tb.on :global(svg), .win button:hover :global(svg) { filter: none; }
  /* 关闭沿用 Windows 的红色，用户一眼就认得 */
  .win .close:hover { background: #c42b1c; color: #fff; }

  .guest-ic {
    width: 21px; height: 21px; border-radius: 50%; display: grid; place-items: center;
    background: rgb(16 185 129 / 0.2); color: #6ee7b7; flex: none;
  }
  /* 窗口较窄时自动收缩主导航内边距，绝不与右侧账号栏互相挤压 */
  @media (max-width: 1360px) {
    header { grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; }
    .tabs { justify-self: center; }
    .tab { padding: 0 10px 0 9px; font-size: 12.5px; }
    header:has(.run) .word { display: none; }
  }

  @media (prefers-reduced-motion: reduce) { .live { animation: none; } }
</style>
