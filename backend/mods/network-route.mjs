import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import { Agent, ProxyAgent, fetch as undiciFetch } from 'undici';
import { fail } from './files.mjs';

const execFileAsync = promisify(execFile);

const APP_VER = process.env.MATCHA_APP_VERSION || '1.0.9';
const ALLOWED_LOCAL_PORTS = new Set(['5180', '5181', '5182', '8001']);
const MAX_DIRECT_BODY_BYTES = 6 * 1024 * 1024;
const GATEWAY_FAULT_CODES = new Set([502, 503, 504, 521, 522, 523, 524]);

const API_PROBE_URL = 'http://api.matchamods.com/healthz';
const DL_PROBE_URL = 'https://dl.matchamods.com/releases/Matcha_1.0.5_x64-setup.exe';
const DL_PROBE_RANGE_BYTES = 512 * 1024; // 512 KiB real transfer sample
const WATCH_INTERVAL_MS = 30_000;
const PERIODIC_REPROBE_MS = 30 * 60 * 1000; // 30 minutes
const REG_CACHE_TTL_MS = 28_000;

export function isAllowedCommunityUrl(parsed) {
  if (!parsed || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) return false;
  const host = parsed.hostname.toLowerCase();
  if (host === 'matchamods.com' || host.endsWith('.matchamods.com')) return true;
  if (host.endsWith('.r2.cloudflarestorage.com')) return true;
  if (host === '127.0.0.1' && ALLOWED_LOCAL_PORTS.has(parsed.port)) return true;
  return false;
}

export function normalizeProxyServerString(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  // Format 1: http=127.0.0.1:7890;https=127.0.0.1:7890
  if (s.includes('=')) {
    const parts = Object.fromEntries(
      s
        .split(';')
        .map((seg) => seg.trim())
        .filter(Boolean)
        .map((seg) => {
          const eq = seg.indexOf('=');
          return eq > 0 ? [seg.slice(0, eq).trim().toLowerCase(), seg.slice(eq + 1).trim()] : ['', ''];
        })
        .filter(([k, v]) => k && v),
    );
    const chosen = parts.https || parts.http || '';
    return chosen ? normalizeProxyServerString(chosen) : '';
  }
  // Reject SOCKS-only strings for HTTP ProxyAgent; fall back cleanly to direct
  if (/^socks/i.test(s)) return '';
  const withProto = /^https?:\/\//i.test(s) ? s : `http://${s}`;
  try {
    const u = new URL(withProto);
    if (!u.hostname || !u.port) return '';
    return `${u.protocol}//${u.hostname}:${u.port}`;
  } catch {
    return '';
  }
}

function getLocalNetworkInterfacesFingerprint() {
  try {
    const nets = os.networkInterfaces();
    const entries = [];
    for (const [name, addrs] of Object.entries(nets || {})) {
      if (!Array.isArray(addrs)) continue;
      for (const a of addrs) {
        if (!a || a.internal) continue;
        if (a.family === 'IPv4' || a.family === 4) {
          entries.push(`${name}:${a.address}`);
        }
      }
    }
    entries.sort();
    return entries.join(',');
  } catch {
    return '';
  }
}

function formatMibPerSec(bps) {
  if (!bps || bps <= 0) return '0 MiB/s';
  const mib = bps / (1024 * 1024);
  return `${mib >= 10 ? mib.toFixed(1) : mib.toFixed(2)} MiB/s`;
}

/**
 * 全局智能网络选路器（统一托管客户端检查更新、在线热更下载、地图社区全部 API、封面图与大包多线程下载）：
 * 1. 启动自动检测本机系统代理 / 环境变量代理；未开代理时 0 测速开销直走国内直连；
 * 2. 开启代理时并发竞速「国内直连 vs 本机代理」（同时测 API 延迟健康度 + R2 256KiB 真实下载吞吐），自动择优写入全局变量；
 * 3. 实时监听本机网卡/Wi-Fi/代理开关变化（8s 纯本地指纹对比，0 公网流量）+ 每 30 分钟空闲自动重测（游戏运行中自动免打扰顺延）；
 * 4. 任意请求中途若遇当前通道 502/503/504 或连接断开，当场秒切备用通道无感重试并刷新全局最优路由。
 */
