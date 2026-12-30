<script module lang="ts">
  import { OFFICIAL_QQ_GROUP } from '../api/community';
  import { app } from '../stores/app.svelte';

  export const qqGroupModal = $state({ open: false });

  export function openQqGroupModal(autoCopy = true): void {
    qqGroupModal.open = true;
    if (autoCopy) {
      app.copyText(OFFICIAL_QQ_GROUP, `已复制官方求图/开黑 QQ 群号：${OFFICIAL_QQ_GROUP}`);
    }
  }
</script>

<script lang="ts">
  import Copy from '@lucide/svelte/icons/copy';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import X from '@lucide/svelte/icons/x';

  function close() {
    qqGroupModal.open = false;
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (qqGroupModal.open && e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  }}
/>

{#if qqGroupModal.open}
  <div
    class="qq-mask"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) close();
    }}
  >
    <div class="qq-card" role="dialog" aria-modal="true" aria-label="官方求图与开黑交流 QQ 群" tabindex="-1">
      <i class="beam-top" aria-hidden="true"></i>

      <header class="qq-head">
        <span class="qq-pill">
          <MessageCircle size={12} />
          官方交流与求图许愿群
        </span>
        <button type="button" class="close-btn" aria-label="关闭弹窗" onclick={close}>
          <X size={15} />
        </button>
      </header>

      <h3 class="qq-title">求生之路2 · Matcha三方图开黑群</h3>
      <p class="qq-sub">手机 QQ 扫码秒进，或在电脑 QQ 搜索下方已自动复制的群号</p>

      <div class="qr-stage">
        <img src="/qq-group-qr.png" alt="求生之路2 · Matcha三方图开黑群 二维码 (1058075558)" />
      </div>

      <div class="qq-num-row">
        <span class="lbl">官方 QQ 群号</span>
        <b class="mono">{OFFICIAL_QQ_GROUP}</b>
        <button
          type="button"
          class="copy-btn"
          onclick={() => app.copyText(OFFICIAL_QQ_GROUP, `已复制官方 QQ 群号：${OFFICIAL_QQ_GROUP}`)}
        >
          <Copy size={13} />复制群号
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .qq-mask {
    position: fixed;
    inset: 0;
    z-index: 950;
    display: grid;
    place-items: center;
    padding: 20px;
    background: rgb(4 10 8 / 0.62);
    backdrop-filter: blur(10px);
    animation: fadeIn 180ms ease-out;
  }

  .qq-card {
    position: relative;
    width: min(368px, 100%);
    padding: 20px 22px 22px;
    border-radius: 22px;
    background: color-mix(in srgb, var(--md-surface-container-high, #101e18) 84%, rgb(10 19 15 / 0.88));
    backdrop-filter: blur(26px) saturate(150%);
    border: 1px solid rgb(152 251 211 / 0.28);
    box-shadow:
      0 26px 64px -14px rgb(0 0 0 / 0.72),
      inset 0 1px 0 rgb(220 255 238 / 0.2);
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    overflow: hidden;
  }

  .beam-top {
    position: absolute;
    top: 0;
    left: 12%;
    right: 12%;
    height: 1.5px;
    background: linear-gradient(90deg, transparent, rgb(152 251 211 / 0.92), transparent);
    pointer-events: none;
  }

  .qq-head {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  .qq-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 600;
    color: #98fbd3;
    background: rgb(102 220 165 / 0.16);
    border: 1px solid rgb(118 238 184 / 0.34);
  }

  .close-btn {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    color: var(--fg-2);
    background: rgb(255 255 255 / 0.05);
  }

  .close-btn:hover {
    color: var(--fg);
    background: rgb(255 255 255 / 0.12);
  }

  .qq-title {
    margin: 2px 0 4px;
    font-size: 16px;
    font-weight: 700;
    color: var(--fg);
  }

  .qq-sub {
    margin: 0 0 14px;
    font-size: 12px;
    color: var(--fg-3);
  }

  .qr-stage {
    padding: 8px;
    border-radius: 18px;
    background: #f4f8fb;
    box-shadow: 0 12px 28px -10px rgb(0 0 0 / 0.48);
    margin-bottom: 14px;
  }

  .qr-stage img {
    display: block;
    width: 224px;
    height: auto;
    border-radius: 12px;
  }

  .qq-num-row {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px 8px 14px;
    border-radius: 13px;
    background: rgb(6 13 10 / 0.56);
    border: 1px solid rgb(152 251 211 / 0.18);
  }

  .qq-num-row .lbl {
    font-size: 12px;
    color: var(--fg-3);
  }

  .qq-num-row b {
    font-size: 14px;
    color: #98fbd3;
    letter-spacing: 0.03em;
  }

  .copy-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 12px;
    border-radius: 9px;
    font-size: 12px;
    font-weight: 600;
    color: #032616;
    background: linear-gradient(135deg, #98fbd3, #5fd8a0);
  }

  .copy-btn:hover {
    filter: brightness(1.06);
  }

  @keyframes fadeIn {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
</style>
