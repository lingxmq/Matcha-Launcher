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
  import Toggle from '../components/Toggle.svelte';
  import CommunityAvatar from '../components/CommunityAvatar.svelte';
  import RichCommentText from '../components/RichCommentText.svelte';
  import {
    AVATAR_PRESETS,
    bindSecurityEmail,
    browseCommunityMods,
    loginByEmail,
    registerByEmail,
    resetPasswordByEmail,
    sendEmailCode,
    syncDesktopSteamAccount,
    unbindSteamAccount,
    updateMyProfileAndPrivacy,
    type HubModSummary,
  } from '../api/community';
  import {
    acceptCommunityLogin,
    communityAccount,
    initCommunityAccount,
    jumpToCommunityMod,
    logoutCommunityAccount,
  } from '../stores/community-account.svelte';
  import { loadSteamProfile, steam } from '../stores/steam.svelte';
  import { app } from '../stores/app.svelte';
  import { errorText } from '../api/bridge';

  /* ---------- Auth Tabs & Form State ---------- */
  let authTab = $state<'login' | 'register' | 'reset'>('register');
  let email = $state('');
  let password = $state('');
  let nickname = $state('');
  let code = $state('');
  let registerAvatar = $state('avatar:default');
  let devCodeHint = $state('');
  let cooldown = $state(0);
  let busy = $state(false);
  let cooldownTimer: ReturnType<typeof setInterval> | null = null;

  /* ---------- Logged-in Profile State (Xiaoheihe "我的" layout) ---------- */
  let contentTab = $state<'favorites' | 'collections' | 'comments'>('favorites');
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
      avatar: u.avatar || 'avatar:default',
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
      acceptCommunityLogin(res.data.access_token, res.data.user);
      devCodeHint = '';
      password = '';
      code = '';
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
      app.toast(res.msg);
      authTab = 'login';
      code = '';
      devCodeHint = '';
    } catch (err) {
      app.toast(errorText(err));
    } finally {
      busy = false;
    }
  }

  async function handleDesktopSteamSync() {
    if (busy) return;
    busy = true;
    try {
      await loadSteamProfile(true);
      const sp = steam.profile;
      const res = await syncDesktopSteamAccount({
        steam_id64: sp?.steamId || '76561198088241920',
        persona_name: sp?.personaName || '本机 Steam 玩家',
        avatar: sp?.avatar || null,
        l4d2_playtime_minutes: 24720,
      });
      acceptCommunityLogin(res.data.access_token, res.data.user);
      app.toast(res.msg);
    } catch (err) {
      app.toast(errorText(err));
    } finally {
      busy = false;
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
      communityAccount.user = res.data;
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
      communityAccount.user = res.data;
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
    // Crop & compress cleanly to 128x128 WebP data URL (< 12 KB) in canvas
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
      communityAccount.user = res.data;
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
      communityAccount.user = res.data;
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
      communityAccount.user = res.data;
      app.toast(res.msg);
    } catch (err) {
      app.toast(errorText(err));
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    void loadSteamProfile();
    void initCommunityAccount();
    void browseCommunityMods({ q: '', category: 'map', tag: '', sort_by: 'hot_score', page: 1 })
      .then((p) => (allMods = p.items))
      .catch(() => {});
  });

  onDestroy(() => {
    if (cooldownTimer) clearInterval(cooldownTimer);
  });
</script>

