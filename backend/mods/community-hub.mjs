import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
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

async function probeRemoteRange(url, fetchImpl, signal) {
  try {
    const resp = await fetchImpl(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
      signal,
    });
    if (resp.status === 206) {
      const cr = resp.headers.get('content-range') || '';
      const m = cr.match(/\/(\d+)\s*$/);
      const total = m ? Number(m[1]) : 0;
      await resp.body?.cancel();
      if (Number.isFinite(total) && total > 0) {
        return { supportsRange: true, totalBytes: total };
      }
    } else if (resp.ok) {
      const cl = Number(resp.headers.get('content-length') || 0);
      await resp.body?.cancel();
      return { supportsRange: false, totalBytes: Number.isFinite(cl) && cl > 0 ? cl : 0 };
    } else {
      await resp.body?.cancel();
    }
  } catch {
    // fallback to single stream
  }
  return { supportsRange: false, totalBytes: 0 };
}

const RANGE_CHUNK_BYTES = 4 * 1024 * 1024;
const RANGE_CONCURRENCY = 4;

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

  const startedAt = Date.now();
  let finalBytes = existingStat?.size ?? 0;
  let sessionBytes = 0;

  if (!alreadyValid) {
    const probe = await probeRemoteRange(request.downloadUrl, fetchImpl, signal);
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

    let metaWriteChain = Promise.resolve();
    const persistResumeMeta = () => {
      const payload = JSON.stringify({
        version: 1,
        totalBytes,
        chunkSize: RANGE_CHUNK_BYTES,
        sha256: expectedSha,
        completed: [...completedChunks].sort((a, b) => a - b),
      });
      metaWriteChain = metaWriteChain.then(() => fs.writeFile(metaFile, payload, 'utf8')).catch(() => {});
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
        const workerCount = Math.min(RANGE_CONCURRENCY, pendingChunks.length);
        await Promise.all(
          Array.from({ length: workerCount }, async () => {
            while (cursor < pendingChunks.length) {
              signal?.throwIfAborted();
              const chunkIdx = pendingChunks[cursor++];
              const start = chunkIdx * RANGE_CHUNK_BYTES;
              const end = Math.min(totalBytes - 1, start + RANGE_CHUNK_BYTES - 1);
              const expectedChunkLen = end - start + 1;
              if (expectedChunkLen <= 0) continue;

              const resp = await fetchImpl(request.downloadUrl, {
                method: 'GET',
                headers: { Range: `bytes=${start}-${end}` },
                signal,
              });
              if (resp.status !== 206) {
                await resp.body?.cancel();
                fail('community_download_http', `服务器分段响应异常 (HTTP ${resp.status})，请重试。`);
              }
              let offset = start;
              let writtenInChunk = 0;
              try {
                for await (const rawChunk of resp.body) {
                  signal?.throwIfAborted();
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
              } catch (chunkErr) {
                // Roll back in-memory progress for incomplete chunk so UI stays accurate; completed chunks remain persisted
                downloaded -= writtenInChunk;
                throw chunkErr;
              }
              if (writtenInChunk !== expectedChunkLen) {
                downloaded -= writtenInChunk;
                fail('community_download_truncated', '分段数据传输中断，点击重试即可从断点继续。');
              }
              completedChunks.add(chunkIdx);
              await persistResumeMeta();
            }
          }),
        );
      } else {
        const resp = await fetchImpl(request.downloadUrl, { method: 'GET', signal });
        if (!resp.ok) {
          await resp.body?.cancel();
          fail('community_download_http', `地图下载连接失败 (HTTP ${resp.status})。`);
        }
        let offset = 0;
        for await (const rawChunk of resp.body) {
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
