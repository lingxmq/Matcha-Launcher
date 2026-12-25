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
  const tags = tagsRaw
    .split(',')
    .map((t) => cleanText(t, 48))
    .filter(Boolean)
    .slice(0, 32);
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

/**
 * Fetch 1,000+ active Left 4 Dead 2 (AppID 550) servers synced with Valve Master Server (CN 1000 + HK 100 + TW 100)
 * directly over HTTPS 443 (zero proxy required in Mainland China, zero SteamAPI_Init, zero Steam Cloud sync).
 */
async function fetchMasterDirectoryPages() {
  const tasks = [
    ...[0, 100, 200, 300, 400, 500, 600, 700, 800, 900].map((off) =>
      `https://api.gamemonitoring.net/servers?game=550&country=CN&limit=100&offset=${off}`,
    ),
    'https://api.gamemonitoring.net/servers?game=550&country=HK&limit=100&offset=0',
    'https://api.gamemonitoring.net/servers?game=550&country=TW&limit=100&offset=0',
  ];

  const byConnect = new Map();
  await Promise.allSettled(
    tasks.map(async (url) => {
      const res = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'Matcha/1.0.3' },
        signal: AbortSignal.timeout(4200),
      });
      if (!res.ok) return;
      const payload = await res.json();
      const items = payload?.response?.items;
      if (!Array.isArray(items)) return;

      for (const it of items) {
        if (!it || it.status === false || !it.ip) continue;
        const gPort = Number(it.port) || 27015;
        const qPort = Number(it.query) || gPort;
        const addr = `${it.ip}:${qPort}`;
        const connectAddr = `${it.ip}:${gPort}`;
        if (byConnect.has(connectAddr)) continue;

        const name = cleanText(it.name, 120) || connectAddr;
        const map = cleanText(it.map, 64);
        const players = Math.max(0, Number(it.numplayers) || 0);
        const maxPlayers = Math.max(0, Number(it.maxplayers) || 8);
        const vac = it.secured !== false;
        const password = Boolean(it.private);
        const gameDesc = inferGameDesc(name, maxPlayers);
        const { mode, modeId } = classifyMode([], gameDesc, name);
        const tags = inferNativeTags({ name, maxPlayers, players, vac, modeId });

        byConnect.set(connectAddr, {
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
        });
      }
    }),
  );

  return byConnect;
}

/** Probe up to ~600 endpoints concurrently over a single UDPv4 socket in ~1.2s for real local ping & native sv_tags. */
async function probeUdpBatch(addresses, timeoutMs = 950) {
  const results = new Map();
  const targets = [];
  for (const raw of addresses) {
    try {
      const ep = parseServerAddress(raw);
      if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ep.host)) {
        targets.push(ep);
      }
    } catch { /* skip non-IPv4 */ }
  }
  if (!targets.length) return results;

  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4');
    const sentAt = new Map();
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      try { sock.close(); } catch { /* ignore */ }
      resolve(results);
    };

    sock.on('error', () => finish());

    sock.on('message', (msg, rinfo) => {
      const key = `${rinfo.address}:${rinfo.port}`;
      if (msg.length >= 9 && msg.readInt32LE(0) === -1 && msg[4] === 0x41) {
        const challenge = msg.subarray(5, 9);
        const pkt = Buffer.concat([A2S_HEADER, challenge]);
        sentAt.set(key, performance.now());
        try { sock.send(pkt, rinfo.port, rinfo.address); } catch { /* ignore */ }
        return;
      }
      if (msg.length >= 22 && msg.readInt32LE(0) === -1 && msg[4] === 0x49) {
        const t0 = sentAt.get(key) ?? performance.now() - 32;
        const rtt = Math.max(1, performance.now() - t0);
        const parsed = parseA2sInfoPacket(msg, rinfo.address, rinfo.port, rtt);
        if (parsed) results.set(key, parsed);
      }
    });

    sock.bind(0, '0.0.0.0', () => {
      try { sock.setRecvBufferSize(2 * 1024 * 1024); } catch { /* optional */ }
      let i = 0;
      const BATCH = 36;
      const pump = () => {
        if (settled) return;
        const end = Math.min(targets.length, i + BATCH);
        for (; i < end; i++) {
          const t = targets[i];
          const key = `${t.host}:${t.port}`;
          sentAt.set(key, performance.now());
          try { sock.send(A2S_HEADER, t.port, t.host); } catch { /* ignore */ }
        }
        if (i < targets.length) {
          setTimeout(pump, 10);
        } else {
          setTimeout(finish, timeoutMs);
        }
      };
      pump();
    });

    setTimeout(finish, timeoutMs + Math.ceil(targets.length / 36) * 14 + 280);
  });
}

function isCustomServer(s) {
  const gd = (s.gameDesc || '').trim();
  if (gd && gd !== 'Left 4 Dead 2') return true;
  if (s.maxPlayers > 8) return true;
  const customTagRe = /anne|purecoop|gravity|rpg|100tick|128tick|60tick|multislot|spx|si\d|zonemod|confogl|promod|hunter|witch|tank|custom|mod/i;
  return s.tags.some((t) => customTagRe.test(t));
}

