<script lang="ts">
  // 顶栏一键切换背景壁纸与液态玻璃通透度悬浮抽屉（LobeChat × Apple VisionOS 风格 + Curtain Reveal）
  import ImageIcon from '@lucide/svelte/icons/image';
  import ImageUp from '@lucide/svelte/icons/image-up';
  import Check from '@lucide/svelte/icons/check';
  import LoaderCircle from '@lucide/svelte/icons/loader-circle';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import {
    WALLPAPER_PRESETS,
    applyWallpaperPreset,
    setLook,
    setVeil,
    setWallpaper,
    theme,
  } from '../theme/theme.svelte';
  import { app } from '../stores/app.svelte';
  import { sfx } from '../sound/sfx.svelte';
  import { errorText } from '../api/bridge';

  let open = $state(false);
  let wrapEl = $state<HTMLDivElement>();
  let fileInputEl = $state<HTMLInputElement>();

  const isPresetActive = (id: string) =>
    theme.look === 'wallpaper' && theme.preset === id && !!theme.wallpaper;

  /** 将 veil (0.20 最透 ~ 0.85 最浓) 换算为玩家直观的「通透度 %」(100% 最透 ~ 15% 最沉静) */
  const clarityPct = $derived(Math.round(((0.85 - theme.veil) / 0.65) * 85 + 15));

  function onClarityInput(pct: number) {
    const nextVeil = Number((0.85 - ((pct - 15) / 85) * 0.65).toFixed(2));
    if (theme.look !== 'wallpaper' && theme.wallpaper) setLook('wallpaper');
    setVeil(nextVeil);
  }

  async function pickPreset(id: string) {
    if (theme.applying) return;
    try {
      await applyWallpaperPreset(id);
      if (theme.veil > 0.52) setVeil(0.42);
      sfx.cute('sparkle');
    } catch (e) {
      app.toast(`切换背景失败：${errorText(e)}`);
    }
  }

  async function handleCustomUpload(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      app.toast('请选择 JPG、PNG、WebP 或 GIF 图片');
      return;
    }
    try {
      await setWallpaper(file, null);
      setLook('wallpaper');
      if (theme.veil > 0.52) setVeil(0.42);
      app.toast('已切换为自定义背景壁纸');
    } catch (err) {
      app.toast(`壁纸读取失败：${errorText(err)}`);
    }
  }

  function handleWindowClick(e: MouseEvent) {
    if (open && wrapEl && !wrapEl.contains(e.target as Node)) {
      open = false;
    }
  }

  function handleKeydown(e: KeyboardEvent) {
    if (open && e.key === 'Escape') {
      e.stopPropagation();
      open = false;
    }
  }
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleKeydown} />

