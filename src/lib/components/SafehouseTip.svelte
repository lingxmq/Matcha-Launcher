<script lang="ts">
  import { onMount } from 'svelte';
  import { fade } from 'svelte/transition';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import { pickSafehouseTip, type SafehouseTipItem } from '../safehouse-tips';
  import { reduceMotion } from '../motion';
  import { windowState } from '../stores/window-state.svelte';

  let {
    variant = 'inline',
    intervalMs = 9000,
  }: {
    variant?: 'splash' | 'inline' | 'bar' | 'compact';
    intervalMs?: number;
  } = $props();

  let tip = $state<SafehouseTipItem>(pickSafehouseTip());
  const still = reduceMotion();

  function next() {
    tip = pickSafehouseTip(tip.text);
  }

  onMount(() => {
    if (intervalMs <= 0) return;
    const timer = setInterval(() => {
      if (!windowState.suspended && !document.hidden) next();
    }, intervalMs);
    return () => clearInterval(timer);
  });
</script>

<button
  type="button"
  class="sh-tip {variant}"
  title="点击切换下一条安全屋小贴士"
  data-sfx="none"
  onclick={next}
>
  <span class="sh-badge">
    <Sparkles size={11} />
    <span>{tip.category}</span>
  </span>
  {#key tip.text}
    <span class="sh-text" in:fade={{ duration: still ? 0 : 280 }}>{tip.text}</span>
  {/key}
</button>

<style>
  .sh-tip {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    max-width: 100%;
    text-align: left;
    border-radius: 14px;
    border: 1px solid rgb(255 255 255 / 0.1);
    background: rgb(10 15 20 / 0.42);
    backdrop-filter: blur(12px);
    padding: 9px 14px;
    color: var(--fg-2);
    font-size: 12.5px;
    line-height: 1.5;
    cursor: pointer;
    transition: border-color 180ms ease, background 180ms ease, color 180ms ease;
  }
  .sh-tip:hover {
    border-color: rgb(52 211 153 / 0.36);
    background: rgb(16 28 26 / 0.56);
    color: var(--fg);
  }
  .sh-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: none;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    color: #a7f3d0;
    background: rgb(16 185 129 / 0.16);
    border: 1px solid rgb(52 211 153 / 0.28);
    white-space: nowrap;
  }
  .sh-text {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .sh-tip.splash {
    margin-top: 18px;
    max-width: 560px;
  }
  .sh-tip.inline {
    margin-top: 16px;
    max-width: 560px;
  }
  .sh-tip.bar {
    width: 100%;
    margin-top: 10px;
    padding: 8px 13px;
    border-radius: 12px;
  }
  .sh-tip.compact {
    margin-top: 10px;
    max-width: 460px;
    padding: 6px 12px;
    border-radius: 999px;
    font-size: 12px;
    background: rgb(0 0 0 / 0.28);
    border-color: rgb(255 255 255 / 0.14);
    color: rgb(255 255 255 / 0.86);
  }
  .sh-tip.compact:hover {
    background: rgb(0 0 0 / 0.42);
    border-color: rgb(110 231 183 / 0.45);
    color: #fff;
  }
</style>
