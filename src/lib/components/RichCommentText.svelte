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

  type Seg = { kind: 'plain'; value: string } | { kind: 'mention'; value: string };

  function splitMentions(raw: string): Seg[] {
    if (!raw.includes('@')) return [{ kind: 'plain', value: raw }];
    const re = /(^|[\s，。！？,.!?:：;；(（\[【])(@[^\s@，。！？,.!?:：;；)）\]】]{2,32})/g;
    const out: Seg[] = [];
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(raw)) !== null) {
      const prefix = m[1] ?? '';
      const mention = m[2] ?? '';
      const mentionStart = m.index + prefix.length;
      if (mentionStart > last) {
        out.push({ kind: 'plain', value: raw.slice(last, mentionStart) });
      }
      out.push({ kind: 'mention', value: mention });
      last = mentionStart + mention.length;
    }
    if (last < raw.length) out.push({ kind: 'plain', value: raw.slice(last) });
    return out.length ? out : [{ kind: 'plain', value: raw }];
  }

  const tokens = $derived(tokenizeCommentWithStickers(text));
</script>

{#each tokens as tk, idx (idx)}{#if tk.kind === 'sticker'}<SocialStickerIcon sticker={tk.sticker} {size} />{:else}{#each splitMentions(tk.value) as seg, sIdx (`${idx}-${sIdx}`)}{#if seg.kind === 'mention'}<span class="at-mention">{seg.value}</span>{:else}{seg.value}{/if}{/each}{/if}{/each}

<style>
  .at-mention {
    color: #6ee7b7;
    font-weight: 550;
    padding: 0 2px;
    border-radius: 4px;
    background: rgb(16 185 129 / 0.12);
  }
</style>
