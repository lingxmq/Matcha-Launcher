<script lang="ts">
  import { tokenizeCommentWithStickers } from './social-stickers';
  import SocialStickerIcon from './SocialStickerIcon.svelte';
  import { openCommunityUserByName } from '../stores/community-account.svelte';

  let {
    text,
    size = 21,
    interactiveMentions = true,
  }: {
    text: string;
    size?: number;
    interactiveMentions?: boolean;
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

{#each tokens as tk, idx (idx)}{#if tk.kind === 'sticker'}<SocialStickerIcon sticker={tk.sticker} {size} />{:else}{#each splitMentions(tk.value) as seg, sIdx (`${idx}-${sIdx}`)}{#if seg.kind === 'mention'}{#if interactiveMentions}<button type="button" class="at-mention clickable" title={`查看 ${seg.value} 的个人主页`} onclick={(e) => { e.stopPropagation(); openCommunityUserByName(seg.value); }}>{seg.value}</button>{:else}<span class="at-mention">{seg.value}</span>{/if}{:else}{seg.value}{/if}{/each}{/if}{/each}

<style>
  .at-mention {
    color: #6ee7b7;
    font-weight: 550;
    padding: 0 3px;
    border-radius: 4px;
    background: rgb(16 185 129 / 0.12);
    font-size: inherit;
    line-height: inherit;
  }
  .at-mention.clickable {
    cursor: pointer;
    transition: background 150ms ease, color 150ms ease;
  }
  .at-mention.clickable:hover {
    color: #ecfdf5;
    background: rgb(16 185 129 / 0.28);
    text-decoration: underline;
  }
</style>
