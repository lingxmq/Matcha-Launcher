import dgram from 'node:dgram';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseServerAddress } from './address.mjs';

const execFileAsync = promisify(execFile);

const MODE_LABELS = {
  coop: '战役',
  realism: '写实',
  versus: '对抗',
  teamversus: '对抗',
  survival: '生存',
  scavenge: '清道夫',
  teamscavenge: '清道夫',
  mutation4: '战役',
};

const A2S_HEADER = Buffer.from([
  0xff, 0xff, 0xff, 0xff, 0x54,
  ...Buffer.from('Source Engine Query\0', 'ascii'),
]);

const cleanText = (v, max = 160) =>
  typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, max) : '';

function readCString(buf, offset) {
  let end = offset;
  while (end < buf.length && buf[end] !== 0x00) end++;
  return { value: buf.toString('utf8', offset, end), next: Math.min(buf.length, end + 1) };
}

function classifyMode(tags, gameDesc, name) {
  for (const rawTag of tags) {
    const t = rawTag.toLowerCase();
    if (MODE_LABELS[t]) return { mode: MODE_LABELS[t], modeId: t };
  }
  const blob = `${gameDesc} ${name}`.toLowerCase();
  if (blob.includes('药役') || blob.includes('对抗') || blob.includes('versus') || blob.includes('zonemod')) {
    return { mode: '对抗', modeId: 'versus' };
  }
  if (blob.includes('写实') || blob.includes('写专') || blob.includes('realism')) {
    return { mode: '写实', modeId: 'realism' };
  }
  if (blob.includes('生还') || blob.includes('生存') || blob.includes('survival')) {
    return { mode: '生存', modeId: 'survival' };
  }
  if (blob.includes('清道夫') || blob.includes('scavenge')) {
    return { mode: '清道夫', modeId: 'scavenge' };
  }
  return { mode: '战役', modeId: 'coop' };
}

/** Infer native openserverbrowser-compatible tags & gameDesc before/without UDP A2S response so 1000+ servers are 100% searchable by tag & name. */
function inferNativeTags({ name, maxPlayers, players, vac, modeId }) {
  const tags = new Set();
  if (modeId) tags.add(modeId);
  if (players === 0) tags.add('empty');
  if (maxPlayers > 0 && players >= maxPlayers) tags.add('full');
  const low = `${name}`.toLowerCase();
  if (low.includes('anne')) tags.add('Anne');
  if (low.includes('purecoop') || low.includes('纯净')) tags.add('PureCoop');
  if (low.includes('100tick')) tags.add('100tick');
  else if (low.includes('128tick')) tags.add('128tick');
  else if (low.includes('60tick')) tags.add('60tick');
  if (low.includes('rpg')) tags.add('rpg');
  if (maxPlayers > 8 || low.includes('多人') || low.includes('多特') || /\d+特/.test(low)) tags.add('multislots');
  if (low.includes('药役') || low.includes('zonemod')) tags.add('zonemod');
  tags.add(vac ? 'secure' : 'insecure');
  return [...tags];
}

function inferGameDesc(name, maxPlayers) {
  const low = name.toLowerCase();
  if (low.includes('电信')) return '电信服';
  if (low.includes('purecoop')) return 'PureCoop';
  if (low.includes('rpg')) return 'RPG战役';
  if (low.includes('药役') || low.includes('对抗')) return '对抗服';
  if (low.includes('无限火力') || maxPlayers > 12) return '多人改服';
  if (/\d+特/.test(low) || low.includes('多特')) return '多特战役';
  return 'Left 4 Dead 2';
}