export class ServerDiscovery {
  constructor(getSavedEntries) {
    this.getSavedEntries = getSavedEntries;
    this.cache = null;
    this.cacheAt = 0;
    this.inFlight = null;
    this.masterCache = new Map();
    this.masterAt = 0;
  }

  async getMasterDirectory(force = false) {
    if (!force && this.masterCache.size > 0 && Date.now() - this.masterAt < 45_000) {
      return new Map(this.masterCache);
    }
    const fetched = await fetchMasterDirectoryPages();
    if (fetched.size > 0) {
      this.masterCache = fetched;
      this.masterAt = Date.now();
    }
    return new Map(this.masterCache);
  }

  async discover({ force = false } = {}) {
    if (!force && this.cache && Date.now() - this.cacheAt < 18_000) {
      return this.cache;
    }
    if (this.inFlight) return this.inFlight;

    this.inFlight = (async () => {
      const [{ favorites: vdfFavs, history: vdfHist }, masterMap, saved] = await Promise.all([
        readLocalSteamVdfServers(),
        this.getMasterDirectory(force),
        this.getSavedEntries ? this.getSavedEntries() : Promise.resolve([]),
      ]);

      // Build prioritized UDP A2S_INFO probe list (user favorites/saved + populated master servers + low-offset CN servers + recent history)
      const udpTargets = new Set();
      for (const addr of vdfFavs.keys()) udpTargets.add(addr);
      for (const s of saved) if (s?.addr) udpTargets.add(s.addr);
      for (const sv of masterMap.values()) {
        if (udpTargets.size >= 520) break;
        udpTargets.add(sv.addr);
      }
      for (const addr of vdfHist.keys()) {
        if (udpTargets.size >= 640) break;
        udpTargets.add(addr);
      }

      const probed = await probeUdpBatch([...udpTargets], 920);

      // Merge Master Directory (1000+ servers) + live UDP A2S_INFO observations (real ping, exact gameDesc, full sv_tags)
      const mergedByConnect = new Map(masterMap);
      for (const liveRow of probed.values()) {
        const lastPlayed = vdfHist.get(liveRow.addr) ?? vdfHist.get(liveRow.connectAddr) ?? 0;
        const steamFavorite = vdfFavs.has(liveRow.addr) || vdfFavs.has(liveRow.connectAddr);
        mergedByConnect.set(liveRow.connectAddr, {
          ...liveRow,
          ...(lastPlayed ? { lastPlayed } : {}),
          ...(steamFavorite ? { steamFavorite: true } : {}),
        });
      }

      // Annotate remaining master servers with VDF favorite/history metadata if matched
      for (const [conn, row] of mergedByConnect.entries()) {
        const lp = row.lastPlayed ?? vdfHist.get(row.addr) ?? vdfHist.get(conn) ?? 0;
        const sf = row.steamFavorite || vdfFavs.has(row.addr) || vdfFavs.has(conn);
        if (lp || sf) {
          mergedByConnect.set(conn, {
            ...row,
            ...(lp ? { lastPlayed: lp } : {}),
            ...(sf ? { steamFavorite: true } : {}),
          });
        }
      }

      // Default ordering: pinged low-latency servers first, then active players descending
      const internet = [...mergedByConnect.values()].sort((a, b) => {
        const ap = a.ping ?? 9999;
        const bp = b.ping ?? 9999;
        if ((ap < 9999) !== (bp < 9999)) return ap < 9999 ? -1 : 1;
        if (ap !== bp) return ap - bp;
        return b.players - a.players;
      });
      const custom = internet.filter(isCustomServer);

      const buildVdfList = (addrMap, isFavTab = false) => {
        const rows = [];
        const seen = new Set();
        for (const [addr, lastPlayed] of addrMap.entries()) {
          const hit =
            probed.get(addr) ??
            mergedByConnect.get(addr) ??
            [...mergedByConnect.values()].find((x) => x.addr === addr);
          const key = hit ? hit.connectAddr : addr;
          if (seen.has(key)) continue;
          seen.add(key);
          if (hit) {
            rows.push({
              ...hit,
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
              ...(lastPlayed ? { lastPlayed } : {}),
              ...(isFavTab ? { steamFavorite: true } : {}),
            });
          }
        }
        return rows;
      };

      const favorites = buildVdfList(vdfFavs, true).sort(
        (a, b) => Number(b.responded) - Number(a.responded) || b.players - a.players || (a.ping ?? 9999) - (b.ping ?? 9999),
      );
      const history = buildVdfList(vdfHist, false)
        .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || Number(b.responded) - Number(a.responded))
        .slice(0, 220);

      const snapshot = {
        internet,
        custom,
        favorites,
        history,
        scannedCount: Math.max(mergedByConnect.size, udpTargets.size),
        onlineCount: internet.length,
        refreshedAt: new Date().toISOString(),
      };
      this.cache = snapshot;
      this.cacheAt = Date.now();
      return snapshot;
    })().finally(() => {
      this.inFlight = null;
    });

    return this.inFlight;
  }
}
