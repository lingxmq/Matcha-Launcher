<script lang="ts">
  // Oopz 同款自有版本升级弹窗（支持软更新随时收起 + 最低兼容版本强更守卫 + 高速直链下载与 SHA-256 指纹核对）
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import Download from '@lucide/svelte/icons/download';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import Copy from '@lucide/svelte/icons/copy';
  import X from '@lucide/svelte/icons/x';
  import { clientUpdate } from '../stores/client-update.svelte';
  import { formatBytes } from '../api/launcher';
  import { browser } from '../browser/browser.svelte';
  import { app } from '../stores/app.svelte';

  const info = $derived(clientUpdate.info);
  const visible = $derived(Boolean(info?.hasUpdate && (clientUpdate.modalOpen || info.forceUpdate)));
  const locked = $derived(Boolean(info?.forceUpdate));

  function dismiss() {
    if (!locked) clientUpdate.modalOpen = false;
  }

  function triggerDownload(url?: string) {
    const target = url || info?.downloadUrl || info?.url;
    if (!target) return;
    browser.open(target);
    if (!locked) clientUpdate.modalOpen = false;
    app.route = 'browser';
  }
</script>

<svelte:window onkeydown={(e) => { if (visible && e.key === 'Escape') dismiss(); }} />

{#if visible && info}
  <div
    class="upd-mask"
    role="presentation"
    onclick={(e) => { if (e.target === e.currentTarget) dismiss(); }}
  >
    <div class="upd-card" role="dialog" aria-modal="true" aria-label="客户端版本更新" tabindex="-1">
      <i class="beam-top" aria-hidden="true"></i>

      <header class="upd-head">
        <div class="badge-row">
          <span class="ver-pill" class:force={locked}>
            <Sparkles size={12} />
            {locked ? '必更兼容升级' : '发现官方新版本'}
          </span>
          <span class="mono ver-num">v{info.current} → <b>v{info.latest}</b></span>
        </div>
        {#if !locked}
          <button class="close-btn" aria-label="稍后更新" onclick={dismiss}><X size={15} /></button>
        {/if}
      </header>

      <h3 class="upd-title">Matcha 社区版 v{info.latest} 现已发布</h3>
      {#if locked}
        <p class="force-tip">
          当前版本（v{info.current}）低于服务端最低兼容协议要求（v{info.minSupportedVersion}），请升级后再继续使用在线社区功能。
        </p>
      {/if}

      {#if info.notes}
        <div class="notes-box">
          <div class="notes-lbl">本次更新内容</div>
          <pre>{info.notes}</pre>
        </div>
      {/if}

      <div class="meta-strip">
        <span class="meta-item">
          <ShieldCheck size={13} />
          官方直连通道（免代理高速更新）
        </span>
        {#if info.fileSizeBytes}
          <span class="mono">{formatBytes(info.fileSizeBytes)}</span>
        {/if}
      </div>

      {#if info.sha256}
        <div class="sha-line">
          <span class="mono">SHA-256: {info.sha256.slice(0, 24)}…</span>
          <button class="copy-sha" onclick={() => app.copyText(info.sha256!, '已复制安装包 SHA-256 校验值')}>
            <Copy size={11} />复制
          </button>
        </div>
      {/if}

      <footer class="upd-foot">
        {#if !locked}
          <button class="btn ghost" onclick={dismiss}>稍后提醒</button>
        {/if}
        {#if info.portableUrl}
          <button class="btn tonal" onclick={() => triggerDownload(info.portableUrl)}>下载便携压缩包</button>
        {/if}
        <button class="btn primary dl-go" onclick={() => triggerDownload(info.downloadUrl || info.url)}>
          <Download size={14} />立即高速下载更新
        </button>
      </footer>
    </div>
  </div>
{/if}

<style>
  .upd-mask {
    position: fixed;
    inset: 0;
    z-index: 120;
    background: rgb(4 10 8 / 0.66);
    backdrop-filter: blur(10px);
    display: grid;
    place-items: center;
    padding: 20px;
  }
  .upd-card {
    position: relative;
    width: min(468px, 94vw);
    padding: 20px 22px 18px;
    border-radius: 22px;
    background: linear-gradient(165deg, rgb(16 30 25 / 0.92), rgb(10 18 15 / 0.96));
    backdrop-filter: blur(28px);
    border: 1px solid rgb(255 255 255 / 0.15);
    box-shadow: 0 28px 64px -16px rgb(0 0 0 / 0.72), inset 0 1px 0 rgb(255 255 255 / 0.18);
    display: flex;
    flex-direction: column;
    gap: 11px;
    animation: modalUnfold 380ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .beam-top {
    position: absolute;
    top: 0;
    left: 12%;
    right: 12%;
    height: 1.5px;
    background: linear-gradient(90deg, transparent, #34d399, #a7f3d0, #34d399, transparent);
  }
  @keyframes modalUnfold {
    from { opacity: 0; transform: translateY(10px) scale(0.97); filter: blur(6px); }
    to { opacity: 1; transform: translateY(0) scale(1); filter: blur(0); }
  }
  .upd-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .badge-row {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .ver-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 22px;
    padding: 0 9px;
    border-radius: 99px;
    font-size: 11.5px;
    font-weight: 600;
    color: #a7f3d0;
    background: rgb(16 185 129 / 0.2);
    border: 1px solid rgb(52 211 153 / 0.38);
  }
  .ver-pill.force {
    color: #fde68a;
    background: rgb(245 158 11 / 0.22);
    border-color: rgb(251 191 36 / 0.45);
  }
  .ver-num {
    font-size: 12px;
    color: rgb(203 213 225 / 0.78);
  }
  .ver-num b {
    color: #6ee7b7;
  }
  .close-btn {
    width: 28px;
    height: 28px;
    border-radius: 9px;
    display: grid;
    place-items: center;
    color: rgb(203 213 225 / 0.72);
  }
  .close-btn:hover {
    background: rgb(255 255 255 / 0.08);
    color: #fff;
  }
  .upd-title {
    margin: 2px 0 0;
    font-size: 17px;
    font-weight: 700;
    color: #f0fdf4;
  }
  .force-tip {
    margin: 0;
    padding: 8px 11px;
    border-radius: 10px;
    font-size: 12px;
    line-height: 1.55;
    color: #fde68a;
    background: rgb(245 158 11 / 0.14);
    border: 1px solid rgb(251 191 36 / 0.28);
  }
  .notes-box {
    padding: 10px 12px;
    border-radius: 13px;
    background: rgb(0 0 0 / 0.28);
    border: 1px solid rgb(255 255 255 / 0.08);
    max-height: 170px;
    overflow-y: auto;
  }
  .notes-lbl {
    font-size: 11px;
    font-weight: 600;
    color: #6ee7b7;
    margin-bottom: 5px;
  }
  .notes-box pre {
    margin: 0;
    white-space: pre-wrap;
    font-family: inherit;
    font-size: 12.5px;
    line-height: 1.65;
    color: #e2e8f0;
  }
  .meta-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11.5px;
    color: #a7f3d0;
  }
  .meta-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .sha-line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 10px;
    border-radius: 9px;
    background: rgb(255 255 255 / 0.04);
    font-size: 11px;
    color: rgb(203 213 225 / 0.75);
  }
  .copy-sha {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    color: #6ee7b7;
  }
  .upd-foot {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 4px;
  }
  .dl-go {
    background: #10b981;
    color: #022c22;
    font-weight: 650;
    border-color: transparent;
  }
  .dl-go:hover {
    background: #34d399;
  }
</style>