function parseA2sInfoPacket(buf, host, queryPort, pingMs) {
  if (buf.length < 22) return null;
  if (buf.readInt32LE(0) !== -1 || buf[4] !== 0x49) return null;

  let pos = 6;
  const nameRes = readCString(buf, pos); pos = nameRes.next;
  const mapRes = readCString(buf, pos); pos = mapRes.next;
  const folderRes = readCString(buf, pos); pos = folderRes.next;
  const gameRes = readCString(buf, pos); pos = gameRes.next;

  if (pos + 9 > buf.length) return null;
  const appId = buf.readUInt16LE(pos); pos += 2;
  const folder = cleanText(folderRes.value, 40).toLowerCase();
  if (appId !== 550 && folder !== 'left4dead2') return null;

  const players = buf[pos++];
  const maxPlayers = buf[pos++];
  const bots = buf[pos++];
  pos += 2;
  const password = buf[pos++] === 1;
  const vac = buf[pos++] === 1;

  const verRes = readCString(buf, pos); pos = verRes.next;
  void verRes;

  let gamePort = queryPort;
  let tagsRaw = '';
  if (pos < buf.length) {
    const edf = buf[pos++];
    if ((edf & 0x80) && pos + 2 <= buf.length) {
      gamePort = buf.readUInt16LE(pos);
      pos += 2;
    }
    if ((edf & 0x10) && pos + 8 <= buf.length) pos += 8;
    if ((edf & 0x40) && pos + 2 <= buf.length) {
      pos += 2;
      const tvName = readCString(buf, pos);
      pos = tvName.next;
    }
    if (edf & 0x20) {
      const kw = readCString(buf, pos);
      tagsRaw = kw.value;
      pos = kw.next;
    }
  }

  const name = cleanText(nameRes.value, 120) || `${host}:${gamePort}`;
  const map = cleanText(mapRes.value, 64);
  const gameDesc = cleanText(gameRes.value, 80) || 'Left 4 Dead 2';
  const seenTags = new Set();
  const tags = [];
  for (const raw of tagsRaw.split(',')) {
    const t = cleanText(raw, 48);
    if (!t) continue;
    const low = t.toLowerCase();
    if (seenTags.has(low)) continue;
    seenTags.add(low);
    tags.push(t);
    if (tags.length >= 32) break;
  }
  const { mode, modeId } = classifyMode(tags, gameDesc, name);

  return {
    addr: `${host}:${queryPort}`,
    connectAddr: `${host}:${gamePort}`,
    name,
    gameDesc,
    map,
    mode,
    modeId,
    players,
    maxPlayers,
    bots,
    ping: Math.max(1, Math.round(pingMs)),
    tags: tags.length ? tags : inferNativeTags({ name, maxPlayers, players, vac, modeId }),
    vac,
    password,
    responded: true,
  };
}

async function detectSteamPath() {
  if (process.platform === 'win32') {
    try {
      const { stdout } = await execFileAsync('reg.exe', [
        'query',
        'HKCU\\Software\\Valve\\Steam',
        '/v',
        'SteamPath',
      ], { timeout: 1500, windowsHide: true });
      const m = stdout.match(/SteamPath\s+REG_SZ\s+(.+)/i);
      if (m?.[1]) return m[1].trim().replace(/\//g, '\\');
    } catch { /* fallback below */ }
  }
  const candidates = ['E:\\Steam', 'D:\\Steam', 'C:\\Program Files (x86)\\Steam', 'C:\\Steam', 'F:\\Steam'];
  for (const c of candidates) {
    try {
      await fs.access(path.join(c, 'userdata'));
      return c;
    } catch { /* next */ }
  }
  return null;
}

function parseServerBrowserVdf(text) {
  const favorites = new Map();
  const history = new Map();

  const extractSection = (sectionName) => {
    const idx = text.indexOf(`"${sectionName}"`);
    if (idx < 0) return '';
    const openBrace = text.indexOf('{', idx);
    if (openBrace < 0) return '';
    let depth = 0;
    for (let i = openBrace; i < text.length; i++) {
      const ch = text[i];
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return text.slice(openBrace + 1, i);
      }
    }
    return '';
  };

  const parseEntries = (block, targetMap) => {
    const entryRegex = /\{\s*([^{}]+)\}/g;
    for (const m of block.matchAll(entryRegex)) {
      const body = m[1];
      const addrMatch = body.match(/"address"\s+"([0-9]{1,3}(?:\.[0-9]{1,3}){3}:\d{1,5})"/i);
      if (!addrMatch) continue;
      const addr = addrMatch[1];
      const appMatch = body.match(/"appid"\s+"(\d+)"/i);
      const appId = appMatch ? Number(appMatch[1]) : 0;
      if (appId !== 0 && appId !== 550) continue;
      const lpMatch = body.match(/"LastPlayed"\s+"(\d+)"/i);
      const lastPlayed = lpMatch ? Number(lpMatch[1]) : 0;
      const prev = targetMap.get(addr) ?? 0;
      if (lastPlayed >= prev) targetMap.set(addr, lastPlayed);
    }
  };

  parseEntries(extractSection('favorites'), favorites);
  parseEntries(extractSection('history'), history);
  return { favorites, history };
}

