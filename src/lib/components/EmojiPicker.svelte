<script lang="ts">
  import Smile from '@lucide/svelte/icons/smile';
  import { SOCIAL_STICKERS } from './social-stickers';
  import SocialStickerIcon from './SocialStickerIcon.svelte';

  let {
    onpick,
  }: {
    onpick: (stickerCode: string) => void;
  } = $props();

  const TABS: { id: 'daily' | 'mood' | 'social'; label: string }[] = [
    { id: 'daily', label: '日常黄脸' },
    { id: 'mood', label: '开黑情绪' },
    { id: 'social', label: '点赞互动' },
  ];

  let open = $state(false);
  let tab = $state<'daily' | 'mood' | 'social'>('daily');
  let wrapEl = $state<HTMLDivElement>();

  const currentItems = $derived(SOCIAL_STICKERS.filter((s) => s.group === tab));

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

<div class="emoji-wrap" bind:this={wrapEl}>
  <button
    type="button"
    class="emoji-trigger"
    class:active={open}
    title="添加微信 / iOS 风格表情"
    aria-label="添加表情"
    onclick={(e) => {
      e.stopPropagation();
      open = !open;
    }}
  >
    <Smile size={16} strokeWidth={1.85} />
  </button>

  {#if open}
    <!-- Liquid Glass + Curtain Reveal + Staggered Reveal Floating Popover -->
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div class="emoji-pop" onclick={(e) => e.stopPropagation()}>
      <div class="emoji-tabs" role="tablist">
        {#each TABS as t (t.id)}
          <button
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            class:on={tab === t.id}
            onclick={() => (tab = t.id)}
          >
            {t.label}
          </button>
        {/each}
      </div>

      <div class="emoji-grid">
        {#each currentItems as item, idx (item.code)}
          <button
            type="button"
            class="em-cell"
            style:--stagger="{Math.min(idx, 11) * 18}ms"
            title={item.label}
            onclick={() => {
              onpick(item.code);
            }}
          >
            <SocialStickerIcon sticker={item} size={29} />
            <span class="em-label">{item.label}</span>
          </button>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .emoji-wrap {
    position: relative;
    display: inline-flex;
  }
  .emoji-trigger {
    width: 31px;
    height: 30px;
    border-radius: 9px;
    border: 1px solid rgb(255 255 255 / 0.1);
    background: color-mix(in srgb, var(--bg-2) 72%, transparent);
    color: var(--fg-2);
    display: grid;
    place-items: center;
    transition: all 180ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .emoji-trigger:hover,
  .emoji-trigger.active {
    color: var(--md-primary);
    border-color: color-mix(in srgb, var(--md-primary) 52%, transparent);
    background: color-mix(in srgb, var(--md-primary-container) 36%, transparent);
    transform: translateY(-1px);
  }

  /* LobeChat × Apple VisionOS 液态玻璃气泡 + Curtain Reveal 展开动效 */
  .emoji-pop {
    position: absolute;
    left: 0;
    bottom: calc(100% + 10px);
    z-index: 70;
    width: 308px;
    padding: 10px 11px 11px;
    border-radius: 18px;
    background: color-mix(in srgb, var(--bg-1) 80%, rgb(16 28 23 / 0.78));
    backdrop-filter: blur(24px) saturate(150%);
    -webkit-backdrop-filter: blur(24px) saturate(150%);
    border: 1px solid rgb(255 255 255 / 0.12);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.15),
      0 22px 48px -12px rgb(0 0 0 / 0.62);
    transform-origin: bottom left;
    animation: popover-curtain 260ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }

  @keyframes popover-curtain {
    from {
      opacity: 0;
      filter: blur(6px);
      transform: translateY(8px) scale(0.95);
      clip-path: inset(18% 0 0 0 round 18px);
    }
    to {
      opacity: 1;
      filter: blur(0);
      transform: translateY(0) scale(1);
      clip-path: inset(0 0 0 0 round 18px);
    }
  }

  .emoji-tabs {
    display: flex;
    gap: 4px;
    padding: 3px;
    margin-bottom: 9px;
    border-radius: 11px;
    background: rgb(0 0 0 / 0.22);
  }
  .emoji-tabs button {
    flex: 1;
    height: 26px;
    border-radius: 8px;
    font-size: 12px;
    color: var(--fg-3);
    transition: all 180ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .emoji-tabs button:hover {
    color: var(--fg);
  }
  .emoji-tabs button.on {
    background: color-mix(in srgb, var(--md-secondary-container) 82%, rgb(255 255 255 / 0.08));
    color: var(--md-on-secondary-container);
    font-weight: 600;
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12);
  }

  .emoji-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }
  .em-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: 7px 4px 5px;
    border-radius: 12px;
    transition:
      transform 200ms cubic-bezier(0.16, 1, 0.3, 1),
      background 160ms ease;
    animation: item-stagger 280ms cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: var(--stagger, 0ms);
  }
  .em-cell:hover {
    background: rgb(255 255 255 / 0.08);
    transform: translateY(-2px) scale(1.07);
  }
  .em-cell:active {
    transform: scale(0.94);
  }
  .em-label {
    font-size: 10.5px;
    color: var(--fg-3);
    line-height: 1.1;
  }

  @keyframes item-stagger {
    from {
      opacity: 0;
      transform: translateY(5px) scale(0.92);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
</style>
