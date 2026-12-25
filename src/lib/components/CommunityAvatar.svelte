<script lang="ts">
  import { AVATAR_PRESETS, LEGACY_PRESET_MAP } from '../api/community';

  let {
    avatar = 'avatar:matcha_girl',
    name = 'Matcha',
    size = 32,
    online = false,
  }: {
    avatar?: string | null;
    name?: string;
    size?: number;
    online?: boolean;
  } = $props();

  const uid = $props.id();

  const normalizedId = $derived.by(() => {
    const raw = (avatar || '').trim();
    if (!raw) return 'avatar:matcha_girl';
    return LEGACY_PRESET_MAP[raw] ?? raw;
  });

  const isDirectImageUrl = $derived(
    normalizedId.startsWith('data:image/') ||
      normalizedId.startsWith('http://') ||
      normalizedId.startsWith('https://') ||
      normalizedId.startsWith('/'),
  );

  const preset = $derived(
    AVATAR_PRESETS.find((p) => p.id === normalizedId) ??
      (isDirectImageUrl ? null : AVATAR_PRESETS[0]),
  );

  /* GitHub 6.6k⭐ boring-avatars "beam" 算法（按昵称确定性生成柔和几何微笑头像） */
  const BEAM_PALETTE = ['#1b4332', '#52b788', '#95d5b2', '#ffd6a5', '#ffadad', '#a0c4ff'];
  function hashCode(str: string): number {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    }
    return Math.abs(h);
  }
  const beam = $derived.by(() => {
    const h = hashCode(name || 'matcha');
    const bgColor = BEAM_PALETTE[h % 2];
    const faceColor = BEAM_PALETTE[2 + (h % 4)];
    const preTx = (h % 10) - 5;
    const preTy = ((h >> 3) % 10) - 5;
    const rot = ((h >> 5) % 30) - 15;
    const isDarkFace = faceColor === '#1b4332' || faceColor === '#52b788';
    const ink = isDarkFace ? '#F8FAFC' : '#132A1E';
    const openMouth = (h & 2) === 2;
    return { bgColor, faceColor, preTx, preTy, rot, ink, openMouth };
  });
</script>

<span class="c-av" style:width="{size}px" style:height="{size}px" style:--av-size="{size}px">
  {#if isDirectImageUrl}
    <img class="full-img" src={normalizedId} alt={name} draggable="false" />
  {:else if preset?.imgSrc}
    <span
      class="preset-fill"
      style:background="linear-gradient(145deg, {preset.bg1}, {preset.bg2})"
      style:border-color="color-mix(in srgb, {preset.accent} 38%, rgb(255 255 255 / 0.16))"
    >
      <img
        class={preset.imgSrc === '/matcha.png' ? 'mascot-contain' : 'full-cover'}
        src={preset.imgSrc}
        alt={preset.name}
        draggable="false"
      />
    </span>
  {:else}
    <!-- GitHub 高星 boring-avatars (Beam) 风格几何微笑头像 -->
    <svg viewBox="0 0 36 36" class="beam-svg" aria-label={name} role="img">
      <mask id="bm-{uid}" maskUnits="userSpaceOnUse" x="0" y="0" width="36" height="36">
        <rect width="36" height="36" rx="72" fill="#FFFFFF" />
      </mask>
      <g mask="url(#bm-{uid})">
        <rect width="36" height="36" fill={beam.bgColor} />
        <rect
          x="0"
          y="0"
          width="36"
          height="36"
          transform="translate({beam.preTx} {beam.preTy}) rotate({beam.rot} 18 18) scale(1.12)"
          fill={beam.faceColor}
          rx="10"
        />
        <g transform="translate({beam.preTx * 0.5} {beam.preTy * 0.5}) rotate({beam.rot * 0.5} 18 18)">
          {#if beam.openMouth}
            <path d="M14 21c1.8 2 6.2 2 8 0" stroke={beam.ink} fill="none" stroke-width="1.8" stroke-linecap="round" />
          {:else}
            <path d="M13 20a5 3.5 0 0 0 10 0" fill={beam.ink} />
          {/if}
          <rect x="11.5" y="13.5" width="2.2" height="2.8" rx="1.1" fill={beam.ink} />
          <rect x="22.3" y="13.5" width="2.2" height="2.8" rx="1.1" fill={beam.ink} />
        </g>
      </g>
    </svg>
  {/if}
  {#if online}<i class="dot-online" title="在线"></i>{/if}
</span>

<style>
  .c-av {
    position: relative;
    display: inline-flex;
    flex: none;
    border-radius: 50%;
    user-select: none;
  }
  .full-img,
  .preset-fill,
  .beam-svg {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    display: grid;
    place-items: center;
    overflow: hidden;
    border: 1px solid rgb(255 255 255 / 0.16);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.16);
  }
  .full-img,
  .full-cover {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .mascot-contain {
    width: 90%;
    height: 90%;
    object-fit: contain;
    display: block;
  }
  .dot-online {
    position: absolute;
    right: -0.5px;
    bottom: -0.5px;
    width: max(8px, calc(var(--av-size) * 0.23));
    height: max(8px, calc(var(--av-size) * 0.23));
    border-radius: 50%;
    background: #22c55e;
    border: 2px solid var(--md-surface);
    box-shadow: 0 0 8px rgb(34 197 94 / 0.65);
    animation: online-breathe 2.6s ease-in-out infinite;
  }
  @keyframes online-breathe {
    0%, 100% { box-shadow: 0 0 7px rgb(34 197 94 / 0.72); }
    50% { box-shadow: 0 0 2px rgb(34 197 94 / 0.28); }
  }
</style>