async function readLocalSteamVdfServers() {
  const favorites = new Map();
  const history = new Map();
  const steamRoot = await detectSteamPath();
  if (!steamRoot) return { favorites, history };

  try {
    const userdataDir = path.join(steamRoot, 'userdata');
    const accounts = await fs.readdir(userdataDir, { withFileTypes: true });
    for (const acc of accounts) {
      if (!acc.isDirectory() || !/^\d+$/.test(acc.name)) continue;
      const vdfPath = path.join(userdataDir, acc.name, '7', 'remote', 'serverbrowser_hist.vdf');
      try {
        const content = await fs.readFile(vdfPath, 'utf8');
        const parsed = parseServerBrowserVdf(content);
        for (const [addr, lp] of parsed.favorites) {
          favorites.set(addr, Math.max(favorites.get(addr) ?? 0, lp));
        }
        for (const [addr, lp] of parsed.history) {
          history.set(addr, Math.max(history.get(addr) ?? 0, lp));
        }
      } catch { /* account has no serverbrowser_hist.vdf */ }
    }
  } catch { /* ignore */ }
  return { favorites, history };
}

function isCustomServer(s) {
  const gd = (s.gameDesc || '').trim();
  if (gd && gd !== 'Left 4 Dead 2') return true;
  if (s.maxPlayers > 8) return true;
  const customTagRe = /anne|purecoop|gravity|rpg|100tick|128tick|60tick|multislot|spx|si\d|zonemod|confogl|promod|hunter|witch|tank|custom|mod/i;
  return s.tags.some((t) => customTagRe.test(t));
}

function parseMasterItem(it) {
  if (!it || it.status === false || !it.ip) return null;
  const gPort = Number(it.port) || 27015;
  const qPort = Number(it.query) || gPort;
  const addr = `${it.ip}:${qPort}`;
  const connectAddr = `${it.ip}:${gPort}`;
  const name = cleanText(it.name, 120) || connectAddr;
  const map = cleanText(it.map, 64);
  const players = Math.max(0, Number(it.numplayers) || 0);
  const maxPlayers = Math.max(0, Number(it.maxplayers) || 8);
  const vac = it.secured !== false;
  const password = Boolean(it.private);
  const gameDesc = inferGameDesc(name, maxPlayers);
  const { mode, modeId } = classifyMode([], gameDesc, name);
  const tags = inferNativeTags({ name, maxPlayers, players, vac, modeId });
  const row = {
    addr,
    connectAddr,
    name,
    gameDesc,
    map,
    mode,
    modeId,
    players,
    maxPlayers,
    bots: 0,
    ping: null,
    tags,
    vac,
    password,
    responded: true,
    isCustom: false,
  };
  row.isCustom = isCustomServer(row);
  return row;
}

/**
 * Stream 20,000+ active Left 4 Dead 2 (AppID 550) servers directly on the player's own PC (zero load on our community server):
 * - Wave 1 (t = 0~500ms): Domestic priority burst (CN top 1400 + HK + TW) so low-latency & populated servers hit screen first;
 * - Wave 2 (t = 500ms~4.2s): 16 keep-alive workers progressively pull all remaining global online servers (~20,800+ servers) until online === 0.
 */
