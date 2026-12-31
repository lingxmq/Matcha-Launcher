<script module lang="ts">
  import type { HubModDetail, HubQuery, HubRootComment, HubSearchPage } from '../api/community';
  let cache: {
    query: HubQuery;
    result: HubSearchPage;
    search: string;
    scroll: number;
    detail?: HubModDetail | null;
    comments?: HubRootComment[];
    totalComments?: number;
    detailScroll?: number;
    slideIdx?: number;
  } | null = null;
</script>

<script lang="ts">
  import { onMount, onDestroy, tick } from 'svelte';
  import Search from '@lucide/svelte/icons/search';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import LayoutGrid from '@lucide/svelte/icons/layout-grid';
  import List from '@lucide/svelte/icons/list';
  import Eye from '@lucide/svelte/icons/eye';
  import Download from '@lucide/svelte/icons/download';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Star from '@lucide/svelte/icons/star';
  import Zap from '@lucide/svelte/icons/zap';
  import Link from '@lucide/svelte/icons/link';
  import ImageIcon from '@lucide/svelte/icons/image';
  import Tv from '@lucide/svelte/icons/tv';
  import ThumbsUp from '@lucide/svelte/icons/thumbs-up';
  import Package from '@lucide/svelte/icons/package';
  import CircleCheck from '@lucide/svelte/icons/circle-check';
  import BookOpen from '@lucide/svelte/icons/book-open';
  import Tag from '@lucide/svelte/icons/tag';
  import Check from '@lucide/svelte/icons/check';
  import FolderOpen from '@lucide/svelte/icons/folder-open';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import Copy from '@lucide/svelte/icons/copy';
  import DiscoverTabs from '../components/DiscoverTabs.svelte';
  import CommunityAvatar from '../components/CommunityAvatar.svelte';
  import { openQqGroupModal } from '../components/QqGroupModal.svelte';
  import EmojiPicker from '../components/EmojiPicker.svelte';
  import RichCommentText from '../components/RichCommentText.svelte';
  import { stripRawWindowsEmojiPrefix } from '../components/social-stickers';
  import '../styles/discover.css';
  import {
    DEFAULT_HUB_PAGE_SIZE,
    MAX_HUB_PAGE_SIZE,
    MIN_HUB_PAGE_SIZE,
    OFFICIAL_QQ_GROUP,
    browseCommunityMods,
    fetchCommunityModDetail,
    fetchModComments,
    fetchModDownloadPlan,
    postModComment,
    recoverCoverOnProxyError,
    requestDownloadTicket,
    submitCommunityMapRequest,
    toggleCommentLike,
    toggleModFavorite,
    voteModTag,
    type MapRequestSubmitResult,
  } from '../api/community';
  import {
    communityAccount,
    initCommunityAccount,
    openCommunityUserByName,
    openCommunityUserProfile,
    refreshUnreadNotifications,
  } from '../stores/community-account.svelte';
  import { app, mib } from '../stores/app.svelte';
  import {
    formatRouteSpeed,
    globalNetworkRoute,
    probeGlobalNetworkRoute,
    type NetworkRoutePolicy,
  } from '../stores/network-route.svelte';
  import { api } from '../api';
  import { desktop, errorText } from '../api/bridge';
  import type { ModTask } from '../types';

  const SORTS: [HubQuery['sort_by'], string][] = [
    ['hot_score', '近期综合最热'],
    ['rank_score', '玩家真实口碑榜'],
    ['valid_download_count', '最多玩家下载'],
  ];

  const STANDARD_VERDICT_TAGS = ['神图', '夯爆了', '顶级', '人上人', 'NPC', '拉完了', '水图', '坑图', 'cjb图'] as const;

  const MAP_THEMES: readonly [string, string][] = [
    ['all', '全部地图'],
    ['city', '写实城市'],
    ['wild', '荒野废土'],
    ['scifi', '科幻设施'],
    ['horror', '恐怖怪核'],
    ['crossover', 'IP联动'],
    ['cn', '国产精品'],
  ];

  const CHIPS: [string, string][] = [
    ['', '全部'],
    ['zh', '自带汉化'],
    ['nodep', '零前置直装'],
    ['神图', '神图'],
    ['夯爆了', '夯爆了'],
    ['顶级', '顶级'],
    ['人上人', '人上人'],
    ['NPC', 'NPC'],
    ['拉完了', '拉完了'],
    ['水图', '水图'],
    ['坑图', '坑图'],
    ['cjb图', 'cjb图'],
    ['硬核机关', '硬核机关'],
    ['恐怖解谜', '恐怖解谜'],
    ['30分钟短图', '30分钟爽图'],
  ];

  const PAGE_SIZE_PRESETS = [12, 24, 36, 48] as const;
  const VIEW_MODE_KEY = 'matcha.community.viewMode';
  const PAGE_SIZE_KEY = 'matcha.community.pageSize';

  function loadInitialViewMode(): 'grid' | 'row' {
    try {
      return localStorage.getItem(VIEW_MODE_KEY) === 'row' ? 'row' : 'grid';
    } catch {
      return 'grid';
    }
  }

  function clampPageSize(val: number): number {
    if (!Number.isFinite(val)) return DEFAULT_HUB_PAGE_SIZE;
    return Math.min(MAX_HUB_PAGE_SIZE, Math.max(MIN_HUB_PAGE_SIZE, Math.trunc(val)));
  }

  function loadInitialPageSize(): number {
    try {
      const raw = Number(localStorage.getItem(PAGE_SIZE_KEY));
      return Number.isFinite(raw) && raw > 0 ? clampPageSize(raw) : DEFAULT_HUB_PAGE_SIZE;
    } catch {
      return DEFAULT_HUB_PAGE_SIZE;
    }
  }

  const initialPageSize = cache?.query?.page_size ?? loadInitialPageSize();
  let viewMode = $state<'grid' | 'row'>(loadInitialViewMode());
  let customPageSizeEditing = $state(!(PAGE_SIZE_PRESETS as readonly number[]).includes(initialPageSize));
  let customPageSizeDraft = $state(String(initialPageSize));
  let detailRefreshing = $state(false);

  let search = $state(cache?.search ?? '');

  /* ---------- 玩家求图 / Steam 创意工坊链接一键提交收录 (v1.0.9) ---------- */
  let mapRequestInput = $state('');
  let mapRequestNote = $state('');
  let mapRequestSubmitting = $state(false);
  let mapRequestResult = $state<MapRequestSubmitResult | null>(null);
  let mapRequestMsg = $state('');

  const WORKSHOP_URL_RE = /steamcommunity\.com\/sharedfiles\/filedetails\/\?[^\s]*?\bid=(\d{6,15})/i;
  const WORKSHOP_PURE_ID_RE = /^\d{7,15}$/;

  function extractWorkshopId(raw: string): string | null {
    const trimmed = raw.trim();
    const m = trimmed.match(WORKSHOP_URL_RE);
    if (m) return m[1];
    if (WORKSHOP_PURE_ID_RE.test(trimmed)) return trimmed;
    return null;
  }

  const detectedRequestWorkshopId = $derived(extractWorkshopId(mapRequestInput || search));

  function openMapRequestModal() {
    if (!mapRequestInput.trim() && search.trim()) {
      mapRequestInput = search.trim();
    }
    mapRequestResult = null;
    mapRequestMsg = '';
    activeModal = 'map_request';
  }

  async function handleSubmitMapRequest(e?: Event) {
    e?.preventDefault();
    const raw = (mapRequestInput || search).trim();
    if (!raw) {
      app.toast('请输入想玩的地图名或粘贴 Steam 创意工坊链接');
      return;
    }
    if (mapRequestSubmitting) return;
    mapRequestSubmitting = true;
    mapRequestResult = null;
    mapRequestMsg = '';
    try {
      const res = await submitCommunityMapRequest(raw, mapRequestNote);
      mapRequestResult = res.data;
      mapRequestMsg = res.msg;
      app.toast(res.msg);
    } catch (err) {
      app.toast(errorText(err));
    } finally {
      mapRequestSubmitting = false;
    }
  }
  let query = $state<HubQuery>(
    cache?.query ?? {
      q: '',
      category: 'map',
      map_kind: 'all',
      tag: '',
      sort_by: 'hot_score',
      page: 1,
      page_size: initialPageSize,
    },
  );
  const mapKind = $derived(((query.map_kind as string) || 'all'));
  const activeChip = $derived(
    query.has_chinese ? 'zh' : query.no_dependency ? 'nodep' : query.tag || '',
  );
  let result = $state<HubSearchPage | null>(cache?.result ?? null);
  let loading = $state(false);
  let error = $state('');
  let fresh = $state(false);
  let scroller = $state<HTMLDivElement>();
  let seq = 0;

  /* ---------- Detail & Carousel State ---------- */
  let detail = $state<HubModDetail | null>(cache?.detail ?? null);
  let detailLoading = $state(false);
  let detailScrollEl = $state<HTMLDivElement>();
  let topComposerEl = $state<HTMLDivElement>();
  let showStickyBottomComposer = $state(false);
  let stickyFocused = $state(false);

  let slideIdx = $state(cache?.slideIdx ?? 0);
  let mediaMode = $state<'art' | 'bvid'>('art');
  let lightboxOpen = $state(false);
  let selectedVerIdx = $state(0);

  /* ---------- Bilibili Dual-Box Comment Architecture ----------
     1. Main Composer (Top default + Bottom sticky when scrolled past top): ONLY posts new root comments (`mainCommentText`).
     2. Inline Thread Reply Box (expands right under the specific root comment thread): ONLY replies to `@targetName` (`inlineReplyText`).
  ---------------------------------------------------------------- */
  let comments = $state<HubRootComment[]>(cache?.comments ?? []);
  let totalComments = $state(cache?.totalComments ?? 0);
  let commentSort = $state<'hot' | 'latest'>('hot');

  let mainCommentText = $state('');
  let topMainInputEl = $state<HTMLTextAreaElement>();
  let bottomMainInputEl = $state<HTMLTextAreaElement>();

  let inlineReplyTarget = $state<{ rootId: number; targetName: string; isSubReply: boolean } | null>(null);
  let inlineReplyText = $state('');
  let inlineReplyInputEl = $state<HTMLTextAreaElement>();

  let expandedReplies = $state<Record<number, boolean>>({});
  let postingComment = $state(false);
  let highlightedCommentId = $state<number | null>(null);
  let highlightTimer: ReturnType<typeof setTimeout> | null = null;

  /* ---------- 8-Thread Range Speed Benchmark & Map Request Modal ---------- */
  let activeModal = $state<'speed_bench' | 'map_request' | null>(null);

  let requestingModIds = $state<Record<number, boolean>>({});
  let bench = $state({
    running: false,
    modId: 209,
    probeMb: 16 as 8 | 16 | 32,
    threads: [0, 0, 0, 0, 0, 0, 0, 0],
    overallPct: 0,
    speedMBps: 0,
    ticketMs: 0,
    ttfbMs: 0,
    elapsedSec: 0,
    statusText: '就绪：直连香港生产节点进行 8 路并发 HTTP 206 Range 吞吐测速（不计入下载量）',
  });

  /** 按 modId 聚合当前启动器原生下载队列中的任务状态 */
  const communityTasksByMod = $derived.by(() => {
    const map: Record<number, ModTask> = {};
    for (const t of app.tasks) {
      if (t.kind === 'download' && t.source === 'community' && t.sourceId) {
        const id = Number(t.sourceId);
        if (!Number.isFinite(id)) continue;
        const prev = map[id];
        if (!prev || t.updatedAt >= prev.updatedAt) {
          map[id] = t;
        }
      }
    }
    return map;
  });

  const slides = $derived(detail?.previews?.length ? detail.previews.slice(0, 5) : []);
  const curSlide = $derived(slides.length ? slides[Math.min(slideIdx, slides.length - 1)] : null);

  /* Watch scroll position of detailScrollEl relative to topComposerEl (Bilibili sticky bottom composer trigger) */
  function updateStickyComposerVisibility() {
    if (!detailScrollEl || !topComposerEl) {
      showStickyBottomComposer = false;
      return;
    }
    const scrollRect = detailScrollEl.getBoundingClientRect();
    const topBoxRect = topComposerEl.getBoundingClientRect();
    // Show sticky bottom bar as soon as the top default composer scrolls completely above the viewport top edge
    showStickyBottomComposer = topBoxRect.bottom < scrollRect.top + 8;
  }

  function insertEmojiIntoMain(emoji: string, source: 'top' | 'bottom') {
    const el = source === 'bottom' ? bottomMainInputEl : topMainInputEl;
    if (!el) {
      mainCommentText += emoji;
      return;
    }
    const start = el.selectionStart ?? mainCommentText.length;
    const end = el.selectionEnd ?? mainCommentText.length;
    mainCommentText = mainCommentText.slice(0, start) + emoji + mainCommentText.slice(end);
    const nextPos = start + emoji.length;
    void tick().then(() => {
      el.focus({ preventScroll: true });
      el.setSelectionRange(nextPos, nextPos);
    });
  }

  function insertEmojiIntoInlineReply(emoji: string) {
    const el = inlineReplyInputEl;
    if (!el) {
      inlineReplyText += emoji;
      return;
    }
    const start = el.selectionStart ?? inlineReplyText.length;
    const end = el.selectionEnd ?? inlineReplyText.length;
    inlineReplyText = inlineReplyText.slice(0, start) + emoji + inlineReplyText.slice(end);
    const nextPos = start + emoji.length;
    void tick().then(() => {
      el.focus({ preventScroll: true });
      el.setSelectionRange(nextPos, nextPos);
    });
  }

  function toggleInlineReply(rootId: number, targetName: string, isSubReply = false) {
    if (
      inlineReplyTarget &&
      inlineReplyTarget.rootId === rootId &&
      inlineReplyTarget.targetName === targetName &&
      inlineReplyTarget.isSubReply === isSubReply
    ) {
      inlineReplyTarget = null;
      return;
    }
    inlineReplyTarget = { rootId, targetName, isSubReply };
    inlineReplyText = '';
    void tick().then(() => {
      inlineReplyInputEl?.focus({ preventScroll: true });
    });
  }

  const currentPageSize = $derived(clampPageSize(query.page_size ?? DEFAULT_HUB_PAGE_SIZE));
  const totalPages = $derived(
    result ? Math.max(1, Math.ceil((result.total || 0) / Math.max(1, result.page_size || currentPageSize))) : 1,
  );

  function setViewMode(next: 'grid' | 'row') {
    viewMode = next;
    try {
      localStorage.setItem(VIEW_MODE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }

  function applyPageSize(nextRaw: number, notifyClamp = false) {
    const clamped = clampPageSize(nextRaw);
    if (notifyClamp && Number.isFinite(nextRaw) && Math.trunc(nextRaw) !== clamped) {
      app.toast(`每页展示数量已自动限制在 ${MIN_HUB_PAGE_SIZE} ~ ${MAX_HUB_PAGE_SIZE} 张之间`);
    }
    customPageSizeDraft = String(clamped);
    customPageSizeEditing = !(PAGE_SIZE_PRESETS as readonly number[]).includes(clamped);
    try {
      localStorage.setItem(PAGE_SIZE_KEY, String(clamped));
    } catch {
      // ignore storage errors
    }
    if (clamped !== query.page_size || query.page !== 1) {
      void browse({ page_size: clamped, page: 1 });
    }
  }

  function handlePageSizeSelect(val: string) {
    if (val === 'custom') {
      customPageSizeEditing = true;
      customPageSizeDraft = String(currentPageSize);
      return;
    }
    customPageSizeEditing = false;
    applyPageSize(Number(val), false);
  }

  function commitCustomPageSize() {
    const parsed = Number(customPageSizeDraft.trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      customPageSizeDraft = String(currentPageSize);
      return;
    }
    applyPageSize(parsed, true);
  }

  async function refreshList() {
    if (loading) return;
    await browse({}, true);
  }

  async function refreshCurrentDetail() {
    if (!detail || detailRefreshing) return;
    detailRefreshing = true;
    try {
      const [d, c] = await Promise.all([
        fetchCommunityModDetail(detail.id),
        fetchModComments(detail.id, commentSort),
      ]);
      detail = d;
      comments = c.items;
      totalComments = c.total_count;
      app.toast('已刷新最新地图数据与评论');
    } catch (e) {
      app.toast(errorText(e));
    } finally {
      detailRefreshing = false;
    }
  }

  async function browse(change: Partial<HubQuery> = {}, preserveScroll = false) {
    const id = ++seq;
    const pageChanged = !preserveScroll && change.page !== undefined && change.page !== query.page;
    query = { ...query, page_size: query.page_size ?? currentPageSize, ...change };
    loading = true;
    error = '';
    try {
      const data = await browseCommunityMods(query);
      if (id === seq) {
        result = data;
        fresh = !preserveScroll;
        if (!data.items.length) {
          mapRequestInput = (query.q || search || '').trim();
          mapRequestResult = null;
          mapRequestMsg = '';
        }
        if (pageChanged) {
          void tick().then(() => scroller?.scrollTo({ top: 0, behavior: 'smooth' }));
        }
      }
    } catch (e) {
      if (id === seq) error = errorText(e);
    } finally {
      if (id === seq) loading = false;
    }
  }

  function pickKind(k: string) {
    void browse({ map_kind: k as HubQuery['map_kind'], page: 1 });
  }

  function pickChip(code: string) {
    const nextChip = code === '' ? '' : activeChip === code ? '' : code;
    const isTag = nextChip !== '' && !['zh', 'nodep'].includes(nextChip);
    void browse({
      page: 1,
      has_chinese: nextChip === 'zh' ? true : undefined,
      no_dependency: nextChip === 'nodep' ? true : undefined,
      tag: isTag ? nextChip : '',
    });
  }

  async function openDetail(modId: number) {
    const savedTop = scroller?.scrollTop ?? 0;
    if (result) {
      cache = { query: $state.snapshot(query), result: $state.snapshot(result) as HubSearchPage, search, scroll: savedTop };
    }
    detailLoading = true;
    slideIdx = 0;
    mediaMode = 'art';
    selectedVerIdx = 0;
    inlineReplyTarget = null;
    inlineReplyText = '';
    showStickyBottomComposer = false;
    stickyFocused = false;
    try {
      const [d, c] = await Promise.all([fetchCommunityModDetail(modId), fetchModComments(modId, commentSort)]);
      detail = d;
      comments = c.items;
      totalComments = c.total_count;
      void tick().then(() => detailScrollEl?.scrollTo({ top: 0 }));
    } catch (e) {
      app.toast(errorText(e));
    } finally {
      detailLoading = false;
    }
  }

  function closeDetail() {
    detail = null;
    lightboxOpen = false;
    inlineReplyTarget = null;
    showStickyBottomComposer = false;
    if (cache) {
      cache.detail = null;
      cache.comments = [];
      cache.totalComments = 0;
      cache.detailScroll = 0;
    }
    const restoreTop = cache?.scroll ?? 0;
    void tick().then(() => scroller?.scrollTo({ top: restoreTop }));
  }

  function stepSlide(delta: number) {
    if (slides.length <= 1) return;
    slideIdx = (slideIdx + delta + slides.length) % slides.length;
  }

  async function handleToggleFavorite() {
    if (!detail) return;
    if (!communityAccount.user) {
      app.toast('请先点击右上角登录社区账号后再收藏地图');
      app.route = 'account';
      return;
    }
    try {
      const res = await toggleModFavorite(detail.id);
      detail.is_favorited = res.data.favorited;
      void initCommunityAccount(true);
      app.toast(res.msg);
    } catch (e) {
      app.toast(errorText(e));
    }
  }

  const mergedTagVotes = $derived.by(() => {
    if (!detail) return [];
    const raw = detail.tag_votes_detail ?? [];
    const byTag = new Map(raw.map((tv) => [stripRawWindowsEmojiPrefix(tv.tag), tv]));
    const out: { tag: string; count: number; voted: boolean; verdictKind: 'god' | 'water' | 'pit' | 'cjb' | null }[] = [];
    const seen = new Set<string>();
    const verdictMap: Record<string, 'god' | 'water' | 'pit' | 'cjb'> = {
      神图: 'god',
      夯爆了: 'god',
      顶级: 'god',
      人上人: 'water',
      水图: 'water',
      NPC: 'pit',
      坑图: 'pit',
      拉完了: 'cjb',
      cjb图: 'cjb',
    };
    for (const vt of STANDARD_VERDICT_TAGS) {
      const hit = byTag.get(vt);
      seen.add(vt);
      out.push({
        tag: vt,
        count: hit?.count ?? 0,
        voted: Boolean(hit?.voted),
        verdictKind: verdictMap[vt],
      });
    }
    for (const tv of raw) {
      const clean = stripRawWindowsEmojiPrefix(tv.tag);
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      out.push({
        tag: tv.tag,
        count: tv.count ?? 0,
        voted: Boolean(tv.voted),
        verdictKind: verdictMap[clean] ?? null,
      });
    }
    return out;
  });

  async function handleVoteTag(tag: string) {
    if (!detail) return;
    if (!communityAccount.user) {
      app.toast('请先点击右上角登录社区账号后再点亮地图印象');
      app.route = 'account';
      return;
    }
    try {
      detail.tag_votes_detail = await voteModTag(detail.id, tag);
    } catch (e) {
      app.toast(errorText(e));
    }
  }

  async function changeCommentSort(next: 'hot' | 'latest') {
    if (!detail || commentSort === next) return;
    commentSort = next;
    try {
      const c = await fetchModComments(detail.id, commentSort);
      comments = c.items;
      totalComments = c.total_count;
    } catch (e) {
      app.toast(errorText(e));
    }
  }

  /* Submit a NEW Root Comment (from Top Main Composer OR Bottom Sticky Main Composer) */
  async function submitMainRootComment() {
    if (!detail || postingComment) return;
    if (!communityAccount.user) {
      app.toast('请先登录社区账号后发表评论');
      app.route = 'account';
      return;
    }
    const text = mainCommentText.trim();
    if (!text) {
      app.toast('请输入评论内容');
      return;
    }
    postingComment = true;
    try {
      await postModComment(detail.id, { content: text });
      mainCommentText = '';
      stickyFocused = false;
      const c = await fetchModComments(detail.id, commentSort);
      comments = c.items;
      totalComments = c.total_count;
      void initCommunityAccount(true);
      void refreshUnreadNotifications();
      app.toast('评论已发布');
    } catch (e) {
      app.toast(errorText(e));
    } finally {
      postingComment = false;
    }
  }

  /* Submit an Inline Thread Reply (strictly inside that root comment's floor!) */
  async function submitInlineReply() {
    if (!detail || !inlineReplyTarget || postingComment) return;
    if (!communityAccount.user) {
      app.toast('请先登录社区账号后参与回复');
      app.route = 'account';
      return;
    }
    const text = inlineReplyText.trim();
    if (!text) {
      app.toast('请输入回复内容');
      inlineReplyInputEl?.focus({ preventScroll: true });
      return;
    }
    const target = inlineReplyTarget;
    postingComment = true;
    try {
      await postModComment(detail.id, {
        content: text,
        root_id: target.rootId,
        reply_to: target.isSubReply ? target.targetName : undefined,
      });
      expandedReplies[target.rootId] = true;
      inlineReplyText = '';
      inlineReplyTarget = null;
      const c = await fetchModComments(detail.id, commentSort);
      comments = c.items;
      totalComments = c.total_count;
      void initCommunityAccount(true);
      void refreshUnreadNotifications();
      app.toast('回复已发布');
    } catch (e) {
      app.toast(errorText(e));
    } finally {
      postingComment = false;
    }
  }

  async function handleLikeComment(cm: HubRootComment) {
    try {
      const res = await toggleCommentLike(cm.id);
      cm.viewer_liked = res.liked;
      cm.like_count = res.like_count;
      void refreshUnreadNotifications();
    } catch (e) {
      app.toast(errorText(e));
    }
  }

  async function openCommunityDownloadsFolder() {
    if (!desktop) {
      app.toast('请在 Matcha 桌面客户端中打开本地下载目录');
      return;
    }
    try {
      const { path } = await api.communityDownloadsDir();
      await app.reveal(path);
    } catch (e) {
      app.toast(errorText(e));
    }
  }

  /** 真正从生产服务器下载地图包（含自动递归展平的必装共享前置树）到本地文件夹并自动导入启用至 Mod 库 */
  async function downloadMapToFolder(modId: number, versionId?: number) {
    if (requestingModIds[modId]) return;
    const existing = communityTasksByMod[modId];
    if (existing && ['queued', 'running', 'verifying'].includes(existing.state)) {
      app.downloadsOpen = true;
      return;
    }
    const targetMod = detail?.id === modId ? detail : result?.items.find((x) => x.id === modId);
    const titleZh = targetMod?.title_zh ?? `地图 #${modId}`;

    requestingModIds[modId] = true;
    try {
      const plan = await fetchModDownloadPlan(modId, versionId).catch(() => null);
      let depQueuedCount = 0;
      let externalDepTitles: string[] = [];

      if (desktop && plan?.required_dependencies?.length) {
        for (const dep of plan.required_dependencies) {
          if (dep.dep_mod_id && dep.dep_mod_id !== modId) {
            const depTask = communityTasksByMod[dep.dep_mod_id];
            if (depTask && ['queued', 'running', 'verifying', 'done'].includes(depTask.state)) continue;
            try {
              const depTicket = await requestDownloadTicket(dep.dep_mod_id, {
                versionId: dep.latest_version_id ?? undefined,
                benchmark: false,
              });
              const depVer = depTicket.version_name ? ` ${depTicket.version_name}` : '';
              await api.communityDownload({
                id: String(dep.dep_mod_id),
                title: `[必装前置] 《${dep.dep_title}》${depVer}`,
                mapTitle: dep.dep_title,
                downloadUrl: depTicket.download_url,
                downloadUrlAlt: depTicket.download_url_alt,
                fileName: depTicket.file_name,
                expectedSize: depTicket.file_size_bytes,
                sha256: depTicket.sha256 || '',
                pageUrl: `https://matchamods.com/maps/${dep.dep_mod_id}`,
              });
              depQueuedCount += 1;
            } catch {
              externalDepTitles.push(dep.dep_title);
            }
          } else if (!dep.dep_mod_id && dep.dep_title) {
            externalDepTitles.push(dep.dep_title);
          }
        }
      }

      const ticket = await requestDownloadTicket(modId, { versionId, benchmark: false });
      if (!desktop) {
        window.open(ticket.download_url, '_blank', 'noopener');
        return;
      }
      const verSuffix = ticket.version_name ? ` ${ticket.version_name}` : '';
      await api.communityDownload({
        id: String(modId),
        title: `《${titleZh}》${verSuffix}`,
        mapTitle: titleZh,
        downloadUrl: ticket.download_url,
        downloadUrlAlt: ticket.download_url_alt,
        fileName: ticket.file_name,
        expectedSize: ticket.file_size_bytes,
        sha256: ticket.sha256 || '',
        pageUrl: `https://matchamods.com/maps/${modId}`,
      });
      if (detail?.id === modId && ticket.counted_as_valid_download) {
        detail.valid_download_count += 1;
      }
      const listHit = result?.items.find((x) => x.id === modId);
      if (listHit && ticket.counted_as_valid_download) {
        listHit.valid_download_count += 1;
      }
      app.downloadsOpen = true;
      const depMsg = depQueuedCount > 0 ? `（已自动连带队列 ${depQueuedCount} 个必装前置包）` : '';
      const extMsg = externalDepTitles.length > 0 ? `；注意还需创意工坊订阅前置：${externalDepTitles.join('、')}` : '';
      app.toast(`已开始下载《${titleZh}》${depMsg}，支持分片断点续传并自动导入 Mod 库${extMsg}`);
    } catch (e) {
      app.toast(errorText(e));
    } finally {
      delete requestingModIds[modId];
    }
  }

  function openSpeedBenchModal() {
    const items = result?.items ?? [];
    if (items.length > 0 && !items.some((m) => m.id === bench.modId)) {
      bench.modId = items[0].id;
    }
    activeModal = 'speed_bench';
  }

  /** 列表顶栏唯一测速入口：只读 8 线程 HTTP 206 Range 探测生产服务器真实吞吐（桌面端直走 Node 智能双路下载引擎，免浏览器 CORS 限制，不计入下载量） */
  async function runProductionSpeedBench(modId: number) {
    if (bench.running) return;
    const targetMod = result?.items.find((x) => x.id === modId) ?? detail;
    const title = targetMod?.title_zh ?? `地图 #${modId}`;

    bench.modId = modId;
    bench.running = true;
    bench.threads = [0, 0, 0, 0, 0, 0, 0, 0];
    bench.overallPct = 0;
    bench.speedMBps = 0;
    bench.ticketMs = 0;
    bench.ttfbMs = 0;
    bench.elapsedSec = 0;
    bench.statusText = `正在请求《${title}》生产节点测速凭证…`;

    let timer: ReturnType<typeof setInterval> | null = null;
    try {
      const t0 = performance.now();
      const ticket = await requestDownloadTicket(modId, { benchmark: true });
      bench.ticketMs = Number((performance.now() - t0).toFixed(1));

      const maxProbeBytes = bench.probeMb * 1024 * 1024;
      const totalBytes = Math.min(ticket.file_size_bytes, maxProbeBytes);
      const threadCount = 8;
      const partSize = Math.ceil(totalBytes / threadCount);
      const loaded = [0, 0, 0, 0, 0, 0, 0, 0];
      let gotFirstByte = false;
      let usedRouteLabel = '';
      const dlStart = performance.now();
      bench.statusText = `签票 ${bench.ticketMs} ms，正在拉取 ${mib(totalBytes)} 真实 8 路分段数据…`;

      timer = setInterval(() => {
        const sum = loaded.reduce((a, b) => a + b, 0);
        const pct = Math.min(99, Math.floor((sum / totalBytes) * 100));
        const sec = Math.max(0.05, (performance.now() - dlStart) / 1000);
        bench.overallPct = pct;
        bench.elapsedSec = Number(sec.toFixed(2));
        bench.speedMBps = Number((sum / 1048576 / sec).toFixed(2));
      }, 100);

      await Promise.all(
        Array.from({ length: threadCount }, async (_, idx) => {
          const start = idx * partSize;
          const end = Math.min(totalBytes - 1, (idx + 1) * partSize - 1);
          if (start > end) {
            bench.threads[idx] = 100;
            return;
          }
          const segLen = end - start + 1;
          if (desktop) {
            // 按 512 KiB 子块在 Node 智能下载引擎内流式推进，实时刷新 8 条进度条且无 WebView2 CORS 限制
            const stepBytes = 512 * 1024;
            let rec = 0;
            for (let subStart = start; subStart <= end; subStart += stepBytes) {
              const subEnd = Math.min(end, subStart + stepBytes - 1);
              let res;
              try {
                res = await api.communityRangeProbe({ url: ticket.download_url, start: subStart, end: subEnd });
              } catch (primaryErr) {
                if (ticket.download_url_alt) {
                  res = await api.communityRangeProbe({ url: ticket.download_url_alt, start: subStart, end: subEnd });
                } else {
                  throw primaryErr;
                }
              }
              if (!gotFirstByte) {
                gotFirstByte = true;
                bench.ttfbMs = res.ttfbMs;
                usedRouteLabel = res.route === 'proxy' ? ' · 代理加速通道' : ' · 国内直连通道';
              }
              rec += res.bytes;
              loaded[idx] = rec;
              bench.threads[idx] = Math.min(100, Math.floor((rec / segLen) * 100));
            }
          } else {
            const resp = await fetch(ticket.download_url, { headers: { Range: `bytes=${start}-${end}` } });
            if (resp.status !== 206 && resp.status !== 200) throw new Error(`HTTP ${resp.status}`);
            if (!gotFirstByte) {
              gotFirstByte = true;
              bench.ttfbMs = Number((performance.now() - dlStart).toFixed(1));
            }
            const reader = resp.body!.getReader();
            let rec = 0;
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              rec += value.byteLength;
              loaded[idx] = rec;
              bench.threads[idx] = Math.min(100, Math.floor((rec / segLen) * 100));
            }
          }
        }),
      );

      if (timer) clearInterval(timer);
      const sec = Math.max(0.01, (performance.now() - dlStart) / 1000);
      bench.elapsedSec = Number(sec.toFixed(2));
      bench.speedMBps = Number((totalBytes / 1048576 / sec).toFixed(2));
      bench.overallPct = 100;
      bench.threads = [100, 100, 100, 100, 100, 100, 100, 100];
      bench.running = false;
      bench.statusText = `测速完成：8 线程实测均速 ${bench.speedMBps} MiB/s（首包 ${bench.ttfbMs} ms，总耗时 ${bench.elapsedSec}s${usedRouteLabel}）`;
    } catch (e) {
      if (timer) clearInterval(timer);
      bench.running = false;
      bench.statusText = `测速失败：${errorText(e)}`;
      app.toast(errorText(e));
    }
  }

  $effect(() => {
    const pendingId = communityAccount.pendingOpenModId;
    if (pendingId) {
      communityAccount.pendingOpenModId = null;
      void openDetail(pendingId);
    }
  });

  $effect(() => {
    const jump = communityAccount.pendingCommentJump;
    if (!jump) return;
    communityAccount.pendingCommentJump = null;
    void (async () => {
      await openDetail(jump.modId);
      if (jump.rootCommentId) {
        expandedReplies[jump.rootCommentId] = true;
      }
      if (jump.commentId) {
        highlightedCommentId = jump.commentId;
        if (highlightTimer) clearTimeout(highlightTimer);
        highlightTimer = setTimeout(() => {
          highlightedCommentId = null;
        }, 3800);
        await tick();
        const el = detailScrollEl?.querySelector<HTMLElement>(`[data-comment-id="${jump.commentId}"]`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    })();
  });

  onMount(() => {
    if (cache) {
      if (detail && cache.detailScroll) {
        const dTop = cache.detailScroll;
        void tick().then(() => {
          detailScrollEl?.scrollTo({ top: dTop });
          updateStickyComposerVisibility();
        });
      } else {
        const top = cache.scroll;
        void tick().then(() => scroller?.scrollTo({ top }));
      }
    } else {
      void browse();
    }
  });

  onDestroy(() => {
    seq++;
    if (highlightTimer) clearTimeout(highlightTimer);
    if (result) {
      cache = {
        query: $state.snapshot(query),
        result: $state.snapshot(result) as HubSearchPage,
        search,
        scroll: detail ? (cache?.scroll ?? 0) : (scroller?.scrollTop ?? 0),
        detail: detail ? ($state.snapshot(detail) as HubModDetail) : null,
        comments: detail ? ($state.snapshot(comments) as HubRootComment[]) : [],
        totalComments: detail ? totalComments : 0,
        detailScroll: detail ? (detailScrollEl?.scrollTop ?? 0) : 0,
        slideIdx: detail ? slideIdx : 0,
      };
    }
  });

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      if (lightboxOpen) lightboxOpen = false;
      else if (activeModal) activeModal = null;
      else if (inlineReplyTarget) inlineReplyTarget = null;
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && detail && mediaMode === 'art') {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && slides.length > 1) {
        e.preventDefault();
        stepSlide(e.key === 'ArrowRight' ? 1 : -1);
      }
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="hub discover">
  <DiscoverTabs />

  {#if detail}
    {@const ver = detail.versions[selectedVerIdx] ?? detail.versions[0]}
    {@const dlTask = communityTasksByMod[detail.id]}
    {@const dlPct = dlTask && dlTask.total ? Math.floor((dlTask.done / dlTask.total) * 100) : null}
    <div class="hub-detail-scroll" bind:this={detailScrollEl} onscroll={updateStickyComposerVisibility}>
      <div class="detail-top-actions">
        <button type="button" class="back-link" onclick={closeDetail}>
          <ArrowLeft size={15} />返回地图列表
        </button>
        <div style="display:flex;gap:8px;">
          <button
            type="button"
            class="btn sm ghost"
            disabled={detailRefreshing}
            onclick={refreshCurrentDetail}
            title="刷新当前地图最新数据、印象票数与评论"
          >
            <RefreshCw size={13} class={detailRefreshing ? 'spin' : ''} />刷新
          </button>
          <button type="button" class="btn sm" class:primary={detail.is_favorited} onclick={handleToggleFavorite}>
            <Star size={13} />{detail.is_favorited ? '已收藏' : '收藏地图'}
          </button>
        </div>
      </div>

      <div class="hero-two-col">
        <!-- 左侧：地图预览 1~5 张静态轮播（默认第 1 张 VPK 原生选图封面） -->
        <div class="media-card">
          <div class="viewport">
            {#if mediaMode === 'bvid' && detail.preview_bvid}
              <iframe
                src="https://player.bilibili.com/player.html?bvid={encodeURIComponent(detail.preview_bvid)}&high_quality=1&danmaku=0&autoplay=0"
                sandbox="allow-scripts allow-same-origin allow-presentation"
                allowfullscreen
                title="B站实机演示"
              ></iframe>
            {:else if curSlide}
              <button type="button" class="slide-zoom-btn" onclick={() => (lightboxOpen = true)} title="点击放大查看高清预览">
                <img class="main-slide" src={curSlide.url} alt={curSlide.caption} decoding="async" onerror={recoverCoverOnProxyError} />
              </button>
              {#if slides.length > 1}
                <button type="button" class="nav-arrow left" onclick={() => stepSlide(-1)} aria-label="上一张">‹</button>
                <button type="button" class="nav-arrow right" onclick={() => stepSlide(1)} aria-label="下一张">›</button>
              {/if}
              <span class="slide-caption">{curSlide.caption} · {slideIdx + 1} / {slides.length}</span>
            {/if}
          </div>

          {#if mediaMode === 'art' && slides.length > 1}
            <div class="thumbs-strip">
              {#each slides as s, i (s.url)}
                <button
                  type="button"
                  class="thumb-btn"
                  class:on={i === slideIdx}
                  onclick={() => (slideIdx = i)}
                  title={s.caption}
                >
                  <img src={s.url} alt={s.caption} decoding="async" onerror={recoverCoverOnProxyError} />
                </button>
              {/each}
            </div>
          {/if}

          <div class="media-footer">
            {#if detail.preview_bvid}
              <div class="seg">
                <button type="button" class:on={mediaMode === 'art'} onclick={() => (mediaMode = 'art')}>
                  <ImageIcon size={13} />地图预览 ({slides.length})
                </button>
                <button type="button" class:on={mediaMode === 'bvid'} onclick={() => (mediaMode = 'bvid')}>
                  <Tv size={13} />B站演示 ({detail.preview_bvid})
                </button>
              </div>
            {:else}
              <span class="ic-inline" style="font-weight:500;">
                <ImageIcon size={14} style="color:var(--md-primary);" />地图预览 <span class="muted">· 共 {slides.length} 张 VPK 原生截图</span>
              </span>
            {/if}
            <span class="muted">首图自动读取游戏选图封面</span>
          </div>
        </div>

        <!-- 右侧：核心信息、前置检查与一键多线程下载 -->
        <div class="info-col">
          <div class="tags-head">
            <span class="pill-emerald">{detail.hosting_label ?? '高速专线'}</span>
            {#if detail.chapters_count}<span class="pill-plain">{detail.chapters_count} 章节</span>{/if}
            {#if detail.gamemaps_id}<span class="pill-plain mono">编号 #{detail.gamemaps_id}</span>{/if}
          </div>

          <h1>{detail.title_zh}</h1>
          <p class="sub-en">{detail.title_en} · {detail.duration_label ?? ''} · 原作者：{detail.author_name}</p>

          {#if detail.uploader}
            <button
              type="button"
              class="bili-up-card"
              title={`点击查看 UP 主「${detail.uploader.display_name}」的个人主页与全部投稿地图`}
              onclick={() => openCommunityUserProfile(detail!.uploader!.user_id, `返回《${detail!.title_zh}》`)}
            >
              <CommunityAvatar
                avatar={detail.uploader.avatar}
                name={detail.uploader.display_name}
                size={42}
                online={detail.uploader.steam_verified_badge}
              />
              <div class="bili-up-meta">
                <div class="bili-up-name-row">
                  <b class="bili-up-name">{detail.uploader.display_name}</b>
                  <span class="bili-up-tag">UP主</span>
                  <span class="lv-mini mono">Lv.{detail.uploader.trust_level}</span>
                  {#if detail.uploader.is_verified_creator}<span class="bili-creator-tag">认证作者</span>{/if}
                </div>
                <span class="bili-up-sub">
                  {detail.is_claimed
                    ? '点击查看 TA 的个人主页'
                    : `实包整理分享 · 原作者 ${detail.author_name ?? '地图作者'}`}
                </span>
              </div>
              <span class="bili-up-go">
                <span>TA 的主页</span>
                <ChevronRight size={14} />
              </span>
            </button>
          {/if}

          <dl class="facts-strip">
            <div><dt>文件大小</dt><dd class="mono">{mib(ver?.file_size_bytes ?? detail.file_size_bytes ?? 0)}</dd></div>
            <div><dt>推荐口碑</dt><dd class="mono score ic-inline"><ThumbsUp size={13} />{Math.round(detail.rank_score * 100)}%</dd></div>
            <div><dt>累计下载</dt><dd class="mono">{detail.valid_download_count}</dd></div>
            <div>
              <dt>版本</dt>
              <dd>
                <select bind:value={selectedVerIdx} class="ver-select">
                  {#each detail.versions as v, idx (v.id)}
                    <option value={idx}>{v.version_name} · {v.variant_label}</option>
                  {/each}
                </select>
              </dd>
            </div>
          </dl>

          <div class="dep-card">
            <div class="dep-head">
              <b class="ic-inline"><Package size={14} style="color:var(--md-primary);" />前置依赖与分卷归拢</b>
              <span class="muted">独立收纳不与创意工坊冲突</span>
            </div>
            {#if detail.required_dependencies.length === 0}
              <p class="dep-ok ic-inline"><CircleCheck size={14} style="color:#22c55e;" />无需任何额外前置，一键启用无紫黑格</p>
            {:else}
              {#each detail.required_dependencies as d (d.dep_mod_id)}
                <div class="dep-line">
                  <span class="ic-inline"><Link size={13} style="color:var(--md-primary);" />[必装前置] {d.dep_title}</span>
                  <span class="mono">{d.size_mb} MiB</span>
                </div>
              {/each}
            {/if}
          </div>

          <div class="dl-row" style="flex-wrap:wrap;align-items:center;">
            {#if requestingModIds[detail.id]}
              <button type="button" class="btn primary dl-main" disabled>
                <Download size={15} />正在获取下载直链…
              </button>
            {:else if dlTask && ['queued', 'running', 'verifying'].includes(dlTask.state)}
              <button type="button" class="btn primary dl-main" onclick={() => (app.downloadsOpen = true)}>
                <Zap size={15} />
                {dlTask.state === 'verifying'
                  ? '正在校验并自动导入 Mod…'
                  : `高速下载落盘中 ${dlPct !== null ? `${dlPct}%` : ''}…`}
              </button>
            {:else}
              <button
                type="button"
                class="btn primary dl-main"
                onclick={() => downloadMapToFolder(detail!.id, ver?.id)}
              >
                <Download size={16} />
                {dlTask?.state === 'done' ? '重新下载地图包' : '一键高速下载'} · {mib(ver?.file_size_bytes ?? detail.file_size_bytes ?? 0)}
              </button>
              {#if dlTask?.state === 'done' && (dlTask.output || dlTask.dir)}
                <button
                  type="button"
                  class="btn dl-main"
                  onclick={() => app.reveal((dlTask.output || dlTask.dir)!)}
                >
                  <FolderOpen size={15} />打开所在文件夹
                </button>
              {/if}
              {#if dlTask?.state === 'done' && dlTask.modId}
                <button
                  type="button"
                  class="btn ghost dl-main"
                  onclick={() => {
                    app.focusMod = dlTask.modId!;
                    app.route = 'mods';
                  }}
                >
                  <Check size={15} />查看已装 Mod
                </button>
              {/if}
            {/if}
          </div>
          {#if detail.sha256}
            <p class="muted" style="margin-top:8px;">
              限时防盗链直链 · 支持多线程断点续传 · SHA256: <code class="mono">{detail.sha256.slice(0, 16)}…</code>
            </p>
          {/if}
        </div>
      </div>

      <!-- 3 秒排雷标签投票（固定前置「神图 / 水图 / 坑图 / cjb图」四大直觉口碑印象 + 特色排雷标签） -->
      <section class="vote-card">
        <div class="ic-inline" style="margin-bottom:10px;">
          <Sparkles size={14} style="color:var(--md-primary);" />
          <b>玩家快捷排雷印象</b>
          <span class="muted" style="margin-left:4px;">点一下标签帮其他玩家快速排雷</span>
        </div>
        <div class="vote-row">
          {#each mergedTagVotes as tv, idx (`${idx}:${tv.tag}`)}
            <button
              type="button"
              class="vote-chip"
              class:voted={tv.voted}
              class:verdict-god={tv.verdictKind === 'god'}
              class:verdict-warn={tv.verdictKind === 'water' || tv.verdictKind === 'pit' || tv.verdictKind === 'cjb'}
              onclick={() => handleVoteTag(tv.tag)}
            >
              {#if tv.voted}
                <Check size={12} strokeWidth={2.5} />
              {:else}
                <Tag size={12} style="opacity:0.65;" />
              {/if}
              <span>{stripRawWindowsEmojiPrefix(tv.tag)}</span>
              <span class="mono vote-cnt">{tv.count}</span>
            </button>
          {/each}
        </div>
      </section>

      <!-- ==================== B 站 1:1 评论区（顶部默认主框 + 楼层内嵌独立 @回复框 + 下滑吸底主评论框 + 国际 Emoji） ==================== -->
      <div class="bottom-two-col">
        <section class="comments-card">
          <div class="c-header">
            <h3>评论 <span class="muted mono">{totalComments}</span></h3>
            <div class="c-sorts">
              <button type="button" class:on={commentSort === 'hot'} onclick={() => changeCommentSort('hot')}>最热</button>
              <span class="muted">|</span>
              <button type="button" class:on={commentSort === 'latest'} onclick={() => changeCommentSort('latest')}>最新</button>
            </div>
          </div>

          <!-- ① 顶部默认主评论框（只用于发新的一级主评论，不与楼层 @回复 混用） -->
          <div class="bili-composer main-top" bind:this={topComposerEl}>
            <CommunityAvatar
              avatar={communityAccount.user?.avatar ?? 'avatar:default'}
              name={communityAccount.user?.nickname ?? '访'}
              size={38}
              online={!!communityAccount.user}
            />
            <div class="composer-body">
              <textarea
                bind:this={topMainInputEl}
                bind:value={mainCommentText}
                placeholder={communityAccount.user
                  ? '发一条友善的评论，聊聊通关感受、路线提示或避坑经验~'
                  : '点击右上角登录/注册账号后即可参与排雷讨论~'}
              ></textarea>
              <div class="composer-toolbar">
                <div class="tool-left">
                  <EmojiPicker onpick={(em) => insertEmojiIntoMain(em, 'top')} />
                  <span class="box-role-tag">发新评论</span>
                </div>
                {#if !communityAccount.user}
                  <button type="button" class="btn sm" onclick={() => (app.route = 'account')}>去登录 / 注册</button>
                {:else}
                  <button type="button" class="btn primary pub-btn" disabled={postingComment} onclick={submitMainRootComment}>
                    发布
                  </button>
                {/if}
              </div>
            </div>
          </div>

          <!-- 评论楼层列表 -->
          {#if comments.length === 0}
            <p class="muted" style="text-align:center;padding:26px 0;">还没有评论，来抢个沙发吧！</p>
          {:else}
            <div class="comments-stream">
              {#each comments as c (c.id)}
                {@const expanded = !!expandedReplies[c.id]}
                {@const shownReplies = expanded ? c.replies : c.replies.slice(0, 3)}
                {@const isReplyingHere = inlineReplyTarget?.rootId === c.id}
                <div class="c-item" data-comment-id={c.id} class:notif-highlight={highlightedCommentId === c.id}>
                  <div class="c-user-row">
                    <button
                      type="button"
                      class="user-jump-av"
                      title={`查看「${c.author.display_name}」的个人主页`}
                      onclick={() => openCommunityUserProfile(c.author.user_id, `返回《${detail!.title_zh}》`)}
                    >
                      <CommunityAvatar avatar={c.author.avatar} name={c.author.display_name} size={34} />
                    </button>
                    <div class="c-author-meta">
                      <div class="c-name-wrap">
                        <button
                          type="button"
                          class="c-name user-jump-name"
                          title={`查看「${c.author.display_name}」的个人主页`}
                          onclick={() => openCommunityUserProfile(c.author.user_id, `返回《${detail!.title_zh}》`)}
                        >
                          {c.author.display_name}
                        </button>
                        <span class="lv-mini mono">Lv.{c.author.trust_level}</span>
                        {#if c.is_mod_author}<span class="c-tag author">UP</span>{/if}
                        {#if c.is_pinned}<span class="c-tag pin">置顶</span>{/if}
                        {#if c.author.steam_verified_badge}<span class="c-tag verified"><i class="mini-green-dot"></i>已认证</span>{/if}
                        {#if c.author.l4d2_playtime_hours}<span class="c-tag mono">{c.author.l4d2_playtime_hours}h</span>{/if}
                      </div>
                    </div>
                  </div>

                  <p class="c-body"><RichCommentText text={c.content} size={21} /></p>

                  <div class="c-meta">
                    <span class="mono">{c.created_at}</span>
                    <button type="button" class="act-btn like-btn" class:liked={c.viewer_liked} onclick={() => handleLikeComment(c)}>
                      <ThumbsUp size={13} strokeWidth={c.viewer_liked ? 2.3 : 1.8} />
                      <span>{c.like_count}</span>
                    </button>
                    <button
                      type="button"
                      class="act-btn"
                      class:active-reply={isReplyingHere && !inlineReplyTarget?.isSubReply}
                      onclick={() => toggleInlineReply(c.id, c.author.display_name, false)}
                    >
                      回复
                    </button>
                  </div>

                  {#if c.author_liked}
                    <div class="up-liked-badge">UP主觉得很赞</div>
                  {/if}

                  {#if c.replies.length > 0}
                    <div class="sub-box">
                      {#each shownReplies as r (r.id)}
                        <div class="sub-row" data-comment-id={r.id} class:notif-highlight={highlightedCommentId === r.id}>
                          <button
                            type="button"
                            class="user-jump-av"
                            title={`查看「${r.author.display_name}」的个人主页`}
                            onclick={() => openCommunityUserProfile(r.author.user_id, `返回《${detail!.title_zh}》`)}
                          >
                            <CommunityAvatar avatar={r.author.avatar} name={r.author.display_name} size={22} />
                          </button>
                          <div class="sub-body">
                            <button
                              type="button"
                              class="sub-author user-jump-name"
                              title={`查看「${r.author.display_name}」的个人主页`}
                              onclick={() => openCommunityUserProfile(r.author.user_id, `返回《${detail!.title_zh}》`)}
                            >
                              {r.author.display_name}
                            </button>
                            {#if r.is_mod_author}<span class="c-tag author">UP</span>{/if}
                            {#if r.reply_to}
                              <span class="reply-at">
                                {' '}回复{' '}
                                <button
                                  type="button"
                                  class="at-name user-jump-at"
                                  title={`查看 @${r.reply_to} 的个人主页`}
                                  onclick={() => openCommunityUserByName(r.reply_to!, `返回《${detail!.title_zh}》`)}
                                >
                                  @{r.reply_to}
                                </button>
                              </span>
                            {/if}
                            <span>：<RichCommentText text={r.content} size={19} /></span>
                            <div class="sub-meta">
                              <button
                                type="button"
                                class="act-btn"
                                onclick={() => toggleInlineReply(c.id, r.author.display_name, true)}
                              >回复</button>
                            </div>
                          </div>
                        </div>
                      {/each}
                      {#if c.replies.length > 3}
                        <button
                          type="button"
                          class="more-replies"
                          onclick={() => (expandedReplies[c.id] = !expanded)}
                        >
                          {expanded ? '收起回复 ▲' : `共 ${c.replies.length} 条回复，点击查看 ▾`}
                        </button>
                      {/if}
                    </div>
                  {/if}

                  <!-- ② B 站同款：点击「回复」后，直接在该楼层底部原地生成的「楼内专属回复框」！ -->
                  {#if isReplyingHere && inlineReplyTarget}
                    <div class="inline-reply-composer">
                      <CommunityAvatar
                        avatar={communityAccount.user?.avatar ?? 'avatar:default'}
                        name={communityAccount.user?.nickname ?? '访'}
                        size={32}
                      />
                      <div class="inline-reply-body">
                        <textarea
                          bind:this={inlineReplyInputEl}
                          bind:value={inlineReplyText}
                          placeholder={`回复 @${inlineReplyTarget.targetName} :`}
                        ></textarea>
                        <div class="composer-toolbar">
                          <div class="tool-left">
                            <EmojiPicker onpick={insertEmojiIntoInlineReply} />
                            <span class="reply-target-badge">正在回复 @{inlineReplyTarget.targetName}</span>
                          </div>
                          <div style="display:flex;gap:6px;">
                            <button type="button" class="btn sm ghost" onclick={() => (inlineReplyTarget = null)}>收起</button>
                            <button type="button" class="btn sm primary pub-btn" disabled={postingComment} onclick={submitInlineReply}>
                              发布
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  {/if}
                </div>
              {/each}
            </div>
          {/if}

          <!-- ③ B 站同款：往下滑没过顶部默认主评论框时，底部自动浮出常驻「吸底主评论框」（专门发新主评，与楼内 @回复 严格区分） -->
          {#if showStickyBottomComposer}
            <div class="sticky-bottom-composer" class:expanded={stickyFocused || mainCommentText.length > 0}>
              <CommunityAvatar
                avatar={communityAccount.user?.avatar ?? 'avatar:default'}
                name={communityAccount.user?.nickname ?? '访'}
                size={34}
              />
              <div class="composer-body">
                <textarea
                  bind:this={bottomMainInputEl}
                  bind:value={mainCommentText}
                  onfocus={() => (stickyFocused = true)}
                  placeholder={communityAccount.user
                    ? '勇敢滴幸存者啊快去创造热评~（发布新主评）'
                    : '登录后即可在底部快捷发表新评论~'}
                ></textarea>
                <div class="composer-toolbar">
                  <div class="tool-left">
                    <EmojiPicker onpick={(em) => insertEmojiIntoMain(em, 'bottom')} />
                    <span class="box-role-tag">底部快捷发新评</span>
                  </div>
                  <div style="display:flex;gap:6px;">
                    {#if stickyFocused && !mainCommentText}
                      <button type="button" class="btn sm ghost" onclick={() => (stickyFocused = false)}>收起</button>
                    {/if}
                    {#if !communityAccount.user}
                      <button type="button" class="btn sm" onclick={() => (app.route = 'account')}>去登录</button>
                    {:else}
                      <button type="button" class="btn sm primary pub-btn" disabled={postingComment} onclick={submitMainRootComment}>
                        发布
                      </button>
                    {/if}
                  </div>
                </div>
              </div>
            </div>
          {/if}
        </section>

        <aside class="desc-card">
          <h3 class="ic-inline"><BookOpen size={15} style="color:var(--md-primary);" />地图介绍与关卡结构</h3>
          <p>{detail.description_md}</p>
        </aside>
      </div>
    </div>
  {:else}
    <!-- ==================== 地图列表首页 ==================== -->
    <div class="controls">
      <div class="top">
        <form
          class="search"
          onsubmit={(e) => {
            e.preventDefault();
            void browse({ q: search.trim(), page: 1 });
          }}
        >
          <Search size={15} />
          <input
            aria-label="搜索地图社区"
            bind:value={search}
            maxlength="240"
            placeholder="搜地图中文名、英文原名、外号、编号，或直接粘贴 Steam 创意工坊链接"
          />
          {#if search}<kbd class="mono">Enter</kbd>{/if}
        </form>
        <div style="display:flex;gap:8px;">
          <button
            type="button"
            class="btn"
            style="border-color:color-mix(in srgb, var(--md-primary) 55%, transparent);color:var(--md-primary);"
            onclick={openMapRequestModal}
            title="提交想玩的三方战役图名或直接粘贴 Steam 创意工坊链接，一键求收录"
          >
            <Sparkles size={14} />+ 求图收录
          </button>
          <button
            type="button"
            class="btn ghost"
            disabled={loading}
            onclick={refreshList}
            title="重新拉取地图社区列表与最新下载/浏览热度"
          >
            <RefreshCw size={14} class={loading ? 'spin' : ''} />刷新
          </button>
          <button
            type="button"
            class="btn ghost"
            onclick={() => openQqGroupModal(true)}
            title={`点击查看求生之路2Matcha交流群 (${OFFICIAL_QQ_GROUP}) 二维码并复制群号`}
          >
            <MessageCircle size={14} />QQ群
          </button>
          <button type="button" class="btn ghost" onclick={openCommunityDownloadsFolder} title="打开地图包本地下载保存文件夹">
            <FolderOpen size={14} />下载目录
          </button>
          <button
            type="button"
            class="btn ghost"
            onclick={openSpeedBenchModal}
            title={`当前全局线路：${globalNetworkRoute.summary}（点击查看直连/代理对比或切换策略）`}
          >
            <Zap size={14} />{globalNetworkRoute.probing
              ? '智能选路中…'
              : globalNetworkRoute.effectiveDownloadRoute === 'proxy'
                ? '线路：代理优选'
                : '线路：直连优选'}
          </button>
        </div>
      </div>

      <div class="filters hub-filters">
        <div class="hub-filter-row">
          <div class="seg" role="radiogroup" aria-label="地图题材分类">
            {#each MAP_THEMES as [code, label] (code)}
              <button type="button" class:on={mapKind === code} onclick={() => pickKind(code)}>{label}</button>
            {/each}
          </div>

          <div class="hub-filter-right">
            <span class="sort">
              <select
                aria-label="排序"
                value={query.sort_by}
                onchange={(e) => browse({ sort_by: e.currentTarget.value as HubQuery['sort_by'], page: 1 })}
              >
                {#each SORTS as [val, label] (val)}<option value={val}>{label}</option>{/each}
              </select>
              <ChevronDown size={13} />
            </span>

            <div class="seg view-seg" role="radiogroup" aria-label="地图列表展示方式">
              <button
                type="button"
                role="radio"
                aria-checked={viewMode === 'grid'}
                class:on={viewMode === 'grid'}
                title="海报卡片视图"
                onclick={() => setViewMode('grid')}
              >
                <LayoutGrid size={14} />
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={viewMode === 'row'}
                class:on={viewMode === 'row'}
                title="丰富详情行视图（同屏展示简介、排雷标签与完整规格）"
                onclick={() => setViewMode('row')}
              >
                <List size={14} />
              </button>
            </div>
          </div>
        </div>

        <nav class="cats hub-chips" aria-label="快捷排雷筛选">
          {#each CHIPS as [code, label] (code)}
            <button type="button" class="chip" class:on={activeChip === code} onclick={() => pickChip(code)}>{label}</button>
          {/each}
        </nav>
      </div>
    </div>

    <div class="results" bind:this={scroller} aria-busy={loading || detailLoading}>
      {#if loading}
        <p class="result-line" role="status"><span>正在读取高速战役地图库…</span></p>
        {#if viewMode === 'row'}
          <div class="rows-list" aria-hidden="true">
            {#each Array(6) as _, i (i)}
              <div class="row-card skeleton">
                <span class="row-art art"></span>
                <div class="row-skel-body">
                  <span class="line w40"></span>
                  <span class="line w80"></span>
                  <span class="line w40"></span>
                </div>
              </div>
            {/each}
          </div>
        {:else}
          <div class="grid" aria-hidden="true">
            {#each Array(8) as _, i (i)}<div class="card skeleton"><span class="art"></span><span class="line w80"></span><span class="line w40"></span></div>{/each}
          </div>
        {/if}
      {:else if error}
        <div class="empty">
          <span class="empty-ic"><Sparkles size={22} strokeWidth={1.5} /></span>
          <h2>地图社区服务连接异常</h2>
          <p>{error}</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;">
            <button type="button" class="btn primary" onclick={() => browse()}>重新连接</button>
            <button
              type="button"
              class="btn"
              onclick={() => openQqGroupModal(true)}
            >
              <Copy size={13} />反馈 QQ 群：{OFFICIAL_QQ_GROUP}
            </button>
          </div>
        </div>
      {:else if result}
        <div class="result-line">
          <span>
            精选三方战役地图库 · 共 {result.total} 张地图（封面均自动提取自 VPK 原生选图海报）
            {#if query.tag && !CHIPS.some(([c]) => c === query.tag)}
              · 当前标签：<button type="button" class="active-tag-reset" onclick={() => pickChip('')}>{query.tag} ✕</button>
            {/if}
          </span>
          <span class="muted">免网盘 · 多线程断点续传 · 每页 {currentPageSize} 张 · <span class="mono">{result.page} / {totalPages}</span></span>
        </div>
        {#if !result.items.length}
          <div class="empty">
            <Search size={28} strokeWidth={1.25} />
            <h2>还没有找到这张地图</h2>
            <p class="muted" style="max-width:460px;line-height:1.6;">
              支持直接粘贴 <b>Steam 创意工坊链接 / ID</b> 或输入地图名称一键提交收录，多人求图会优先核验上架高速直链库。
            </p>

            <form
              class="map-req-box"
              onsubmit={handleSubmitMapRequest}
              style="width:100%;max-width:560px;display:flex;flex-direction:column;gap:8px;margin-top:6px;padding:12px 14px;border-radius:12px;border:1px solid var(--md-outline-variant, rgba(255,255,255,.12));background:var(--md-surface-container, rgba(255,255,255,.04));text-align:left;"
            >
              <div style="display:flex;gap:8px;align-items:center;">
                <input
                  type="text"
                  bind:value={mapRequestInput}
                  maxlength="240"
                  placeholder="粘贴 Steam 创意工坊链接（如 https://steamcommunity.com/sharedfiles/filedetails/?id=...）或地图名"
                  style="flex:1;min-width:0;height:36px;box-sizing:border-box;padding:0 11px;border-radius:8px;border:1px solid var(--md-outline-variant, rgba(255,255,255,.14));background:var(--md-surface, rgba(0,0,0,.2));color:inherit;font-size:13px;"
                />
                <button
                  type="submit"
                  class="btn primary"
                  disabled={mapRequestSubmitting || !(mapRequestInput || search).trim()}
                  style="white-space:nowrap;height:36px;"
                >
                  <Sparkles size={13} />{mapRequestSubmitting ? '提交中…' : '一键求收录'}
                </button>
              </div>

              {#if detectedRequestWorkshopId}
                <div style="display:flex;align-items:center;gap:6px;font-size:12px;color:#34d399;">
                  <Link size={12} />
                  <span>已自动识别 Steam 创意工坊 ID：<code class="mono">{detectedRequestWorkshopId}</code></span>
                </div>
              {/if}

              {#if mapRequestResult}
                {#if mapRequestResult.already_exists && mapRequestResult.existing_mod_id}
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:8px;background:rgba(34,197,94,.12);border:1px solid rgba(34,197,94,.3);font-size:12.5px;">
                    <span class="ic-inline" style="color:#4ade80;">
                      <CircleCheck size={14} />该工坊地图已收录：<b>《{mapRequestResult.existing_title_zh}》</b>
                    </span>
                    <button
                      type="button"
                      class="btn sm primary"
                      onclick={() => openDetail(mapRequestResult!.existing_mod_id!)}
                    >
                      立即查看
                    </button>
                  </div>
                {:else}
                  <div style="display:flex;align-items:center;gap:6px;padding:8px 10px;border-radius:8px;background:rgba(34,197,94,.12);border:1px solid rgba(34,197,94,.3);font-size:12.5px;color:#4ade80;">
                    <CircleCheck size={14} />
                    <span>
                      {mapRequestMsg || '已加入收录队列'}
                      {#if mapRequestResult.request_count > 1}（已有 {mapRequestResult.request_count} 位玩家求图）{/if}
                    </span>
                  </div>
                {/if}
              {/if}
            </form>

            <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:8px;">
              <button
                type="button"
                class="btn ghost"
                onclick={() => openQqGroupModal(true)}
              >
                <Copy size={13} />或进求图 QQ 群催更：{OFFICIAL_QQ_GROUP}
              </button>
              <button
                type="button"
                class="btn"
                onclick={() => {
                  search = '';
                  mapRequestInput = '';
                  mapRequestResult = null;
                  mapRequestMsg = '';
                  void browse({ q: '', map_kind: 'all', tag: '', has_chinese: undefined, no_dependency: undefined, page: 1 });
                }}
              >
                重置筛选
              </button>
            </div>
          </div>
        {:else}
          {#if viewMode === 'row'}
            <div class="rows-list" class:fresh>
              {#each result.items as item, i (item.id)}
                {@const cardTask = communityTasksByMod[item.id]}
                {@const cardPct = cardTask && cardTask.total ? Math.floor((cardTask.done / cardTask.total) * 100) : null}
                {@const rowTags = (item.tags ?? []).map((t) => stripRawWindowsEmojiPrefix(t)).filter(Boolean).slice(0, 5)}
                <article class="row-card" style:--i={Math.min(i, 11)}>
                  <button type="button" class="row-art" onclick={() => openDetail(item.id)}>
                    {#if item.cover_url}<img src={item.cover_url} alt={item.title_zh} loading="lazy" decoding="async" onerror={recoverCoverOnProxyError} />{/if}
                    <span class="badges">
                      <i class="r2">{item.hosting_label ?? '高速专线'}</i>
                    </span>
                    {#if item.chapters_count || item.duration_label}
                      <span class="row-art-sub">{item.duration_label || `${item.chapters_count} 章节`}</span>
                    {/if}
                  </button>

                  <div class="row-main">
                    <div class="row-head">
                      <button type="button" class="row-title" onclick={() => openDetail(item.id)}>
                        {item.title_zh}
                      </button>
                      {#if item.title_en}
                        <span class="row-en">{item.title_en}</span>
                      {/if}
                      {#if item.has_chinese}
                        <span class="row-pill zh">自带汉化</span>
                      {/if}
                      {#if item.no_dependency}
                        <span class="row-pill ok">零前置直装</span>
                      {/if}
                      {#if item.chapters_count}
                        <span class="row-pill">{item.chapters_count} 章节</span>
                      {/if}
                      {#if item.gamemaps_id}
                        <span class="row-pill mono">#{item.gamemaps_id}</span>
                      {/if}
                    </div>

                    <p class="row-summary">
                      {item.summary || `${item.title_zh}${item.chapters_count ? ` · 共 ${item.chapters_count} 章节战役流程` : ''}，支持高速多线程断点续传与一键自动导入 Mod 库。`}
                    </p>

                    <div class="row-meta-tags">
                      {#if item.uploader}
                        <button
                          type="button"
                          class="card-up-btn"
                          title={`点击查看 UP 主「${item.uploader.display_name}」的个人主页`}
                          onclick={() => openCommunityUserProfile(item.uploader!.user_id, '返回地图社区')}
                        >
                          <CommunityAvatar avatar={item.uploader.avatar} name={item.uploader.display_name} size={18} />
                          <span class="card-up-tag">UP</span>
                          <span class="card-up-name">{item.uploader.display_name}</span>
                        </button>
                      {/if}
                      {#if item.author_name && item.author_name !== item.uploader?.display_name}
                        <span class="row-orig-author">原作者：{item.author_name}</span>
                      {/if}
                      {#if rowTags.length > 0}
                        <div class="row-tags">
                          {#each rowTags as tg (tg)}
                            <button
                              type="button"
                              class="row-tag"
                              class:on={activeChip === tg}
                              title={`按「${tg}」筛选地图`}
                              onclick={() => pickChip(tg)}
                            >
                              #{tg}
                            </button>
                          {/each}
                        </div>
                      {/if}
                    </div>
                  </div>

                  <div class="row-side">
                    <div class="row-kpis mono">
                      <span class="row-score" title="玩家推荐口碑">
                        <ThumbsUp size={12} />{Math.round(item.rank_score * 100)}%
                      </span>
                      <span class="row-stat" title="浏览量"><Eye size={12} />{item.view_count}</span>
                      <span class="row-stat" title="累计有效下载"><Download size={12} />{item.valid_download_count}</span>
                      {#if item.favorite_count}
                        <span class="row-stat" title="收藏数"><Star size={12} />{item.favorite_count}</span>
                      {/if}
                    </div>
                    <div class="row-actions">
                      <button type="button" class="btn sm ghost" onclick={() => openDetail(item.id)}>
                        详情
                      </button>
                      {#if requestingModIds[item.id]}
                        <span class="dl mono">准备中…</span>
                      {:else if cardTask && ['queued', 'running', 'verifying'].includes(cardTask.state)}
                        <button type="button" class="dl mono" onclick={() => (app.downloadsOpen = true)}>
                          {cardTask.state === 'verifying' ? '导入中' : `下载中 ${cardPct ?? 0}%`}
                        </button>
                      {:else if cardTask?.state === 'done' && (cardTask.output || cardTask.dir)}
                        <button
                          type="button"
                          class="dl score ic-inline"
                          title="已下载并导入，点击打开所在文件夹"
                          onclick={() => app.reveal((cardTask.output || cardTask.dir)!)}
                        >
                          <FolderOpen size={12} />已落盘
                        </button>
                      {:else}
                        <button type="button" class="dl row-dl-btn" onclick={() => downloadMapToFolder(item.id)}>
                          <Download size={13} />下载 · {mib(item.file_size_bytes ?? 0)}
                        </button>
                      {/if}
                    </div>
                  </div>
                </article>
              {/each}
            </div>
          {:else}
            <div class="grid" class:fresh>
              {#each result.items as item, i (item.id)}
                {@const cardTask = communityTasksByMod[item.id]}
                {@const cardPct = cardTask && cardTask.total ? Math.floor((cardTask.done / cardTask.total) * 100) : null}
                <article class="card" style:--i={Math.min(i, 11)}>
                  <button type="button" class="art" onclick={() => openDetail(item.id)}>
                    {#if item.cover_url}<img src={item.cover_url} alt={item.title_zh} loading="lazy" decoding="async" onerror={recoverCoverOnProxyError} />{/if}
                    <span class="badges">
                      <i class="r2">{item.hosting_label ?? '高速专线'}</i>
                      {#if item.chapters_count}<i>{item.chapters_count} 章节</i>{/if}
                    </span>
                    <span class="badge-score mono"><ThumbsUp size={11} />{Math.round(item.rank_score * 100)}%</span>
                  </button>
                  <div class="info">
                    <button type="button" class="title" onclick={() => openDetail(item.id)}><span>{item.title_zh}</span></button>
                    <p class="byline">
                      {item.title_en}
                      {#if item.author_name && item.author_name !== item.uploader?.display_name}
                        · 原作者 {item.author_name}
                      {/if}
                    </p>
                    {#if item.uploader}
                      <button
                        type="button"
                        class="card-up-btn"
                        title={`点击查看 UP 主「${item.uploader.display_name}」的个人主页`}
                        onclick={() => openCommunityUserProfile(item.uploader!.user_id, '返回地图社区')}
                      >
                        <CommunityAvatar avatar={item.uploader.avatar} name={item.uploader.display_name} size={20} />
                        <span class="card-up-tag">UP</span>
                        <span class="card-up-name">{item.uploader.display_name}</span>
                      </button>
                    {/if}
                    <div class="foot">
                      <span class="stats mono">
                        <Eye size={11} />{item.view_count}
                        <span class="ic-inline"><Download size={11} />{item.valid_download_count}</span>
                      </span>
                      {#if requestingModIds[item.id]}
                        <span class="dl mono">准备中…</span>
                      {:else if cardTask && ['queued', 'running', 'verifying'].includes(cardTask.state)}
                        <button type="button" class="dl mono" onclick={() => (app.downloadsOpen = true)}>
                          {cardTask.state === 'verifying' ? '导入中' : `${cardPct ?? 0}%`}
                        </button>
                      {:else if cardTask?.state === 'done' && (cardTask.output || cardTask.dir)}
                        <button
                          type="button"
                          class="dl score ic-inline"
                          title="已下载并导入，点击打开所在文件夹"
                          onclick={() => app.reveal((cardTask.output || cardTask.dir)!)}
                        >
                          <FolderOpen size={12} />已落盘
                        </button>
                      {:else}
                        <button type="button" class="dl" onclick={() => downloadMapToFolder(item.id)}>
                          <Download size={13} />{mib(item.file_size_bytes ?? 0)}
                        </button>
                      {/if}
                    </div>
                  </div>
                </article>
              {/each}
            </div>
          {/if}

          <div class="pagination">
            <div class="page-nav">
              <button
                type="button"
                class="btn"
                disabled={result.page <= 1}
                onclick={() => browse({ page: Math.max(1, query.page - 1) })}
              >
                <ArrowLeft size={14} />上一页
              </button>
              <div class="page-nums">
                {#each Array.from({ length: totalPages }, (_, idx) => idx + 1) as p (p)}
                  {#if totalPages <= 7 || p === 1 || p === totalPages || Math.abs(p - result.page) <= 1}
                    <button
                      type="button"
                      class="page-num mono"
                      class:on={p === result.page}
                      onclick={() => { if (p !== result!.page) void browse({ page: p }); }}
                    >
                      {p}
                    </button>
                  {:else if p === result.page - 2 || p === result.page + 2}
                    <span class="page-dots mono">…</span>
                  {/if}
                {/each}
              </div>
              <button
                type="button"
                class="btn"
                disabled={result.page >= totalPages}
                onclick={() => browse({ page: Math.min(totalPages, query.page + 1) })}
              >
                下一页<ArrowRight size={14} />
              </button>
            </div>

            <div class="page-size-box">
              <span class="muted">每页显示</span>
              <select
                aria-label="每页显示地图数量"
                class="page-size-select"
                value={customPageSizeEditing ? 'custom' : String(currentPageSize)}
                onchange={(e) => handlePageSizeSelect(e.currentTarget.value)}
              >
                {#each PAGE_SIZE_PRESETS as sz (sz)}
                  <option value={String(sz)}>{sz} 张 / 页</option>
                {/each}
                <option value="custom">自定义 ({MIN_HUB_PAGE_SIZE}~{MAX_HUB_PAGE_SIZE})</option>
              </select>
              {#if customPageSizeEditing}
                <form
                  class="custom-size-form"
                  onsubmit={(e) => {
                    e.preventDefault();
                    commitCustomPageSize();
                  }}
                >
                  <input
                    type="number"
                    class="custom-size-input mono"
                    min={MIN_HUB_PAGE_SIZE}
                    max={MAX_HUB_PAGE_SIZE}
                    aria-label="自定义每页张数"
                    bind:value={customPageSizeDraft}
                    onblur={commitCustomPageSize}
                  />
                  <span class="muted">张 (上限 {MAX_HUB_PAGE_SIZE})</span>
                </form>
              {/if}
            </div>
          </div>
        {/if}
      {/if}
    </div>
  {/if}
</div>

<!-- 高清大图预览 Lightbox -->
{#if lightboxOpen && curSlide && detail}
  <div class="modal-mask dark" role="dialog" aria-modal="true" tabindex="-1" onclick={(e) => { if (e.target === e.currentTarget) lightboxOpen = false; }} onkeydown={() => {}}>
    <div class="lb-box">
      <img src={curSlide.url} alt={curSlide.caption} />
      {#if slides.length > 1}
        <button type="button" class="nav-arrow left" onclick={() => stepSlide(-1)}>‹</button>
        <button type="button" class="nav-arrow right" onclick={() => stepSlide(1)}>›</button>
      {/if}
      <div class="lb-bar">
        <span>{detail.title_zh} · {curSlide.caption} ({slideIdx + 1}/{slides.length})</span>
        <button type="button" class="btn sm" onclick={() => (lightboxOpen = false)}>关闭 (ESC)</button>
      </div>
    </div>
  </div>
{/if}

<!-- 玩家求图 / Steam 创意工坊收录轻弹窗 -->
{#if activeModal === 'map_request'}
  <div class="modal-mask" role="dialog" aria-modal="true" tabindex="-1" onclick={(e) => { if (e.target === e.currentTarget) activeModal = null; }} onkeydown={() => {}}>
    <div class="modal-card" style="max-width:560px;width:92vw;">
      <div class="m-head">
        <h3 class="ic-inline"><Sparkles size={16} style="color:var(--md-primary);" />求图收录 · 贴工坊链接直达</h3>
        <button type="button" class="btn sm ghost" onclick={() => (activeModal = null)}>✕</button>
      </div>

      <p class="muted" style="margin:0 0 12px;line-height:1.6;">
        直接粘贴 <b>Steam 创意工坊链接 / ID</b> 或输入三方战役中文名，多人求图会自动排前并优先打包测试上架高速直链库（代传地图保留原作者署名，数据从 0 起步）。
      </p>

      <form onsubmit={handleSubmitMapRequest} style="display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;flex-direction:column;gap:5px;">
          <label for="map-req-url" style="font-size:12.5px;color:var(--fg-muted, rgba(255,255,255,.78));">
            Steam 创意工坊链接 / ID 或地图名 <span style="color:#f87171;">*</span>
          </label>
          <input
            id="map-req-url"
            type="text"
            bind:value={mapRequestInput}
            maxlength="240"
            placeholder="例如：https://steamcommunity.com/sharedfiles/filedetails/?id=3865278406 或 洞穴之旅"
            style="width:100%;height:38px;box-sizing:border-box;padding:0 12px;border-radius:10px;border:1px solid var(--md-outline-variant, rgba(255,255,255,.16));background:rgb(6 14 11 / 0.55);color:inherit;font-size:13px;"
          />
          {#if detectedRequestWorkshopId}
            <div style="display:flex;align-items:center;gap:6px;font-size:12px;color:#34d399;">
              <Link size={12} />
              <span>已自动识别 Steam 创意工坊 ID：<code class="mono">{detectedRequestWorkshopId}</code></span>
            </div>
          {/if}
        </div>

        <div style="display:flex;flex-direction:column;gap:5px;">
          <label for="map-req-note" style="font-size:12.5px;color:var(--fg-muted, rgba(255,255,255,.78));">
            补充说明（可选，如版本号 / 是否有汉化版）
          </label>
          <input
            id="map-req-note"
            type="text"
            bind:value={mapRequestNote}
            maxlength="200"
            placeholder="例如：v2.1 最新修复版 / 需要联机前置包"
            style="width:100%;height:36px;box-sizing:border-box;padding:0 12px;border-radius:10px;border:1px solid var(--md-outline-variant, rgba(255,255,255,.14));background:rgb(6 14 11 / 0.4);color:inherit;font-size:12.5px;"
          />
        </div>

        {#if mapRequestResult}
          {#if mapRequestResult.already_exists && mapRequestResult.existing_mod_id}
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-radius:10px;background:rgba(34,197,94,.12);border:1px solid rgba(34,197,94,.3);font-size:12.5px;">
              <span class="ic-inline" style="color:#4ade80;">
                <CircleCheck size={14} />该工坊地图已收录：<b>《{mapRequestResult.existing_title_zh}》</b>
              </span>
              <button
                type="button"
                class="btn sm primary"
                onclick={() => {
                  const mid = mapRequestResult!.existing_mod_id!;
                  activeModal = null;
                  void openDetail(mid);
                }}
              >
                立即查看
              </button>
            </div>
          {:else}
            <div style="display:flex;align-items:center;gap:6px;padding:10px 12px;border-radius:10px;background:rgba(34,197,94,.12);border:1px solid rgba(34,197,94,.3);font-size:12.5px;color:#4ade80;">
              <CircleCheck size={14} />
              <span>
                {mapRequestMsg || '已加入收录队列'}
                {#if mapRequestResult.request_count > 1}（已有 {mapRequestResult.request_count} 位玩家求图）{/if}
              </span>
            </div>
          {/if}
        {/if}

        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:6px;flex-wrap:wrap;">
          <button
            type="button"
            class="btn sm ghost"
            onclick={() => {
              activeModal = null;
              openQqGroupModal(true);
            }}
          >
            <MessageCircle size={13} />也可进 QQ 群 {OFFICIAL_QQ_GROUP} 催更
          </button>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn" onclick={() => (activeModal = null)}>取消</button>
            <button
              type="submit"
              class="btn primary"
              disabled={mapRequestSubmitting || !mapRequestInput.trim()}
            >
              <Sparkles size={13} />{mapRequestSubmitting ? '提交中…' : '提交收录请求'}
            </button>
          </div>
        </div>
      </form>
    </div>
  </div>
{/if}

<!-- 唯一节点测速入口 & 全局智能网络选路面板 -->
{#if activeModal === 'speed_bench'}
  <div class="modal-mask" role="dialog" aria-modal="true" tabindex="-1" onclick={(e) => { if (e.target === e.currentTarget) activeModal = null; }} onkeydown={() => {}}>
    <div class="modal-card wide">
      <div class="m-head">
        <h3 class="ic-inline"><Zap size={16} style="color:var(--md-primary);" />全局智能线路与 8 线程节点测速</h3>
        <button type="button" class="btn sm ghost" onclick={() => (activeModal = null)}>✕</button>
      </div>

      <div style="padding:12px 14px;border-radius:14px;background:rgb(6 14 11 / 0.52);border:1px solid rgb(152 251 211 / 0.16);margin-bottom:14px;display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <div>
            <b style="font-size:13px;color:var(--fg);">全局线路状态：{globalNetworkRoute.summary}</b>
            <p class="muted" style="margin:2px 0 0;">
              同时作用于客户端在线更新、地图社区浏览与大包多线程下载（网络变化及每 30 分钟空闲自动重选最优）
            </p>
          </div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            {#each [['auto', '自动择优'], ['direct', '固定直连'], ['proxy', '固定代理']] as [pol, lbl] (pol)}
              <button
                type="button"
                class="btn sm"
                class:primary={globalNetworkRoute.policy === pol}
                disabled={globalNetworkRoute.probing}
                onclick={() => probeGlobalNetworkRoute('manual', pol as NetworkRoutePolicy)}
              >
                {lbl}
              </button>
            {/each}
            <button
              type="button"
              class="btn sm ghost"
              disabled={globalNetworkRoute.probing}
              onclick={() => probeGlobalNetworkRoute('manual')}
            >
              {globalNetworkRoute.probing ? '竞速探测中…' : '重新竞速'}
            </button>
          </div>
        </div>
        {#if globalNetworkRoute.proxyDetected}
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:12px;">
            <div style="padding:8px 11px;border-radius:10px;background:rgb(255 255 255 / 0.04);">
              <span class="muted">国内直连实测：</span>
              <b class="mono" style="margin-left:6px;">
                {globalNetworkRoute.apiDirectMs !== null ? `${globalNetworkRoute.apiDirectMs} ms` : '超时'} · {formatRouteSpeed(globalNetworkRoute.dlDirectBps)}
              </b>
            </div>
            <div style="padding:8px 11px;border-radius:10px;background:rgb(255 255 255 / 0.04);">
              <span class="muted">本机代理 ({globalNetworkRoute.proxyUrl})：</span>
              <b class="mono" style="margin-left:6px;">
                {globalNetworkRoute.apiProxyMs !== null ? `${globalNetworkRoute.apiProxyMs} ms` : '502/不可达'} · {formatRouteSpeed(globalNetworkRoute.dlProxyBps)}
              </b>
            </div>
          </div>
        {/if}
      </div>

      <div class="bench-selects">
        <label>
          <span class="muted">选择在线实包样本：</span>
          <select bind:value={bench.modId} disabled={bench.running}>
            {#each result?.items ?? [] as m (m.id)}
              <option value={m.id}>《{m.title_zh}》({mib(m.file_size_bytes ?? 0)})</option>
            {/each}
          </select>
        </label>
        <label>
          <span class="muted">单次测速采样大小（省流量）：</span>
          <select bind:value={bench.probeMb} disabled={bench.running}>
            <option value={8}>轻量快速采样 (8 MiB)</option>
            <option value={16}>标准并发采样 (16 MiB)</option>
            <option value={32}>长稳吞吐采样 (32 MiB)</option>
          </select>
        </label>
      </div>

      <div class="bench-kpis">
        <div><span class="muted">签票耗时</span><b class="mono">{bench.ticketMs} ms</b></div>
        <div><span class="muted">首包 TTFB</span><b class="mono">{bench.ttfbMs} ms</b></div>
        <div><span class="muted">8路实测均速</span><b class="mono">{bench.speedMBps} MiB/s</b></div>
        <div><span class="muted">分段协议</span><b class="mono">HTTP 206</b></div>
      </div>

      <div class="bench-bars">
        <div class="bars-head">
          <span>8 路并发 Range 分片进度</span>
          <span class="mono">总进度 {bench.overallPct}% · {bench.elapsedSec}s</span>
        </div>
        <div class="bars-grid">
          {#each bench.threads as pct, idx (idx)}
            <div class="bar-row">
              <span class="mono muted">线程#{idx + 1}</span>
              <div class="track"><div class="fill" style:width="{pct}%"></div></div>
              <span class="mono">{pct}%</span>
            </div>
          {/each}
        </div>
      </div>

      <div class="m-foot">
        <span class="muted">{bench.statusText}</span>
        <button type="button" class="btn primary" disabled={bench.running} onclick={() => runProductionSpeedBench(bench.modId)}>
          {bench.running ? '测速运行中…' : '▶ 开始节点测速'}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  /* VisionOS 液态通透工作台：让底层治愈系壁纸通透呼吸，不再多层深绿底色叠死 */
  .hub.discover {
    background: transparent;
  }
  .hub.discover :global(.search) {
    background: color-mix(in srgb, var(--md-surface-bright) 58%, rgb(12 22 18 / 0.38));
    backdrop-filter: blur(16px) saturate(140%);
    border-color: rgb(255 255 255 / 0.11);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.1);
  }
  .hub.discover .card {
    background: color-mix(in srgb, var(--md-surface-container-high) 66%, rgb(12 22 18 / 0.46));
    backdrop-filter: blur(18px) saturate(145%);
    border: 1px solid rgb(255 255 255 / 0.1);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.12),
      0 14px 30px -16px rgb(0 0 0 / 0.45);
  }
  .hub.discover .card:hover {
    border-color: color-mix(in srgb, var(--md-primary) 52%, rgb(255 255 255 / 0.22));
  }

  .muted { color: var(--fg-3); font-size: 12px; }
  .results { flex: 1; min-height: 0; overflow-y: auto; padding: 0 24px 28px; }
  .result-line { display: flex; justify-content: space-between; gap: 12px; margin: 0; padding: 14px 0 12px; font-size: 12px; color: var(--fg-2); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(236px, 1fr)); gap: 14px; }
  .grid.fresh .card { animation: rise 280ms var(--ease-out) backwards; animation-delay: calc(var(--i) * 28ms); }
  .art { position: relative; display: block; width: 100%; aspect-ratio: 16 / 9; overflow: hidden; background: var(--md-surface-container-high); }
  .art img { width: 100%; height: 100%; object-fit: cover; transition: transform 320ms var(--ease-out); }
  .card:hover .art img { transform: scale(1.04); }
  .badges { position: absolute; left: 8px; top: 8px; display: flex; flex-wrap: wrap; gap: 4px; pointer-events: none; max-width: calc(100% - 76px); }
  .badges i, .badge-score {
    height: 22px; padding: 0 8px; border-radius: 8px; color: var(--fg);
    background: color-mix(in srgb, var(--md-surface) 86%, transparent);
    font-size: 11px; font-style: normal; line-height: 22px; white-space: nowrap;
  }
  .badges i.r2 { background: var(--md-primary-container); color: var(--md-on-primary-container); font-weight: 600; }
  .ic-inline { display: inline-flex; align-items: center; gap: 6px; }
  .badge-score { position: absolute; right: 8px; top: 8px; color: var(--md-primary); font-weight: 600; pointer-events: none; display: inline-flex; align-items: center; gap: 4px; }
  .stats { display: inline-flex; align-items: center; gap: 8px; }
  .score { color: var(--md-primary); }
  .hub-filters {
    flex-direction: column;
    align-items: stretch !important;
    gap: 8px !important;
    padding: 10px 0 !important;
  }
  .hub-filter-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  .hub-filter-right {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }
  .hub-chips {
    flex-wrap: wrap;
    overflow-x: visible !important;
    row-gap: 6px;
  }
  .view-seg button {
    width: 30px;
    padding: 0;
    display: inline-grid;
    place-items: center;
  }
  .active-tag-reset {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 8px;
    border-radius: 99px;
    font-size: 11.5px;
    color: var(--md-on-primary-container);
    background: var(--md-primary-container);
  }
  .active-tag-reset:hover {
    filter: brightness(1.08);
  }

  /* ---------- 丰富详情行视图（Row View） ---------- */
  .rows-list {
    display: flex;
    flex-direction: column;
    gap: 11px;
  }
  .rows-list.fresh .row-card {
    animation: rise 260ms var(--ease-out) backwards;
    animation-delay: calc(var(--i) * 24ms);
  }
  .row-card {
    display: grid;
    grid-template-columns: 196px minmax(0, 1fr) auto;
    gap: 16px;
    align-items: center;
    padding: 11px 16px 11px 12px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--md-surface-container-high) 66%, rgb(12 22 18 / 0.46));
    backdrop-filter: blur(18px) saturate(145%);
    border: 1px solid rgb(255 255 255 / 0.1);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.12),
      0 12px 26px -16px rgb(0 0 0 / 0.42);
    transition: border-color var(--dur), transform 220ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .row-card:not(.skeleton):hover {
      border-color: color-mix(in srgb, var(--md-primary) 52%, rgb(255 255 255 / 0.22));
      transform: translateY(-1px);
    }
  }
  .row-art {
    position: relative;
    display: block;
    width: 196px;
    aspect-ratio: 16 / 9;
    border-radius: 11px;
    overflow: hidden;
    background: var(--md-surface-container-high);
    flex: none;
  }
  .row-art img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 320ms var(--ease-out);
  }
  .row-card:hover .row-art img {
    transform: scale(1.04);
  }
  .row-art-sub {
    position: absolute;
    right: 6px;
    bottom: 6px;
    height: 20px;
    padding: 0 7px;
    border-radius: 6px;
    font-size: 10.5px;
    line-height: 20px;
    color: var(--fg);
    background: color-mix(in srgb, var(--md-surface) 86%, transparent);
    pointer-events: none;
  }
  .row-skel-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 4px 0;
  }
  .row-main {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .row-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
  }
  .row-title {
    font-size: 15px;
    font-weight: 650;
    color: var(--fg);
    text-align: left;
    transition: color var(--dur);
  }
  .row-title:hover {
    color: var(--md-primary);
  }
  .row-en {
    font-size: 12px;
    color: var(--fg-3);
    max-width: 260px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .row-pill {
    height: 20px;
    padding: 0 7px;
    border-radius: 6px;
    font-size: 11px;
    line-height: 20px;
    background: rgb(255 255 255 / 0.05);
    border: 1px solid rgb(255 255 255 / 0.1);
    color: var(--fg-2);
    white-space: nowrap;
  }
  .row-pill.zh {
    background: rgb(16 185 129 / 0.18);
    border-color: rgb(52 211 153 / 0.36);
    color: #a7f3d0;
    font-weight: 550;
  }
  .row-pill.ok {
    background: color-mix(in srgb, var(--md-secondary-container) 72%, transparent);
    border-color: color-mix(in srgb, var(--md-primary) 30%, transparent);
    color: var(--md-on-secondary-container);
  }
  .row-summary {
    margin: 0;
    font-size: 12.5px;
    line-height: 1.55;
    color: var(--fg-2);
    display: -webkit-box;
    line-clamp: 2;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .row-meta-tags {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 1px;
  }
  .row-meta-tags .card-up-btn {
    margin: 0;
  }
  .row-orig-author {
    font-size: 11.5px;
    color: var(--fg-3);
  }
  .row-tags {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
  }
  .row-tag {
    height: 21px;
    padding: 0 8px;
    border-radius: 99px;
    font-size: 11px;
    color: var(--fg-3);
    background: rgb(255 255 255 / 0.035);
    border: 1px solid rgb(255 255 255 / 0.08);
    transition: all 150ms ease;
  }
  .row-tag:hover, .row-tag.on {
    color: var(--md-on-secondary-container);
    background: var(--md-secondary-container);
    border-color: transparent;
  }
  .row-side {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    padding-left: 12px;
    border-left: 1px solid var(--line-soft);
    min-width: 178px;
  }
  .row-kpis {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 12px;
    color: var(--fg-3);
  }
  .row-score {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--md-primary);
    font-weight: 650;
  }
  .row-stat {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .row-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .row-dl-btn {
    height: 30px;
    padding: 0 13px;
    background: var(--md-surface-container-high);
    border-color: var(--line);
  }

  .pagination {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 14px;
    margin: 26px 0 8px;
    padding-top: 14px;
    border-top: 1px solid var(--line-soft);
    color: var(--fg-2);
    font-size: 12px;
  }
  .page-nav {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .pagination .btn:disabled { opacity: 0.4; cursor: default; pointer-events: none; }
  .page-nums { display: inline-flex; align-items: center; gap: 6px; }
  .page-num {
    min-width: 30px; height: 30px; padding: 0 8px; border-radius: 9px; font-size: 12px;
    background: color-mix(in srgb, var(--md-surface-container-high) 76%, transparent);
    border: 1px solid var(--line-soft); color: var(--fg-2);
    transition: background var(--dur), border-color var(--dur), color var(--dur);
  }
  .page-num:hover:not(.on) { background: var(--hover); color: var(--fg); border-color: var(--line); }
  .page-num.on { background: var(--md-primary); border-color: var(--md-primary); color: var(--md-on-primary); font-weight: 600; }
  .page-dots { color: var(--fg-3); padding: 0 2px; }
  .page-size-box {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .page-size-select {
    height: 30px;
    padding: 0 10px;
    border-radius: 9px;
    font-size: 12px;
    background: color-mix(in srgb, var(--md-surface-container-high) 80%, transparent);
    border: 1px solid var(--line-soft);
    color: var(--fg-2);
    cursor: pointer;
  }
  .page-size-select:hover {
    border-color: var(--line);
    color: var(--fg);
  }
  .custom-size-form {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .custom-size-input {
    width: 58px;
    height: 30px;
    padding: 0 8px;
    border-radius: 9px;
    font-size: 12px;
    text-align: center;
    background: var(--bg-1);
    border: 1px solid var(--line);
  }
  @media (max-width: 860px) {
    .row-card {
      grid-template-columns: 152px minmax(0, 1fr);
    }
    .row-art {
      width: 152px;
    }
    .row-side {
      grid-column: 1 / -1;
      flex-direction: row;
      align-items: center;
      border-left: 0;
      border-top: 1px solid var(--line-soft);
      padding-left: 0;
      padding-top: 8px;
    }
  }
  .empty { display: flex; align-items: center; flex-direction: column; justify-content: center; min-height: 280px; gap: 10px; text-align: center; color: var(--fg-3); }
  .empty-ic { display: grid; place-items: center; width: 52px; height: 52px; border: 1px solid var(--line-strong); border-radius: 50%; color: var(--fg-2); }

  /* ---------- 详情页 ---------- */
  .hub-detail-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 26px 40px; display: flex; flex-direction: column; gap: 18px; }
  .detail-top-actions { display: flex; justify-content: space-between; align-items: center; }
  .back-link { display: inline-flex; align-items: center; gap: 6px; color: var(--fg-2); font-size: 13px; }
  .back-link:hover { color: var(--md-primary); }
  .hero-two-col { display: grid; grid-template-columns: minmax(320px, 1.15fr) minmax(280px, 1fr); gap: 24px; align-items: start; }
  .media-card {
    border-radius: 20px;
    overflow: hidden;
    background: color-mix(in srgb, var(--bg-1) 76%, rgb(13 24 19 / 0.65));
    backdrop-filter: blur(20px) saturate(140%);
    border: 1px solid rgb(255 255 255 / 0.1);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12), 0 18px 40px -18px rgb(0 0 0 / 0.45);
  }
  .viewport { position: relative; aspect-ratio: 16 / 9; background: #070b09; overflow: hidden; }
  .slide-zoom-btn { display: block; width: 100%; height: 100%; cursor: zoom-in; }
  .viewport img.main-slide, .viewport iframe { width: 100%; height: 100%; object-fit: cover; border: 0; display: block; }
  .nav-arrow {
    position: absolute; top: 50%; transform: translateY(-50%); width: 34px; height: 34px; border-radius: 50%;
    display: grid; place-items: center; font-size: 20px; background: color-mix(in srgb, var(--md-surface) 82%, transparent);
    border: 1px solid var(--line-strong); color: var(--fg);
  }
  .nav-arrow:hover { background: var(--md-primary); color: var(--md-on-primary); }
  .nav-arrow.left { left: 10px; }
  .nav-arrow.right { right: 10px; }
  .slide-caption {
    position: absolute; left: 10px; bottom: 10px; padding: 3px 10px; border-radius: 8px;
    font-size: 11.5px; background: color-mix(in srgb, var(--md-surface) 84%, transparent); pointer-events: none;
  }
  .thumbs-strip { display: flex; gap: 8px; padding: 8px 10px; border-top: 1px solid var(--line-soft); overflow-x: auto; }
  .thumb-btn { width: 102px; flex: 0 0 102px; aspect-ratio: 16 / 9; border-radius: 8px; overflow: hidden; border: 2px solid transparent; opacity: 0.62; }
  .thumb-btn.on { opacity: 1; border-color: var(--md-primary); }
  .thumb-btn img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .media-footer { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; border-top: 1px solid var(--line-soft); font-size: 12px; }

  .tags-head { display: flex; flex-wrap: wrap; gap: 6px; }
  .pill-emerald, .pill-plain { height: 22px; padding: 0 8px; border-radius: 7px; font-size: 11px; line-height: 22px; }
  .pill-emerald { background: var(--md-primary-container); color: var(--md-on-primary-container); font-weight: 600; }
  .pill-plain { background: var(--bg-2); color: var(--fg-2); border: 1px solid var(--line-soft); }
  .info-col h1 { margin: 8px 0 4px; font-size: 21px; }
  .sub-en { margin: 0 0 10px; color: var(--fg-3); font-size: 12.5px; }

  /* B 站同款：地图列表卡片 UP 主头像+名称可点击栏 */
  .card-up-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    margin: 2px 0 5px;
    padding: 3px 8px 3px 4px;
    border-radius: 99px;
    background: rgb(255 255 255 / 0.045);
    border: 1px solid rgb(255 255 255 / 0.08);
    color: var(--fg-2);
    font-size: 11.5px;
    cursor: pointer;
    transition: background 160ms ease, border-color 160ms ease, color 160ms ease, transform 160ms ease;
  }
  .card-up-btn:hover {
    background: rgb(16 185 129 / 0.18);
    border-color: rgb(52 211 153 / 0.42);
    color: #ecfdf5;
    transform: translateY(-1px);
  }
  .card-up-tag {
    height: 15px;
    padding: 0 4.5px;
    border-radius: 4px;
    font-size: 9.5px;
    font-weight: 700;
    line-height: 15px;
    background: rgb(16 185 129 / 0.24);
    color: #6ee7b7;
    border: 1px solid rgb(52 211 153 / 0.35);
    flex: none;
  }
  .card-up-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 550;
  }

  /* B 站同款：地图详情页右侧 UP 主 / 上传人液态玻璃名片卡 */
  .bili-up-card {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 0 0 12px;
    padding: 10px 13px;
    border-radius: 15px;
    text-align: left;
    background: linear-gradient(145deg, rgb(255 255 255 / 0.065), rgb(14 28 22 / 0.52));
    border: 1px solid rgb(255 255 255 / 0.11);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12);
    cursor: pointer;
    transition: all 190ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .bili-up-card:hover {
    background: linear-gradient(145deg, rgb(16 185 129 / 0.16), rgb(14 32 25 / 0.68));
    border-color: rgb(52 211 153 / 0.46);
    transform: translateY(-1px);
  }
  .bili-up-meta {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .bili-up-name-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .bili-up-name {
    font-size: 13.5px;
    color: var(--fg);
  }
  .bili-up-card:hover .bili-up-name {
    color: #a7f3d0;
  }
  .bili-up-tag {
    height: 17px;
    padding: 0 6px;
    border-radius: 5px;
    font-size: 10.5px;
    font-weight: 700;
    line-height: 17px;
    background: var(--md-primary);
    color: var(--md-on-primary);
  }
  .bili-creator-tag {
    height: 17px;
    padding: 0 6px;
    border-radius: 5px;
    font-size: 10.5px;
    line-height: 17px;
    background: rgb(16 185 129 / 0.2);
    color: #86efac;
    border: 1px solid rgb(52 211 153 / 0.32);
  }
  .bili-up-sub {
    font-size: 11.5px;
    color: var(--fg-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bili-up-go {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    height: 26px;
    padding: 0 10px;
    border-radius: 99px;
    font-size: 11.5px;
    font-weight: 600;
    color: #a7f3d0;
    background: rgb(16 185 129 / 0.16);
    border: 1px solid rgb(52 211 153 / 0.32);
    flex: none;
  }

  /* 评论区头像与昵称点击进入个人主页悬停反馈 */
  .user-jump-av {
    display: inline-flex;
    border-radius: 50%;
    padding: 0;
    flex: none;
    cursor: pointer;
    transition: transform 160ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .user-jump-av:hover {
    transform: scale(1.08);
  }
  .user-jump-name {
    font-weight: 650;
    cursor: pointer;
    padding: 0;
    transition: color 150ms ease;
  }
  .user-jump-name:hover {
    color: #6ee7b7;
    text-decoration: underline;
  }
  .user-jump-at {
    cursor: pointer;
    padding: 0;
  }
  .user-jump-at:hover {
    text-decoration: underline;
  }
  .facts-strip { display: flex; flex-wrap: wrap; gap: 20px; margin: 0; padding: 10px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .facts-strip dt { font-size: 11px; color: var(--fg-3); }
  .facts-strip dd { margin: 2px 0 0; font-size: 13px; font-weight: 600; }
  .ver-select { height: 24px; padding: 0 8px; font-size: 12px; }
  .dep-card { margin: 14px 0; padding: 11px 13px; border-radius: 12px; background: var(--bg-1); border: 1px solid var(--line-soft); border-left: 3px solid var(--md-primary); }
  .dep-head { display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 4px; }
  .dep-ok { margin: 0; font-size: 12px; color: var(--fg-2); }
  .dep-line { display: flex; justify-content: space-between; font-size: 12px; padding-top: 4px; }
  .dl-row { display: flex; gap: 10px; }
  .dl-main { height: 38px; padding: 0 20px; border-radius: 19px; font-size: 13.5px; }

  .vote-card, .comments-card, .desc-card {
    position: relative;
    padding: 18px 20px;
    border-radius: 20px;
    background: color-mix(in srgb, var(--bg-1) 76%, rgb(13 24 19 / 0.62));
    backdrop-filter: blur(20px) saturate(140%);
    border: 1px solid rgb(255 255 255 / 0.09);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.11), 0 16px 36px -18px rgb(0 0 0 / 0.38);
  }
  .vote-row { display: flex; flex-wrap: wrap; gap: 8px; }
  .vote-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 31px;
    padding: 0 13px;
    border-radius: 16px;
    background: rgb(255 255 255 / 0.04);
    border: 1px solid rgb(255 255 255 / 0.1);
    font-size: 12.5px;
    transition: all 180ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .vote-chip:hover {
    background: rgb(255 255 255 / 0.08);
    border-color: rgb(255 255 255 / 0.18);
    transform: translateY(-1px);
  }
  .vote-chip.verdict-god {
    border-color: rgb(52 211 153 / 0.28);
  }
  .vote-chip.verdict-god:hover {
    border-color: rgb(52 211 153 / 0.58);
    background: rgb(16 185 129 / 0.14);
  }
  .vote-chip.verdict-warn {
    border-color: rgb(251 191 36 / 0.22);
  }
  .vote-chip.verdict-warn:hover {
    border-color: rgb(251 191 36 / 0.5);
    background: rgb(245 158 11 / 0.13);
  }
  .vote-chip.verdict-warn.voted {
    background: rgb(245 158 11 / 0.22);
    border-color: rgb(251 191 36 / 0.62);
    color: #fef3c7;
  }
  .vote-chip.voted {
    background: color-mix(in srgb, var(--md-primary-container) 78%, transparent);
    border-color: color-mix(in srgb, var(--md-primary) 65%, transparent);
    color: var(--md-on-primary-container);
    font-weight: 600;
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.14);
  }
  .vote-cnt { opacity: 0.78; font-size: 11.5px; }

  /* ---------- B 站同款评论区三件套（顶部主框 + 楼内独立 @回复框 + 下滑吸底主框） ---------- */
  .bottom-two-col { display: grid; grid-template-columns: minmax(0, 1fr) 290px; gap: 20px; align-items: start; }
  .comments-card { position: relative; padding-bottom: 14px; }
  .c-header { display: flex; align-items: center; gap: 18px; margin-bottom: 14px; }
  .c-header h3 { margin: 0; font-size: 17px; font-weight: 600; }
  .c-sorts { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--fg-3); }
  .c-sorts button.on { color: var(--md-primary); font-weight: 600; }

  .bili-composer {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--bg);
    border: 1px solid var(--line);
    margin-bottom: 16px;
    transition: border-color var(--dur);
  }
  .bili-composer:focus-within {
    border-color: color-mix(in srgb, var(--md-primary) 62%, var(--line));
  }
  .composer-body, .inline-reply-body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .composer-body textarea, .inline-reply-body textarea {
    width: 100%;
    min-height: 52px;
    border: 0;
    background: transparent;
    resize: vertical;
    padding: 2px;
    font-size: 13px;
    line-height: 1.6;
  }
  .composer-toolbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
  .tool-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .box-role-tag {
    font-size: 11px;
    color: var(--fg-3);
    padding: 2px 7px;
    border-radius: 5px;
    background: var(--bg-2);
  }
  .reply-target-badge {
    font-size: 11.5px;
    color: var(--md-primary);
    background: color-mix(in srgb, var(--md-primary-container) 55%, transparent);
    padding: 2px 8px;
    border-radius: 6px;
    font-weight: 500;
  }
  .pub-btn { min-width: 66px; }

  .c-item { padding: 15px 0; border-top: 1px solid var(--line-soft); }
  .c-user-row { display: flex; align-items: center; gap: 10px; }
  .c-name-wrap { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
  .c-name { font-size: 13.5px; color: var(--fg-2); }
  .lv-mini { font-size: 10px; padding: 0 4px; border-radius: 4px; background: var(--bg-3); color: var(--fg-3); line-height: 16px; }
  .c-tag { height: 17px; padding: 0 5px; border-radius: 4px; font-size: 10.5px; line-height: 17px; background: var(--bg-3); color: var(--fg-2); }
  .c-tag.pin { background: var(--md-error-container); color: var(--md-on-error-container); }
  .c-tag.author { background: var(--md-primary); color: var(--md-on-primary); font-weight: 700; }
  .c-tag.verified {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    background: color-mix(in srgb, #22c55e 16%, transparent);
    color: #86efac;
    border: 1px solid rgb(34 197 94 / 0.28);
  }
  .mini-green-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: #22c55e;
    box-shadow: 0 0 5px rgb(34 197 94 / 0.8);
  }
  .like-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .c-body { margin: 6px 0 7px 44px; font-size: 13.5px; line-height: 1.72; white-space: pre-wrap; color: var(--fg); }
  .c-meta { display: flex; align-items: center; gap: 16px; margin-left: 44px; font-size: 12px; color: var(--fg-3); }
  .act-btn { color: var(--fg-3); transition: color var(--dur); }
  .act-btn:hover, .act-btn.liked, .act-btn.active-reply { color: var(--md-primary); font-weight: 600; }
  .up-liked-badge {
    display: inline-block;
    margin: 7px 0 0 44px;
    padding: 1px 7px;
    border-radius: 4px;
    font-size: 11px;
    background: var(--bg-2);
    color: var(--fg-3);
  }

  .sub-box {
    margin: 10px 0 0 44px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .sub-row { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; line-height: 1.65; }
  .sub-body { flex: 1; min-width: 0; }
  .sub-author { font-weight: 600; color: var(--fg-2); margin-right: 4px; }
  .reply-at { color: var(--fg-2); }
  .at-name { color: var(--md-primary); font-style: normal; }
  .sub-meta { display: flex; gap: 12px; font-size: 11.5px; color: var(--fg-3); margin-top: 2px; }
  .more-replies { color: var(--fg-3); font-size: 12px; text-align: left; padding: 2px 0; }
  .more-replies:hover { color: var(--md-primary); }

  /* 楼层内嵌独立 @回复框（与顶部/底部主框彻底区分） */
  .inline-reply-composer {
    margin: 12px 0 2px 44px;
    padding: 11px 13px;
    border-radius: 11px;
    background: color-mix(in srgb, var(--md-surface-bright) 72%, var(--bg));
    border: 1px solid color-mix(in srgb, var(--md-primary) 50%, var(--line));
    display: flex;
    align-items: flex-start;
    gap: 10px;
    animation: rise 150ms var(--ease-out);
  }
  .inline-reply-body textarea {
    min-height: 44px;
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 7px 10px;
  }
  .inline-reply-body textarea:focus {
    border-color: var(--md-primary);
  }

  /* 往下滑没过顶部框时自动浮出的「吸底主评论框」 */
  .sticky-bottom-composer {
    position: sticky;
    bottom: -14px;
    z-index: 25;
    margin: 16px -10px -6px;
    padding: 11px 14px;
    border-radius: 13px;
    background: color-mix(in srgb, var(--bg-1) 94%, var(--md-surface));
    border: 1px solid color-mix(in srgb, var(--md-primary) 42%, var(--line-strong));
    box-shadow: 0 -10px 28px -12px rgb(0 0 0 / 0.55);
    backdrop-filter: blur(14px);
    display: flex;
    align-items: flex-start;
    gap: 11px;
    animation: rise 180ms var(--ease-out);
  }
  .sticky-bottom-composer:not(.expanded) textarea {
    min-height: 36px;
    height: 36px;
    padding: 6px 10px;
    border-radius: 8px;
    background: var(--bg);
    border: 1px solid var(--line);
    resize: none;
  }
  .sticky-bottom-composer.expanded textarea {
    min-height: 54px;
    padding: 7px 10px;
    border-radius: 8px;
    background: var(--bg);
    border: 1px solid var(--md-primary);
  }

  .desc-card h3 { margin: 0 0 8px; font-size: 14px; }
  .desc-card p { margin: 0; white-space: pre-wrap; font-size: 12.5px; line-height: 1.75; color: var(--fg-2); }

  /* ---------- 弹窗 ---------- */
  .modal-mask { position: fixed; inset: 0; z-index: 95; background: rgb(0 0 0 / 0.6); backdrop-filter: blur(6px); display: grid; place-items: center; padding: 18px; }
  .modal-mask.dark { background: rgb(0 0 0 / 0.85); }
  .lb-box { position: relative; width: min(1100px, 94vw); border-radius: 16px; overflow: hidden; background: #070b09; border: 1px solid var(--line-strong); }
  .lb-box img { width: 100%; max-height: 80vh; object-fit: contain; display: block; }
  .lb-bar { display: flex; justify-content: space-between; align-items: center; padding: 10px 16px; background: var(--bg-1); }
  .modal-card { width: min(500px, 100%); padding: 20px 22px; border-radius: 18px; background: var(--bg-1); border: 1px solid var(--line-strong); }
  .modal-card.wide { width: min(620px, 100%); }
  .m-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
  .m-head h3 { margin: 0; font-size: 16px; }
  .m-foot { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: 12px; }
  .bench-selects { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
  .bench-selects label { display: flex; flex-direction: column; gap: 4px; }
  .bench-selects select { height: 32px; width: 100%; }
  .bench-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
  .bench-kpis div { padding: 8px 10px; border-radius: 10px; background: var(--bg); display: flex; flex-direction: column; gap: 2px; }
  .bench-kpis b { font-size: 14.5px; color: var(--md-primary); }
  .bench-bars { padding: 10px 12px; border-radius: 12px; background: var(--bg); }
  .bars-head { display: flex; justify-content: space-between; font-size: 11.5px; margin-bottom: 8px; }
  .bars-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 14px; }
  .bar-row { display: flex; align-items: center; gap: 8px; font-size: 11px; }
  .bar-row .track { flex: 1; height: 7px; border-radius: 4px; background: var(--bg-3); overflow: hidden; }
  .bar-row .fill { height: 100%; background: var(--md-primary); transition: width 90ms linear; }

  @media (max-width: 960px) {
    .hero-two-col, .bottom-two-col { grid-template-columns: 1fr; }
  }

  .c-item.notif-highlight, .sub-row.notif-highlight {
    border-radius: 12px;
    background: rgb(16 185 129 / 0.14);
    box-shadow: inset 0 0 0 1.5px rgb(52 211 153 / 0.6), 0 0 22px -6px rgb(16 185 129 / 0.35);
    transition: background 400ms ease, box-shadow 400ms ease;
  }
  .sub-row.notif-highlight {
    padding: 6px 8px;
  }
  .rows-list .row-card {
    content-visibility: auto;
    contain-intrinsic-size: auto 138px;
  }
</style>
