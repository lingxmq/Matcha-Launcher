<script lang="ts">
  import Smile from '@lucide/svelte/icons/smile';

  let {
    onpick,
  }: {
    onpick: (emoji: string) => void;
  } = $props();

  const GROUPS: { id: string; label: string; icon: string; items: string[] }[] = [
    {
      id: 'hot',
      label: '常用情绪',
      icon: '😀',
      items: [
        '😀', '🥳', '😂', '🤣', '😅', '😊', '😎', '😍',
        '🤔', '🫡', '🤯', '😳', '😭', '😱', '😤', '😡',
        '👍', '👎', '👏', '🙏', '🔥', '❤️', '💯', '✨',
      ],
    },
    {
      id: 'game',
      label: '求生开黑',
      icon: '🎮',
      items: [
        '🎮', '🏆', '🎯', '💀', '🧟', '🔫', '🪓', '🔦',
        '💊', '💉', '🧨', '🛡️', '🚨', '🚁', '🏥', '🌲',
        '🌧️', '⚡', '💣', '✅', '❌', '⚠️', '🧭', '🗺️',
      ],
    },
    {
      id: 'fun',
      label: '互动趣味',
      icon: '🐕',
      items: [
        '👌', '🤝', '🙌', '💪', '👀', '💡', '📌', '🎉',
        '🍻', '☕', '🍵', '🍔', '🍗', '🍕', '🐕', '🐱',
        '🦊', '🐸', '👻', '🤖', '🌟', '🚀', '💎', '💤',
      ],
    },
  ];

  let open = $state(false);
  let tab = $state('hot');
  let wrapEl = $state<HTMLDivElement>();

  const currentItems = $derived(GROUPS.find((g) => g.id === tab)?.items ?? GROUPS[0].items);

  function handleWindowClick(e: MouseEvent) {
    if (open && wrapEl && !wrapEl.contains(e.target as Node)) {
      open = false;
    }
  }
</script>

<svelte:window onclick={handleWindowClick} />

<div class="emoji-wrap" bind:this={wrapEl}>
  <button
    type="button"
    class="emoji-trigger"
    class:active={open}
    title="插入表情"
    aria-label="插入表情"
    onclick={(e) => {
      e.stopPropagation();
      open = !open;
    }}
  >
    <Smile size={16} />
  </button>

  {#if open}
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div class="emoji-pop" onclick={(e) => e.stopPropagation()}>
      <div class="emoji-tabs">
        {#each GROUPS as g (g.id)}
          <button
            type="button"
            class:on={tab === g.id}
            onclick={() => (tab = g.id)}
          >
            <span>{g.icon}</span>{g.label}
          </button>
        {/each}
      </div>
      <div class="emoji-grid">
        {#each currentItems as em (em)}
          <button
            type="button"
            class="em-cell"
            onclick={() => {
              onpick(em);
            }}
          >{em}</button>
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
    width: 30px;
    height: 28px;
    border-radius: 7px;
    border: 1px solid var(--line-strong);
    background: var(--bg-1);
    color: var(--fg-2);
    display: grid;
    place-items: center;
    transition: color var(--dur), border-color var(--dur), background var(--dur);
  }
  .emoji-trigger:hover,
  .emoji-trigger.active {
    color: var(--md-primary);
    border-color: var(--md-primary);
    background: var(--bg-2);
  }
  .emoji-pop {
    position: absolute;
    left: 0;
    bottom: calc(100% + 8px);
    z-index: 60;
    width: 288px;
    padding: 8px 10px 10px;
    border-radius: 13px;
    background: var(--bg-1);
    border: 1px solid var(--line-strong);
    box-shadow: 0 16px 38px -10px rgb(0 0 0 / 0.58);
  }
  .emoji-tabs {
    display: flex;
    gap: 4px;
    padding-bottom: 7px;
    margin-bottom: 7px;
    border-bottom: 1px solid var(--line-soft);
  }
  .emoji-tabs button {
    flex: 1;
    height: 26px;
    border-radius: 7px;
    font-size: 11.5px;
    color: var(--fg-2);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
  }
  .emoji-tabs button.on {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
    font-weight: 600;
  }
  .emoji-grid {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    gap: 3px;
  }
  .em-cell {
    height: 30px;
    border-radius: 6px;
    font-size: 17px;
    line-height: 1;
    display: grid;
    place-items: center;
    transition: transform 120ms var(--ease-out), background var(--dur);
  }
  .em-cell:hover {
    background: var(--hover);
    transform: scale(1.16);
  }
</style>
