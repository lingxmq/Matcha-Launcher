<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import Camera from '@lucide/svelte/icons/camera';
  import Mail from '@lucide/svelte/icons/mail';
  import Lock from '@lucide/svelte/icons/lock';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import Gamepad2 from '@lucide/svelte/icons/gamepad-2';
  import Star from '@lucide/svelte/icons/star';
  import Package from '@lucide/svelte/icons/package';
  import MessageSquare from '@lucide/svelte/icons/message-square';
  import LogOut from '@lucide/svelte/icons/log-out';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Check from '@lucide/svelte/icons/check';
  import Upload from '@lucide/svelte/icons/upload';
  import Copy from '@lucide/svelte/icons/copy';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Eye from '@lucide/svelte/icons/eye';
  import ThumbsUp from '@lucide/svelte/icons/thumbs-up';
  import UserRound from '@lucide/svelte/icons/user-round';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Toggle from '../components/Toggle.svelte';
  import CommunityAvatar from '../components/CommunityAvatar.svelte';
  import RichCommentText from '../components/RichCommentText.svelte';
  import {
    AVATAR_PRESETS,
    bindSecurityEmail,
    browseCommunityMods,
    getRememberedEmail,
    loginByEmail,
    registerByEmail,
    resetPasswordByEmail,
    sendEmailCode,
    setRememberedEmail,
    syncDesktopSteamAccount,
    unbindSteamAccount,
    updateMyProfileAndPrivacy,
    type HubModSummary,
  } from '../api/community';
  import {
    acceptCommunityLogin,
    beginDesktopSteamOpenId,
    cancelDesktopSteamOpenId,
    communityAccount,
    initCommunityAccount,
    jumpToCommunityMod,
    logoutCommunityAccount,
    openCommunityUserProfile,
    reopenPendingSteamOpenId,
    syncCommunityUserCache,
  } from '../stores/community-account.svelte';
  import { loadSteamProfile, steam } from '../stores/steam.svelte';
  import { app } from '../stores/app.svelte';
  import { errorText } from '../api/bridge';

  /* ---------- Auth View & Form State（默认仅展示登录页，注册与找回密码置于右下角按需进入） ---------- */
  let authTab = $state<'login' | 'register' | 'reset'>('login');
  let email = $state(getRememberedEmail());
  let password = $state('');
  let nickname = $state('');
  let code = $state('');
  let registerAvatar = $state('avatar:matcha_girl');
  let devCodeHint = $state('');
  let cooldown = $state(0);
  let busy = $state(false);
  let cooldownTimer: ReturnType<typeof setInterval> | null = null;

  function switchAuthView(next: 'login' | 'register' | 'reset') {
    authTab = next;
    password = '';
    code = '';
    devCodeHint = '';
  }

  /* ---------- Logged-in Profile State (LobeChat × VisionOS Liquid Glass + Floating Popover) ---------- */
  let contentTab = $state<'favorites' | 'collections' | 'comments'>('favorites');
  let privacyPopoverOpen = $state(false);
  let privacyAnchorEl = $state<HTMLDivElement>();
  let avatarModalOpen = $state(false);
  let bindEmailModalOpen = $state(false);
  let editingProfile = $state(false);
  let editNickname = $state('');
  let editBio = $state('');

  let bindEmailAddr = $state('');
  let bindEmailCode = $state('');
  let bindEmailPwd = $state('');
  let bindCodeHint = $state('');

  let allMods = $state<HubModSummary[]>([]);

  const u = $derived(communityAccount.user);
  const playtimeHours = $derived(u ? (u.l4d2_playtime_minutes / 60).toFixed(1) : '0.0');
  const favoriteMods = $derived(
    allMods.filter((m) => (u?.favorite_mod_ids ?? []).includes(m.id)),
  );
  const publicPreview = $derived.by(() => {
    if (!u) return null;
    const displayName =
      u.steam_bound && u.name_mode === 'steam_name' && u.steam_persona_name
        ? u.steam_persona_name
        : u.nickname;
    return {
      displayName,
      avatar: u.avatar || 'avatar:matcha_girl',
      trustLevel: u.trust_level,
      steamVerified: u.steam_bound && u.show_steam_verified,
      playtime: u.steam_bound && u.show_l4d2_playtime && u.l4d2_playtime_minutes > 0 ? playtimeHours : null,
      profilePublic: u.steam_bound && u.show_steam_profile,
    };
  });

  function startCooldown(sec = 60) {
    cooldown = sec;
    if (cooldownTimer) clearInterval(cooldownTimer);
    cooldownTimer = setInterval(() => {
      cooldown = Math.max(0, cooldown - 1);
      if (cooldown <= 0 && cooldownTimer) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
      }
    }, 1000);
  }

  async function handleSendCode(targetEmail: string, purpose: 'register' | 'bind_email' | 'reset_password') {
    if (!targetEmail.trim()) {
      app.toast('请先输入邮箱地址');
      return;
    }
    busy = true;
    try {
      const res = await sendEmailCode(targetEmail.trim(), purpose);
      startCooldown(res.data.cooldown_seconds || 60);
      if (res.data.dev_code_hint) {
        if (purpose === 'bind_email') bindCodeHint = res.data.dev_code_hint;
        else devCodeHint = res.data.dev_code_hint;
      }
      app.toast(res.msg);
    } catch (e) {
      app.toast(errorText(e));
    } finally {
      busy = false;
    }
  }

  async function handleRegister(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    try {
      const autoNick =
        nickname.trim() ||
        `玩家_${String(Math.floor(1000 + Math.random() * 9000))}`;
      const res = await registerByEmail({
        email: email.trim(),
        code: code.trim(),
        password,
        nickname: autoNick,
        avatar: registerAvatar,
      });
      setRememberedEmail(email.trim());
      acceptCommunityLogin(res.data.access_token, res.data.user);
      devCodeHint = '';
      password = '';
      code = '';
      authTab = 'login';
      app.toast(res.msg);
    } catch (err) {
      app.toast(errorText(err));
    } finally {
      busy = false;
    }
  }

  async function handleLogin(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    try {
      const res = await loginByEmail({ email: email.trim(), password });
      setRememberedEmail(email.trim());
      acceptCommunityLogin(res.data.access_token, res.data.user);
      password = '';
      app.toast('欢迎回来！');
    } catch (err) {
      app.toast(errorText(err));
    } finally {
      busy = false;
    }
  }

  async function handleResetPassword(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    try {
      const res = await resetPasswordByEmail({
        email: email.trim(),
        code: code.trim(),
        new_password: password,
      });
      setRememberedEmail(email.trim());
      app.toast(res.msg);
      switchAuthView('login');
    } catch (err) {
      app.toast(errorText(err));
    } finally {
      busy = false;
    }
  }

  async function handleOfficialSteamOpenId(mode: 'login' | 'bind', copyLinkOnly = false) {
    if (busy) return;
    busy = true;
    try {
      const authUrl = await beginDesktopSteamOpenId(mode, !copyLinkOnly);
      if (copyLinkOnly && authUrl) {
        app.copyText(authUrl, '已复制 Steam 官方授权链接，粘贴到任意已登录 Steam 的浏览器完成确认即可自动登录');
      } else {
        app.toast('已在内置浏览器打开 Steam 官方验签页，点击登录确认后将自动返回');
      }
    } catch (err) {
      app.toast(errorText(err));
    } finally {
      busy = false;
    }
  }

  async function handleDesktopSteamSync(silent = false) {
    if (busy) return;
    if (!silent) busy = true;
    try {
      await loadSteamProfile(true);
      const sp = steam.profile;
      if (!sp?.steamId) {
        if (!silent) app.toast('未检测到本机登录的 Steam 账号，请先打开 Steam 客户端');
        return;
      }
      const res = await syncDesktopSteamAccount({
        steam_id64: sp.steamId,
        persona_name: sp.personaName || '本机 Steam 玩家',
        avatar: sp.avatar || null,
        l4d2_playtime_minutes: sp.l4d2PlaytimeMinutes ?? 0,
      });
      acceptCommunityLogin(res.data.access_token, res.data.user);
      if (!silent) app.toast(res.msg);
    } catch (err) {
      if (!silent) app.toast(errorText(err));
    } finally {
      if (!silent) busy = false;
    }
  }

  function startEditProfile() {
    if (!u) return;
    editNickname = u.nickname;
    editBio = u.bio || '';
    editingProfile = true;
  }

  async function saveProfileEdits() {
    if (!u || busy) return;
    busy = true;
    try {
      const res = await updateMyProfileAndPrivacy({
        nickname: editNickname.trim(),
        bio: editBio.trim(),
      });
      syncCommunityUserCache(res.data);
      editingProfile = false;
      app.toast('个人名片已更新');
    } catch (err) {
      app.toast(errorText(err));
    } finally {
      busy = false;
    }
  }

  async function pickAvatar(nextAvatar: string) {
    if (!u) {
      registerAvatar = nextAvatar;
      avatarModalOpen = false;
      return;
    }
    busy = true;
    try {
      const res = await updateMyProfileAndPrivacy({ avatar: nextAvatar });
      syncCommunityUserCache(res.data);
      avatarModalOpen = false;
      app.toast('头像已更新');
    } catch (err) {
      app.toast(errorText(err));
    } finally {
      busy = false;
    }
  }

  async function handleLocalAvatarFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      app.toast('请选择 JPG、PNG 或 WebP 图片');
      return;
    }
    const bitmapUrl = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('图片读取失败'));
        img.src = bitmapUrl;
      });
      const side = Math.min(img.width, img.height);
      const sx = Math.floor((img.width - side) / 2);
      const sy = Math.floor((img.height - side) / 2);
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('画布初始化失败');
      ctx.drawImage(img, sx, sy, side, side, 0, 0, 128, 128);
      const dataUrl = canvas.toDataURL('image/webp', 0.86);
      await pickAvatar(dataUrl);
    } catch (err) {
      app.toast(errorText(err));
    } finally {
      URL.revokeObjectURL(bitmapUrl);
      input.value = '';
    }
  }

  async function updatePrivacyField(patch: Parameters<typeof updateMyProfileAndPrivacy>[0]) {
    if (!u) return;
    try {
      const res = await updateMyProfileAndPrivacy(patch);
      syncCommunityUserCache(res.data);
    } catch (err) {
      app.toast(errorText(err));
    }
  }

  async function submitBindEmail(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    try {
      const res = await bindSecurityEmail({
        email: bindEmailAddr.trim(),
        code: bindEmailCode.trim(),
        new_password: bindEmailPwd || undefined,
      });
      syncCommunityUserCache(res.data);
      bindEmailModalOpen = false;
      bindEmailCode = '';
      bindEmailPwd = '';
      bindCodeHint = '';
      app.toast(res.msg);
    } catch (err) {
      app.toast(errorText(err));
    } finally {
      busy = false;
    }
  }

  async function handleUnbindSteam() {
    if (busy) return;
    busy = true;
    try {
      const res = await unbindSteamAccount();
      syncCommunityUserCache(res.data);
      app.toast(res.msg);
    } catch (err) {
      app.toast(errorText(err));
    } finally {
      busy = false;
    }
  }

  function handleWindowClick(e: MouseEvent) {
    if (privacyPopoverOpen && privacyAnchorEl && !privacyAnchorEl.contains(e.target as Node)) {
      privacyPopoverOpen = false;
    }
  }

  function handleWindowKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      if (privacyPopoverOpen) {
        e.stopPropagation();
        privacyPopoverOpen = false;
      } else if (avatarModalOpen) {
        avatarModalOpen = false;
      } else if (bindEmailModalOpen) {
        bindEmailModalOpen = false;
      }
    }
  }

  onMount(() => {
    void Promise.all([loadSteamProfile(true), initCommunityAccount()]).then(() => {
      const sp = steam.profile;
      const cur = communityAccount.user;
      if (
        cur?.steam_bound &&
        sp?.l4d2PlaytimeMinutes &&
        sp.l4d2PlaytimeMinutes !== cur.l4d2_playtime_minutes
      ) {
        void handleDesktopSteamSync(true);
      }
    });
    void browseCommunityMods({ q: '', category: 'map', tag: '', sort_by: 'hot_score', page: 1 })
      .then((p) => (allMods = p.items))
      .catch(() => {});
  });

  onDestroy(() => {
    if (cooldownTimer) clearInterval(cooldownTimer);
  });
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleWindowKeydown} />

