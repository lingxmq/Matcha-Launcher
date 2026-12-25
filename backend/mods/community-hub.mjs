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

  if (!alreadyValid) {
    await fs.unlink(partFile).catch(() => {});
    const probe = await probeRemoteRange(request.downloadUrl, fetchImpl, signal);
    const totalBytes = probe.totalBytes || (Number(request.expectedSize) > 0 ? Number(request.expectedSize) : null);
    const useParallelRange = probe.supportsRange && totalBytes && totalBytes >= 4 * 1024 * 1024;
    const threadCount = useParallelRange ? 4 : 1;

    progress({ title: request.title, dir: folder, done: 0, total: totalBytes });

    const fh = await fs.open(partFile, 'w');
    let downloaded = 0;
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
        bytesPerSecond: Math.round(downloaded / elapsedSec),
      }, force);
    };

    try {
      if (useParallelRange && totalBytes) {
        await fh.truncate(totalBytes);
        const partSize = Math.ceil(totalBytes / threadCount);
        await Promise.all(
          Array.from({ length: threadCount }, async (_, idx) => {
            const start = idx * partSize;
            const end = Math.min(totalBytes - 1, (idx + 1) * partSize - 1);
            if (start > end) return;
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
            for await (const rawChunk of resp.body) {
              signal.throwIfAborted();
              const buf = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
              let pos = 0;
              while (pos < buf.length) {
                const grant = takeBytes ? await takeBytes(buf.length - pos, signal) : buf.length - pos;
                const slice = buf.subarray(pos, pos + grant);
                await fh.write(slice, 0, slice.length, offset);
                offset += slice.length;
                pos += slice.length;
                downloaded += slice.length;
                reportProgress(false);
              }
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
          signal.throwIfAborted();
          const buf = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
          let pos = 0;
          while (pos < buf.length) {
            const grant = takeBytes ? await takeBytes(buf.length - pos, signal) : buf.length - pos;
            const slice = buf.subarray(pos, pos + grant);
            await fh.write(slice, 0, slice.length, offset);
            offset += slice.length;
            pos += slice.length;
            downloaded += slice.length;
            reportProgress(false);
          }
        }
      }
      await fh.sync();
    } catch (err) {
      await fh.close().catch(() => {});
      await fs.unlink(partFile).catch(() => {});
      throw err;
    }
    await fh.close();
    await fs.unlink(targetFile).catch(() => {});
    await fs.rename(partFile, targetFile);
    finalBytes = downloaded;
  }

  const stat = await regular(targetFile);
  finalBytes = stat.size;
  const elapsedSec = Math.max(0.05, (Date.now() - startedAt) / 1000);
  const avgBps = alreadyValid ? 0 : Math.round(finalBytes / elapsedSec);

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
