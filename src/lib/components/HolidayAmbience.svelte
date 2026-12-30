<script lang="ts">
  import Snowflake from '@lucide/svelte/icons/snowflake';
  import { app } from '../stores/app.svelte';
  import { prefs } from '../stores/prefs.svelte';
  import { windowState } from '../stores/window-state.svelte';
  import { getActiveHoliday } from '../holiday';

  const holiday = $derived(getActiveHoliday());
  let canvas = $state<HTMLCanvasElement>();
  let blessingIdx = 0;

  const active = $derived(!!holiday && prefs.holidayEffects && !prefs.reduceMotion);
  const paused = $derived(!active || windowState.suspended || !!app.game?.running);

  function showBlessing() {
    if (!holiday) return;
    const list = holiday.blessings;
    const msg = list[blessingIdx % list.length];
    blessingIdx += 1;
    app.toast(msg);
  }

  $effect(() => {
    const c = canvas;
    if (!c || paused) return;

    let raf = 0;
    let lastDraw = 0;
    const FRAME_MS = 33; // 限 30fps，极低 CPU/GPU 占用

    interface Flake {
      x: number;
      y: number;
      r: number;
      vy: number;
      vx: number;
      phase: number;
      alpha: number;
      gold: boolean;
    }

    let w = window.innerWidth;
    let h = window.innerHeight;
    let flakes: Flake[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth;
      h = window.innerHeight;
      c.width = Math.max(1, Math.floor(w * dpr));
      c.height = Math.max(1, Math.floor(h * dpr));
      const ctx = c.getContext('2d');
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const seed = () => {
      const count = 34;
      flakes = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1.2 + Math.random() * 2.4,
        vy: 0.28 + Math.random() * 0.55,
        vx: (Math.random() - 0.5) * 0.22,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.22 + Math.random() * 0.48,
        gold: i % 7 === 0,
      }));
    };

    resize();
    seed();
    window.addEventListener('resize', resize);

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - lastDraw < FRAME_MS) return;
      const dt = Math.min(2.2, (now - lastDraw) / 16.67 || 1);
      lastDraw = now;

      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      for (const f of flakes) {
        f.phase += 0.015 * dt;
        f.y += f.vy * dt;
        f.x += (f.vx + Math.sin(f.phase) * 0.25) * dt;
        if (f.y > h + 8) {
          f.y = -8;
          f.x = Math.random() * w;
        }
        if (f.x < -8) f.x = w + 8;
        else if (f.x > w + 8) f.x = -8;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = f.gold
          ? `rgba(253, 230, 168, ${f.alpha * 0.85})`
          : `rgba(232, 246, 255, ${f.alpha})`;
        ctx.fill();
      }
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  });
</script>

{#if active && holiday}
  <canvas bind:this={canvas} class="holiday-snow" aria-hidden="true"></canvas>
  <div class="frost-top-edge" aria-hidden="true"></div>

  {#if app.route === 'home'}
    <button
      type="button"
      class="holiday-pill"
      title={holiday.tooltip}
      onclick={showBlessing}
    >
      <span class="snow-cap" aria-hidden="true"></span>
      <Snowflake size={13} class="snow-ic" />
      <span>{holiday.badge}</span>
    </button>
  {/if}
{/if}

<style>
  .holiday-snow {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    z-index: 2;
    pointer-events: none;
  }

  /* 窗口顶部极淡冬日薄霜微光，不遮挡顶栏文字 */
  .frost-top-edge {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 54px;
    z-index: 2;
    pointer-events: none;
    background: linear-gradient(
      180deg,
      rgba(218, 240, 255, 0.1) 0%,
      rgba(190, 228, 255, 0.03) 45%,
      transparent 100%
    );
  }

  /* 主页右下角跨年雪盖毛玻璃小徽章（呼应冬日雪盖质感） */
  .holiday-pill {
    position: fixed;
    right: 22px;
    bottom: 18px;
    z-index: 18;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 13px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 550;
    letter-spacing: 0.02em;
    color: rgba(236, 248, 255, 0.94);
    background: rgba(12, 22, 26, 0.56);
    border: 1px solid rgba(206, 236, 255, 0.28);
    backdrop-filter: blur(14px) saturate(140%);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.22),
      0 8px 22px -10px rgba(0, 0, 0, 0.55);
    transition: transform 200ms var(--ease-out), border-color 200ms var(--ease-out), background 200ms;
  }

  .holiday-pill:hover {
    transform: translateY(-2px);
    border-color: rgba(186, 238, 255, 0.55);
    background: rgba(16, 30, 36, 0.72);
  }

  /* 顶部柔和小雪堆盖帽 */
  .snow-cap {
    position: absolute;
    top: -3px;
    left: 14px;
    right: 14px;
    height: 5px;
    border-radius: 99px 99px 4px 4px;
    background: radial-gradient(ellipse at 25% 100%, rgba(242, 250, 255, 0.92) 0%, rgba(212, 236, 255, 0.55) 75%, transparent 100%);
    filter: blur(0.4px);
    pointer-events: none;
  }

  .holiday-pill :global(.snow-ic) {
    color: #bae6fd;
    flex: none;
  }
</style>
