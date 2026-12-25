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

// Public Chinese L4D2 dedicated cluster seed endpoints so brand-new installs also discover active servers immediately.
const SEED_ENDPOINTS = [
  '118.25.143.148:38533',
  '118.25.143.148:38534',
  '119.91.253.228:35020',
  '103.39.66.180:13001',
  '103.39.66.180:13002',
  '103.39.66.180:13003',
  '103.39.66.181:13007',
  '43.139.222.111:35006',
  '43.139.222.111:35007',
  '43.138.155.84:35008',
  '180.188.21.24:5801',
  '180.188.21.24:5804',
  '180.188.21.24:5805',
  '180.188.21.24:5806',
  '180.188.21.24:5809',
  '180.188.24.50:23361',
  '180.188.24.50:23362',
  '202.189.12.139:23361',
  '202.189.12.139:23362',
];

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
  if (tags.length > 0 || gameDesc) return { mode: '战役', modeId: 'coop' };
  return { mode: '未知', modeId: '' };
}

function parseA2sInfoPacket(buf, host, queryPort, pingMs) {
  // Single-packet A2S response header: FF FF FF FF 49 ...
  if (buf.length < 22) return null;
  if (buf.readInt32LE(0) !== -1 || buf[4] !== 0x49) return null;

  let pos = 6; // skip header (4) + 0x49 (1) + protocol (1)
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
  pos += 2; // serverType + environment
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
    if ((edf & 0x10) && pos + 8 <= buf.length) {
      pos += 8; // steamID64
    }
    if ((edf & 0x40) && pos + 2 <= buf.length) {
      pos += 2; // SourceTV port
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
    tags,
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
        const stat = await fs.stat(vdfPath);
        const content = await fs.readFile(vdfPath, 'utf8');
        const parsed = parseServerBrowserVdf(content);
        for (const [addr, lp] of parsed.favorites) {
          favorites.set(addr, Math.max(favorites.get(addr) ?? 0, lp));
        }
        for (const [addr, lp] of parsed.history) {
          // Prefer more recently modified VDF timestamps
          const prev = history.get(addr);
          if (prev === undefined || lp > prev || stat.mtimeMs > 0) {
            history.set(addr, Math.max(prev ?? 0, lp));
          }
        }
      } catch { /* account has no serverbrowser_hist.vdf */ }
    }
  } catch { /* ignore */ }
  return { favorites, history };
}

/** Probe up to ~600 endpoints concurrently over a single UDPv4 socket in ~1.2s. */
async function probeUdpBatch(addresses, timeoutMs = 1150) {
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
        // Reply to Source S2C_CHALLENGE immediately and reset RTT timer for accurate ping
        const challenge = msg.subarray(5, 9);
        const pkt = Buffer.concat([A2S_HEADER, challenge]);
        sentAt.set(key, performance.now());
        try { sock.send(pkt, rinfo.port, rinfo.address); } catch { /* ignore */ }
        return;
      }
      if (msg.length >= 22 && msg.readInt32LE(0) === -1 && msg[4] === 0x49) {
        const t0 = sentAt.get(key) ?? performance.now() - 35;
        const rtt = Math.max(1, performance.now() - t0);
        const parsed = parseA2sInfoPacket(msg, rinfo.address, rinfo.port, rtt);
        if (parsed) results.set(key, parsed);
      }
    });

    sock.bind(0, '0.0.0.0', () => {
      try { sock.setRecvBufferSize(1024 * 1024); } catch { /* optional */ }
      let i = 0;
      const BATCH = 28;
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
          setTimeout(pump, 14);
        } else {
          setTimeout(finish, timeoutMs);
        }
      };
      pump();
    });

    setTimeout(finish, timeoutMs + Math.ceil(targets.length / 28) * 18 + 300);
  });
}

function isCustomServer(s) {
  const gd = (s.gameDesc || '').trim();
  if (gd && gd !== 'Left 4 Dead 2') return true;
  if (s.maxPlayers > 8) return true;
  const customTagRe = /anne|gravity|rpg|100tick|128tick|60tick|multislot|spx|si\d|zonemod|confogl|promod|hunter|witch|tank|custom|mod/i;
  return s.tags.some((t) => customTagRe.test(t));
}

