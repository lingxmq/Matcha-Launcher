<script lang="ts">
  import { AVATAR_PRESETS } from '../api/community';

  let {
    avatar = 'preset:bill',
    name = '幸存者',
    size = 32,
    online = false,
  }: {
    avatar?: string | null;
    name?: string;
    size?: number;
    online?: boolean;
  } = $props();

  const preset = $derived(AVATAR_PRESETS.find((p) => p.id === avatar) ?? null);
  const isImageUrl = $derived(
    !!avatar && (avatar.startsWith('data:image/') || avatar.startsWith('http://') || avatar.startsWith('https://')),
  );
  const initial = $derived(Array.from((name || '幸').trim())[0] ?? '幸');
</script>

<span class="c-av" style:width="{size}px" style:height="{size}px" style:--av-size="{size}px">
  {#if isImageUrl}
    <img src={avatar!} alt={name} draggable="false" />
  {:else if preset}
    <span
      class="preset-fill"
      style:background="linear-gradient(135deg, {preset.bg1}, {preset.bg2})"
      style:border-color="color-mix(in srgb, {preset.accent} 42%, transparent)"
    >
      <span class="glyph" style:font-size="{Math.max(12, Math.round(size * 0.48))}px">{preset.glyph}</span>
    </span>
  {:else}
    <span class="fallback-fill" style:font-size="{Math.max(11, Math.round(size * 0.42))}px">{initial}</span>
  {/if}
  {#if online}<i class="dot-online"></i>{/if}
</span>

<style>
  .c-av {
    position: relative;
    display: inline-flex;
    flex: none;
    border-radius: 50%;
    user-select: none;
  }
  .c-av img,
  .preset-fill,
  .fallback-fill {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    display: grid;
    place-items: center;
    overflow: hidden;
  }
  .c-av img {
    object-fit: cover;
    border: 1px solid var(--line-strong);
  }
  .preset-fill {
    border: 1px solid var(--line-strong);
  }
  .glyph {
    line-height: 1;
    filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.35));
  }
  .fallback-fill {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
    font-weight: 700;
    border: 1px solid var(--line-strong);
  }
  .dot-online {
    position: absolute;
    right: 0;
    bottom: 0;
    width: max(7px, calc(var(--av-size) * 0.22));
    height: max(7px, calc(var(--av-size) * 0.22));
    border-radius: 50%;
    background: var(--md-primary);
    border: 2px solid var(--md-surface);
  }
</style>