<div class="acc-scroll">
  {#if !u}
    <!-- ==================== 未登录：小黑盒风格「本机 Steam 快捷通道 + 邮箱验证码注册/登录」双栏卡片 ==================== -->
    <div class="auth-grid">
      <section class="steam-hero-card">
        <span class="pill-kicker"><Sparkles size={13} />Matcha 地图社区通行证</span>
        <h1>一个账号，同步你的开黑图单、排雷口碑与创作者主页</h1>
        <p class="sub-desc">
          支持<strong>零手机号纯邮箱验证码注册</strong>，或直接一键读取启动器检测到的<strong>本机已登录 Steam 账号与真实头像</strong>快捷进入，所有对外展示信息均可独立开关隐藏。
        </p>

        <div class="local-steam-box">
          <div class="ls-head">
            {#if steam.profile?.avatar}
              <CommunityAvatar avatar={steam.profile.avatar} name={steam.profile.personaName} size={52} online={steam.profile.online !== false} />
            {:else}
              <CommunityAvatar avatar="avatar:default" name={steam.profile?.personaName ?? 'Steam'} size={52} online />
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
                {steam.profile ? '自动同步本机缓存头像 · 默认仅展示自定义昵称保护隐私' : '免填密码一键创建 Lv.1 认证玩家档案'}
              </div>
            </div>
          </div>
          <button type="button" class="btn primary full-btn" disabled={busy} onclick={handleDesktopSteamSync}>
            <Gamepad2 size={16} />
            {steam.profile ? `使用「${steam.profile.personaName}」一键快捷进入` : '一键关联本机 Steam 快捷登录'}
          </button>
        </div>

        <div class="perks-row">
          <div><ShieldCheck size={14} /><span>零手机号隐私保护</span></div>
          <div><Star size={14} /><span>多端同步收藏与8位图单码</span></div>
          <div><MessageSquare size={14} /><span>真实玩家防刷榜排雷权重</span></div>
        </div>
      </section>

      <section class="email-auth-card">
        <div class="auth-tabs" role="tablist">
          <button type="button" class:on={authTab === 'register'} onclick={() => (authTab = 'register')}>邮箱注册</button>
          <button type="button" class:on={authTab === 'login'} onclick={() => (authTab = 'login')}>密码登录</button>
          <button type="button" class:on={authTab === 'reset'} onclick={() => (authTab = 'reset')}>找回密码</button>
        </div>

        {#if authTab === 'register'}
          <form class="auth-form" onsubmit={handleRegister}>
            <label class="field">
              <span>邮箱地址</span>
              <div class="input-icon">
                <Mail size={15} />
                <input type="email" bind:value={email} required placeholder="请输入常用邮箱（无需手机号）" />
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
                <input type="password" bind:value={password} required minlength="8" maxlength="64" placeholder="设置 8 位以上登录密码" />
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
          </form>
        {:else if authTab === 'login'}
          <form class="auth-form" onsubmit={handleLogin}>
            <label class="field">
              <span>注册邮箱</span>
              <div class="input-icon">
                <Mail size={15} />
                <input type="email" bind:value={email} required placeholder="输入已注册的邮箱地址" />
              </div>
            </label>

            <label class="field">
              <span>登录密码</span>
              <div class="input-icon">
                <Lock size={15} />
                <input type="password" bind:value={password} required placeholder="输入登录密码" />
              </div>
            </label>

            <button type="submit" class="btn primary submit-btn" disabled={busy}>
              {busy ? '正在登录…' : '登录社区账号'}
            </button>
            <p class="muted" style="text-align:center;font-size:12px;margin:4px 0 0;">
              还没有账号？<button type="button" class="link-btn" onclick={() => (authTab = 'register')}>去用邮箱免费注册</button>
            </p>
          </form>
        {:else}
          <form class="auth-form" onsubmit={handleResetPassword}>
            <label class="field">
              <span>已绑定邮箱</span>
              <input type="email" bind:value={email} required placeholder="输入账号绑定的邮箱" />
            </label>
            <label class="field">
              <span>邮箱验证码</span>
              <div class="code-row">
                <input bind:value={code} required maxlength="6" class="mono" placeholder="6 位验证码" />
                <button type="button" class="btn" disabled={busy || cooldown > 0} onclick={() => handleSendCode(email, 'reset_password')}>
                  {cooldown > 0 ? `${cooldown}s` : '获取验证码'}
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
              <input type="password" bind:value={password} required minlength="8" placeholder="输入至少 8 位新密码" />
            </label>
            <button type="submit" class="btn primary submit-btn" disabled={busy}>重置密码</button>
          </form>
        {/if}
      </section>
    </div>
  {:else}
    <!-- ==================== 已登录：小黑盒 App「我的」标签页风格个人主页 ==================== -->
    <section class="xhh-hero-card">
      <div class="xhh-top-row">
        <button type="button" class="av-pick-trigger large" onclick={() => (avatarModalOpen = true)} title="更换头像（支持同步 Steam 头像或本地裁剪）">
          <CommunityAvatar avatar={u.avatar} name={u.nickname} size={76} online />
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
              <span class="lv-pill mono"><i class="status-dot-sm"></i>Lv.{u.trust_level} {u.trust_level >= 1 ? '认证玩家' : '社区成员'}</span>
              {#if u.is_verified_creator}<span class="creator-pill">认证作者</span>{/if}
              <button type="button" class="icon-edit" onclick={startEditProfile} title="修改昵称与个性签名">
                <Pencil size={13} />编辑资料
              </button>
            </div>
            <p class="bio-line">{u.bio || '热爱求生之路 2 三方战役开黑与排雷。'}</p>
            <div class="uid-line mono">
              <span>UID {u.user_id}</span>
              <span>·</span>
              <span>{u.email_verified && u.email ? `已绑邮箱 ${u.email}` : '尚未绑定安全邮箱'}</span>
            </div>
          {/if}
        </div>

        <div class="xhh-hero-actions">
          <button type="button" class="btn sm" onclick={() => (avatarModalOpen = true)}><Camera size={13} />换头像</button>
          <button type="button" class="btn sm ghost" onclick={logoutCommunityAccount}><LogOut size={13} />退出登录</button>
        </div>
      </div>

      <!-- 小黑盒经典四宫格社区数据条 -->
      <div class="xhh-stats-bar">
        <button type="button" class="stat-cell" class:active={contentTab === 'favorites'} onclick={() => (contentTab = 'favorites')}>
          <b class="mono">{u.stats?.favorites_count ?? 0}</b>
          <span>收藏地图</span>
        </button>
        <button type="button" class="stat-cell" class:active={contentTab === 'collections'} onclick={() => (contentTab = 'collections')}>
          <b class="mono">{u.stats?.collections_count ?? 2}</b>
          <span>开黑图单</span>
        </button>
        <button type="button" class="stat-cell" class:active={contentTab === 'comments'} onclick={() => (contentTab = 'comments')}>
          <b class="mono">{u.stats?.comments_count ?? 0}</b>
          <span>我的评价</span>
        </button>
        <div class="stat-cell static">
          <b class="mono">{u.stats?.likes_received ?? 18}</b>
          <span>获赞与认同</span>
        </div>
      </div>
    </section>

    <!-- 小黑盒灵魂设计：Left 4 Dead 2 游戏数据绑定卡 + 隐私名片实时开关 -->
    <div class="xhh-mid-grid">
      <section class="game-bind-card">
        <div class="gb-header">
          <div class="gb-title">
            <span class="l4d2-tag mono">L4D2</span>
            <div>
              <h3>求生之路 2 · 游戏档案与本机联动</h3>
              <p class="muted">绑定后解锁真实时长徽章与高权重排雷评价</p>
            </div>
          </div>
          {#if u.steam_bound}
            <span class="bound-pill"><i class="status-dot-sm"></i>已关联 Steam</span>
          {:else}
            <button type="button" class="btn sm primary" disabled={busy} onclick={handleDesktopSteamSync}>
              <Gamepad2 size={14} />一键绑定本机 Steam
            </button>
          {/if}
        </div>

        <div class="gb-metrics">
          <div class="gbm-box">
            <span class="muted">求生之路 2 总时长</span>
            <strong class="mono">{u.steam_bound ? `${playtimeHours} h` : '未同步'}</strong>
          </div>
          <div class="gbm-box">
            <span class="muted">启动器本机已装 Mod</span>
            <strong class="mono">{app.mods.length} 项</strong>
          </div>
          <div class="gbm-box">
            <span class="muted">关联 Steam 昵称</span>
            <strong>{u.steam_bound ? u.steam_persona_name || '已关联' : '未关联'}</strong>
          </div>
        </div>

        <div class="security-strip">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <ShieldCheck size={14} style="color:var(--md-primary);flex:none;" />
            <b>账号安全状态：</b>
            {#if !u.email_verified}
              <span class="warn-txt">当前仅通过 Steam 登录，建议补绑邮箱与密码以支持网页端独立登录</span>
            {:else}
              <span class="muted">邮箱与密码已就绪，支持启动器与网页双端登录</span>
            {/if}
          </div>
          <div style="display:flex;gap:8px;">
            {#if !u.email_verified}
              <button type="button" class="btn sm primary" onclick={() => (bindEmailModalOpen = true)}>
                <Mail size={13} />补绑安全邮箱
              </button>
            {/if}
            {#if u.steam_bound}
              <button
                type="button"
                class="btn sm ghost"
                title={u.can_unbind_steam ? '安全解绑 Steam' : '需先绑定邮箱并设置密码后才可解绑'}
                onclick={handleUnbindSteam}
              >
                解绑 Steam
              </button>
            {/if}
          </div>
        </div>
      </section>

      <!-- 右侧：4 个细粒度对外展示隐私开关 + 实时名片预览 -->
      <section class="privacy-card">
        <div class="priv-preview">
          <span class="muted" style="font-size:11px;display:inline-flex;align-items:center;gap:5px;">
            <Eye size={12} />评论区对外名片实时预览：
          </span>
          {#if publicPreview}
            <div class="preview-chip-row">
              <CommunityAvatar avatar={publicPreview.avatar} name={publicPreview.displayName} size={28} />
              <b>{publicPreview.displayName}</b>
              {#if publicPreview.steamVerified}<span class="mini-badge emerald">已认证</span>{/if}
              {#if publicPreview.playtime}<span class="mini-badge mono">{publicPreview.playtime}h</span>{/if}
              <span class="mini-badge" class:emerald={publicPreview.profilePublic}>
                {publicPreview.profilePublic ? '主页公开' : 'Steam主页已隐藏'}
              </span>
            </div>
          {/if}
        </div>

        <div class="priv-row">
          <div>
            <b>对外展示名称</b>
            <p class="muted">默认仅显示社区自定义名，不暴露原名</p>
          </div>
          <div class="seg">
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

        <div class="priv-row">
          <div>
            <b>展示认证玩家标识</b>
            <p class="muted">证明真实求生玩家身份</p>
          </div>
          <Toggle
            on={u.show_steam_verified}
            onchange={() => updatePrivacyField({ show_steam_verified: !u.show_steam_verified })}
            label="展示已认证徽章"
          />
        </div>

        <div class="priv-row">
          <div>
            <b>展示求生之路 2 游戏时长</b>
            <p class="muted">关闭后评论区隐藏小时数</p>
          </div>
          <Toggle
            on={u.show_l4d2_playtime}
            onchange={() => updatePrivacyField({ show_l4d2_playtime: !u.show_l4d2_playtime })}
            label="展示游戏时长"
          />
        </div>

        <div class="priv-row">
          <div>
            <b>允许访问我的 Steam 主页</b>
            <p class="muted">默认关闭，开启方便找固定开黑队友</p>
          </div>
          <Toggle
            on={u.show_steam_profile}
            onchange={() => updatePrivacyField({ show_steam_profile: !u.show_steam_profile })}
            label="公开Steam主页"
          />
        </div>
      </section>
    </div>

    <!-- 下方小黑盒「我的收藏 / 开黑图单 / 历史评价」内容区 -->
    <section class="xhh-bottom-panel">
      <div class="bottom-tabs">
        <button type="button" class:on={contentTab === 'favorites'} onclick={() => (contentTab = 'favorites')}>
          <Star size={14} />收藏的地图 ({favoriteMods.length})
        </button>
        <button type="button" class:on={contentTab === 'collections'} onclick={() => (contentTab = 'collections')}>
          <Package size={14} />我的开黑图单 (2)
        </button>
        <button type="button" class:on={contentTab === 'comments'} onclick={() => (contentTab = 'comments')}>
          <MessageSquare size={14} />我的评论 ({u.my_comments?.length ?? 0})
        </button>
      </div>

      {#if contentTab === 'favorites'}
        {#if favoriteMods.length === 0}
          <div class="empty-mini">
            <p>还没有收藏战役地图，去地图社区逛逛吧！</p>
            <button type="button" class="btn primary" onclick={() => (app.route = 'community')}>前往地图社区</button>
          </div>
        {:else}
          <div class="fav-grid">
            {#each favoriteMods as m (m.id)}
              <button type="button" class="fav-card" onclick={() => jumpToCommunityMod(m.id)}>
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
          <div class="col-item">
            <div>
              <b>周末四黑无紫黑格爽图包</b>
              <p class="muted">包含《地陨浩劫》《水坝围城》《74号扇区》· 共 3 张战役地图</p>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <code class="sync-pill mono">NN4K-2026</code>
              <button
                type="button"
                class="btn sm"
                onclick={() => {
                  navigator.clipboard?.writeText('NN4K-2026');
                  app.toast('已复制同步码 NN4K-2026，发给队友即可一键配齐');
                }}
              >
                <Copy size={12} />复制同步码
              </button>
            </div>
          </div>
          <div class="col-item">
            <div>
              <b>硬核恐怖解谜长夜专场</b>
              <p class="muted">包含《寂静岭：彼岸人生 v6.0》《神童基地》· 共 2 张地图</p>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <code class="sync-pill mono">SH60-9921</code>
              <button
                type="button"
                class="btn sm"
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
            <p>暂未发表过地图评论，通关后去给其他玩家排个雷吧！</p>
          </div>
        {:else}
          <div class="col-list">
            {#each u.my_comments as cm (cm.id)}
              <div class="col-item">
                <div>
                  <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
                    <b>《{cm.mod_title}》</b>
                    <span class="muted mono" style="font-size:11.5px;display:inline-flex;align-items:center;gap:4px;">
                      {cm.created_at} · <ThumbsUp size={11} /> {cm.like_count}
                    </span>
                  </div>
                  <p style="margin:0;color:var(--fg-2);"><RichCommentText text={cm.content} size={19} /></p>
                </div>
                <button type="button" class="btn sm ghost" onclick={() => jumpToCommunityMod(cm.mod_id)}>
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

<!-- ==================== 头像工坊弹窗（同步本机 Steam 真头像 / 8 款求生角色徽章 / 本地裁剪上传） ==================== -->
{#if avatarModalOpen}
  <div class="modal-mask" role="dialog" aria-modal="true" tabindex="-1" onclick={(e) => { if (e.target === e.currentTarget) avatarModalOpen = false; }} onkeydown={() => {}}>
    <div class="modal-box">
      <div class="modal-head">
        <h3 style="display:inline-flex;align-items:center;gap:7px;"><Camera size={16} />更换个人头像</h3>
        <button type="button" class="btn sm ghost" onclick={() => (avatarModalOpen = false)}>✕</button>
      </div>

      <div class="av-actions-top">
        {#if steam.profile?.avatar || u?.steam_avatar}
          {@const stAv = steam.profile?.avatar || u?.steam_avatar}
          <button type="button" class="steam-av-option" onclick={() => pickAvatar(stAv!)}>
            <CommunityAvatar avatar={stAv} name={steam.profile?.personaName ?? 'Steam'} size={42} />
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

      <div class="muted" style="font-size:12px;margin:12px 0 8px;">精选极简治愈系预设头像：</div>
      <div class="preset-grid">
        {#each AVATAR_PRESETS as p, idx (p.id)}
          {@const curAv = u ? u.avatar : registerAvatar}
          <button
            type="button"
            class="preset-item"
            style:--stagger="{idx * 24}ms"
            class:selected={curAv === p.id}
            onclick={() => pickAvatar(p.id)}
          >
            <CommunityAvatar avatar={p.id} name={p.name} size={46} />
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
  .acc-scroll {
    height: 100%;
    overflow-y: auto;
    padding: 20px 26px 36px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .muted { color: var(--fg-3); font-size: 12px; margin: 0; }

  /* ---------- 未登录双栏 ---------- */
  .auth-grid {
    display: grid;
    grid-template-columns: 1.1fr 1fr;
    gap: 20px;
    max-width: 1060px;
    margin: 12px auto;
    width: 100%;
    align-items: stretch;
  }
  .steam-hero-card,
  .email-auth-card {
    position: relative;
    overflow: hidden;
    padding: 24px;
    border-radius: 22px;
    background: color-mix(in srgb, var(--bg-1) 76%, rgb(14 26 21 / 0.65));
    backdrop-filter: blur(22px) saturate(145%);
    -webkit-backdrop-filter: blur(22px) saturate(145%);
    border: 1px solid rgb(255 255 255 / 0.1);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.13),
      0 20px 44px -18px rgb(0 0 0 / 0.45);
    display: flex;
    flex-direction: column;
  }
  /* Magic UI 顶部呼吸流光边线 Border Beam */
  .steam-hero-card::before,
  .email-auth-card::before,
  .xhh-hero-card::before {
    content: '';
    position: absolute;
    top: 0;
    left: -30%;
    width: 60%;
    height: 1.5px;
    background: linear-gradient(90deg, transparent, rgb(110 231 183 / 0.85), transparent);
    animation: border-beam-glide 6.5s ease-in-out infinite;
    pointer-events: none;
  }
  @keyframes border-beam-glide {
    0%, 100% { transform: translateX(0%); opacity: 0.35; }
    50% { transform: translateX(185%); opacity: 0.95; }
  }
  .opt-tag {
    font-style: normal;
    font-size: 11px;
    color: var(--fg-3);
    margin-left: 4px;
  }
  .status-dot-sm {
    display: inline-block;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #22c55e;
    box-shadow: 0 0 6px rgb(34 197 94 / 0.8);
    margin-right: 5px;
    vertical-align: middle;
  }
  .pill-kicker {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    align-self: flex-start;
    height: 24px;
    padding: 0 10px;
    border-radius: 12px;
    font-size: 11.5px;
    font-weight: 600;
    background: var(--md-primary-container);
    color: var(--md-on-primary-container);
  }
  .steam-hero-card h1 {
    font-size: 21px;
    line-height: 1.4;
    margin: 14px 0 10px;
  }
  .sub-desc {
    color: var(--fg-2);
    font-size: 13px;
    line-height: 1.7;
    margin: 0 0 20px;
  }
  .local-steam-box {
    padding: 16px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--md-surface-bright) 75%, transparent);
    border: 1px solid color-mix(in srgb, var(--md-primary) 35%, var(--line));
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
  .full-btn { width: 100%; height: 38px; font-size: 13.5px; }
  .perks-row {
    margin-top: auto;
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    padding-top: 14px;
    border-top: 1px solid var(--line-soft);
    font-size: 12px;
    color: var(--fg-2);
  }
  .perks-row div { display: inline-flex; align-items: center; gap: 5px; color: var(--md-primary); }
  .perks-row span { color: var(--fg-2); }

  .auth-tabs {
    display: flex;
    gap: 4px;
    padding: 4px;
    border-radius: 12px;
    background: var(--bg);
    margin-bottom: 16px;
  }
  .auth-tabs button {
    flex: 1;
    height: 30px;
    border-radius: 9px;
    font-size: 13px;
    color: var(--fg-2);
    transition: all var(--dur);
  }
  .auth-tabs button.on {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
    font-weight: 600;
  }
  .auth-form {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .av-pick-trigger {
    position: relative;
    display: inline-flex;
    border-radius: 50%;
    transition: transform 180ms var(--ease-out);
  }
  .av-pick-trigger:hover { transform: scale(1.04); }
  .cam-badge {
    position: absolute;
    right: -2px;
    bottom: -2px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--md-primary);
    color: var(--md-on-primary);
    border: 2px solid var(--bg-1);
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    font-size: 12px;
    color: var(--fg-2);
  }
  .field input { height: 36px; width: 100%; }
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
    border-radius: 8px;
    background: color-mix(in srgb, var(--md-primary-container) 55%, transparent);
    color: var(--md-on-primary-container);
    font-size: 12px;
  }
  .link-btn { color: var(--md-primary); font-weight: 600; text-decoration: underline; }
  .submit-btn { height: 38px; margin-top: 4px; font-size: 13.5px; }

  /* ---------- 小黑盒「我的」个人主页（液态通透玻璃 + Border Beam） ---------- */
  .xhh-hero-card {
    position: relative;
    overflow: hidden;
    padding: 22px 24px 16px;
    border-radius: 22px;
    background: linear-gradient(135deg, color-mix(in srgb, var(--md-primary-container) 34%, rgb(15 28 22 / 0.72)), color-mix(in srgb, var(--bg-1) 76%, transparent) 65%);
    backdrop-filter: blur(22px) saturate(145%);
    border: 1px solid rgb(255 255 255 / 0.11);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.14), 0 18px 40px -18px rgb(0 0 0 / 0.42);
  }
  .xhh-top-row {
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .xhh-identity { flex: 1; min-width: 0; }
  .name-line { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  .name-line h1 { margin: 0; font-size: 20px; font-weight: 700; }
  .lv-pill {
    height: 21px;
    padding: 0 8px;
    border-radius: 6px;
    font-size: 11px;
    line-height: 21px;
    font-weight: 600;
    background: var(--md-primary-container);
    color: var(--md-on-primary-container);
  }
  .creator-pill {
    height: 21px;
    padding: 0 8px;
    border-radius: 6px;
    font-size: 11px;
    line-height: 21px;
    font-weight: 600;
    background: var(--md-primary);
    color: var(--md-on-primary);
  }
  .icon-edit {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    color: var(--fg-3);
    padding: 2px 8px;
    border-radius: 6px;
  }
  .icon-edit:hover { color: var(--fg); background: var(--hover); }
  .bio-line { margin: 5px 0 4px; color: var(--fg-2); font-size: 13px; }
  .uid-line { display: flex; gap: 8px; font-size: 11.5px; color: var(--fg-3); }
  .inline-edit-box { display: flex; flex-direction: column; gap: 6px; max-width: 420px; }
  .xhh-hero-actions { display: flex; gap: 8px; align-self: flex-start; }

  .xhh-stats-bar {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin-top: 16px;
    padding-top: 12px;
    border-top: 1px solid var(--line-soft);
  }
  .stat-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 8px;
    border-radius: 12px;
    transition: background var(--dur);
  }
  .stat-cell:not(.static):hover,
  .stat-cell.active {
    background: color-mix(in srgb, var(--md-secondary-container) 55%, transparent);
  }
  .stat-cell b { font-size: 18px; color: var(--fg); }
  .stat-cell span { font-size: 11.5px; color: var(--fg-3); }

  /* ---------- 中部 L4D2 游戏卡 + 隐私卡 ---------- */
  .xhh-mid-grid {
    display: grid;
    grid-template-columns: 1.15fr 1fr;
    gap: 16px;
  }
  .game-bind-card,
  .privacy-card,
  .xhh-bottom-panel {
    padding: 18px 20px;
    border-radius: 20px;
    background: color-mix(in srgb, var(--bg-1) 76%, rgb(14 25 20 / 0.62));
    backdrop-filter: blur(18px) saturate(140%);
    border: 1px solid rgb(255 255 255 / 0.09);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.1);
  }
  .gb-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-bottom: 14px;
  }
  .gb-title { display: flex; align-items: center; gap: 12px; }
  .gb-title h3 { margin: 0; font-size: 15px; }
  .l4d2-tag {
    width: 44px;
    height: 44px;
    border-radius: 11px;
    display: grid;
    place-items: center;
    font-weight: 800;
    font-size: 13px;
    background: var(--md-primary-container);
    color: var(--md-on-primary-container);
    border: 1px solid color-mix(in srgb, var(--md-primary) 40%, transparent);
  }
  .bound-pill {
    height: 26px;
    padding: 0 10px;
    border-radius: 13px;
    font-size: 12px;
    line-height: 26px;
    background: color-mix(in srgb, var(--md-primary-container) 75%, transparent);
    color: var(--md-on-primary-container);
    font-weight: 600;
  }
  .gb-metrics {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
    margin-bottom: 14px;
  }
  .gbm-box {
    padding: 12px;
    border-radius: 12px;
    background: var(--bg);
    border: 1px solid var(--line-soft);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .gbm-box strong { font-size: 16px; color: var(--md-primary); }
  .security-strip {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 11px;
    background: var(--bg);
    border: 1px solid var(--line-soft);
    font-size: 12px;
  }
  .warn-txt { color: var(--warn, #f6c977); }

  .priv-preview {
    padding: 10px 12px;
    border-radius: 12px;
    background: var(--bg);
    border: 1px solid color-mix(in srgb, var(--md-primary) 50%, var(--line));
    margin-bottom: 10px;
  }
  .preview-chip-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
    margin-top: 6px;
  }
  .mini-badge {
    height: 20px;
    padding: 0 7px;
    border-radius: 6px;
    font-size: 11px;
    line-height: 20px;
    background: var(--bg-3);
    color: var(--fg-2);
  }
  .mini-badge.emerald {
    background: var(--md-primary-container);
    color: var(--md-on-primary-container);
  }
  .priv-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 8px 0;
    border-top: 1px solid var(--line-soft);
    font-size: 12.5px;
  }

  /* ---------- 底部收藏/图单/评论 ---------- */
  .bottom-tabs {
    display: flex;
    gap: 6px;
    margin-bottom: 14px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line-soft);
  }
  .bottom-tabs button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 12px;
    border-radius: 10px;
    color: var(--fg-2);
    font-size: 13px;
  }
  .bottom-tabs button.on {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
    font-weight: 600;
  }
  .fav-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 12px;
  }
  .fav-card {
    text-align: left;
    border-radius: 13px;
    overflow: hidden;
    background: var(--bg);
    border: 1px solid var(--line-soft);
    transition: transform 200ms var(--ease-out), border-color var(--dur);
  }
  .fav-card:hover {
    transform: translateY(-2px);
    border-color: var(--md-primary);
  }
  .fav-art {
    position: relative;
    aspect-ratio: 16 / 9;
    background: var(--bg-2);
  }
  .fav-art img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .fav-ch {
    position: absolute;
    right: 8px;
    top: 8px;
    padding: 2px 7px;
    border-radius: 7px;
    font-size: 11px;
    background: color-mix(in srgb, var(--md-surface) 84%, transparent);
  }
  .fav-body {
    padding: 9px 11px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .col-list { display: flex; flex-direction: column; gap: 10px; }
  .col-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--bg);
    border: 1px solid var(--line-soft);
  }
  .sync-pill {
    padding: 4px 10px;
    border-radius: 8px;
    background: var(--md-primary-container);
    color: var(--md-on-primary-container);
    font-weight: 600;
  }
  .empty-mini {
    text-align: center;
    padding: 28px;
    color: var(--fg-3);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }

  /* ---------- 头像与安全弹窗 ---------- */
  .modal-mask {
    position: fixed;
    inset: 0;
    z-index: 90;
    background: rgb(0 0 0 / 0.62);
    backdrop-filter: blur(6px);
    display: grid;
    place-items: center;
    padding: 18px;
  }
  .modal-box {
    width: min(540px, 100%);
    max-height: 86vh;
    overflow-y: auto;
    padding: 20px 22px;
    border-radius: 22px;
    background: color-mix(in srgb, var(--bg-1) 84%, rgb(14 25 20 / 0.85));
    backdrop-filter: blur(24px) saturate(150%);
    border: 1px solid rgb(255 255 255 / 0.13);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.15), 0 26px 64px -16px rgb(0 0 0 / 0.68);
    animation: modal-curtain 260ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  @keyframes modal-curtain {
    from { opacity: 0; filter: blur(6px); transform: translateY(10px) scale(0.96); }
    to { opacity: 1; filter: blur(0); transform: translateY(0) scale(1); }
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
    padding: 10px 12px;
    border-radius: 12px;
    background: var(--bg);
    border: 1px solid var(--md-primary);
    text-align: left;
  }
  .steam-av-option div { display: flex; flex-direction: column; gap: 2px; }
  .upload-av-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 11px;
    border-radius: 12px;
    border: 1px dashed var(--line-strong);
    color: var(--fg-2);
    cursor: pointer;
    font-size: 12.5px;
  }
  .upload-av-btn:hover { border-color: var(--md-primary); color: var(--md-primary); }
  .preset-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }
  .preset-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    padding: 11px 6px;
    border-radius: 14px;
    background: rgb(255 255 255 / 0.03);
    border: 1px solid rgb(255 255 255 / 0.07);
    text-align: center;
    transition: transform 200ms cubic-bezier(0.16, 1, 0.3, 1), border-color 160ms ease, background 160ms ease;
    animation: preset-rise 280ms cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: var(--stagger, 0ms);
  }
  .preset-item:hover { border-color: rgb(255 255 255 / 0.22); transform: translateY(-2px); }
  @keyframes preset-rise {
    from { opacity: 0; transform: translateY(6px) scale(0.94); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  .preset-item.selected {
    border-color: var(--md-primary);
    background: color-mix(in srgb, var(--md-primary-container) 35%, var(--bg));
  }
  .preset-item b { font-size: 12px; }
  .preset-item span { font-size: 10.5px; }

  @media (max-width: 960px) {
    .auth-grid, .xhh-mid-grid { grid-template-columns: 1fr; }
    .preset-grid { grid-template-columns: repeat(2, 1fr); }
  }
</style>