async function streamMasterDirectoryPages(onShard, signal) {
  const seenConnect = new Set();
  const fullMap = new Map();
  const ua = `Matcha/${process.env.MATCHA_APP_VERSION || '1.0.9'}`;

  const fetchOneShard = async (url, shardIdx, timeoutMs = 4500) => {
    if (signal?.aborted) return { onlineInPage: 0, totalItems: 0 };
    const reqSignal = signal
      ? AbortSignal.any([AbortSignal.timeout(timeoutMs), signal])
      : AbortSignal.timeout(timeoutMs);
    const res = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': ua },
      signal: reqSignal,
    });
    if (!res.ok) return { onlineInPage: 0, totalItems: 0 };
    const payload = await res.json();
    const items = payload?.response?.items;
    if (!Array.isArray(items)) return { onlineInPage: 0, totalItems: 0 };

    let onlineInPage = 0;
    const shardRows = [];
    for (const it of items) {
      if (it && it.status !== false && it.ip) onlineInPage++;
      const row = parseMasterItem(it);
      if (!row || seenConnect.has(row.connectAddr)) continue;
      seenConnect.add(row.connectAddr);
      fullMap.set(row.connectAddr, row);
      shardRows.push(row);
    }
    if (shardRows.length) {
      shardRows.sort((a, b) => b.players - a.players);
      onShard?.(shardRows, shardIdx);
    }
    return { onlineInPage, totalItems: items.length };
  };

  // Wave 1: Domestic & Asia-Pacific priority burst
  const priorityUrls = [
    ...[0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300].map(
      (off) => `https://api.gamemonitoring.net/servers?game=550&country=CN&limit=100&offset=${off}`,
    ),
    'https://api.gamemonitoring.net/servers?game=550&country=HK&limit=100&offset=0',
    'https://api.gamemonitoring.net/servers?game=550&country=TW&limit=100&offset=0',
  ];

  await Promise.allSettled(
    priorityUrls.map((url, idx) => fetchOneShard(url, idx, 4200)),
  );

  // Wave 2: Full global master list (20,000+ online servers) via 16 keep-alive workers on the player's own PC
  const MAX_GLOBAL_OFFSET = 23500;
  let nextOffset = 0;
  let stopOffset = MAX_GLOBAL_OFFSET;
  let shardCounter = priorityUrls.length;

  const worker = async () => {
    while (!signal?.aborted) {
      const off = nextOffset;
      nextOffset += 100;
      if (off >= stopOffset) break;
      try {
        const { onlineInPage, totalItems } = await fetchOneShard(
          `https://api.gamemonitoring.net/servers?game=550&limit=100&offset=${off}`,
          shardCounter++,
          4800,
        );
        if (totalItems === 0 || onlineInPage === 0) {
          stopOffset = Math.min(stopOffset, off);
          break;
        }
      } catch {
        // Skip single transient shard timeout without aborting other workers
      }
    }
  };

  await Promise.allSettled(Array.from({ length: 24 }, () => worker()));
  return fullMap;
}

/**
 * Open a single UDPv4 socket at t=0ms with sliding-window concurrency control + dual-handshake min-RTT filtering.
 * Prevents userspace NAT/GeoIP queue inflation when Clash TUN (Meta Tunnel) or game accelerators are active,
 * while firing `onResult(liveRow)` immediately as each A2S_INFO packet returns (domestic servers respond in 18~60ms).
 */
class StreamingUdpProber {
  constructor({
    maxTargets = 700,
    maxInFlight = 18,
    slotTimeoutMs = 420,
    tailTimeoutMs = 260,
    hardTimeoutMs = 6800,
    onResult,
  }) {
    this.maxTargets = maxTargets;
    this.maxInFlight = maxInFlight;
    this.slotTimeoutMs = slotTimeoutMs;
    this.tailTimeoutMs = tailTimeoutMs;
    this.onResult = onResult;
    this.queuedSet = new Set();
    this.sendQueue = [];
    this.inFlight = new Set();
    this.slotTimers = new Map();
    this.sentAt = new Map();
    this.firstRtt = new Map();
    this.results = new Map();
    this.sock = dgram.createSocket('udp4');
    this.bound = false;
    this.sealed = false;
    this.settled = false;
    this.tailTimer = null;
    this.hardTimer = null;
    this.resolveDone = null;

    this.donePromise = new Promise((resolve) => {
      this.resolveDone = resolve;
    });

    this.sock.on('error', () => this.finish());
    this.sock.on('message', (msg, rinfo) => this.handleMessage(msg, rinfo));
    this.sock.bind(0, '0.0.0.0', () => {
      this.bound = true;
      try { this.sock.setRecvBufferSize(2 * 1024 * 1024); } catch { /* optional */ }
      try { this.sock.setSendBufferSize(512 * 1024); } catch { /* optional */ }
      this.schedulePump();
    });
    this.hardTimer = setTimeout(() => this.finish(), hardTimeoutMs);
  }

  get queuedCount() {
    return this.queuedSet.size;
  }

  get respondedCount() {
    return this.results.size;
  }

  setConcurrency(nextMax) {
    if (this.settled || !Number.isFinite(nextMax) || nextMax < 1) return;
    this.maxInFlight = Math.round(nextMax);
    this.schedulePump();
  }

  releaseSlot(key) {
    const tm = this.slotTimers.get(key);
    if (tm) {
      clearTimeout(tm);
      this.slotTimers.delete(key);
    }
    this.inFlight.delete(key);
  }

  armSlotTimer(key, ms = this.slotTimeoutMs) {
    const prev = this.slotTimers.get(key);
    if (prev) clearTimeout(prev);
    this.slotTimers.set(
      key,
      setTimeout(() => {
        this.slotTimers.delete(key);
        if (this.inFlight.delete(key)) {
          this.schedulePump();
        }
      }, ms),
    );
  }