<div class="acc-scroll">
  <div class="acc-stage">
    {#if !u}
      <!-- ==================== 未登录：液态玻璃双栏卡片 + 顶部呼吸流光条 ==================== -->
      <div class="auth-grid">
        <section class="glass-island steam-hero-card">
          <i class="beam-track" aria-hidden="true"></i>
          <span class="pill-kicker"><Sparkles size={13} />Matcha 地图社区通行证</span>
          <h1>一个账号，同步你的收藏地图、开黑图单与排雷评价</h1>
          <p class="sub-desc">
            支持<strong>零手机号纯邮箱验证码注册</strong>，或直接一键读取启动器检测到的<strong>本机已登录 Steam 账号与真实头像</strong>快捷进入，所有对外展示信息均可独立开关隐藏。
          </p>

          <div class="local-steam-box">
            <div class="ls-head">
              {#if steam.profile?.avatar}
                <CommunityAvatar avatar={steam.profile.avatar} name={steam.profile.personaName} size={52} online={steam.profile.online !== false} />
              {:else}
                <CommunityAvatar avatar="avatar:matcha_girl" name={steam.profile?.personaName ?? 'Steam'} size={52} online />
              {/if}
              <div class="ls-meta">
                <div class="ls-title">
                  {#if steam.profile}
                    检测到本机 Steam：{steam.profile.personaName}
                  {:else}
                    本机 Steam 快捷通道
                  {/if}
                </div>
                <div class="ls-sub">
                  {steam.profile ? '通过 Steam 官方 OpenID 验签防顶号 · 默认仅展示自定义昵称保护隐私' : 'Steam 官方安全授权 · 满 2 小时求生时长自动晋升 Lv.1 认证玩家'}
                </div>
              </div>
            </div>
            {#if communityAccount.steamAuthPending}
              <div style="display:flex;flex-direction:column;gap:8px;">
                <div class="muted" style="color:#6ee7b7;font-weight:500;">
                  正在等待浏览器完成 Steam 官方安全确认…（确认后客户端会自动登录）
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  <button type="button" class="btn sm primary" onclick={reopenPendingSteamOpenId}>
                    <ExternalLink size={13} />切回内置验证页
                  </button>
                  <button
                    type="button"
                    class="btn sm"
                    onclick={() =>
                      app.copyText(
                        communityAccount.steamAuthPending!.authorizeUrl,
                        '已复制授权链接，粘贴到外部浏览器确认即可自动登录',
                      )}
                  >
                    <Copy size={13} />复制链接用系统浏览器打开
                  </button>
                  <button type="button" class="btn sm ghost" onclick={cancelDesktopSteamOpenId}>取消</button>
                </div>
              </div>
            {:else}
              <button type="button" class="btn primary full-btn" disabled={busy} onclick={() => handleOfficialSteamOpenId('login', false)}>
                <Gamepad2 size={16} />
                {steam.profile ? `通过 Steam 官方验签登录（${steam.profile.personaName}）` : '通过 Steam 官方安全授权登录'}
              </button>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px;">
                <button type="button" class="corner-link" disabled={busy} onclick={() => handleOfficialSteamOpenId('login', true)}>
                  外部浏览器已登录 Steam？复制授权链接一键确认
                </button>
              </div>
            {/if}
          </div>

          <div class="perks-row">
            <div><ShieldCheck size={14} /><span>零手机号隐私保护</span></div>
            <div><Star size={14} /><span>同步收藏与开黑图单</span></div>
            <div><MessageSquare size={14} /><span>真实玩家通关排雷评价</span></div>
          </div>
        </section>

        <section class="glass-island email-auth-card">
          <i class="beam-track" aria-hidden="true"></i>

          {#if authTab === 'login'}
            <div class="auth-view-head">
              <h2>账号登录</h2>
              <p class="muted">登录一次本机自动持久保持在线，下次打开无需重复输入密码</p>
            </div>

            <form class="auth-form login-main-form" onsubmit={handleLogin}>
              <label class="field">
                <span>邮箱账号</span>
                <div class="input-icon">
                  <Mail size={15} />
                  <input
                    type="email"
                    autocomplete="username"
                    bind:value={email}
                    required
                    placeholder="请输入邮箱账号"
                  />
                </div>
              </label>

              <label class="field">
                <span>登录密码</span>
                <div class="input-icon">
                  <Lock size={15} />
                  <input
                    type="password"
                    autocomplete="current-password"
                    bind:value={password}
                    required
                    placeholder="请输入登录密码"
                  />
                </div>
              </label>

              <button type="submit" class="btn primary submit-btn" disabled={busy}>
                {busy ? '正在登录…' : '登录'}
              </button>

              <div class="auth-bottom-bar">
                <span class="keep-login-badge"><Check size={12} />自动保持登录</span>
                <div class="auth-corner-links">
                  <button type="button" class="corner-link" onclick={() => switchAuthView('reset')}>忘记密码</button>
                  <span class="corner-sep" aria-hidden="true">·</span>
                  <button type="button" class="corner-link primary-link" onclick={() => switchAuthView('register')}>注册账号</button>
                </div>
              </div>
            </form>
          {:else if authTab === 'register'}
            <div class="auth-subpage-head">
              <button type="button" class="back-login-btn" onclick={() => switchAuthView('login')}>
                <ArrowLeft size={14} /><span>返回登录</span>
              </button>
              <h2>注册新账号</h2>
              <p class="muted">支持常用邮箱验证码免手机号注册，创建完成后自动登录</p>
            </div>

            <form class="auth-form" onsubmit={handleRegister}>
              <label class="field">
                <span>邮箱地址</span>
                <div class="input-icon">
                  <Mail size={15} />
                  <input type="email" autocomplete="email" bind:value={email} required placeholder="请输入常用邮箱（无需手机号）" />
                </div>
              </label>

              <label class="field">
                <span>邮箱验证码</span>
                <div class="code-row">
                  <input bind:value={code} required maxlength="6" class="mono" placeholder="输入 6 位验证码" />
                  <button
                    type="button"
                    class="btn"
                    disabled={busy || cooldown > 0}
                    onclick={() => handleSendCode(email, 'register')}
                  >
                    {cooldown > 0 ? `${cooldown}s 后重发` : '获取验证码'}
                  </button>
                </div>
                {#if devCodeHint}
                  <div class="dev-code-banner">
                    <span>本地联调验证码：<b class="mono">{devCodeHint}</b></span>
                    <button type="button" class="link-btn" onclick={() => (code = devCodeHint)}>一键填入</button>
                  </div>
                {/if}
              </label>

              <label class="field">
                <span>设置密码</span>
                <div class="input-icon">
                  <Lock size={15} />
                  <input type="password" autocomplete="new-password" bind:value={password} required minlength="8" maxlength="64" placeholder="设置 8 位以上登录密码" />
                </div>
              </label>

              <label class="field">
                <span>昵称 <i class="opt-tag">选填</i></span>
                <div class="input-icon">
                  <UserRound size={15} />
                  <input bind:value={nickname} maxlength="32" placeholder="留空自动生成默认昵称，注册后可随时修改" />
                </div>
              </label>

              <button type="submit" class="btn primary submit-btn" disabled={busy}>
                {busy ? '正在创建账号…' : '立即注册'}
              </button>

              <div class="auth-bottom-bar end-only">
                <div class="auth-corner-links">
                  <span class="muted">已有账号？</span>
                  <button type="button" class="corner-link primary-link" onclick={() => switchAuthView('login')}>去登录</button>
                </div>
              </div>
            </form>
          {:else}
            <div class="auth-subpage-head">
              <button type="button" class="back-login-btn" onclick={() => switchAuthView('login')}>
                <ArrowLeft size={14} /><span>返回登录</span>
              </button>
              <h2>找回密码</h2>
              <p class="muted">验证账号绑定的邮箱后即可直接设置新密码</p>
            </div>

            <form class="auth-form" onsubmit={handleResetPassword}>
              <label class="field">
                <span>绑定邮箱</span>
                <div class="input-icon">
                  <Mail size={15} />
                  <input type="email" autocomplete="email" bind:value={email} required placeholder="输入账号绑定的邮箱" />
                </div>
              </label>
              <label class="field">
                <span>邮箱验证码</span>
                <div class="code-row">
                  <input bind:value={code} required maxlength="6" class="mono" placeholder="输入 6 位验证码" />
                  <button type="button" class="btn" disabled={busy || cooldown > 0} onclick={() => handleSendCode(email, 'reset_password')}>
                    {cooldown > 0 ? `${cooldown}s 后重发` : '获取验证码'}
                  </button>
                </div>
                {#if devCodeHint}
                  <div class="dev-code-banner">
                    <span>本地联调验证码：<b class="mono">{devCodeHint}</b></span>
                    <button type="button" class="link-btn" onclick={() => (code = devCodeHint)}>一键填入</button>
                  </div>
                {/if}
              </label>
              <label class="field">
                <span>设置新密码</span>
                <div class="input-icon">
                  <Lock size={15} />
                  <input type="password" autocomplete="new-password" bind:value={password} required minlength="8" placeholder="输入至少 8 位新密码" />
                </div>
              </label>
              <button type="submit" class="btn primary submit-btn" disabled={busy}>
                {busy ? '正在重置…' : '确认重置密码'}
              </button>

              <div class="auth-bottom-bar end-only">
                <div class="auth-corner-links">
                  <span class="muted">想起密码了？</span>
                  <button type="button" class="corner-link primary-link" onclick={() => switchAuthView('login')}>返回登录</button>
                </div>
              </div>
            </form>
          {/if}
        </section>
      </div>
    {:else}
      <!-- ==================== 已登录：VisionOS 轻盈液态玻璃工作台 + 悬浮折叠抽屉（告别等宽方框堆叠挤压） ==================== -->
      <section class="glass-island xhh-hero-card">
        <i class="beam-track" aria-hidden="true"></i>

        <div class="xhh-top-row">
          <button type="button" class="av-pick-trigger" onclick={() => (avatarModalOpen = true)} title="更换头像（支持同系治愈头像、同步 Steam 或本地裁剪）">
            <CommunityAvatar avatar={u.avatar} name={u.nickname} size={78} online />
            <span class="cam-badge"><Camera size={13} /></span>
          </button>

          <div class="xhh-identity">
            {#if editingProfile}
              <div class="inline-edit-box">
                <input bind:value={editNickname} maxlength="32" placeholder="自定义昵称" />
                <input bind:value={editBio} maxlength="120" placeholder="写一句你的求生开黑签名…" />
                <div style="display:flex;gap:6px;">
                  <button type="button" class="btn sm primary" onclick={saveProfileEdits}><Check size={13} />保存</button>
                  <button type="button" class="btn sm ghost" onclick={() => (editingProfile = false)}>取消</button>
                </div>
              </div>
            {:else}
              <div class="name-line">
                <h1>{u.nickname}</h1>
                <span class="emerald-status-pill mono">
                  <i class="breathe-dot"></i>Lv.{u.trust_level} {u.trust_level >= 1 ? '认证玩家' : '在线就绪'}
                </span>
                {#if u.is_verified_creator}<span class="emerald-status-pill bright">认证作者</span>{/if}
                <button type="button" class="icon-edit" onclick={startEditProfile} title="修改昵称与个性签名">
                  <Pencil size={12} />编辑资料
                </button>
              </div>
              <p class="bio-line">{u.bio || '热爱求生之路 2 三方战役开黑与地图排雷。'}</p>
              <div class="uid-line mono">
                <span>UID {u.user_id}</span>
                <span>·</span>
                {#if u.email_verified && u.email}
                  <span class="status-inline ok"><i class="dot-ok"></i>双端邮箱已就绪 ({u.email})</span>
                {:else}
                  <button type="button" class="status-inline amber-btn" onclick={() => (bindEmailModalOpen = true)}>
                    <i class="dot-amber"></i>待补绑安全邮箱（点此绑定）
                  </button>
                {/if}
              </div>
            {/if}
          </div>

          <!-- 右侧操作区：低频隐私开关收纳进脱离文档流的 Floating Popover（零 CLS 挤压） -->
          <div class="xhh-hero-actions">
            <button
              type="button"
              class="glass-pill-btn subtle"
              title="查看其他玩家点击你头像时看到的公开个人主页"
              onclick={() => openCommunityUserProfile(u.user_id, '返回我的账号设置')}
            >
              <Eye size={13} /><span>对外主页</span>
            </button>
            <div class="popover-anchor" bind:this={privacyAnchorEl}>
              <button
                type="button"
                class="glass-pill-btn"
                class:active={privacyPopoverOpen}
                onclick={(e) => {
                  e.stopPropagation();
                  privacyPopoverOpen = !privacyPopoverOpen;
                }}
              >
                <SlidersHorizontal size={13} />
                <span>名片与隐私</span>
                <ChevronDown size={13} class={privacyPopoverOpen ? 'rot' : ''} />
              </button>

              {#if privacyPopoverOpen}
                <!-- 脱离文档流 Floating Overlay：Curtain Reveal + Expo Ease-Out + Blur-to-Sharp + Staggered Reveal -->
                <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
                <div class="privacy-floating-popover" role="dialog" aria-label="对外名片与隐私设置" tabindex="-1" onclick={(e) => e.stopPropagation()}>
                  <i class="beam-track" aria-hidden="true"></i>

                  <div class="stagger-row priv-preview" style:--delay="60ms">
                    <span class="preview-label"><Eye size={12} />评论区对外名片实时预览</span>
                    {#if publicPreview}
                      <div class="preview-chip-row">
                        <CommunityAvatar avatar={publicPreview.avatar} name={publicPreview.displayName} size={28} online />
                        <b>{publicPreview.displayName}</b>
                        {#if publicPreview.steamVerified}<span class="mini-badge emerald">已认证</span>{/if}
                        {#if publicPreview.playtime}<span class="mini-badge mono">{publicPreview.playtime}h</span>{/if}
                        <span class="mini-badge" class:emerald={publicPreview.profilePublic}>
                          {publicPreview.profilePublic ? 'Steam主页公开' : 'Steam主页隐藏'}
                        </span>
                      </div>
                    {/if}
                  </div>

                  <div class="stagger-row priv-row" style:--delay="130ms">
                    <div>
                      <b>对外展示名称</b>
                      <p class="muted">默认仅显示自定义名，保护原名</p>
                    </div>
                    <div class="seg-mini">
                      <button
                        type="button"
                        class:on={u.name_mode === 'custom_only'}
                        onclick={() => updatePrivacyField({ name_mode: 'custom_only' })}
                      >自定义名</button>
                      <button
                        type="button"
                        class:on={u.name_mode === 'steam_name'}
                        disabled={!u.steam_bound}
                        onclick={() => updatePrivacyField({ name_mode: 'steam_name' })}
                      >Steam名</button>
                    </div>
                  </div>

                  <div class="stagger-row priv-row" style:--delay="200ms">
                    <div>
                      <b>展示认证玩家标识</b>
                      <p class="muted">评论区亮起绿色认证徽章</p>
                    </div>
                    <Toggle
                      on={u.show_steam_verified}
                      onchange={() => updatePrivacyField({ show_steam_verified: !u.show_steam_verified })}
                      label="展示认证标识"
                    />
                  </div>

                  <div class="stagger-row priv-row" style:--delay="270ms">
                    <div>
                      <b>展示求生之路 2 游戏时长</b>
                      <p class="muted">关闭后隐藏游玩小时数</p>
                    </div>
                    <Toggle
                      on={u.show_l4d2_playtime}
                      onchange={() => updatePrivacyField({ show_l4d2_playtime: !u.show_l4d2_playtime })}
                      label="展示游戏时长"
                    />
                  </div>

                  <div class="stagger-row priv-row" style:--delay="340ms">
                    <div>
                      <b>允许访问我的 Steam 主页</b>
                      <p class="muted">默认关闭，开启方便招募固定队友</p>
                    </div>
                    <Toggle
                      on={u.show_steam_profile}
                      onchange={() => updatePrivacyField({ show_steam_profile: !u.show_steam_profile })}
                      label="公开Steam主页"
                    />
                  </div>
                </div>
              {/if}
            </div>

            <button type="button" class="glass-pill-btn subtle" onclick={logoutCommunityAccount} title="退出当前账号">
              <LogOut size={13} /><span>退出</span>
            </button>
          </div>
        </div>

        <!-- 小黑盒四宫格胶囊导航条 -->
        <div class="xhh-stats-bar">
          <button type="button" class="stat-cell" class:active={contentTab === 'favorites'} onclick={() => (contentTab = 'favorites')}>
            <b class="mono">{favoriteMods.length}</b>
            <span>收藏地图</span>
          </button>
          <button type="button" class="stat-cell" class:active={contentTab === 'collections'} onclick={() => (contentTab = 'collections')}>
            <b class="mono">{u.stats?.collections_count ?? 2}</b>
            <span>开黑图单</span>
          </button>
          <button type="button" class="stat-cell" class:active={contentTab === 'comments'} onclick={() => (contentTab = 'comments')}>
            <b class="mono">{u.my_comments?.length ?? 0}</b>
            <span>我的评价</span>
          </button>
          <div class="stat-cell static">
            <b class="mono">{u.stats?.likes_received ?? 18}</b>
            <span>获赞与认同</span>
          </div>
        </div>
      </section>

      <!-- 轻盈单行悬浮灵动岛：L4D2 游戏联动状态胶囊（翠绿已就绪 vs 琥珀金待绑定） -->
      <section class="glass-island l4d2-capsule-bar">
        <div class="l4d2-left">
          <span class="l4d2-badge mono">L4D2</span>
          <div class="l4d2-meta">
            <div class="l4d2-headline">
              <b>求生之路 2 · 本机游戏档案</b>
              {#if u.steam_bound}
                <span class="emerald-status-pill"><i class="breathe-dot"></i>Steam 已联动 · {u.steam_persona_name || '已认证'}</span>
              {:else}
                <span class="amber-status-pill"><i class="amber-dot"></i>待关联本机 Steam</span>
              {/if}
            </div>
            <div class="l4d2-chips mono">
              <span>游戏时长：<b>{u.steam_bound ? `${playtimeHours} h` : '待同步'}</b></span>
              <span>·</span>
              <span>本机已装 Mod：<b class="emerald-txt">{app.mods.length} 项</b></span>
            </div>
          </div>
        </div>

        <div class="l4d2-right">
          {#if !u.email_verified}
            <button type="button" class="glass-pill-btn" onclick={() => (bindEmailModalOpen = true)}>
              <Mail size={13} />补绑邮箱
            </button>
          {/if}
          {#if u.steam_bound}
            <button
              type="button"
              class="glass-pill-btn subtle"
              disabled={busy}
              title="重新读取本机 Steam 缓存头像与真实求生之路 2 游玩时长（纯本地只读，不触发 Steam 云同步）"
              onclick={() => handleDesktopSteamSync(false)}
            >
              刷新档案
            </button>
            <button
              type="button"
              class="glass-pill-btn subtle"
              title={u.can_unbind_steam ? '安全解绑 Steam' : '需先绑定邮箱并设置密码后才可解绑'}
              onclick={handleUnbindSteam}
            >
              解绑 Steam
            </button>
          {:else}
            {#if communityAccount.steamAuthPending?.mode === 'bind'}
              <button type="button" class="glass-pill-btn" onclick={reopenPendingSteamOpenId}>
                <ExternalLink size={13} />等待 Steam 验签中…
              </button>
              <button type="button" class="glass-pill-btn subtle" onclick={cancelDesktopSteamOpenId}>取消</button>
            {:else}
              <button type="button" class="emerald-cta-btn" disabled={busy} onclick={() => handleOfficialSteamOpenId('bind', false)}>
                <Gamepad2 size={15} />
                <span>{steam.profile ? `官方验签关联「${steam.profile.personaName}」` : 'Steam 官方验签关联'}</span>
              </button>
            {/if}
          {/if}
        </div>
      </section>

      <!-- 主舞台内容区：大圆角通透玻璃 + 交错浮入动画 -->
      <section class="glass-island xhh-bottom-panel">
        <div class="bottom-tabs">
          <button type="button" class:on={contentTab === 'favorites'} onclick={() => (contentTab = 'favorites')}>
            <Star size={14} />收藏的地图 ({favoriteMods.length})
          </button>
          <button type="button" class:on={contentTab === 'collections'} onclick={() => (contentTab = 'collections')}>
            <Package size={14} />我的开黑图单 (2)
          </button>
          <button type="button" class:on={contentTab === 'comments'} onclick={() => (contentTab = 'comments')}>
            <MessageSquare size={14} />我的评价 ({u.my_comments?.length ?? 0})
          </button>
        </div>

        {#if contentTab === 'favorites'}
          {#if favoriteMods.length === 0}
            <div class="empty-mini">
              <p>还没有收藏战役地图，去地图社区逛逛吧</p>
              <button type="button" class="emerald-cta-btn" onclick={() => (app.route = 'community')}>前往地图社区</button>
            </div>
          {:else}
            <div class="fav-grid">
              {#each favoriteMods as m, idx (m.id)}
                <button
                  type="button"
                  class="fav-card"
                  style:--delay="{80 + idx * 70}ms"
                  onclick={() => jumpToCommunityMod(m.id)}
                >
                  <div class="fav-art">
                    {#if m.cover_url}<img src={m.cover_url} alt={m.title_zh} />{/if}
                    <span class="fav-ch">{m.chapters_count} 章节</span>
                  </div>
                  <div class="fav-body">
                    <b>{m.title_zh}</b>
                    <span class="muted" style="display:inline-flex;align-items:center;gap:4px;">
                      {m.title_en} · <ThumbsUp size={11} /> {Math.round(m.rank_score * 100)}%
                    </span>
                  </div>
                </button>
              {/each}
            </div>
          {/if}
        {:else if contentTab === 'collections'}
          <div class="col-list">
            <div class="col-item" style:--delay="80ms">
              <div>
                <b>周末四黑无紫黑格爽图包</b>
                <p class="muted">包含《地陨浩劫》《水坝围城》《74号扇区》· 共 3 张战役地图</p>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <code class="sync-pill mono">NN4K-2026</code>
                <button
                  type="button"
                  class="glass-pill-btn"
                  onclick={() => {
                    navigator.clipboard?.writeText('NN4K-2026');
                    app.toast('已复制同步码 NN4K-2026，发给队友即可一键配齐');
                  }}
                >
                  <Copy size={12} />复制同步码
                </button>
              </div>
            </div>
            <div class="col-item" style:--delay="150ms">
              <div>
                <b>硬核恐怖解谜长夜专场</b>
                <p class="muted">包含《寂静岭：彼岸人生 v6.0》《神童基地》· 共 2 张地图</p>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <code class="sync-pill mono">SH60-9921</code>
                <button
                  type="button"
                  class="glass-pill-btn"
                  onclick={() => {
                    navigator.clipboard?.writeText('SH60-9921');
                    app.toast('已复制同步码 SH60-9921');
                  }}
                >
                  <Copy size={12} />复制同步码
                </button>
              </div>
            </div>
          </div>
        {:else}
          {#if !u.my_comments?.length}
            <div class="empty-mini">
              <p>暂未发表过地图评论，通关后去给其他玩家排个雷吧</p>
            </div>
          {:else}
            <div class="col-list">
              {#each u.my_comments as cm, idx (cm.id)}
                <div class="col-item" style:--delay="{80 + idx * 65}ms">
                  <div>
                    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
                      <b>《{cm.mod_title}》</b>
                      <span class="muted mono" style="font-size:11.5px;display:inline-flex;align-items:center;gap:4px;">
                        {cm.created_at} · <ThumbsUp size={11} /> {cm.like_count}
                      </span>
                    </div>
                    <p style="margin:0;color:var(--fg-2);"><RichCommentText text={cm.content} size={19} /></p>
                  </div>
                  <button type="button" class="glass-pill-btn subtle" onclick={() => jumpToCommunityMod(cm.mod_id)}>
                    查看原帖<ExternalLink size={12} />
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

<!-- ==================== 头像工坊弹窗（Curtain Reveal + Staggered Reveal） ==================== -->
{#if avatarModalOpen}
  <div class="modal-mask" role="dialog" aria-modal="true" tabindex="-1" onclick={(e) => { if (e.target === e.currentTarget) avatarModalOpen = false; }} onkeydown={() => {}}>
    <div class="modal-box">
      <i class="beam-track" aria-hidden="true"></i>
      <div class="modal-head">
        <h3 style="display:inline-flex;align-items:center;gap:7px;"><Camera size={16} />更换个人头像</h3>
        <button type="button" class="btn sm ghost" onclick={() => (avatarModalOpen = false)}>✕</button>
      </div>

      <div class="av-actions-top">
        {#if steam.profile?.avatar || u?.steam_avatar}
          {@const stAv = steam.profile?.avatar || u?.steam_avatar}
          <button type="button" class="steam-av-option" onclick={() => pickAvatar(stAv!)}>
            <CommunityAvatar avatar={stAv} name={steam.profile?.personaName ?? 'Steam'} size={42} online />
            <div>
              <b>同步使用本机 Steam 头像</b>
              <span class="muted">直接采用启动器检测到的 Steam 原生头像</span>
            </div>
          </button>
        {/if}

        <label class="upload-av-btn">
          <Upload size={15} />
          <span>从本地选择图片裁剪上传（自动居中裁切为高清方形头像）</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" style="display:none;" onchange={handleLocalAvatarFile} />
        </label>
      </div>

      <div class="muted" style="font-size:12px;margin:14px 0 9px;">精选 Matcha 同系治愈风默认头像：</div>
      <div class="preset-grid">
        {#each AVATAR_PRESETS as p, idx (p.id)}
          {@const curAv = u ? u.avatar : registerAvatar}
          <button
            type="button"
            class="preset-item"
            style:--stagger="{60 + idx * 45}ms"
            class:selected={curAv === p.id}
            onclick={() => pickAvatar(p.id)}
          >
            <CommunityAvatar avatar={p.id} name={u?.nickname ?? p.name} size={48} />
            <b>{p.name}</b>
            <span class="muted">{p.role}</span>
          </button>
        {/each}
      </div>
    </div>
  </div>
{/if}

<!-- ==================== Steam 快捷账号补绑安全邮箱弹窗 ==================== -->
{#if bindEmailModalOpen}
  <div class="modal-mask" role="dialog" aria-modal="true" tabindex="-1" onclick={(e) => { if (e.target === e.currentTarget) bindEmailModalOpen = false; }} onkeydown={() => {}}>
    <div class="modal-box">
      <i class="beam-track" aria-hidden="true"></i>
      <div class="modal-head">
        <h3 style="display:inline-flex;align-items:center;gap:7px;"><ShieldCheck size={16} />绑定安全邮箱与独立登录密码</h3>
        <button type="button" class="btn sm ghost" onclick={() => (bindEmailModalOpen = false)}>✕</button>
      </div>
      <form class="auth-form" onsubmit={submitBindEmail}>
        <label class="field">
          <span>安全邮箱</span>
          <input type="email" bind:value={bindEmailAddr} required placeholder="name@example.com" />
        </label>
        <label class="field">
          <span>6 位邮箱验证码</span>
          <div class="code-row">
            <input bind:value={bindEmailCode} required maxlength="6" class="mono" placeholder="输入 6 位验证码" />
            <button type="button" class="btn" disabled={busy || cooldown > 0} onclick={() => handleSendCode(bindEmailAddr, 'bind_email')}>
              {cooldown > 0 ? `${cooldown}s` : '获取验证码'}
            </button>
          </div>
          {#if bindCodeHint}
            <div class="dev-code-banner">
              <span>本地联调验证码：<b class="mono">{bindCodeHint}</b></span>
              <button type="button" class="link-btn" onclick={() => (bindEmailCode = bindCodeHint)}>一键填入</button>
            </div>
          {/if}
        </label>
        <label class="field">
          <span>设置登录密码（至少 8 位）</span>
          <input type="password" bind:value={bindEmailPwd} required minlength="8" placeholder="用于网页端直接用邮箱登录" />
        </label>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px;">
          <button type="button" class="btn ghost" onclick={() => (bindEmailModalOpen = false)}>取消</button>
          <button type="submit" class="btn primary" disabled={busy}>确认绑定</button>
        </div>
      </form>
    </div>
  </div>
{/if}

<style>
  /* 外层滚动容器：不再用 flex-shrink 压缩任何子卡片，彻底根治顶部头像名片被截断问题 */
  .acc-scroll {
    height: 100%;
    overflow-y: auto;
    padding: 24px 32px 48px;
  }
  .acc-stage {
    max-width: 1020px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .muted { color: var(--fg-3); font-size: 12px; margin: 0; }

  /* ==================== 核心基座：LobeChat × Apple VisionOS 极透液态玻璃 + Magic UI 顶部呼吸流光条 ==================== */
  .glass-island {
    position: relative;
    flex: none;
    border-radius: 26px;
    background: linear-gradient(
      145deg,
      rgb(255 255 255 / 0.085) 0%,
      color-mix(in srgb, var(--md-surface-container) 46%, rgb(10 22 17 / 0.42)) 100%
    );
    backdrop-filter: blur(24px) saturate(155%);
    -webkit-backdrop-filter: blur(24px) saturate(155%);
    border: 1px solid rgb(255 255 255 / 0.14);
    box-shadow:
      inset 0 1.5px 0 rgb(255 255 255 / 0.18),
      0 20px 48px -20px rgb(0 0 0 / 0.48);
  }

  /* 独立裁剪层承载 Border Beam，使父卡片保持 overflow: visible，既不截断头像也不裁切悬浮抽屉 */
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

  /* ==================== 语义状态指示体系（翠绿在线就绪 / 高亮绿活跃 / 琥珀金待配置） ==================== */
  .emerald-status-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 23px;
    padding: 0 10px;
    border-radius: 99px;
    font-size: 11.5px;
    font-weight: 600;
    background: rgb(16 185 129 / 0.18);
    color: #a7f3d0;
    border: 1px solid rgb(52 211 153 / 0.36);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12);
  }
  .emerald-status-pill.bright {
    background: rgb(16 185 129 / 0.3);
    color: #ecfdf5;
  }
  .breathe-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #22c55e;
    box-shadow: 0 0 8px rgb(34 197 94 / 0.9);
    animation: dot-pulse 2.4s ease-in-out infinite;
  }
  @keyframes dot-pulse {
    0%, 100% { box-shadow: 0 0 8px rgb(34 197 94 / 0.95); transform: scale(1); }
    50% { box-shadow: 0 0 3px rgb(34 197 94 / 0.4); transform: scale(0.88); }
  }

  .amber-status-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 23px;
    padding: 0 10px;
    border-radius: 99px;
    font-size: 11.5px;
    font-weight: 600;
    background: rgb(245 158 11 / 0.16);
    color: #fde68a;
    border: 1px solid rgb(251 191 36 / 0.34);
  }
  .amber-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #f59e0b;
    box-shadow: 0 0 7px rgb(245 158 11 / 0.8);
  }
  .status-inline {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .status-inline.ok { color: #a7f3d0; }
  .dot-ok { width: 6px; height: 6px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 6px rgb(34 197 94 / 0.8); }
  .amber-btn { color: #fcd34d; cursor: pointer; }
  .amber-btn:hover { text-decoration: underline; }
  .dot-amber { width: 6px; height: 6px; border-radius: 50%; background: #f59e0b; }
  .emerald-txt { color: #6ee7b7; }

  /* ==================== 未登录双栏 ==================== */
  .auth-grid {
    display: grid;
    grid-template-columns: 1.08fr 1fr;
    gap: 20px;
    width: 100%;
    align-items: stretch;
  }
  .steam-hero-card,
  .email-auth-card {
    padding: 26px;
    display: flex;
    flex-direction: column;
  }
  .pill-kicker {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    align-self: flex-start;
    height: 25px;
    padding: 0 11px;
    border-radius: 99px;
    font-size: 11.5px;
    font-weight: 600;
    background: rgb(16 185 129 / 0.2);
    color: #a7f3d0;
    border: 1px solid rgb(52 211 153 / 0.34);
  }
  .steam-hero-card h1 {
    font-size: 21px;
    line-height: 1.42;
    margin: 14px 0 10px;
  }
  .sub-desc {
    color: var(--fg-2);
    font-size: 13px;
    line-height: 1.72;
    margin: 0 0 20px;
  }
  .local-steam-box {
    padding: 16px;
    border-radius: 18px;
    background: rgb(255 255 255 / 0.05);
    border: 1px solid rgb(52 211 153 / 0.28);
    margin-bottom: 18px;
  }
  .ls-head {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: 14px;
  }
  .ls-title { font-weight: 600; font-size: 14px; }
  .ls-sub { color: var(--fg-3); font-size: 12px; margin-top: 2px; }
  .full-btn { width: 100%; height: 38px; font-size: 13.5px; border-radius: 12px; }
  .perks-row {
    margin-top: auto;
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    padding-top: 14px;
    border-top: 1px solid rgb(255 255 255 / 0.08);
    font-size: 12px;
  }
  .perks-row div { display: inline-flex; align-items: center; gap: 5px; color: #6ee7b7; }
  .perks-row span { color: var(--fg-2); }

  .auth-view-head {
    margin-bottom: 18px;
  }
  .auth-view-head h2,
  .auth-subpage-head h2 {
    margin: 0 0 5px;
    font-size: 19px;
    font-weight: 700;
    letter-spacing: 0.01em;
    color: #f0fdf4;
  }
  .auth-subpage-head {
    margin-bottom: 15px;
  }
  .back-login-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 27px;
    padding: 0 10px 0 7px;
    margin-bottom: 10px;
    border-radius: 99px;
    font-size: 12px;
    color: var(--fg-2);
    background: rgb(255 255 255 / 0.06);
    border: 1px solid rgb(255 255 255 / 0.1);
    transition: all 160ms ease;
  }
  .back-login-btn:hover {
    color: #ecfdf5;
    background: rgb(16 185 129 / 0.2);
    border-color: rgb(52 211 153 / 0.4);
  }
  .auth-form {
    display: flex;
    flex-direction: column;
    gap: 13px;
    flex: 1;
  }
  .login-main-form {
    justify-content: center;
  }
  .auth-bottom-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-top: auto;
    padding-top: 12px;
  }
  .auth-bottom-bar.end-only {
    justify-content: flex-end;
    padding-top: 6px;
  }
  .keep-login-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    color: var(--fg-3);
  }
  .keep-login-badge :global(svg) {
    color: #34d399;
  }
  .auth-corner-links {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    margin-left: auto;
  }
  .corner-link {
    font-size: 12.5px;
    color: var(--fg-2);
    padding: 2px 3px;
    border-radius: 6px;
    transition: color 150ms ease;
  }
  .corner-link:hover {
    color: #fff;
    text-decoration: underline;
  }
  .corner-link.primary-link {
    color: #6ee7b7;
    font-weight: 600;
  }
  .corner-link.primary-link:hover {
    color: #a7f3d0;
  }
  .corner-sep {
    color: rgb(255 255 255 / 0.25);
    font-size: 12px;
    user-select: none;
  }
  .opt-tag {
    font-style: normal;
    font-size: 11px;
    color: var(--fg-3);
    margin-left: 4px;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    font-size: 12px;
    color: var(--fg-2);
  }
  .field input {
    height: 37px;
    width: 100%;
    border-radius: 11px;
    background: rgb(0 0 0 / 0.22);
    border: 1px solid rgb(255 255 255 / 0.12);
  }
  .field input:focus {
    border-color: rgb(110 231 183 / 0.65);
  }
  .input-icon {
    position: relative;
    display: flex;
    align-items: center;
  }
  .input-icon :global(svg) {
    position: absolute;
    left: 11px;
    color: var(--fg-3);
    pointer-events: none;
  }
  .input-icon input { padding-left: 34px; }
  .code-row { display: flex; gap: 8px; }
  .code-row input { flex: 1; }
  .dev-code-banner {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 6px 10px;
    border-radius: 10px;
    background: rgb(16 185 129 / 0.18);
    color: #a7f3d0;
    font-size: 12px;
  }
  .link-btn { color: #6ee7b7; font-weight: 600; text-decoration: underline; }
  .submit-btn { height: 39px; margin-top: 4px; font-size: 13.5px; border-radius: 12px; }

  /* ==================== 已登录顶部个人名片岛（z-index 高于下方卡片以承载悬浮隐私抽屉） ==================== */
  .xhh-hero-card {
    z-index: 25;
    padding: 24px 26px 16px;
  }
  .xhh-top-row {
    display: flex;
    align-items: center;
    gap: 20px;
  }
  .av-pick-trigger {
    position: relative;
    flex: none;
    display: inline-flex;
    border-radius: 50%;
    transition: transform 220ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .av-pick-trigger:hover { transform: scale(1.05); }
  .av-pick-trigger:active { transform: scale(0.96); }
  .cam-badge {
    position: absolute;
    right: -1px;
    bottom: -1px;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: #10b981;
    color: #042f1e;
    border: 2px solid rgb(15 28 22 / 0.9);
    box-shadow: 0 4px 10px rgb(0 0 0 / 0.35);
  }

  .xhh-identity { flex: 1; min-width: 0; }
  .name-line { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
  .name-line h1 { margin: 0; font-size: 21px; font-weight: 700; letter-spacing: 0.01em; }
  .icon-edit {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    color: var(--fg-3);
    padding: 3px 9px;
    border-radius: 99px;
    background: rgb(255 255 255 / 0.05);
    transition: all 160ms ease;
  }
  .icon-edit:hover { color: #fff; background: rgb(255 255 255 / 0.12); }
  .bio-line { margin: 7px 0 6px; color: var(--fg-2); font-size: 13px; }
  .uid-line { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 11.5px; color: var(--fg-3); }
  .inline-edit-box { display: flex; flex-direction: column; gap: 7px; max-width: 420px; }

  .xhh-hero-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    align-self: flex-start;
    flex: none;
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
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12);
    transition: all 200ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .glass-pill-btn:hover,
  .glass-pill-btn.active {
    background: rgb(16 185 129 / 0.22);
    border-color: rgb(52 211 153 / 0.5);
    color: #ecfdf5;
    transform: translateY(-1px);
  }
  .glass-pill-btn:active { transform: scale(0.96); }
  .glass-pill-btn.subtle { color: var(--fg-2); background: rgb(255 255 255 / 0.04); }
  .glass-pill-btn :global(.rot) { transform: rotate(180deg); transition: transform 240ms cubic-bezier(0.16, 1, 0.3, 1); }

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
    box-shadow: 0 8px 20px -6px rgb(16 185 129 / 0.55), inset 0 1px 0 rgb(255 255 255 / 0.45);
    transition: transform 200ms cubic-bezier(0.16, 1, 0.3, 1), filter 160ms ease;
  }
  .emerald-cta-btn:hover { transform: translateY(-1px); filter: brightness(1.05); }
  .emerald-cta-btn:active { transform: scale(0.96); }

  /* ==================== 悬浮折叠抽屉 Popover（Curtain Reveal + Blur-to-Sharp + Staggered Reveal） ==================== */
  .popover-anchor { position: relative; }
  .privacy-floating-popover {
    position: absolute;
    right: 0;
    top: calc(100% + 10px);
    z-index: 85;
    width: 380px;
    padding: 15px 17px 13px;
    border-radius: 24px;
    background: linear-gradient(155deg, rgb(22 38 31 / 0.88), rgb(11 21 17 / 0.92));
    backdrop-filter: blur(28px) saturate(165%);
    -webkit-backdrop-filter: blur(28px) saturate(165%);
    border: 1px solid rgb(255 255 255 / 0.16);
    box-shadow:
      inset 0 1.5px 0 rgb(255 255 255 / 0.2),
      0 28px 64px -12px rgb(0 0 0 / 0.72);
    transform-origin: top right;
    animation: curtain-unfold 420ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }

  @keyframes curtain-unfold {
    from {
      opacity: 0;
      filter: blur(10px);
      transform: translateY(-8px) scale(0.97);
      clip-path: inset(0 0 100% 0 round 24px);
    }
    to {
      opacity: 1;
      filter: blur(0);
      transform: translateY(0) scale(1);
      clip-path: inset(0 0 0 0 round 24px);
    }
  }

  .stagger-row {
    animation: stagger-float 400ms cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: var(--delay, 80ms);
  }
  @keyframes stagger-float {
    from { opacity: 0; filter: blur(4px); transform: translateY(7px); }
    to { opacity: 1; filter: blur(0); transform: translateY(0); }
  }

  .priv-preview {
    padding: 11px 13px;
    border-radius: 16px;
    background: rgb(255 255 255 / 0.05);
    border: 1px solid rgb(52 211 153 / 0.32);
    margin-bottom: 8px;
  }
  .preview-label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    color: var(--fg-3);
  }
  .preview-chip-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
    margin-top: 7px;
  }
  .mini-badge {
    height: 20px;
    padding: 0 8px;
    border-radius: 99px;
    font-size: 11px;
    line-height: 20px;
    background: rgb(255 255 255 / 0.08);
    color: var(--fg-2);
  }
  .mini-badge.emerald {
    background: rgb(16 185 129 / 0.22);
    color: #a7f3d0;
    border: 1px solid rgb(52 211 153 / 0.32);
  }
  .priv-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 9px 2px;
    border-top: 1px solid rgb(255 255 255 / 0.07);
    font-size: 12.5px;
  }
  .seg-mini {
    display: inline-flex;
    padding: 2px;
    border-radius: 9px;
    background: rgb(0 0 0 / 0.28);
    border: 1px solid rgb(255 255 255 / 0.08);
  }
  .seg-mini button {
    height: 24px;
    padding: 0 9px;
    border-radius: 7px;
    font-size: 11.5px;
    color: var(--fg-3);
  }
  .seg-mini button.on {
    background: rgb(16 185 129 / 0.28);
    color: #ecfdf5;
    font-weight: 600;
  }
  .seg-mini button:disabled { opacity: 0.38; cursor: not-allowed; }

  /* 四宫格数据条 */
  .xhh-stats-bar {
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
    transition: all 200ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .stat-cell:not(.static):hover,
  .stat-cell.active {
    background: rgb(255 255 255 / 0.08);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12);
  }
  .stat-cell b { font-size: 19px; color: #fff; }
  .stat-cell span { font-size: 11.5px; color: var(--fg-3); }

  /* ==================== 中部轻盈灵动岛：L4D2 单行胶囊栏 ==================== */
  .l4d2-capsule-bar {
    z-index: 10;
    padding: 15px 22px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 14px;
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
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.14);
  }
  .l4d2-headline {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 9px;
    margin-bottom: 3px;
  }
  .l4d2-headline b { font-size: 14.5px; }
  .l4d2-chips {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--fg-3);
  }
  .l4d2-chips b { color: var(--fg); }
  .l4d2-right {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  /* ==================== 底部收藏 / 图单 / 评价画廊 ==================== */
  .xhh-bottom-panel {
    z-index: 5;
    padding: 20px 24px 24px;
  }
  .bottom-tabs {
    display: flex;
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
    transition: all 180ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .bottom-tabs button:hover { color: #fff; background: rgb(255 255 255 / 0.06); }
  .bottom-tabs button.on {
    background: rgb(16 185 129 / 0.22);
    color: #ecfdf5;
    border: 1px solid rgb(52 211 153 / 0.38);
    font-weight: 600;
  }

  .fav-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: 14px;
  }
  .fav-card {
    text-align: left;
    border-radius: 18px;
    overflow: hidden;
    background: rgb(255 255 255 / 0.05);
    border: 1px solid rgb(255 255 255 / 0.11);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12);
    transition: transform 220ms cubic-bezier(0.16, 1, 0.3, 1), border-color 180ms ease;
    animation: stagger-float 400ms cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: var(--delay, 80ms);
  }
  .fav-card:hover {
    transform: translateY(-3px);
    border-color: rgb(110 231 183 / 0.55);
  }
  .fav-art {
    position: relative;
    aspect-ratio: 16 / 9;
    background: rgb(0 0 0 / 0.25);
  }
  .fav-art img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .fav-ch {
    position: absolute;
    right: 8px;
    top: 8px;
    padding: 2px 8px;
    border-radius: 99px;
    font-size: 11px;
    background: rgb(10 20 16 / 0.72);
    backdrop-filter: blur(8px);
    border: 1px solid rgb(255 255 255 / 0.14);
  }
  .fav-body {
    padding: 10px 13px 12px;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .col-list { display: flex; flex-direction: column; gap: 10px; }
  .col-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 13px 16px;
    border-radius: 16px;
    background: rgb(255 255 255 / 0.05);
    border: 1px solid rgb(255 255 255 / 0.1);
    animation: stagger-float 380ms cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: var(--delay, 80ms);
  }
  .sync-pill {
    padding: 4px 11px;
    border-radius: 99px;
    background: rgb(16 185 129 / 0.2);
    color: #a7f3d0;
    border: 1px solid rgb(52 211 153 / 0.32);
    font-weight: 600;
  }
  .empty-mini {
    text-align: center;
    padding: 32px;
    color: var(--fg-3);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }

  /* ==================== 头像与安全弹窗 ==================== */
  .modal-mask {
    position: fixed;
    inset: 0;
    z-index: 95;
    background: rgb(0 0 0 / 0.52);
    backdrop-filter: blur(10px);
    display: grid;
    place-items: center;
    padding: 18px;
  }
  .modal-box {
    position: relative;
    width: min(540px, 100%);
    max-height: 86vh;
    overflow-y: auto;
    padding: 22px 24px;
    border-radius: 26px;
    background: linear-gradient(155deg, rgb(22 38 31 / 0.9), rgb(11 21 17 / 0.94));
    backdrop-filter: blur(28px) saturate(160%);
    border: 1px solid rgb(255 255 255 / 0.16);
    box-shadow: inset 0 1.5px 0 rgb(255 255 255 / 0.2), 0 28px 68px -16px rgb(0 0 0 / 0.72);
    animation: curtain-unfold 380ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .modal-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 14px;
  }
  .modal-head h3 { margin: 0; font-size: 16px; }
  .av-actions-top { display: flex; flex-direction: column; gap: 10px; }
  .steam-av-option {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 11px 14px;
    border-radius: 16px;
    background: rgb(16 185 129 / 0.14);
    border: 1px solid rgb(52 211 153 / 0.42);
    text-align: left;
  }
  .steam-av-option div { display: flex; flex-direction: column; gap: 2px; }
  .upload-av-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 12px;
    border-radius: 16px;
    border: 1px dashed rgb(255 255 255 / 0.22);
    background: rgb(255 255 255 / 0.03);
    color: var(--fg-2);
    cursor: pointer;
    font-size: 12.5px;
    transition: all 160ms ease;
  }
  .upload-av-btn:hover { border-color: #6ee7b7; color: #a7f3d0; background: rgb(16 185 129 / 0.1); }
  .preset-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 9px;
  }
  .preset-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    padding: 12px 6px;
    border-radius: 16px;
    background: rgb(255 255 255 / 0.04);
    border: 1px solid rgb(255 255 255 / 0.09);
    text-align: center;
    transition: transform 200ms cubic-bezier(0.16, 1, 0.3, 1), border-color 160ms ease, background 160ms ease;
    animation: stagger-float 380ms cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: var(--stagger, 0ms);
  }
  .preset-item:hover { border-color: rgb(255 255 255 / 0.25); transform: translateY(-2px); }
  .preset-item.selected {
    border-color: #34d399;
    background: rgb(16 185 129 / 0.2);
  }
  .preset-item b { font-size: 12px; }
  .preset-item span { font-size: 10.5px; }

  @media (max-width: 960px) {
    .acc-scroll { padding: 16px 16px 36px; }
    .auth-grid { grid-template-columns: 1fr; }
    .xhh-top-row { flex-wrap: wrap; }
    .privacy-floating-popover { right: auto; left: 0; width: min(350px, 88vw); transform-origin: top left; }
    .preset-grid { grid-template-columns: repeat(2, 1fr); }
  }
</style>