export class SmartNetworkRouter {
  constructor({ emit, isGameRunning, autoWatch = false } = {}) {
    this.emit = emit;
    this.isGameRunning = isGameRunning;
    this.directAgent = new Agent({
      connect: { timeout: 10_000 },
      headersTimeout: 15_000,
      bodyTimeout: 30_000,
      keepAliveTimeout: 30_000,
    });
    this.proxyAgent = null;
    this.proxyAgentUrl = '';

    this.regCacheAt = 0;
    this.regCachedProxy = '';
    this.inFlightProbe = null;
    this.watchTimer = null;
    this.periodicTimer = null;
    this.debounceTimer = null;
    this.pendingPeriodicAfterGame = false;
    this.closed = false;
    this.lastEnvFingerprint = '';

    this.state = {
      policy: 'auto', // 'auto' | 'direct' | 'proxy'
      proxyDetected: false,
      proxyUrl: '',
      apiRoute: 'direct',
      downloadRoute: 'direct',
      apiDirectMs: null,
      apiProxyMs: null,
      dlDirectBps: null,
      dlProxyBps: null,
      probing: false,
      reason: 'init',
      checkedAt: '',
      summary: '国内直连',
    };

    this.fetchApi = (url, init) => this.smartFetch(url, init, 'api');
    this.fetchDownload = (url, init) => this.smartFetch(url, init, 'download');

    if (autoWatch) {
      this.startWatchers();
    }
  }

  getSnapshot() {
    const effectiveApi = this.resolveRoute('api');
    const effectiveDl = this.resolveRoute('download');
    return {
      ...this.state,
      effectiveApiRoute: effectiveApi,
      effectiveDownloadRoute: effectiveDl,
    };
  }

  broadcast() {
    this.emit?.({
      type: 'network_route_updated',
      route: this.getSnapshot(),
    });
  }

  resolveRoute(kind = 'api') {
    if (this.state.policy === 'direct') return 'direct';
    if (this.state.policy === 'proxy') {
      return this.state.proxyDetected && this.state.proxyUrl ? 'proxy' : 'direct';
    }
    const chosen = kind === 'download' ? this.state.downloadRoute : this.state.apiRoute;
    if (chosen === 'proxy' && (!this.state.proxyDetected || !this.state.proxyUrl)) {
      return 'direct';
    }
    return chosen;
  }

  getDispatcher(route) {
    if (route === 'proxy' && this.state.proxyUrl) {
      if (!this.proxyAgent || this.proxyAgentUrl !== this.state.proxyUrl) {
        this.proxyAgent?.close?.().catch?.(() => {});
        this.proxyAgentUrl = this.state.proxyUrl;
        this.proxyAgent = new ProxyAgent({
          uri: this.state.proxyUrl,
          connect: { timeout: 8_000 },
          headersTimeout: 15_000,
          bodyTimeout: 30_000,
        });
      }
      return this.proxyAgent;
    }
    return this.directAgent;
  }

  /**
   * 接收来自 Rust winreg 的零子进程系统代理值，避免后台定时拉起 reg.exe。
   */
  ingestNativeSysProxy(rawProxyString) {
    if (typeof rawProxyString !== 'string') return;
    let detected = normalizeProxyServerString(rawProxyString);
    if (!detected) {
      const capturedEnv =
        process.env.MATCHA_CAPTURED_PROXY ||
        process.env.HTTPS_PROXY ||
        process.env.HTTP_PROXY ||
        process.env.https_proxy ||
        process.env.http_proxy ||
        '';
      detected = normalizeProxyServerString(capturedEnv);
    }
    this.regCacheAt = Date.now();
    this.regCachedProxy = detected;
    const netFp = getLocalNetworkInterfacesFingerprint();
    const fp = `${netFp}|${detected}`;
    if (this.lastEnvFingerprint && fp !== this.lastEnvFingerprint && !this.inFlightProbe) {
      this.lastEnvFingerprint = fp;
      this.triggerDebouncedProbe('network_changed');
    } else if (!this.lastEnvFingerprint) {
      this.lastEnvFingerprint = fp;
    }
  }