  enqueue(addresses) {
    if (this.settled) return;
    let added = 0;
    for (const raw of addresses) {
      if (this.queuedSet.size >= this.maxTargets) break;
      if (!raw || this.queuedSet.has(raw)) continue;
      try {
        const ep = parseServerAddress(raw);
        if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ep.host)) continue;
        const key = `${ep.host}:${ep.port}`;
        if (this.queuedSet.has(key)) continue;
        this.queuedSet.add(key);
        this.sendQueue.push(ep);
        added++;
      } catch { /* skip invalid endpoint */ }
    }
    if (added > 0) this.schedulePump();
    else if (this.sealed && this.sendQueue.length === 0 && this.inFlight.size === 0) this.armTailTimer();
  }

  schedulePump() {
    if (this.settled || !this.bound) return;
    if (this.sendQueue.length > 0 && this.tailTimer) {
      clearTimeout(this.tailTimer);
      this.tailTimer = null;
    }
    while (this.inFlight.size < this.maxInFlight && this.sendQueue.length > 0) {
      const ep = this.sendQueue.shift();
      const key = `${ep.host}:${ep.port}`;
      this.inFlight.add(key);
      this.sentAt.set(key, performance.now());
      this.armSlotTimer(key, this.slotTimeoutMs);
      try {
        this.sock.send(A2S_HEADER, ep.port, ep.host);
      } catch {
        this.releaseSlot(key);
      }
    }
    if (this.sealed && this.sendQueue.length === 0 && this.inFlight.size === 0) {
      this.armTailTimer();
    }
  }

  handleMessage(msg, rinfo) {
    if (this.settled) return;
    const key = `${rinfo.address}:${rinfo.port}`;
    const now = performance.now();
    if (msg.length >= 9 && msg.readInt32LE(0) === -1 && msg[4] === 0x41) {
      const tInit = this.sentAt.get(key);
      if (tInit !== undefined) {
        this.firstRtt.set(key, Math.max(1, now - tInit));
      }
      const challenge = msg.subarray(5, 9);
      const pkt = Buffer.concat([A2S_HEADER, challenge]);
      this.sentAt.set(key, performance.now());
      if (this.inFlight.has(key)) {
        this.armSlotTimer(key, this.slotTimeoutMs);
      }
      try { this.sock.send(pkt, rinfo.port, rinfo.address); } catch { /* ignore */ }
      return;
    }
    if (msg.length >= 22 && msg.readInt32LE(0) === -1 && msg[4] === 0x49) {
      const t0 = this.sentAt.get(key) ?? now - 32;
      const rtt2 = Math.max(1, now - t0);
      const rtt1 = this.firstRtt.get(key);
      const rtt = rtt1 !== undefined ? Math.min(rtt1, rtt2) : rtt2;
      this.releaseSlot(key);
      const parsed = parseA2sInfoPacket(msg, rinfo.address, rinfo.port, rtt);
      if (parsed) {
        parsed.isCustom = isCustomServer(parsed);
        this.results.set(key, parsed);
        this.onResult?.(parsed);
      }
      if (this.sealed && this.sendQueue.length === 0 && this.results.size >= this.queuedSet.size) {
        this.finish();
        return;
      }
      this.schedulePump();
    }
  }

  armTailTimer() {
    if (this.settled || this.tailTimer) return;
    if (this.queuedSet.size === 0 || this.results.size >= this.queuedSet.size) {
      this.finish();
      return;
    }
    this.tailTimer = setTimeout(() => this.finish(), this.tailTimeoutMs);
  }

  sealAndWait() {
    this.sealed = true;
    if (this.sendQueue.length === 0 && this.inFlight.size === 0) {
      this.armTailTimer();
    }
    return this.donePromise;
  }

  finish() {
    if (this.settled) return;
    this.settled = true;
    if (this.tailTimer) clearTimeout(this.tailTimer);
    if (this.hardTimer) clearTimeout(this.hardTimer);
    for (const tm of this.slotTimers.values()) clearTimeout(tm);
    this.slotTimers.clear();
    this.inFlight.clear();
    try { this.sock.close(); } catch { /* ignore */ }
    this.resolveDone?.(this.results);
  }
}

