<script lang="ts">
  import type { SocialSticker } from './social-stickers';

  let {
    sticker,
    size = 22,
  }: {
    sticker: SocialSticker;
    size?: number;
  } = $props();

  const uid = $props.id();
</script>

<svg
  class="ios-sticker"
  width={size}
  height={size}
  viewBox="0 0 36 36"
  aria-label={sticker.label}
  role="img"
>
  <defs>
    <radialGradient id="fg-{uid}" cx="34%" cy="28%" r="72%">
      <stop offset="0%" stop-color="#FFF4A8" />
      <stop offset="48%" stop-color="#FFD447" />
      <stop offset="100%" stop-color="#F59E0B" />
    </radialGradient>
    <linearGradient id="tg-{uid}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#7DD3FC" />
      <stop offset="100%" stop-color="#0284C7" />
    </linearGradient>
    <radialGradient id="hg-{uid}" cx="35%" cy="28%" r="72%">
      <stop offset="0%" stop-color="#FF8FA3" />
      <stop offset="55%" stop-color="#FF4D6D" />
      <stop offset="100%" stop-color="#C9184A" />
    </radialGradient>
    <linearGradient id="fl-{uid}" x1="50%" y1="0%" x2="50%" y2="100%">
      <stop offset="0%" stop-color="#FDE047" />
      <stop offset="52%" stop-color="#FB923C" />
      <stop offset="100%" stop-color="#EA580C" />
    </linearGradient>
    <radialGradient id="sg-{uid}" cx="36%" cy="28%" r="72%">
      <stop offset="0%" stop-color="#FFE5B4" />
      <stop offset="60%" stop-color="#F3AD52" />
      <stop offset="100%" stop-color="#D9822B" />
    </radialGradient>
    <linearGradient id="cs-{uid}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#60A5FA" />
      <stop offset="100%" stop-color="#60A5FA" stop-opacity="0" />
    </linearGradient>
    <radialGradient id="em-{uid}" cx="32%" cy="26%" r="74%">
      <stop offset="0%" stop-color="#6EE7B7" />
      <stop offset="60%" stop-color="#10B981" />
      <stop offset="100%" stop-color="#047857" />
    </radialGradient>
  </defs>

  {#if sticker.face}
    <circle cx="18" cy="18" r="14.6" fill="url(#fg-{uid})" />
    <ellipse cx="14.2" cy="9.2" rx="6.2" ry="2.6" transform="rotate(-18 14.2 9.2)" fill="#FFFFFF" opacity="0.38" />
  {/if}

  {@html sticker.svg
    .replaceAll('url(#faceGrad)', `url(#fg-${uid})`)
    .replaceAll('url(#tearGrad)', `url(#tg-${uid})`)
    .replaceAll('url(#heartGrad)', `url(#hg-${uid})`)
    .replaceAll('url(#flameGrad)', `url(#fl-${uid})`)
    .replaceAll('url(#shibaGrad)', `url(#sg-${uid})`)
    .replaceAll('url(#coldSweatGrad)', `url(#cs-${uid})`)
    .replaceAll('url(#emeraldGrad)', `url(#em-${uid})`)}
</svg>

<style>
  .ios-sticker {
    display: inline-block;
    vertical-align: -0.26em;
    flex: none;
    filter: drop-shadow(0 2px 4px rgb(0 0 0 / 0.22));
    user-select: none;
  }
</style>