<div class="wp-quick" bind:this={wrapEl}>
  <button
    type="button"
    class="tb"
    class:on={open}
    title="切换背景壁纸与玻璃通透度"
    aria-label="切换背景壁纸"
    data-sfx={open ? 'close' : 'open'}
    onclick={(e) => {
      e.stopPropagation();
      open = !open;
    }}
  >
    <ImageIcon size={15} />
  </button>

  {#if open}
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div class="wp-pop" role="dialog" aria-label="背景壁纸切换" tabindex="-1" onclick={(e) => e.stopPropagation()}>
      <div class="pop-head">
        <span class="head-title"><Sparkles size={13} />主题壁纸与液态通透度</span>
        <button
          type="button"
          class="solid-toggle"
          class:active={theme.look === 'matcha-dark'}
          onclick={() => setLook(theme.look === 'matcha-dark' ? 'wallpaper' : 'matcha-dark')}
        >
          {theme.look === 'matcha-dark' ? '当前：纯色底' : '切回纯色'}
        </button>
      </div>

      <div class="wp-grid">
        {#each WALLPAPER_PRESETS as p, idx (p.id)}
          {@const on = isPresetActive(p.id)}
          <button
            type="button"
            class="wp-card"
            class:on
            style:--stagger="{80 + idx * 55}ms"
            disabled={!!theme.applying || theme.busy}
            onclick={() => pickPreset(p.id)}
          >
            <span class="thumb">
              <img src={p.thumb} alt={p.name} draggable="false" />
              {#if theme.applying === p.id}
                <span class="loading-mask"><LoaderCircle size={15} class="spin" /></span>
              {:else if on}
                <span class="active-badge"><Check size={11} strokeWidth={2.8} /></span>
              {/if}
            </span>
            <span class="wp-name">{p.name}</span>
          </button>
        {/each}
      </div>

      <div class="glass-slider-row">
        <div class="slider-lbl">
          <span>液态玻璃通透度</span>
          <b class="mono">{clarityPct}%</b>
        </div>
        <input
          type="range"
          min="15"
          max="100"
          step="5"
          value={clarityPct}
          oninput={(e) => onClarityInput(+e.currentTarget.value)}
          aria-label="液态玻璃通透度"
        />
      </div>

      <div class="pop-foot">
        <input
          type="file"
          accept="image/*"
          hidden
          bind:this={fileInputEl}
          onchange={handleCustomUpload}
        />
        <button type="button" class="upload-wp-btn" onclick={() => fileInputEl?.click()}>
          <ImageUp size={13} />上传自定义背景图…
        </button>
      </div>
    </div>
  {/if}
</div>

<style>
  .wp-quick {
    position: relative;
    display: grid;
    place-items: center;
  }
  .tb {
    width: 36px;
    height: 30px;
    border-radius: 10px;
    display: grid;
    place-items: center;
    color: var(--fg);
    transition: color var(--dur), background var(--dur);
  }
  .tb:hover {
    background: color-mix(in srgb, var(--md-surface) 70%, transparent);
  }
  .tb.on {
    color: var(--md-on-secondary-container);
    background: var(--md-secondary-container);
  }

  /* LobeChat × VisionOS 液态通透悬浮卡片 + Border Beam + Curtain Reveal */
  .wp-pop {
    position: absolute;
    right: 0;
    top: calc(100% + 10px);
    z-index: 80;
    width: 336px;
    padding: 13px 14px 14px;
    border-radius: 20px;
    background: color-mix(in srgb, var(--bg-1) 80%, rgb(13 24 19 / 0.84));
    backdrop-filter: blur(26px) saturate(155%);
    -webkit-backdrop-filter: blur(26px) saturate(155%);
    border: 1px solid rgb(255 255 255 / 0.13);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.16),
      0 24px 56px -12px rgb(0 0 0 / 0.65);
    overflow: hidden;
    transform-origin: top right;
    animation: wp-curtain 420ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .wp-pop::before {
    content: '';
    position: absolute;
    top: 0;
    left: -35%;
    width: 65%;
    height: 1.5px;
    background: linear-gradient(90deg, transparent, rgb(110 231 183 / 0.9), transparent);
    animation: wp-beam 5.5s ease-in-out infinite;
    pointer-events: none;
  }
  @keyframes wp-beam {
    0%, 100% { transform: translateX(0%); opacity: 0.35; }
    50% { transform: translateX(180%); opacity: 0.95; }
  }
  @keyframes wp-curtain {
    from {
      opacity: 0;
      filter: blur(10px);
      transform: translateY(-8px) scale(0.97);
      clip-path: inset(0 0 100% 0 round 20px);
    }
    to {
      opacity: 1;
      filter: blur(0);
      transform: translateY(0) scale(1);
      clip-path: inset(0 0 0 0 round 20px);
    }
  }

  .pop-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 11px;
  }
  .head-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--fg);
  }
  .head-title :global(svg) {
    color: var(--md-primary);
  }
  .solid-toggle {
    height: 22px;
    padding: 0 8px;
    border-radius: 7px;
    font-size: 11px;
    color: var(--fg-3);
    background: rgb(255 255 255 / 0.05);
    border: 1px solid rgb(255 255 255 / 0.08);
  }
  .solid-toggle:hover,
  .solid-toggle.active {
    color: var(--md-primary);
    border-color: color-mix(in srgb, var(--md-primary) 50%, transparent);
  }

  .wp-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
    margin-bottom: 12px;
  }
  .wp-card {
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: left;
    animation: wp-stagger 380ms cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: var(--stagger, 0ms);
  }
  @keyframes wp-stagger {
    from { opacity: 0; transform: translateY(5px) scale(0.95); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  .thumb {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 16 / 10;
    border-radius: 10px;
    overflow: hidden;
    border: 1.5px solid rgb(255 255 255 / 0.09);
    transition: transform 200ms cubic-bezier(0.16, 1, 0.3, 1), border-color 160ms ease;
  }
  .wp-card:hover .thumb {
    transform: translateY(-1.5px) scale(1.02);
    border-color: rgb(255 255 255 / 0.28);
  }
  .wp-card.on .thumb {
    border-color: var(--md-primary);
    box-shadow: 0 0 0 1px var(--md-primary);
  }
  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .active-badge {
    position: absolute;
    right: 5px;
    top: 5px;
    width: 17px;
    height: 17px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: #22c55e;
    color: #052e16;
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.45);
  }
  .loading-mask {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: rgb(0 0 0 / 0.45);
    color: #fff;
  }
  .wp-name {
    font-size: 11px;
    color: var(--fg-2);
    padding-left: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .wp-card.on .wp-name {
    color: var(--md-primary);
    font-weight: 600;
  }

  .glass-slider-row {
    padding: 9px 10px;
    border-radius: 12px;
    background: rgb(0 0 0 / 0.2);
    border: 1px solid rgb(255 255 255 / 0.06);
    margin-bottom: 10px;
  }
  .slider-lbl {
    display: flex;
    justify-content: space-between;
    font-size: 11.5px;
    color: var(--fg-2);
    margin-bottom: 5px;
  }
  .slider-lbl b {
    color: var(--md-primary);
  }
  .glass-slider-row input[type='range'] {
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    accent-color: var(--md-primary);
  }

  .pop-foot {
    display: flex;
  }
  .upload-wp-btn {
    flex: 1;
    height: 30px;
    border-radius: 10px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    font-size: 12px;
    color: var(--fg-2);
    background: rgb(255 255 255 / 0.05);
    border: 1px dashed rgb(255 255 255 / 0.16);
    transition: all 160ms ease;
  }
  .upload-wp-btn:hover {
    color: var(--md-primary);
    border-color: var(--md-primary);
    background: color-mix(in srgb, var(--md-primary-container) 28%, transparent);
  }
</style>