export class ServerDiscovery {
  constructor(getSavedEntries, emit) {
    this.getSavedEntries = getSavedEntries;
    this.emit = emit;
    this.cache = null;
    this.cacheAt = 0;
    this.inFlight = null;
    this.masterCache = new Map();
    this.masterAt = 0;
    this.runSeq = 0;
    this.activeAbort = null;
    this.activeProber = null;
  }

  cancelDiscover() {
    let cancelled = false;
    if (this.activeAbort && !this.activeAbort.signal.aborted) {
      this.activeAbort.abort();
      cancelled = true;
    }
    if (this.activeProber && !this.activeProber.settled) {
      this.activeProber.finish();
      cancelled = true;
    }
    if (cancelled) {
      this.cacheAt = 0;
      this.masterAt = 0;
    }
    return { cancelled };
  }

  async discover({ force = false } = {}) {
    if (!force && this.cache && Date.now() - this.cacheAt < 18_000) {
      return this.cache;
    }
    if (this.inFlight) return this.inFlight;

    const runId = ++this.runSeq;
    const abortCtrl = new AbortController();
    this.activeAbort = abortCtrl;

    this.inFlight = (async () => {
      this.emit?.({
        type: 'servers_discover_progress',
        runId,
        phase: 'start',
        probedCount: 0,
        probeTotal: 0,
        onlineCount: 0,
      });

      let vdfFavs = new Map();
      let vdfHist = new Map();
      const mergedByConnect = new Map();
      const addrToConnect = new Map();
      const dirtyConnects = new Set();
      let dirtyFavs = false;
      let dirtyHist = false;
      let flushTimer = null;

      const annotateRow = (row) => {
        const lastPlayed = row.lastPlayed ?? vdfHist.get(row.addr) ?? vdfHist.get(row.connectAddr) ?? 0;
        const steamFavorite = Boolean(row.steamFavorite || vdfFavs.has(row.addr) || vdfFavs.has(row.connectAddr));
        const isCustom = row.isCustom ?? isCustomServer(row);
        return {
          ...row,
          isCustom,
          ...(lastPlayed ? { lastPlayed } : {}),
          ...(steamFavorite ? { steamFavorite: true } : {}),
        };
      };

      const buildVdfList = (addrMap, isFavTab = false, probedMap) => {
        const rows = [];
        const seen = new Set();
        for (const [addr, lastPlayed] of addrMap.entries()) {
          const mappedConn = addrToConnect.get(addr) ?? addr;
          const hit = probedMap.get(addr) ?? mergedByConnect.get(mappedConn) ?? mergedByConnect.get(addr);
          const key = hit ? hit.connectAddr : addr;
          if (seen.has(key)) continue;
          seen.add(key);
          if (hit) {
            rows.push({
              ...hit,
              isCustom: hit.isCustom ?? isCustomServer(hit),
              ...(lastPlayed ? { lastPlayed } : {}),
              ...(isFavTab || vdfFavs.has(addr) ? { steamFavorite: true } : {}),
            });
          } else {
            rows.push({
              addr,
              connectAddr: addr,
              name: addr,
              gameDesc: '离线或未响应',
              map: '',
              mode: '未知',
              modeId: '',
              players: 0,
              maxPlayers: 0,
              bots: 0,
              ping: null,
              tags: [],
              vac: false,
              password: false,
              responded: false,
              isCustom: false,
              ...(lastPlayed ? { lastPlayed } : {}),
              ...(isFavTab ? { steamFavorite: true } : {}),
            });
          }
        }
        return rows;
      };

      let prober;
      const flushBatch = () => {
        flushTimer = null;
        if (!dirtyConnects.size && !dirtyFavs && !dirtyHist) return;

        const upserts = [];
        for (const conn of dirtyConnects) {
          const row = mergedByConnect.get(conn);
          if (row) upserts.push(row);
        }
        dirtyConnects.clear();

        const payload = {
          type: 'servers_discover_progress',
          runId,
          phase: 'batch',
          upserts,
          probedCount: prober ? prober.respondedCount : 0,
          probeTotal: prober ? prober.queuedCount : 0,
          onlineCount: mergedByConnect.size,
        };

        if (dirtyFavs && vdfFavs.size > 0) {
          dirtyFavs = false;
          payload.favorites = buildVdfList(vdfFavs, true, prober.results);
        }
        if (dirtyHist && vdfHist.size > 0) {
          dirtyHist = false;
          payload.history = buildVdfList(vdfHist, false, prober.results)
            .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || Number(b.responded) - Number(a.responded))
            .slice(0, 220);
        }

        this.emit?.(payload);
      };

      const scheduleFlush = () => {
        if (!flushTimer) {
          const delayMs = mergedByConnect.size < 1800 ? 120 : 260;
          flushTimer = setTimeout(flushBatch, delayMs);
        }
      };

      prober = new StreamingUdpProber({
        maxTargets: 820,
        maxInFlight: 20,
        slotTimeoutMs: 320,
        tailTimeoutMs: 240,
        hardTimeoutMs: 14000,
        onResult: (liveRow) => {
          if (abortCtrl.signal.aborted) return;
          const prevConn = addrToConnect.get(liveRow.addr);
          if (prevConn && prevConn !== liveRow.connectAddr && mergedByConnect.has(prevConn)) {
            const prev = mergedByConnect.get(prevConn);
            if (prev && prev.ping === null) mergedByConnect.delete(prevConn);
          }
          const enriched = annotateRow(liveRow);
          addrToConnect.set(enriched.addr, enriched.connectAddr);
          mergedByConnect.set(enriched.connectAddr, enriched);
          dirtyConnects.add(enriched.connectAddr);
          if (vdfFavs.has(enriched.addr) || vdfFavs.has(enriched.connectAddr)) dirtyFavs = true;
          if (vdfHist.has(enriched.addr) || vdfHist.has(enriched.connectAddr)) dirtyHist = true;
          scheduleFlush();
        },
      });
      this.activeProber = prober;

      // Producer 1 (finishes in ~15ms): local Steam serverbrowser_hist.vdf + Matcha saved servers -> probe immediately!
      const localTask = Promise.all([
        readLocalSteamVdfServers(),
        this.getSavedEntries ? this.getSavedEntries() : Promise.resolve([]),
      ]).then(([{ favorites, history }, saved]) => {
        vdfFavs = favorites;
        vdfHist = history;

        // Re-annotate any rows that already arrived before VDF finished
        for (const [conn, row] of mergedByConnect.entries()) {
          const next = annotateRow(row);
          if (next.lastPlayed !== row.lastPlayed || next.steamFavorite !== row.steamFavorite) {
            mergedByConnect.set(conn, next);
            dirtyConnects.add(conn);
          }
        }

        const priorityTargets = [];
        for (const addr of vdfFavs.keys()) priorityTargets.push(addr);
        for (const s of saved) if (s?.addr) priorityTargets.push(s.addr);
        const recentHist = [...vdfHist.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 140)
          .map(([addr]) => addr);
        priorityTargets.push(...recentHist);

        prober.enqueue(priorityTargets);
        if (vdfFavs.size > 0) dirtyFavs = true;
        if (vdfHist.size > 0) dirtyHist = true;
        scheduleFlush();
      });

      // Producer 2 (streams each 100-server page in 120~600ms): Master Directory shards
      const directoryTask = (async () => {
        const useWarmMaster = !force && this.masterCache.size > 0 && Date.now() - this.masterAt < 45_000;
        const ingestRows = (rows, shardIdx = 0) => {
          const probeCandidates = [];
          for (const rawRow of rows) {
            // Never overwrite an already-probed live UDP observation with directory snapshot data
            const existing = mergedByConnect.get(rawRow.connectAddr);
            if (existing && existing.ping !== null) continue;
            const enriched = annotateRow(rawRow);
            addrToConnect.set(enriched.addr, enriched.connectAddr);
            mergedByConnect.set(enriched.connectAddr, enriched);
            dirtyConnects.add(enriched.connectAddr);
            if (shardIdx < 16 && (enriched.players > 0 || shardIdx < 6)) {
              probeCandidates.push(enriched.addr);
            }
          }
          if (probeCandidates.length) prober.enqueue(probeCandidates);
          scheduleFlush();
        };

        if (useWarmMaster) {
          prober.setConcurrency(22);
          const cachedRows = [...this.masterCache.values()].sort((a, b) => b.players - a.players);
          ingestRows(cachedRows, 0);
          prober.enqueue(cachedRows.slice(0, 540).map((r) => r.addr));
        } else {
          const fetched = await streamMasterDirectoryPages((shardRows, shardIdx) => {
            if (abortCtrl.signal.aborted) return;
            ingestRows(shardRows, shardIdx);
          }, abortCtrl.signal);
          prober.setConcurrency(22);
          if (!abortCtrl.signal.aborted && fetched.size > 0) {
            this.masterCache = fetched;
            this.masterAt = Date.now();
            // Fill any remaining UDP probe budget with unprobed directory endpoints
            prober.enqueue([...fetched.values()].slice(0, 560).map((r) => r.addr));
          }
        }
      })();

      await Promise.all([localTask, directoryTask]);
      const probed = await prober.sealAndWait();

      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }

      // Final summary ordering: pinged low-latency servers first, then active players descending
      const internet = [...mergedByConnect.values()].map(annotateRow).sort((a, b) => {
        const ap = a.ping ?? 9999;
        const bp = b.ping ?? 9999;
        if ((ap < 9999) !== (bp < 9999)) return ap < 9999 ? -1 : 1;
        if (ap !== bp) return ap - bp;
        return b.players - a.players;
      });
      const custom = internet.filter((s) => s.isCustom);

      const favorites = buildVdfList(vdfFavs, true, probed).sort(
        (a, b) => Number(b.responded) - Number(a.responded) || b.players - a.players || (a.ping ?? 9999) - (b.ping ?? 9999),
      );
      const history = buildVdfList(vdfHist, false, probed)
        .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || Number(b.responded) - Number(a.responded))
        .slice(0, 220);

