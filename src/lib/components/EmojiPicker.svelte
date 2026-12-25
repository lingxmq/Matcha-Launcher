<script lang="ts">
  // 参考 QQ 电脑版 emoji 面板：无分类标签栏，单一高密度 10 列滚动网格 + 65 款全套 Apple/QQ 3D 柔光表情 + 液态玻璃悬浮展开
  import Smile from '@lucide/svelte/icons/smile';
  import { SOCIAL_STICKERS } from './social-stickers';
  import SocialStickerIcon from './SocialStickerIcon.svelte';

  let {
    onpick,
  }: {
    onpick: (stickerCode: string) => void;
  } = $props();

  let open = $state(false);
  let wrapEl = $state<HTMLDivElement>();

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
    title="emoji 表情"
    aria-label="emoji 表情"
    onclick={(e) => {
      e.stopPropagation();
      open = !open;
    }}
  >
    <Smile size={16} strokeWidth={1.85} />
  </button>

  {#if open}
    <!-- QQ 风格单页全量高密度网格 + VisionOS 液态玻璃 Curtain Reveal -->
    <div class="emoji-pop" role="dialog" aria-label="emoji 表情" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
      <div class="emoji-head">emoji 表情</div>
      <div class="emoji-grid">
        {#each SOCIAL_STICKERS as item, idx (item.code)}
          <button
            type="button"
            class="em-cell"
            style:--row-delay="{Math.min(Math.floor(idx / 10), 6) * 42 + 40}ms"
            title={item.label}
            aria-label={item.label}
            onclick={() => {
              onpick(item.code);
            }}
          >
            <SocialStickerIcon sticker={item} size={25} />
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
    border: 1px solid rgb(255 255 255 / 0.12);
    background: rgb(255 255 255 / 0.06);
    color: var(--fg-2);
    display: grid;
    place-items: center;
    transition: all 180ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .emoji-trigger:hover,
  .emoji-trigger.active {
    color: #6ee7b7;
    border-color: rgb(52 211 153 / 0.5);
    background: rgb(16 185 129 / 0.18);
    transform: translateY(-1px);
  }

  .emoji-pop {
    position: absolute;
    left: 0;
    bottom: calc(100% + 10px);
    z-index: 75;
    width: 382px;
    padding: 11px 12px 12px;
    border-radius: 20px;
    background: linear-gradient(155deg, rgb(22 38 31 / 0.9), rgb(11 21 17 / 0.94));
    backdrop-filter: blur(26px) saturate(160%);
    -webkit-backdrop-filter: blur(26px) saturate(160%);
    border: 1px solid rgb(255 255 255 / 0.15);
    box-shadow:
      inset 0 1.5px 0 rgb(255 255 255 / 0.18),
      0 24px 54px -12px rgb(0 0 0 / 0.7);
    transform-origin: bottom left;
    animation: popover-curtain 400ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }

  @keyframes popover-curtain {
    from {
      opacity: 0;
      filter: blur(10px);
      transform: translateY(10px) scale(0.96);
      clip-path: inset(100% 0 0 0 round 20px);
    }
    to {
      opacity: 1;
      filter: blur(0);
      transform: translateY(0) scale(1);
      clip-path: inset(0 0 0 0 round 20px);
    }
  }

  .emoji-head {
    font-size: 11.5px;
    color: var(--fg-3);
    padding: 0 4px 7px;
  }

  .emoji-grid {
    display: grid;
    grid-template-columns: repeat(10, 1fr);
    gap: 2px;
    max-height: 236px;
    overflow-y: auto;
    padding-right: 2px;
  }
  .em-cell {
    height: 34px;
    border-radius: 9px;
    display: grid;
    place-items: center;
    transition:
      transform 160ms cubic-bezier(0.16, 1, 0.3, 1),
      background 140ms ease;
    animation: row-stagger 360ms cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: var(--row-delay, 0ms);
  }
  .em-cell:hover {
    background: rgb(255 255 255 / 0.1);
    transform: scale(1.18);
  }
  .em-cell:active {
    transform: scale(0.92);
  }

  @keyframes row-stagger {
    from { opacity: 0; transform: translateY(5px); }
    to { opacity: 1; transform: translateY(0); }
  }
</style>
