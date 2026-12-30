import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { directory, fail } from './files.mjs';
import { regular } from './vpk.mjs';
import { listVpkArchive, archiveImportFiles, releaseExtracted } from './browser-downloads.mjs';

function sanitizeFolderSlug(raw) {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/\.+$/g, '')
    .slice(0, 48);
  return cleaned || 'map';
}

function sanitizeFileName(raw, fallback) {
  const base = path.basename(String(raw || fallback || 'map.zip')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  if (!/\.(zip|vpk)$/i.test(base)) return `${base}.zip`;
  return base;
}

async function computeFileSha256(filePath, signal) {
  const hash = createHash('sha256');
  const stream = createReadStream(filePath, { highWaterMark: 1024 * 1024 });
  for await (const chunk of stream) {
    signal?.throwIfAborted();
    hash.update(chunk);
  }
  return hash.digest('hex').toLowerCase();
}

/**
 * 强硬 JS 层 Promise.race 超时包装：防止跨境半开 TCP 连接导致 undici reader.read() 在底层套接字无限挂起。
 */
function raceWithTimeout(promise, ms, onTimeout, outerSignal) {
  outerSignal?.throwIfAborted();
  let timer = null;
  let onAbort = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { onTimeout?.(); } catch { /* ignore */ }
      reject(new Error(`分片传输无响应超时 (${Math.round(ms / 1000)}s)`));
    }, ms);
    timer.unref?.();
    if (outerSignal) {
      onAbort = () => reject(outerSignal.reason || new Error('Aborted'));
      outerSignal.addEventListener('abort', onAbort, { once: true });
    }
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
    if (outerSignal && onAbort) outerSignal.removeEventListener('abort', onAbort);
  });
}

function createAttemptController(outerSignal) {
  const ctrl = new AbortController();
  const onOuter = () => ctrl.abort(outerSignal.reason || new Error('Aborted'));
  if (outerSignal) {
    if (outerSignal.aborted) onOuter();
    else outerSignal.addEventListener('abort', onOuter, { once: true });
  }
  return {
    signal: ctrl.signal,
    abort: (reason) => {
      try { ctrl.abort(reason || new Error('Timeout')); } catch { /* ignore */ }
    },
    dispose: () => {
      if (outerSignal) outerSignal.removeEventListener('abort', onOuter);
    },
  };
}

async function readBodyChunk(body, idleMs, attemptCtrl, outerSignal) {
  // Support both Web ReadableStream (getReader) and Node Readable (async iterator)
  if (typeof body?.getReader === 'function') {
    const reader = body.getReader();
    return {
      next: () =>
        raceWithTimeout(
          reader.read(),
          idleMs,
          () => {
            attemptCtrl.abort();
            try { void reader.cancel().catch(() => {}); } catch { /* ignore */ }
          },
          outerSignal,
        ),
      release: () => {
        try { void reader.cancel().catch(() => {}); } catch { /* ignore */ }
      },
    };
  }
  const it = body[Symbol.asyncIterator]();
  return {
    next: () =>
      raceWithTimeout(
        it.next(),
        idleMs,
        () => {
          attemptCtrl.abort();
          try { body.destroy?.(); } catch { /* ignore */ }
        },
        outerSignal,
      ),
    release: () => {
      try { void body.cancel?.()?.catch?.(() => {}); } catch { /* ignore */ }
      try { body.destroy?.(); } catch { /* ignore */ }
    },
  };
}

