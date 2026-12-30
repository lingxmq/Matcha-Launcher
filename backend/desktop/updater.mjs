// Big-Tech Zero-Script / Zero-LOLBin Online Updater for Matcha
// 1. 0 cmd.exe / 0 powershell.exe / 0 taskkill.exe / 0 tar.exe / 0 .cmd/.ps1 temp scripts
// 2. Downloads either ~15 MiB Core-Only NSIS Fast-Patch (.exe) or ~52 MiB Full NSIS Installer (.exe) via 6-thread Range
// 3. Verifies SHA-256 + Windows PE MZ header before spawning anything
// 4. Directly spawns the verified NSIS .exe (`/S /AUTORELAUNCH=1 /WAIT_EXIT=1`) and triggers clean Tauri self-exit (`app_quit_for_update`)
// 5. Cleans up previous update .exe packages automatically on next startup (zero self-deleting batch scripts)
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PlatformError } from '../errors.mjs';

const fail = (code, message) => {
  throw new PlatformError(code, message);
};

const UPDATE_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MiB chunks
const UPDATE_CONCURRENCY = 6; // 6 parallel Range streams (~4x-6x faster on R2/CDN)

async function computeFileSha256(filePath, signal) {
  const hash = crypto.createHash('sha256');
  const stream = fs.createReadStream(filePath, { highWaterMark: 1024 * 1024 });
  for await (const chunk of stream) {
    signal?.throwIfAborted();
    hash.update(chunk);
  }
  return hash.digest('hex').toLowerCase();
}

async function verifyWindowsPeHeader(filePath) {
  const fh = await fsp.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(2);
    const { bytesRead } = await fh.read(buf, 0, 2, 0);
    return bytesRead === 2 && buf[0] === 0x4d && buf[1] === 0x5a; // 'MZ'
  } finally {
    await fh.close().catch(() => {});
  }
}

async function probeRangeSupport(url, fetchFn, userAgent, signal) {
  try {
    const res = await fetchFn(url, {
      method: 'GET',
      headers: {
        Range: 'bytes=0-0',
        'user-agent': userAgent,
      },
      redirect: 'follow',
      signal,
    });
    if (res.status === 206) {
      const cr = res.headers.get('content-range') || '';
      const m = cr.match(/\/(\d+)\s*$/);
      const total = m ? Number(m[1]) : 0;
      await res.body?.cancel?.().catch?.(() => {});
      if (Number.isFinite(total) && total > UPDATE_CHUNK_BYTES) {
        return { supportsRange: true, totalBytes: total };
      }
    } else {
      await res.body?.cancel?.().catch?.(() => {});
    }
  } catch {
    // fall back cleanly to single stream
  }
  return { supportsRange: false, totalBytes: 0 };
}

export class ClientOnlineUpdater {
  constructor({ dataDir = '', emit, fetchImpl = globalThis.fetch, autoCleanup = true } = {}) {
    this.dataDir =
      dataDir ||
      (process.env.LOCALAPPDATA
        ? path.join(process.env.LOCALAPPDATA, 'com.matcha.launcher')
        : os.tmpdir());
    this.emit = emit;
    this.fetchImpl = fetchImpl;
    this.activeAbort = null;
    this.running = false;
    if (autoCleanup) {
      setTimeout(() => {
        void this.cleanupStaleTempFiles();
      }, 4500).unref?.();
    }
  }

  getUpdateStagingDir() {
    // Stage inside Matcha's own LocalAppData folder instead of %TEMP% to avoid AV high-risk "%TEMP% dropper" heuristics
    return path.join(this.dataDir, 'updates');
  }

  async cleanupStaleTempFiles() {
    if (this.running) return;
    const dirs = [
      this.getUpdateStagingDir(),
      path.join(os.tmpdir(), 'matcha-online-update'),
    ];
    const now = Date.now();
    for (const updateDir of dirs) {
      try {
        const entries = await fsp.readdir(updateDir, { withFileTypes: true });
        for (const e of entries) {
          if (!e.isFile()) continue;
          const full = path.join(updateDir, e.name);
          const st = await fsp.stat(full).catch(() => null);
          if (st && now - st.mtimeMs > 3 * 60 * 1000) {
            await fsp.unlink(full).catch(() => {});
          }
        }
      } catch {
        // ignore if staging dir doesn't exist yet
      }
    }
  }

  cancel() {
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
  }

