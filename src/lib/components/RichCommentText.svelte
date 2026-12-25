<script lang="ts">
  import { tokenizeCommentWithStickers } from './social-stickers';
  import SocialStickerIcon from './SocialStickerIcon.svelte';

  let {
    text,
    size = 21,
  }: {
    text: string;
    size?: number;
  } = $props();

  const tokens = $derived(tokenizeCommentWithStickers(text));
</script>

{#each tokens as tk, idx (idx)}{#if tk.kind === 'sticker'}<SocialStickerIcon sticker={tk.sticker} {size} />{:else}{tk.value}{/if}{/each}