export class ServerDiscovery {
  constructor(getSavedEntries) {
    this.getSavedEntries = getSavedEntries;
    this.cache = null;
    this.cacheAt = 0;
    this.inFlight = null;
    this.expandedPorts = new Set();
    this.expandedAt = 0;
  }

  async expandClusterHosts(hosts) {
    if (Date.now() - this.expandedAt < 5 * 60_000 && this.expandedPorts.size > 0) {
      return this.expandedPorts;
    }
    const uniqueIps = [...new Set(hosts)].slice(0, 18);
    await Promise.allSettled(
      uniqueIps.map(async (ip) => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 1600);
        try {
          const res = await fetch(
            `https://api.steampowered.com/ISteamApps/GetServersAtAddress/v1?addr=${encodeURIComponent(ip)}`,
            { signal: ctrl.signal },
          );
          if (!res.ok) return;
          const data = await res.json();
          for (const sv of data?.response?.servers ?? []) {
            if (sv?.appid === 550 && typeof sv.addr === 'string') {
              this.expandedPorts.add(sv.addr);
            }
          }
        } catch { /* direct api.steampowered.com unreachable on current network; local VDF + seeds still work */ }
        finally { clearTimeout(timer); }
      }),
    );
    this.expandedAt = Date.now();
    return this.expandedPorts;
  }

  async discover({ force = false } = {}) {
    if (!force && this.cache && Date.now() - this.cacheAt < 15_000) {
      return this.cache;
    }
    if (this.inFlight) return this.inFlight;

    this.inFlight = (async () => {
      const { favorites: vdfFavs, history: vdfHist } = await readLocalSteamVdfServers();
      const saved = this.getSavedEntries ? await this.getSavedEntries() : [];

      const candidateAddrs = new Set(SEED_ENDPOINTS);
      for (const addr of vdfFavs.keys()) candidateAddrs.add(addr);
      for (const addr of vdfHist.keys()) candidateAddrs.add(addr);
      for (const s of saved) if (s?.addr) candidateAddrs.add(s.addr);

      // Kick off lightweight non-blocking cluster expansion for top host IPs
      const seedIps = [...candidateAddrs]
        .map((a) => a.split(':')[0])
        .filter((ip) => /^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip));
      const expanded = await this.expandClusterHosts(seedIps);
      for (const addr of expanded) candidateAddrs.add(addr);

      const allCandidates = [...candidateAddrs].slice(0, 650);
      const probed = await probeUdpBatch(allCandidates, 1050);

      // Deduplicate online servers by connectAddr
      const onlineByConnect = new Map();
      for (const row of probed.values()) {
        const lastPlayed = vdfHist.get(row.addr) ?? vdfHist.get(row.connectAddr) ?? 0;
        const steamFavorite = vdfFavs.has(row.addr) || vdfFavs.has(row.connectAddr);
        const enriched = {
          ...row,
          ...(lastPlayed ? { lastPlayed } : {}),
          ...(steamFavorite ? { steamFavorite: true } : {}),
        };
        const prev = onlineByConnect.get(row.connectAddr);
        if (!prev || (enriched.ping ?? 999) < (prev.ping ?? 999)) {
          onlineByConnect.set(row.connectAddr, enriched);
        }
      }

      const internet = [...onlineByConnect.values()].sort(
        (a, b) => (a.ping ?? 9999) - (b.ping ?? 9999) || b.players - a.players,
      );
      const custom = internet.filter(isCustomServer);

      const buildSavedOrOffline = (addrMap, isFavTab = false) => {
        const rows = [];
        const seen = new Set();
        for (const [addr, lastPlayed] of addrMap.entries()) {
          const hit = probed.get(addr) ?? [...onlineByConnect.values()].find((x) => x.addr === addr || x.connectAddr === addr);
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

      const favorites = buildSavedOrOffline(vdfFavs, true).sort(
        (a, b) => Number(b.responded) - Number(a.responded) || (a.ping ?? 9999) - (b.ping ?? 9999),
      );
      const history = buildSavedOrOffline(vdfHist, false)
        .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || Number(b.responded) - Number(a.responded))
        .slice(0, 180);

      const snapshot = {
        internet,
        custom,
        favorites,
        history,
        scannedCount: allCandidates.length,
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