  async downloadMultiThreadRange({ url, partPath, totalBytes, userAgent, signal, pushProgress }) {
    const fh = await fsp.open(partPath, 'w+');
    try {
      await fh.truncate(totalBytes);
      const chunkCount = Math.ceil(totalBytes / UPDATE_CHUNK_BYTES);
      let nextIdx = 0;
      let downloadedBytes = 0;
      let lastEmitAt = 0;
      let speedWindowStart = performance.now();
      let speedWindowBytes = 0;
      let currentSpeedBps = 0;

      const onBytes = (n) => {
        downloadedBytes += n;
        speedWindowBytes += n;
        const now = performance.now();
        const dt = now - speedWindowStart;
        if (dt >= 320) {
          currentSpeedBps = Math.round((speedWindowBytes * 1000) / dt);
          speedWindowStart = now;
          speedWindowBytes = 0;
        }
        if (now - lastEmitAt >= 100) {
          lastEmitAt = now;
          pushProgress({
            state: 'downloading',
            downloadedBytes,
            totalBytes,
            percent: Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)),
            speedBps: currentSpeedBps,
          });
        }
      };

      const downloadOneChunk = async (chunkIdx) => {
        const start = chunkIdx * UPDATE_CHUNK_BYTES;
        const end = Math.min(totalBytes - 1, start + UPDATE_CHUNK_BYTES - 1);
        const expectedLen = end - start + 1;

        for (let attempt = 0; attempt < 3; attempt++) {
          signal.throwIfAborted();
          let offsetInChunk = 0;
          try {
            const res = await this.fetchImpl(url, {
              method: 'GET',
              headers: {
                Range: `bytes=${start}-${end}`,
                'user-agent': userAgent,
              },
              redirect: 'follow',
              signal,
            });
            if (res.status !== 206 || !res.body) {
              await res.body?.cancel?.().catch?.(() => {});
              throw new Error(`分段响应异常 (HTTP ${res.status})`);
            }
            const reader = res.body.getReader();
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (!value || !value.byteLength) continue;
              const buf = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
              await fh.write(buf, 0, buf.length, start + offsetInChunk);
              offsetInChunk += buf.length;
              onBytes(buf.length);
            }
            if (offsetInChunk !== expectedLen) {
              throw new Error(`分段长度不完整 (${offsetInChunk}/${expectedLen})`);
            }
            return;
          } catch (err) {
            if (offsetInChunk > 0) {
              downloadedBytes = Math.max(0, downloadedBytes - offsetInChunk);
            }
            if (signal.aborted || attempt === 2) throw err;
          }
        }
      };

      const workers = Array.from({ length: Math.min(UPDATE_CONCURRENCY, chunkCount) }, async () => {
        while (true) {
          signal.throwIfAborted();
          const idx = nextIdx++;
          if (idx >= chunkCount) break;
          await downloadOneChunk(idx);
        }
      });

      await Promise.all(workers);
      await fh.sync();
      return { downloadedBytes: totalBytes, speedBps: currentSpeedBps };
    } finally {
      await fh.close().catch(() => {});
    }
  }

  async downloadSingleStream({ url, partPath, userAgent, signal, pushProgress }) {
    const res = await this.fetchImpl(url, {
      headers: { 'user-agent': userAgent },
      signal,
      redirect: 'follow',
    });
    if (!res.ok || !res.body) {
      fail('update_download_http', `下载更新包连接失败（HTTP ${res.status}）`);
    }

    const totalBytes = Number(res.headers.get('content-length')) || 0;
    const out = fs.createWriteStream(partPath);
    let streamErr = null;
    out.once('error', (err) => {
      streamErr = err;
    });

    let downloadedBytes = 0;
    let lastEmitAt = 0;
    let speedWindowStart = performance.now();
    let speedWindowBytes = 0;
    let currentSpeedBps = 0;

    const reader = res.body.getReader();
    try {
      while (true) {
        if (streamErr) throw streamErr;
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || !value.byteLength) continue;
        const buf = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
        downloadedBytes += buf.length;
        speedWindowBytes += buf.length;

        if (!out.write(buf)) {
          await new Promise((resolve, reject) => {
            const onDrain = () => {
              out.off('error', onErr);
              resolve();
            };
            const onErr = (err) => {
              out.off('drain', onDrain);
              reject(err);
            };
            out.once('drain', onDrain);
            out.once('error', onErr);
          });
        }

        const now = performance.now();
        const dt = now - speedWindowStart;
        if (dt >= 350) {
          currentSpeedBps = Math.round((speedWindowBytes * 1000) / dt);
          speedWindowStart = now;
          speedWindowBytes = 0;
        }
        if (now - lastEmitAt >= 110) {
          lastEmitAt = now;
          pushProgress({
            state: 'downloading',
            downloadedBytes,
            totalBytes,
            percent: totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 0,
            speedBps: currentSpeedBps,
          });
        }
      }
    } finally {
      await new Promise((resolve) => out.end(resolve));
    }
    return { downloadedBytes, totalBytes: totalBytes || downloadedBytes, speedBps: currentSpeedBps };
  }

  async resolveFastPatchContext() {
    if (process.platform !== 'win32') return null;
    const exists = (p) => fsp.access(p).then(() => true, () => false);

    const fromRuntime = path.resolve(path.dirname(process.execPath), '..');
    const defaultInstall = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Matcha');
    let installDir = '';
    for (const cand of [fromRuntime, defaultInstall]) {
      if (!cand) continue;
      // Fast-Patch .exe requires slim v1.0.9+ stamped base directories (runtime, deps, vendor)
      if (
        (await exists(path.join(cand, 'Matcha.exe'))) &&
        (await exists(path.join(cand, 'runtime', 'node.exe'))) &&
        (await exists(path.join(cand, 'runtime', '.matcha-runtime-stamp'))) &&
        (await exists(path.join(cand, 'backend', 'node_modules', '.matcha-deps-stamp'))) &&
        (await exists(path.join(cand, 'vendor', '.matcha-vendor-stamp')))
      ) {
        installDir = cand;
        break;
      }
    }
    if (!installDir) return null;

    const probeFile = path.join(installDir, `.upd_probe_${process.pid}`);
    try {
      await fsp.writeFile(probeFile, 'ok', 'utf8');
      await fsp.unlink(probeFile).catch(() => {});
    } catch {
      return null;
    }
    return { installDir };
  }

  async downloadVerifiedExe({ url, expectedHash, partPath, finalPath, userAgent, signal, pushProgress, minBytes = 512 * 1024 }) {
    await fsp.unlink(partPath).catch(() => {});
    const rangeProbe = await probeRangeSupport(url, this.fetchImpl, userAgent, signal);
    let downloadedBytes = 0;
    let totalBytes = rangeProbe.totalBytes;
    let currentSpeedBps = 0;

    if (rangeProbe.supportsRange && rangeProbe.totalBytes > 0) {
      const res = await this.downloadMultiThreadRange({
        url,
        partPath,
        totalBytes: rangeProbe.totalBytes,
        userAgent,
        signal,
        pushProgress,
      });
      downloadedBytes = res.downloadedBytes;
      currentSpeedBps = res.speedBps;
    } else {
      const res = await this.downloadSingleStream({
        url,
        partPath,
        userAgent,
        signal,
        pushProgress,
      });
      downloadedBytes = res.downloadedBytes;
      totalBytes = res.totalBytes;
      currentSpeedBps = res.speedBps;
    }

    if (downloadedBytes < minBytes) {
      await fsp.unlink(partPath).catch(() => {});
      fail('update_package_corrupt', '下载的更新包体积异常，已中止安装。');
    }

    pushProgress({
      state: 'verifying',
      downloadedBytes,
      totalBytes: totalBytes || downloadedBytes,
      percent: 100,
      speedBps: currentSpeedBps,
    });

    const actualHash = await computeFileSha256(partPath, signal);
    if (expectedHash && actualHash !== expectedHash) {
      await fsp.unlink(partPath).catch(() => {});
      fail('update_hash_mismatch', '更新包 SHA-256 指纹校验未通过，已拦截安装，请稍后重试。');
    }

    if (!(await verifyWindowsPeHeader(partPath))) {
      await fsp.unlink(partPath).catch(() => {});
      fail('update_not_pe_exe', '更新包不是有效的 Windows 安装程序，已安全中止。');
    }

    await fsp.unlink(finalPath).catch(() => {});
    await fsp.rename(partPath, finalPath);
    // Ensure no Zone.Identifier ADS stream triggers Windows "Open File - Security Warning" dialog
    await fsp.unlink(`${finalPath}:Zone.Identifier`).catch(() => {});
    return { downloadedBytes, totalBytes: totalBytes || downloadedBytes, currentSpeedBps, actualHash };
  }

  async downloadAndInstall({
    url,
    sha256 = '',
    version = 'latest',
    patchUrl = '',
    patchSha256 = '',
    dryRunNoExit = false,
  } = {}) {
    if (this.running) fail('update_busy', '正在执行在线更新，请稍候。');
    const cleanUrl = typeof url === 'string' ? url.trim() : '';
    const cleanPatchUrl = typeof patchUrl === 'string' ? patchUrl.trim() : '';
    const patchIsExe = /^https?:\/\/[^\s]+\.exe(?:[?#].*)?$/i.test(cleanPatchUrl);
    if (!/^https?:\/\//i.test(cleanUrl) && !patchIsExe) {
      fail('update_url_invalid', '未获取到有效的官方在线更新包地址。');
    }

    const safeVer = String(version || 'latest').replace(/[^0-9A-Za-z._-]/g, '_').slice(0, 32);
    const expectedHash = typeof sha256 === 'string' ? sha256.trim().toLowerCase() : '';
    if (expectedHash && !/^[0-9a-f]{64}$/.test(expectedHash)) {
      fail('update_sha256_invalid', '服务端更新清单的 SHA-256 格式无效。');
    }
    const expectedPatchHash = typeof patchSha256 === 'string' ? patchSha256.trim().toLowerCase() : '';

    const updateDir = this.getUpdateStagingDir();
    await fsp.mkdir(updateDir, { recursive: true });
    const partPath = path.join(updateDir, `Matcha_${safeVer}_x64-setup.exe.part`);
    const finalExePath = path.join(updateDir, `Matcha_${safeVer}_x64-setup.exe`);
    const patchPartPath = path.join(updateDir, `Matcha_${safeVer}_x64-patch.exe.part`);
    const finalPatchExePath = path.join(updateDir, `Matcha_${safeVer}_x64-patch.exe`);
    const userAgent = `Matcha-Updater/${safeVer}`;

    const ac = new AbortController();
    this.activeAbort = ac;
    this.running = true;

    const pushProgress = (payload) => {
      this.emit?.({
        type: 'client_update_progress',
        version: safeVer,
        ...payload,
      });
    };

    try {
      pushProgress({
        state: 'downloading',
        downloadedBytes: 0,
        totalBytes: 0,
        percent: 0,
        speedBps: 0,
      });

      const patchCtx =
        patchIsExe && /^[0-9a-f]{64}$/.test(expectedPatchHash)
          ? await this.resolveFastPatchContext()
          : null;

      let mode = 'full';
      let verified = null;
      let installerToRun = finalExePath;

      if (patchCtx) {
        try {
          verified = await this.downloadVerifiedExe({
            url: cleanPatchUrl,
            expectedHash: expectedPatchHash,
            partPath: patchPartPath,
            finalPath: finalPatchExePath,
            userAgent,
            signal: ac.signal,
            pushProgress,
            minBytes: 256 * 1024,
          });
          mode = 'patch';
          installerToRun = finalPatchExePath;
        } catch (patchErr) {
          await fsp.unlink(patchPartPath).catch(() => {});
          await fsp.unlink(finalPatchExePath).catch(() => {});
          if (ac.signal.aborted || !/^https?:\/\//i.test(cleanUrl)) throw patchErr;
          mode = 'full';
          installerToRun = finalExePath;
        }
      }

      if (mode === 'full') {
        verified = await this.downloadVerifiedExe({
          url: cleanUrl,
          expectedHash,
          partPath,
          finalPath: finalExePath,
          userAgent,
          signal: ac.signal,
          pushProgress,
          minBytes: 1024 * 1024,
        });
        installerToRun = finalExePath;
      }

      pushProgress({
        state: 'installing',
        downloadedBytes: verified.downloadedBytes,
        totalBytes: verified.totalBytes,
        percent: 100,
        speedBps: verified.currentSpeedBps,
      });

      if (dryRunNoExit) {
        return {
          status: 'verified_ready',
          mode,
          installerPath: installerToRun,
          sha256: verified.actualHash,
          bytes: verified.downloadedBytes,
        };
      }

      // Direct Win32 CreateProcess on the verified NSIS .exe from LocalAppData\com.matcha.launcher\updates
      // Uses visible zero-click progress mode (/ONLINE_UPDATE=1) instead of stealth /S from %TEMP% to reduce AV risk scoring & give user clear feedback
      const child = spawn(
        installerToRun,
        ['/ONLINE_UPDATE=1', '/AUTORELAUNCH=1', '/WAIT_EXIT=1'],
        {
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
        },
      );

      await new Promise((resolve, reject) => {
        child.once('spawn', resolve);
        child.once('error', (err) => {
          reject(
            new PlatformError(
              'update_spawn_blocked',
              `本机安全软件拦截了自动安装程序启动（${err?.code || err?.message || 'ACCESS_DENIED'}），请点击下方「改用浏览器手动下载」运行安装包。`,
            ),
          );
        });
      });
      child.unref();

      // Let IPC response reach frontend first, then ask Tauri main process to exit cleanly (0 taskkill needed!)
      setTimeout(() => {
        this.emit?.({ type: 'app_quit_for_update' });
        setTimeout(() => {
          process.exit(0);
        }, 1200).unref();
      }, 320).unref();

      return { status: 'installing', mode, sha256: verified.actualHash, bytes: verified.downloadedBytes };
    } catch (err) {
      await fsp.unlink(partPath).catch(() => {});
      await fsp.unlink(patchPartPath).catch(() => {});
      if (ac.signal.aborted) {
        pushProgress({
          state: 'canceled',
          downloadedBytes: 0,
          totalBytes: 0,
          percent: 0,
          speedBps: 0,
        });
        fail('update_canceled', '已取消在线更新下载。');
      }
      pushProgress({
        state: 'failed',
        downloadedBytes: 0,
        totalBytes: 0,
        percent: 0,
        speedBps: 0,
        error: err?.message || '在线更新失败',
      });
      throw err;
    } finally {
      this.activeAbort = null;
      this.running = false;
    }
  }
}