      const snapshot = {
        internet,
        custom,
        favorites,
        history,
        scannedCount: Math.max(mergedByConnect.size, prober.queuedCount),
        onlineCount: internet.length,
        refreshedAt: new Date().toISOString(),
      };
      if (!abortCtrl.signal.aborted) {
        this.cache = snapshot;
        this.cacheAt = Date.now();
      }

      this.emit?.({
        type: 'servers_discover_progress',
        runId,
        phase: 'done',
        probedCount: prober.respondedCount,
        probeTotal: prober.queuedCount,
        onlineCount: internet.length,
      });

      return snapshot;
    })().finally(() => {
      if (this.activeAbort === abortCtrl) this.activeAbort = null;
      this.activeProber = null;
      this.inFlight = null;
    });

    return this.inFlight;
  }

  /**
   * On-demand client-PC UDP latency prober for currently visible/searched rows (e.g. when player searches or scrolls among 20,000+ servers).
   * Runs 100% locally on the player's own computer.
   */
  async probeAddresses(addresses = []) {
    if (!Array.isArray(addresses) || !addresses.length) return [];
    const targets = addresses.slice(0, 56);
    const prober = new StreamingUdpProber({
      maxTargets: 56,
      maxInFlight: 16,
      slotTimeoutMs: 420,
      tailTimeoutMs: 240,
      hardTimeoutMs: 2600,
    });
    prober.enqueue(targets);
    const resultsMap = await prober.sealAndWait();
    const liveRows = [...resultsMap.values()].map((r) => ({
      ...r,
      isCustom: r.isCustom ?? isCustomServer(r),
    }));

    if (liveRows.length && this.cache) {
      const byAddr = new Map();
      const byConn = new Map();
      for (const r of liveRows) {
        byAddr.set(r.addr, r);
        byConn.set(r.connectAddr, r);
      }
      const upsertArr = (arr, filterFn = null) => {
        const matchedKeys = new Set();
        const next = arr.map((item) => {
          const hit = byConn.get(item.connectAddr) ?? byAddr.get(item.addr);
          if (!hit) return item;
          matchedKeys.add(hit.connectAddr);
          return {
            ...item,
            ...hit,
            ...(item.lastPlayed ? { lastPlayed: item.lastPlayed } : {}),
            ...(item.steamFavorite ? { steamFavorite: true } : {}),
          };
        });
        for (const r of liveRows) {
          if (!matchedKeys.has(r.connectAddr) && (!filterFn || filterFn(r))) {
            next.push(r);
          }
        }
        return next;
      };
      this.cache = {
        ...this.cache,
        internet: upsertArr(this.cache.internet),
        custom: upsertArr(this.cache.custom, (r) => r.isCustom),
        favorites: this.cache.favorites.map((item) => {
          const hit = byConn.get(item.connectAddr) ?? byAddr.get(item.addr);
          return hit ? { ...item, ...hit, ...(item.lastPlayed ? { lastPlayed: item.lastPlayed } : {}), steamFavorite: true } : item;
        }),
        history: this.cache.history.map((item) => {
          const hit = byConn.get(item.connectAddr) ?? byAddr.get(item.addr);
          return hit ? { ...item, ...hit, ...(item.lastPlayed ? { lastPlayed: item.lastPlayed } : {}) } : item;
        }),
      };
    }

    return liveRows;
  }
}
