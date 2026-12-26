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

export class ClientOnlineUpdater {
  constructor({ emit }) {
    this.emit = emit;
    this.activeAbort = null;
    this.running = false;
  }

  cancel() {
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
  }

  async downloadAndInstall({ url, sha256 = '', version = 'latest' } = {}) {
    if (this.running) fail('update_busy', '正在执行在线更新，请稍候。');
    const cleanUrl = typeof url === 'string' ? url.trim() : '';
    if (!/^https?:\/\//i.test(cleanUrl)) {
      fail('update_url_invalid', '未获取到有效的官方在线更新包地址。');
    }

    const safeVer = String(version || 'latest').replace(/[^0-9A-Za-z._-]/g, '_').slice(0, 32);
    const expectedHash = typeof sha256 === 'string' ? sha256.trim().toLowerCase() : '';
    if (expectedHash && !/^[0-9a-f]{64}$/.test(expectedHash)) {
      fail('update_sha256_invalid', '服务端更新清单的 SHA-256 格式无效。');
    }

    const updateDir = path.join(os.tmpdir(), 'matcha-online-update');
    await fsp.mkdir(updateDir, { recursive: true });
    const partPath = path.join(updateDir, `Matcha_${safeVer}_x64-setup.exe.part`);
    const finalExePath = path.join(updateDir, `Matcha_${safeVer}_x64-setup.exe`);
    const scriptPath = path.join(updateDir, `apply_update_${safeVer}.ps1`);

    await fsp.unlink(partPath).catch(() => {});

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

      const res = await fetch(cleanUrl, {
        headers: { 'user-agent': `Matcha-Updater/${safeVer}` },
        signal: ac.signal,
        redirect: 'follow',
      });
      if (!res.ok || !res.body) {
        fail('update_download_http', `下载更新包连接失败（HTTP ${res.status}）`);
      }

      const totalBytes = Number(res.headers.get('content-length')) || 0;
      const hasher = crypto.createHash('sha256');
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
          hasher.update(buf);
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

      if (downloadedBytes < 1024 * 1024) {
        fail('update_package_corrupt', '下载的更新包体积异常，已中止安装。');
      }

      pushProgress({
        state: 'verifying',
        downloadedBytes,
        totalBytes: totalBytes || downloadedBytes,
        percent: 100,
        speedBps: currentSpeedBps,
      });

      const actualHash = hasher.digest('hex').toLowerCase();
      if (expectedHash && actualHash !== expectedHash) {
        await fsp.unlink(partPath).catch(() => {});
        fail('update_hash_mismatch', '更新包 SHA-256 指纹校验未通过，已拦截安装，请稍后重试。');
      }

      await fsp.unlink(finalExePath).catch(() => {});
      await fsp.rename(partPath, finalExePath);

      pushProgress({
        state: 'installing',
        downloadedBytes,
        totalBytes: totalBytes || downloadedBytes,
        percent: 100,
        speedBps: currentSpeedBps,
      });

      // Spawn detached silent NSIS upgrader: closes current Matcha, overwrites files preserving user data, relaunches Matcha.exe
      const psEscExe = finalExePath.replace(/'/g, "''");
      const psScript = [
        "$ErrorActionPreference = 'SilentlyContinue'",
        'Start-Sleep -Milliseconds 700',
        `$exe = '${psEscExe}'`,
        "$p = Start-Process -FilePath $exe -ArgumentList '/S' -Wait -PassThru",
        "$instDir = (Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Matcha' -ErrorAction SilentlyContinue).InstallLocation",
        'if (-not $instDir) { $instDir = Join-Path $env:LOCALAPPDATA "Programs\\Matcha" }',
        '$appExe = Join-Path $instDir "Matcha.exe"',
        'if (Test-Path $appExe) { Start-Process -FilePath $appExe }',
        'Start-Sleep -Seconds 2',
        'Remove-Item -Force $exe -ErrorAction SilentlyContinue',
        'Remove-Item -Force $MyInvocation.MyCommand.Path -ErrorAction SilentlyContinue',
      ].join('\r\n');

      await fsp.writeFile(scriptPath, '\uFEFF' + psScript, 'utf8');

      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        },
      );
      child.unref();

      // Give bridge IPC 450ms to deliver reply before NSIS terminates current process tree
      setTimeout(() => {
        process.exit(0);
      }, 650).unref();

      return { status: 'installing', sha256: actualHash, bytes: downloadedBytes };
    } catch (err) {
      await fsp.unlink(partPath).catch(() => {});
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