  async detectLocalProxyUrl(forceRegistry = false) {
    const now = Date.now();
    if (!forceRegistry && now - this.regCacheAt < REG_CACHE_TTL_MS) {
      return this.regCachedProxy;
    }

    let detected = '';
    if (process.platform === 'win32') {
      try {
        const { stdout } = await execFileAsync(
          'reg.exe',
          ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
          { timeout: 1500, windowsHide: true },
        );
        const enMatch = stdout.match(/ProxyEnable\s+REG_DWORD\s+0x([0-9a-fA-F]+)/);
        const srvMatch = stdout.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/);
        const enabled = enMatch ? parseInt(enMatch[1], 16) === 1 : false;
        if (enabled && srvMatch?.[1]) {
          detected = normalizeProxyServerString(srvMatch[1]);
        }
      } catch {
        // ignore registry query failure
      }
    }

    if (!detected) {
      const capturedEnv =
        process.env.MATCHA_CAPTURED_PROXY ||
        process.env.HTTPS_PROXY ||
        process.env.HTTP_PROXY ||
        process.env.https_proxy ||
        process.env.http_proxy ||
        '';
      detected = normalizeProxyServerString(capturedEnv);
    }

    this.regCacheAt = now;
    this.regCachedProxy = detected;
    return detected;
  }

  async probeApiOnDispatcher(dispatcher, timeoutMs = 3500) {
    const t0 = performance.now();
    try {
      const res = await undiciFetch(API_PROBE_URL, {
        method: 'GET',
        dispatcher,
        headers: {
          accept: 'application/json',
          'user-agent': `Matcha-RouteProbe/${APP_VER}`,
          'cache-control': 'no-cache',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        await res.body?.cancel?.();
        return null;
      }
      const data = await res.json();
      if (!data || (data.code !== 200 && data.status !== 'ok')) return null;
      return Math.max(1, Math.round(performance.now() - t0));
    } catch {
      return null;
    }
  }

  async probeDownloadOnDispatcher(dispatcher, timeoutMs = 4500) {
    const t0 = performance.now();
    try {
      const res = await undiciFetch(DL_PROBE_URL, {
        method: 'GET',
        dispatcher,
        headers: {
          Range: `bytes=0-${DL_PROBE_RANGE_BYTES - 1}`,
          'user-agent': `Matcha-RouteProbe/${APP_VER}`,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status !== 206 && res.status !== 200) {
        await res.body?.cancel?.();
        return null;
      }
      const reader = res.body?.getReader?.();
      if (!reader) return null;
      const tTransfer = performance.now();
      let bytes = 0;
      while (bytes < DL_PROBE_RANGE_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value?.byteLength || 0;
      }
      await reader.cancel().catch(() => {});
      if (bytes < 64 * 1024) return null;
      // Blend 75% pure body transfer time + 25% handshake TTFB so high-RTT dead proxies don't win falsely
      const transferMs = Math.max(15, performance.now() - tTransfer);
      const totalMs = Math.max(20, performance.now() - t0);
      const effectiveSec = (transferMs * 0.75 + totalMs * 0.25) / 1000;
      return Math.round(bytes / effectiveSec);
    } catch {
      return null;
    }
  }

  buildSummary() {
    if (this.state.policy === 'direct') return '手动固定：国内直连';
    if (this.state.policy === 'proxy') {
      return this.state.proxyDetected ? '手动固定：本机代理' : '手动代理（未检测到本地代理，已回退直连）';
    }
    if (!this.state.proxyDetected) {
      return '国内直连（未开启系统代理）';
    }
    const apiLbl = this.state.apiRoute === 'proxy' ? '代理' : '直连';
    const dlLbl = this.state.downloadRoute === 'proxy' ? '代理' : '直连';
    const bestBps = this.state.downloadRoute === 'proxy' ? this.state.dlProxyBps : this.state.dlDirectBps;
    const spd = bestBps ? ` · ${formatMibPerSec(bestBps)}` : '';
    if (apiLbl === dlLbl) {
      return `智能优选：${dlLbl === 'proxy' ? '本机代理加速' : '国内直连'}${spd}`;
    }
    return `智能分流：社区走${apiLbl} · 下载走${dlLbl}${spd}`;
  }

  async probe({ force = false, reason = 'manual', policy } = {}) {
    if (policy && ['auto', 'direct', 'proxy'].includes(policy)) {
      this.state.policy = policy;
    }
    if (this.inFlightProbe) {
      return await this.inFlightProbe;
    }
    if (!force && this.state.checkedAt) {
      return this.getSnapshot();
    }

    this.inFlightProbe = (async () => {
      const proxyUrl = await this.detectLocalProxyUrl(true);
      const netFp = getLocalNetworkInterfacesFingerprint();
      this.lastEnvFingerprint = `${netFp}|${proxyUrl}`;

      this.state.proxyDetected = Boolean(proxyUrl);
      this.state.proxyUrl = proxyUrl;

      if (!proxyUrl) {
        this.state.apiRoute = 'direct';
        this.state.downloadRoute = 'direct';
        this.state.apiDirectMs = null;
        this.state.apiProxyMs = null;
        this.state.dlDirectBps = null;
        this.state.dlProxyBps = null;
        this.state.probing = false;
        this.state.reason = reason;
        this.state.checkedAt = new Date().toISOString();
        this.state.summary = this.buildSummary();
        this.broadcast();
        return this.getSnapshot();
      }

      this.state.probing = true;
      this.state.reason = reason;
      this.broadcast();

      const proxyDisp = this.getDispatcher('proxy');
      const directDisp = this.directAgent;

      const [apiDirectMs, apiProxyMs, dlDirectBps, dlProxyBps] = await Promise.all([
        this.probeApiOnDispatcher(directDisp),
        this.probeApiOnDispatcher(proxyDisp),
        this.probeDownloadOnDispatcher(directDisp),
        this.probeDownloadOnDispatcher(proxyDisp),
      ]);

      // 1. Choose optimal API route
      let nextApi = 'direct';
      if (apiDirectMs !== null && apiProxyMs !== null) {
        // Prefer proxy if at least 15% faster, otherwise prefer native direct stability
        nextApi = apiProxyMs < apiDirectMs * 0.85 ? 'proxy' : 'direct';
      } else if (apiProxyMs !== null) {
        nextApi = 'proxy';
      } else {
        nextApi = 'direct';
      }

      // 2. Choose optimal Download route
      let nextDl = 'direct';
      if (dlDirectBps !== null && dlProxyBps !== null) {
        nextDl = dlProxyBps > dlDirectBps * 1.12 ? 'proxy' : 'direct';
      } else if (dlProxyBps !== null) {
        nextDl = 'proxy';
      } else {
        nextDl = 'direct';
      }

      this.state.apiDirectMs = apiDirectMs;
      this.state.apiProxyMs = apiProxyMs;
      this.state.dlDirectBps = dlDirectBps;
      this.state.dlProxyBps = dlProxyBps;
      this.state.apiRoute = nextApi;
      this.state.downloadRoute = nextDl;
      this.state.probing = false;
      this.state.reason = reason;
      this.state.checkedAt = new Date().toISOString();
      this.state.summary = this.buildSummary();
      this.broadcast();
      return this.getSnapshot();
    })().finally(() => {
      this.inFlightProbe = null;
    });

    return await this.inFlightProbe;
  }

  async getStatus({ ensureProbed = true } = {}) {
    if (ensureProbed && !this.state.checkedAt) {
      return await this.probe({ force: true, reason: 'startup' });
    }
    return this.getSnapshot();
  }

  async smartFetch(url, init = {}, kind = 'api') {
    const cleanUrl = String(url || '');
    let parsed = null;
    try {
      parsed = new URL(cleanUrl);
    } catch {
      return await undiciFetch(url, init);
    }
    // Localhost always direct
    if (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') {
      return await undiciFetch(url, { ...init, dispatcher: this.directAgent });
    }

    if (!this.state.checkedAt) {
      await this.probe({ force: true, reason: 'startup' }).catch(() => {});
    }

    const primaryRoute = this.resolveRoute(kind);
    const canFailover =
      this.state.policy === 'auto' &&
      (primaryRoute === 'proxy' || (primaryRoute === 'direct' && this.state.proxyDetected && this.state.proxyUrl));
    const alternateRoute = primaryRoute === 'proxy' ? 'direct' : 'proxy';

    let firstErr = null;
    try {
      const res = await undiciFetch(url, {
        ...init,
        dispatcher: this.getDispatcher(primaryRoute),
      });
      if (!canFailover || !GATEWAY_FAULT_CODES.has(res.status)) {
        return res;
      }
      await res.body?.cancel?.().catch?.(() => {});
    } catch (err) {
      if (init?.signal?.aborted) throw err;
      if (!canFailover) throw err;
      firstErr = err;
    }

    // Instant failover to alternate route + update global route variable
    try {
      const fallbackRes = await undiciFetch(url, {
        ...init,
        dispatcher: this.getDispatcher(alternateRoute),
      });
      if (fallbackRes.ok || (fallbackRes.status >= 200 && fallbackRes.status < 500)) {
        if (kind === 'download') this.state.downloadRoute = alternateRoute;
        else this.state.apiRoute = alternateRoute;
        this.state.reason = 'failover';
        this.state.summary = this.buildSummary();
        this.broadcast();
      }
      return fallbackRes;
    } catch (secondErr) {
      throw firstErr || secondErr;
    }
  }

  async requestCommunityHttp(params = {}) {
    const rawUrl = typeof params.url === 'string' ? params.url.trim() : '';
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      fail('community_url_invalid', '无效的社区接口地址。');
    }
    if (!isAllowedCommunityUrl(parsed)) {
      fail('community_host_forbidden', '仅允许连接 MatchaMods 官方社区节点。');
    }

    const method = String(params.method || 'GET').toUpperCase();
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(method)) {
      fail('community_method_invalid', '不支持的请求方法。');
    }

    const responseType = params.responseType === 'dataUrl' ? 'dataUrl' : 'text';
    const timeoutMs = Math.min(Math.max(Number(params.timeoutMs) || 12_000, 2_000), 25_000);
    const outHeaders = {
      'user-agent': `Matcha/${APP_VER}`,
      accept: responseType === 'dataUrl' ? 'image/*,*/*;q=0.8' : 'application/json, text/plain, */*',
    };
    if (params.headers && typeof params.headers === 'object') {
      for (const [k, v] of Object.entries(params.headers)) {
        if (typeof v === 'string' && /^[\w-]+$/.test(k)) {
          outHeaders[k.toLowerCase()] = v;
        }
      }
    }

    const hostLower = parsed.hostname.toLowerCase();
    const kind =
      hostLower === 'dl.matchamods.com' || hostLower.endsWith('.r2.cloudflarestorage.com') ? 'download' : 'api';

    const res = await this.smartFetch(
      parsed.toString(),
      {
        method,
        headers: outHeaders,
        body: typeof params.body === 'string' ? params.body : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      },
      kind,
    );

    const status = res.status || 0;
    const contentType = String(res.headers.get('content-type') || 'application/octet-stream')
      .split(';')[0]
      .trim();

    const reader = res.body?.getReader?.();
    const chunks = [];
    let total = 0;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value?.byteLength) continue;
        total += value.byteLength;
        if (total > MAX_DIRECT_BODY_BYTES) {
          await reader.cancel().catch(() => {});
          fail('community_body_too_large', '社区响应体积超出安全上限。');
        }
        chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
      }
    }
    const buf = Buffer.concat(chunks);

    if (responseType === 'dataUrl') {
      return {
        status,
        ok: status >= 200 && status < 300,
        contentType,
        route: this.resolveRoute(kind),
        dataUrl: status >= 200 && status < 300 ? `data:${contentType};base64,${buf.toString('base64')}` : '',
      };
    }
    return {
      status,
      ok: status >= 200 && status < 300,
      contentType,
      route: this.resolveRoute(kind),
      text: buf.toString('utf8'),
    };
  }

  async probeRangeBytes(params = {}) {
    const rawUrl = typeof params.url === 'string' ? params.url.trim() : '';
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      fail('community_url_invalid', '无效的测速地址。');
    }
    if (!isAllowedCommunityUrl(parsed)) {
      fail('community_host_forbidden', '仅允许测速 MatchaMods 官方下载节点。');
    }
    const start = Math.max(0, Math.trunc(Number(params.start) || 0));
    const end = Math.max(start, Math.trunc(Number(params.end) || start));
    const maxSeg = 8 * 1024 * 1024;
    const safeEnd = Math.min(end, start + maxSeg - 1);
    const timeoutMs = Math.min(Math.max(Number(params.timeoutMs) || 20_000, 3_000), 45_000);

    const t0 = performance.now();
    const res = await this.smartFetch(
      parsed.toString(),
      {
        method: 'GET',
        headers: {
          Range: `bytes=${start}-${safeEnd}`,
          'user-agent': `Matcha-Bench/${APP_VER}`,
        },
        signal: AbortSignal.timeout(timeoutMs),
      },
      'download',
    );
    if (res.status !== 206 && res.status !== 200) {
      await res.body?.cancel?.().catch?.(() => {});
      fail('community_bench_http', `测速分段响应异常 (HTTP ${res.status})`);
    }
    const ttfbMs = Number((performance.now() - t0).toFixed(1));
    let bytes = 0;
    const reader = res.body?.getReader?.();
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value?.byteLength || 0;
      }
    }
    return {
      status: res.status,
      bytes,
      ttfbMs,
      elapsedMs: Number((performance.now() - t0).toFixed(1)),
      route: this.resolveRoute('download'),
    };
  }

  triggerDebouncedProbe(reason = 'network_changed') {
    if (this.closed) return;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      if (this.closed) return;
      void this.probe({ force: true, reason }).catch(() => {});
    }, 800);
    this.debounceTimer.unref?.();
  }

  startWatchers() {
    if (this.watchTimer || this.closed) return;

    // 1. Initial startup probe after 900ms (ready before 2.2s auto-update check)
    const initTimer = setTimeout(() => {
      if (!this.closed) void this.probe({ force: true, reason: 'startup' }).catch(() => {});
    }, 900);
    initTimer.unref?.();

    // 2. Local network interface + Windows proxy toggle watcher (reuses fresh Rust winreg cache when available; 0 internet traffic unless changed)
    this.watchTimer = setInterval(async () => {
      if (this.closed || this.inFlightProbe) return;
      try {
        const freshFromNative = Date.now() - this.regCacheAt < 48_000;
        const proxyUrl = await this.detectLocalProxyUrl(!freshFromNative);
        const netFp = getLocalNetworkInterfacesFingerprint();
        const fp = `${netFp}|${proxyUrl}`;
        if (this.lastEnvFingerprint && fp !== this.lastEnvFingerprint) {
          this.lastEnvFingerprint = fp;
          this.triggerDebouncedProbe('network_changed');
          return;
        }
        this.lastEnvFingerprint = fp;
        if (this.pendingPeriodicAfterGame) {
          const running = Boolean(await this.isGameRunning?.().catch?.(() => false));
          if (!running) {
            this.pendingPeriodicAfterGame = false;
            void this.probe({ force: true, reason: 'periodic_30m' }).catch(() => {});
          }
        }
      } catch {
        // ignore watcher errors
      }
    }, WATCH_INTERVAL_MS);
    this.watchTimer.unref?.();

    // 3. Periodic 30-minute re-optimization (deferred automatically while L4D2 is running)
    this.periodicTimer = setInterval(async () => {
      if (this.closed || this.inFlightProbe) return;
      try {
        const running = Boolean(await this.isGameRunning?.().catch?.(() => false));
        if (running) {
          this.pendingPeriodicAfterGame = true;
          return;
        }
        await this.probe({ force: true, reason: 'periodic_30m' });
      } catch {
        // ignore periodic probe errors
      }
    }, PERIODIC_REPROBE_MS);
    this.periodicTimer.unref?.();
  }

  async close() {
    this.closed = true;
    if (this.watchTimer) clearInterval(this.watchTimer);
    if (this.periodicTimer) clearInterval(this.periodicTimer);
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.watchTimer = null;
    this.periodicTimer = null;
    this.debounceTimer = null;
    await Promise.allSettled([
      this.directAgent?.close?.(),
      this.proxyAgent?.close?.(),
    ]);
  }
}