async function sleepWithSignal(ms, signal) {
  if (ms <= 0) return;
  signal?.throwIfAborted();
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    t.unref?.();
    function onAbort() {
      clearTimeout(t);
      reject(signal.reason || new Error('Aborted'));
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function probeRemoteRange(urls, fetchImpl, signal) {
  const list = Array.isArray(urls) ? urls : [urls];
  for (let i = 0; i < list.length; i++) {
    const url = list[i];
    const attempt = createAttemptController(signal);
    try {
      const resp = await raceWithTimeout(
        fetchImpl(url, {
          method: 'GET',
          headers: { Range: 'bytes=0-0' },
          signal: attempt.signal,
        }),
        12_000,
        () => attempt.abort(),
        signal,
      );
      if (resp.status === 206) {
        const cr = resp.headers.get('content-range') || '';
        const m = cr.match(/\/(\d+)\s*$/);
        const total = m ? Number(m[1]) : 0;
        try { void resp.body?.cancel?.()?.catch?.(() => {}); } catch { /* ignore */ }
        if (Number.isFinite(total) && total > 0) {
          return { supportsRange: true, totalBytes: total, activeUrlIdx: i };
        }
      } else if (resp.ok) {
        const cl = Number(resp.headers.get('content-length') || 0);
        try { void resp.body?.cancel?.()?.catch?.(() => {}); } catch { /* ignore */ }
        return { supportsRange: false, totalBytes: Number.isFinite(cl) && cl > 0 ? cl : 0, activeUrlIdx: i };
      } else {
        try { void resp.body?.cancel?.()?.catch?.(() => {}); } catch { /* ignore */ }
      }
    } catch (e) {
      if (signal?.aborted) throw e;
      // try next candidate URL or fallback to single stream
    } finally {
      attempt.dispose();
    }
  }
  return { supportsRange: false, totalBytes: 0, activeUrlIdx: 0 };
}

const RANGE_CHUNK_BYTES = 4 * 1024 * 1024;
const RANGE_CONCURRENCY = 6;
const CHUNK_IDLE_TIMEOUT_MS = 14_000;
const DEFAULT_MAX_CHUNK_RETRIES = 3;

async function loadResumeMeta(metaFile, partFile, totalBytes, expectedSha) {
  try {
    const [rawMeta, st] = await Promise.all([fs.readFile(metaFile, 'utf8'), regular(partFile)]);
    if (!st || st.size !== totalBytes) return null;
    const parsed = JSON.parse(rawMeta);
    if (
      !parsed ||
      parsed.version !== 1 ||
      parsed.totalBytes !== totalBytes ||
      parsed.chunkSize !== RANGE_CHUNK_BYTES ||
      !Array.isArray(parsed.completed)
    ) {
      return null;
    }
    if (expectedSha && parsed.sha256 && parsed.sha256 !== expectedSha) return null;
    const chunkCount = Math.ceil(totalBytes / RANGE_CHUNK_BYTES);
    const validCompleted = parsed.completed.filter(
      idx => Number.isInteger(idx) && idx >= 0 && idx < chunkCount,
    );
    return new Set(validCompleted);
  } catch {
    return null;
  }
}

export async function downloadCommunityMod(request, ctx, { downloadRoot, fetchImpl = globalThis.fetch, importFiles }) {
  const { signal, progress, takeBytes, commit } = ctx;
  const modId = String(request.id || '').trim();
  if (!/^[1-9]\d{0,11}$/.test(modId)) fail('invalid_argument', '地图社区条目标识无效。');
  if (typeof request.downloadUrl !== 'string' || !/^https?:\/\//i.test(request.downloadUrl)) {
    fail('invalid_argument', '下载直链地址无效。');
  }

  const folderName = `${modId}_${sanitizeFolderSlug(request.mapTitle || request.title || modId)}`;
  const folder = path.join(downloadRoot, folderName);
  await fs.mkdir(folder, { recursive: true });
  await directory(folder);

  const fileName = sanitizeFileName(request.fileName, `hub_${modId}.zip`);
  const targetFile = path.join(folder, fileName);
  const partFile = `${targetFile}.part`;
  const metaFile = `${targetFile}.part.json`;
  const expectedSha = typeof request.sha256 === 'string' && /^[0-9a-f]{64}$/i.test(request.sha256)
    ? request.sha256.toLowerCase()
    : '';

  // If exact target file already exists and matches SHA-256, reuse without re-downloading!
  let alreadyValid = false;
  const existingStat = await regular(targetFile).catch(() => null);
  if (existingStat && expectedSha) {
    const existingSha = await computeFileSha256(targetFile, signal).catch(() => '');
    if (existingSha === expectedSha) alreadyValid = true;
  }

  const candidateUrls = [request.downloadUrl, request.downloadUrlAlt].filter(
    (u, idx, arr) => typeof u === 'string' && /^https?:\/\//i.test(u) && arr.indexOf(u) === idx,
  );
  const maxChunkRetries = Number.isInteger(request.maxChunkRetries) && request.maxChunkRetries >= 0
    ? request.maxChunkRetries
    : DEFAULT_MAX_CHUNK_RETRIES;

  const startedAt = Date.now();
  let finalBytes = existingStat?.size ?? 0;
  let sessionBytes = 0;

  if (!alreadyValid) {
    const probe = await probeRemoteRange(candidateUrls, fetchImpl, signal);
    let preferredUrlIdx = probe.activeUrlIdx || 0;
    const totalBytes = probe.totalBytes || (Number(request.expectedSize) > 0 ? Number(request.expectedSize) : null);
    const useParallelRange = Boolean(probe.supportsRange && totalBytes && totalBytes >= RANGE_CHUNK_BYTES);

    let completedChunks = null;
    if (useParallelRange && totalBytes) {
      completedChunks = await loadResumeMeta(metaFile, partFile, totalBytes, expectedSha);
    }
    if (!completedChunks) {
      await fs.unlink(partFile).catch(() => {});
      await fs.unlink(metaFile).catch(() => {});
      completedChunks = new Set();
    }

    const chunkLengthOf = idx => {
      const start = idx * RANGE_CHUNK_BYTES;
      const end = Math.min(totalBytes - 1, start + RANGE_CHUNK_BYTES - 1);
      return Math.max(0, end - start + 1);
    };

    let resumedBytes = 0;
    if (useParallelRange && totalBytes && completedChunks.size > 0) {
      for (const idx of completedChunks) resumedBytes += chunkLengthOf(idx);
    }

    let downloaded = resumedBytes;
    progress({ title: request.title, dir: folder, done: downloaded, total: totalBytes });

    const fh = await fs.open(partFile, completedChunks.size > 0 ? 'r+' : 'w');
    let lastReport = 0;
    const reportProgress = (force = false) => {
      const now = Date.now();
      if (!force && now - lastReport < 120) return;
      lastReport = now;
      const elapsedSec = Math.max(0.05, (now - startedAt) / 1000);
      progress({
        dir: folder,
        done: downloaded,
        total: totalBytes,
        bytesPerSecond: Math.round(sessionBytes / elapsedSec),
      }, force);
    };

    const metaTmpFile = `${metaFile}.tmp`;
    let metaWriteChain = Promise.resolve();
    const persistResumeMeta = () => {
      const payload = JSON.stringify({
        version: 1,
        totalBytes,
        chunkSize: RANGE_CHUNK_BYTES,
        sha256: expectedSha,
        completed: [...completedChunks].sort((a, b) => a - b),
      });
      metaWriteChain = metaWriteChain
        .then(async () => {
          await fs.writeFile(metaTmpFile, payload, 'utf8');
          await fs.rename(metaTmpFile, metaFile);
        })
        .catch(() => {});
      return metaWriteChain;
    };

    try {
      if (useParallelRange && totalBytes) {
        if (completedChunks.size === 0) {
          await fh.truncate(totalBytes);
          await persistResumeMeta();
        }
        const totalChunks = Math.ceil(totalBytes / RANGE_CHUNK_BYTES);
        const pendingChunks = [];
        for (let i = 0; i < totalChunks; i++) {
          if (!completedChunks.has(i)) pendingChunks.push(i);
        }
        let cursor = 0;
        let fatalWorkerErr = null;
        let fastChunkMsSum = 0;
        let fastChunkCount = 0;
        const workerCount = Math.min(RANGE_CONCURRENCY, pendingChunks.length);
        await Promise.allSettled(
          Array.from({ length: workerCount }, async (_, workerIdx) => {
            if (workerIdx > 0) {
              await sleepWithSignal(workerIdx * 45, signal);
            }
            while (cursor < pendingChunks.length && !fatalWorkerErr) {
              signal?.throwIfAborted();
              const chunkIdx = pendingChunks[cursor++];
              const start = chunkIdx * RANGE_CHUNK_BYTES;
              const end = Math.min(totalBytes - 1, start + RANGE_CHUNK_BYTES - 1);
              const expectedChunkLen = end - start + 1;
              if (expectedChunkLen <= 0) continue;

              let chunkDone = false;
              let lastChunkErr = null;
              for (let attempt = 0; attempt <= maxChunkRetries && !chunkDone; attempt++) {
                signal?.throwIfAborted();
                if (attempt > 0) {
                  await sleepWithSignal(250 * attempt, signal);
                }
                const urlOffset = attempt >= 2 ? attempt - 1 : 0;
                const targetUrl = candidateUrls[(preferredUrlIdx + urlOffset) % candidateUrls.length];
                const attemptCtrl = createAttemptController(signal);
                const attemptStartAt = Date.now();
                let stragglerTimer = null;
                let streamReader = null;
                let writtenInChunk = 0;
                try {
                  // 自适应掉队连接斩尾（IDM/Aria2 同款）：当同批次其他线程已高速跑完至少 2 个分片时，
                  // 若某条跨境 TCP 连接因运营商链路拥塞陷入几十 KB/s 慢速滴水，自动中断并复用高速空闲 Keep-Alive 连接秒完收尾。
                  stragglerTimer = setInterval(() => {
                    if (fastChunkCount >= 2) {
                      const avgFastMs = fastChunkMsSum / fastChunkCount;
                      const stragglerLimitMs = Math.max(7_500, Math.min(60_000, avgFastMs * 6));
                      if (Date.now() - attemptStartAt > stragglerLimitMs) {
                        attemptCtrl.abort(new Error('慢速掉队分片自动切换高速连接重传'));
                        streamReader?.release();
                      }
                    }
                  }, 1000);
                  stragglerTimer.unref?.();

                  const resp = await raceWithTimeout(
                    fetchImpl(targetUrl, {
                      method: 'GET',
                      headers: { Range: `bytes=${start}-${end}` },
                      signal: attemptCtrl.signal,
                    }),
                    CHUNK_IDLE_TIMEOUT_MS,
                    () => attemptCtrl.abort(),
                    signal,
                  );
                  if (resp.status !== 206) {
                    try { void resp.body?.cancel?.()?.catch?.(() => {}); } catch { /* ignore */ }
                    fail('community_download_http', `服务器分段响应异常 (HTTP ${resp.status})，请重试。`);
                  }
                  streamReader = await readBodyChunk(resp.body, CHUNK_IDLE_TIMEOUT_MS, attemptCtrl, signal);
                  let offset = start;
                  while (true) {
                    if (attemptCtrl.signal.aborted) {
                      throw attemptCtrl.signal.reason || new Error('慢速掉队分片重传');
                    }
                    const { done, value: rawChunk } = await streamReader.next();
                    if (done) break;
                    signal?.throwIfAborted();
                    if (attemptCtrl.signal.aborted) {
                      throw attemptCtrl.signal.reason || new Error('慢速掉队分片重传');
                    }
                    const buf = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
                    let pos = 0;
                    while (pos < buf.length) {
                      const remainingInSeg = expectedChunkLen - writtenInChunk;
                      if (remainingInSeg <= 0) break;
                      const want = Math.min(buf.length - pos, remainingInSeg);
                      const grant = takeBytes ? await takeBytes(want, signal) : want;
                      const slice = buf.subarray(pos, pos + grant);
                      await fh.write(slice, 0, slice.length, offset);
                      offset += slice.length;
                      pos += slice.length;
                      writtenInChunk += slice.length;
                      downloaded += slice.length;
                      sessionBytes += slice.length;
                      reportProgress(false);
                    }
                  }
                  if (writtenInChunk !== expectedChunkLen) {
                    fail('community_download_truncated', '分段数据传输中断，点击重试即可从断点继续。');
                  }
                  const chunkCostMs = Math.max(50, Date.now() - attemptStartAt);
                  fastChunkMsSum += chunkCostMs;
                  fastChunkCount += 1;
                  chunkDone = true;
                } catch (chunkErr) {
                  downloaded -= writtenInChunk;
                  streamReader?.release();
                  attemptCtrl.abort();
                  if (signal?.aborted) throw chunkErr;
                  lastChunkErr = chunkErr;
                } finally {
                  if (stragglerTimer) clearInterval(stragglerTimer);
                  attemptCtrl.dispose();
                }
              }
              if (!chunkDone) {
                fatalWorkerErr = fatalWorkerErr || lastChunkErr || new Error('分段下载重试失败');
                return;
              }
              completedChunks.add(chunkIdx);
              await persistResumeMeta();
            }
          }),
        );
        await metaWriteChain;
        if (fatalWorkerErr) throw fatalWorkerErr;
        if (signal?.aborted) signal.throwIfAborted();
      } else {
        const activeSingleUrl = candidateUrls[preferredUrlIdx] || request.downloadUrl;
        const attemptCtrl = createAttemptController(signal);
        let streamReader = null;
        try {
          const resp = await raceWithTimeout(
            fetchImpl(activeSingleUrl, { method: 'GET', signal: attemptCtrl.signal }),
            CHUNK_IDLE_TIMEOUT_MS,
            () => attemptCtrl.abort(),
            signal,
          );
          if (!resp.ok) {
            try { void resp.body?.cancel?.()?.catch?.(() => {}); } catch { /* ignore */ }
            fail('community_download_http', `地图下载连接失败 (HTTP ${resp.status})。`);
          }
          streamReader = await readBodyChunk(resp.body, CHUNK_IDLE_TIMEOUT_MS, attemptCtrl, signal);
          let offset = 0;
          while (true) {
            const { done, value: rawChunk } = await streamReader.next();
            if (done) break;
            signal?.throwIfAborted();
            const buf = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
            let pos = 0;
            while (pos < buf.length) {
              const grant = takeBytes ? await takeBytes(buf.length - pos, signal) : buf.length - pos;
              const slice = buf.subarray(pos, pos + grant);
              await fh.write(slice, 0, slice.length, offset);
              offset += slice.length;
              pos += slice.length;
              downloaded += slice.length;
              sessionBytes += slice.length;
              reportProgress(false);
            }
          }
        } finally {
          streamReader?.release();
          attemptCtrl.dispose();
        }
      }
      await metaWriteChain;
      await fh.sync();
    } catch (err) {
      await metaWriteChain.catch(() => {});
      await fh.sync().catch(() => {});
      await fh.close().catch(() => {});
      // Keep .part + .part.json intact for Range downloads so retry/restart resumes from completed 4 MiB chunks!
      if (!useParallelRange) {
        await fs.unlink(partFile).catch(() => {});
        await fs.unlink(metaFile).catch(() => {});
      }
      throw err;
    }
    await fh.close();
    await fs.unlink(metaFile).catch(() => {});
    await fs.unlink(targetFile).catch(() => {});
    await fs.rename(partFile, targetFile);
    finalBytes = downloaded;
  }

  const stat = await regular(targetFile);
  finalBytes = stat.size;
  const elapsedSec = Math.max(0.05, (Date.now() - startedAt) / 1000);
  const avgBps = alreadyValid ? 0 : Math.round((sessionBytes || finalBytes) / elapsedSec);

  progress({
    state: 'verifying',
    dir: folder,
    output: targetFile,
    done: finalBytes,
    total: finalBytes,
    bytesPerSecond: avgBps,
  }, true);

  if (expectedSha) {
    const actualSha = await computeFileSha256(targetFile, signal);
    if (actualSha !== expectedSha) {
      await fs.unlink(targetFile).catch(() => {});
      fail('checksum_mismatch', `地图文件完整性校验未通过 (期望 ${expectedSha.slice(0, 10)}…，实际 ${actualSha.slice(0, 10)}…)，请重新下载。`);
    }
  }

  // Optional automatic VPK import into L4D2 Mod Library while preserving the downloaded archive in `folder`
  let importedModIds = [];
  let warning;
  if (request.gameRoot && importFiles && /\.(zip|vpk)$/i.test(targetFile)) {
    let extracted = [];
    try {
      const selected = /\.zip$/i.test(targetFile)
        ? (await listVpkArchive(targetFile, signal)).items.map(i => i.name)
        : undefined;
      if (!selected || selected.length > 0) {
        extracted = await archiveImportFiles(targetFile, selected, signal);
        const pub = await commit(() => importFiles(extracted, targetFile));
        importedModIds = pub?.imported ?? [];
      }
    } catch (e) {
      warning = e?.code === 'game_running'
        ? `地图包已下载保存至文件夹（${targetFile}）；游戏正在运行，退出游戏后可在下载历史中导入。`
        : `地图包已保存至文件夹（${targetFile}）；自动导入跳过：${e?.message || e}`;
    } finally {
      if (extracted.length && /\.zip$/i.test(targetFile)) {
        await releaseExtracted(targetFile, extracted).catch(() => {});
      }
    }
  }

  return {
    ...(importedModIds[0] ? { modId: importedModIds[0], imported: importedModIds } : {}),
    archiveName: fileName,
    output: targetFile,
    dir: folder,
    done: finalBytes,
    total: finalBytes,
    bytesPerSecond: avgBps,
    ...(warning ? { warning } : {}),
  };
}

const ALLOWED_LOCAL_PORTS = new Set(['5180', '5181', '5182', '8001']);
const MAX_DIRECT_BODY_BYTES = 6 * 1024 * 1024;

function isAllowedCommunityUrl(parsed) {
  if (!parsed || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) return false;
  const host = parsed.hostname.toLowerCase();
  if (host === 'matchamods.com' || host.endsWith('.matchamods.com')) return true;
  if (host.endsWith('.r2.cloudflarestorage.com')) return true;
  if (host === '127.0.0.1' && ALLOWED_LOCAL_PORTS.has(parsed.port)) return true;
  return false;
}

/**
 * 绕过故障 Windows 系统代理（如本地梯子死节点返回 502/超时）的原生直连通道。
 * 严格白名单限制仅允许请求 matchamods.com 官方域名，强制 agent: false 纯直连套接字。
 */
export async function directCommunityHttp(params = {}, redirectDepth = 0) {
  const rawUrl = typeof params.url === 'string' ? params.url.trim() : '';
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    fail('community_url_invalid', '无效的社区接口地址。');
  }
  if (!isAllowedCommunityUrl(parsed)) {
    fail('community_host_forbidden', '仅允许直连 MatchaMods 官方社区节点。');
  }

  const method = String(params.method || 'GET').toUpperCase();
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(method)) {
    fail('community_method_invalid', '不支持的请求方法。');
  }

  const responseType = params.responseType === 'dataUrl' ? 'dataUrl' : 'text';
  const rawBody = typeof params.body === 'string' ? Buffer.from(params.body, 'utf8') : null;
  const outHeaders = {
    'user-agent': 'Matcha-Direct/1.0.5',
    accept: responseType === 'dataUrl' ? 'image/*,*/*;q=0.8' : 'application/json, text/plain, */*',
  };
  if (params.headers && typeof params.headers === 'object') {
    for (const [k, v] of Object.entries(params.headers)) {
      if (typeof v === 'string' && /^[\w-]+$/.test(k)) {
        outHeaders[k.toLowerCase()] = v;
      }
    }
  }
  if (rawBody) {
    outHeaders['content-length'] = String(rawBody.length);
  }

  const transport = parsed.protocol === 'https:' ? https : http;
  const timeoutMs = Math.min(Math.max(Number(params.timeoutMs) || 12000, 2000), 25000);

  return await new Promise((resolve, reject) => {
    const req = transport.request(
      parsed,
      {
        method,
        headers: outHeaders,
        agent: false,
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode || 0;
        const loc = res.headers.location;
        if ([301, 302, 303, 307, 308].includes(status) && loc && redirectDepth < 3) {
          res.resume();
          let nextUrl;
          try {
            nextUrl = new URL(loc, parsed).toString();
          } catch {
            reject(new Error('社区节点重定向地址无效'));
            return;
          }
          directCommunityHttp(
            {
              ...params,
              url: nextUrl,
              method: status === 303 ? 'GET' : method,
              body: status === 303 ? undefined : params.body,
            },
            redirectDepth + 1,
          ).then(resolve, reject);
          return;
        }

        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > MAX_DIRECT_BODY_BYTES) {
            req.destroy(new Error('社区响应体积超出安全上限'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const contentType = String(res.headers['content-type'] || 'application/octet-stream').split(';')[0].trim();
          if (responseType === 'dataUrl') {
            resolve({
              status,
              ok: status >= 200 && status < 300,
              contentType,
              dataUrl: status >= 200 && status < 300 ? `data:${contentType};base64,${buf.toString('base64')}` : '',
            });
          } else {
            resolve({
              status,
              ok: status >= 200 && status < 300,
              contentType,
              text: buf.toString('utf8'),
            });
          }
        });
      },
    );

    req.on('timeout', () => {
      req.destroy(new Error('直连社区节点连接超时'));
    });
    req.on('error', (err) => {
      reject(err);
    });

    if (rawBody) req.write(rawBody);
    req.end();
  });
}
