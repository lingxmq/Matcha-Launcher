// Big-Tech Zero-Subprocess Layered NSIS Installer + Core-Only Fast-Patch EXE Builder for Matcha
// 1. Splits stageDir into 4 zero-copy NTFS hardlinked layer trees (core / deps / runtime / vendor) in <100ms
// 2. Compiles BOTH:
//    - Matcha_<ver>_x64-setup.exe (~52 MiB Full Solid-LZMA NSIS Installer, 0 tar.exe / 0 cmd.exe / 0 taskkill.exe)
//    - Matcha_<ver>_x64-patch.exe (~15 MiB Core-Only Solid-LZMA NSIS Fast-Patch, 0 tar.exe / 0 cmd.exe / 0 taskkill.exe)
// 3. Emits Matcha_<ver>_release-manifest.json with SHA-256 and exact byte sizes for both artifacts
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const project = fileURLToPath(new URL('../', import.meta.url));

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function exists(p) {
  return fsp.access(p).then(() => true, () => false);
}

async function computeSha256(filePath) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath, { highWaterMark: 1024 * 1024 })) {
    hash.update(chunk);
  }
  return hash.digest('hex').toLowerCase();
}

async function linkOrCopyTree(src, dst, filterFn = null) {
  const stat = await fsp.lstat(src);
  if (filterFn && !filterFn(src, stat)) return;
  if (stat.isDirectory()) {
    await fsp.mkdir(dst, { recursive: true });
    for (const entry of await fsp.readdir(src)) {
      await linkOrCopyTree(path.join(src, entry), path.join(dst, entry), filterFn);
    }
  } else if (stat.isFile()) {
    await fsp.mkdir(path.dirname(dst), { recursive: true });
    try {
      await fsp.link(src, dst);
    } catch {
      await fsp.copyFile(src, dst);
    }
  }
}

async function directorySizeBytes(dir) {
  let total = 0;
  async function walk(d) {
    for (const entry of await fsp.readdir(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) total += (await fsp.stat(full)).size;
    }
  }
  await walk(dir);
  return total;
}

async function findMakensis() {
  if (process.env.MAKENSIS && (await exists(process.env.MAKENSIS))) return process.env.MAKENSIS;
  const fixedCandidates = [
    'C:\\Program Files (x86)\\NSIS\\makensis.exe',
    'C:\\Program Files\\NSIS\\makensis.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'tauri', 'NSIS', 'makensis.exe'),
  ].filter(Boolean);
  for (const c of fixedCandidates) {
    if (await exists(c)) return c;
  }
  const ebCache = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'electron-builder', 'Cache');
  if (ebCache && (await exists(ebCache))) {
    for (const sub of await fsp.readdir(ebCache)) {
      if (!sub.toLowerCase().startsWith('nsis')) continue;
      const subPath = path.join(ebCache, sub);
      for (const inner of await fsp.readdir(subPath).catch(() => [])) {
        const cand = path.join(subPath, inner, 'makensis.exe');
        if (await exists(cand)) return cand;
      }
      const direct = path.join(subPath, 'makensis.exe');
      if (await exists(direct)) return direct;
    }
  }
  return 'makensis.exe';
}

async function main() {
  const latestMetaPath = path.join(project, 'release', 'latest.json');
  let stageDir = argValue('--stage') || argValue('--stage-dir');
  if (!stageDir) {
    if (!(await exists(latestMetaPath))) {
      throw new Error('未找到 release/latest.json，请先运行 npm run desktop:package 或传 --stage <目录>');
    }
    stageDir = JSON.parse(await fsp.readFile(latestMetaPath, 'utf8')).directory;
  }
  stageDir = path.resolve(stageDir);
  if (!(await exists(path.join(stageDir, 'Matcha.exe')))) {
    throw new Error(`Stage 目录缺少 Matcha.exe: ${stageDir}`);
  }

  const releaseMeta = JSON.parse(await fsp.readFile(path.join(stageDir, 'release.json'), 'utf8'));
  const version = argValue('--version') || releaseMeta.version;
  const stamps = releaseMeta.stamps || {};

  const depsStamp =
    stamps.depsStamp ||
    (await fsp.readFile(path.join(stageDir, 'backend/node_modules/.matcha-deps-stamp'), 'utf8').catch(() => 'deps-v1')).trim();
  const runtimeStamp =
    stamps.runtimeStamp ||
    (await fsp.readFile(path.join(stageDir, 'runtime/.matcha-runtime-stamp'), 'utf8').catch(() => `node-${releaseMeta.node}-pi-${releaseMeta.pi}`)).trim();
  const vendorStamp =
    stamps.vendorStamp ||
    (await fsp.readFile(path.join(stageDir, 'vendor/.matcha-vendor-stamp'), 'utf8').catch(() => `steampp-${releaseMeta.steampp}-media-v1`)).trim();
  const steamppVer = stamps.steamppVersion || releaseMeta.steampp || '3.2.0';

  const outDir = path.resolve(argValue('--out-dir') || path.join(project, 'release'));
  await fsp.mkdir(outDir, { recursive: true });
  const setupOut = path.join(outDir, `Matcha_${version}_x64-setup.exe`);
  const patchOut = path.join(outDir, `Matcha_${version}_x64-patch.exe`);
  // Clean up superseded legacy .tar.gz patch if present
  await fsp.unlink(path.join(outDir, `Matcha_${version}_x64-patch.tar.gz`)).catch(() => {});

  // Place temp hardlink layer trees on the same volume as outDir for 0-copy instant staging
  const payloadDir = path.join(outDir, `.nsis-layers-${process.pid}`);
  await fsp.rm(payloadDir, { recursive: true, force: true }).catch(() => {});
  const layerCore = path.join(payloadDir, 'core');
  const layerDeps = path.join(payloadDir, 'deps');
  const layerRuntime = path.join(payloadDir, 'runtime');
  const layerVendor = path.join(payloadDir, 'vendor');

  const t0 = Date.now();
  try {
    console.error(`[1/4] 正在构建 4 层零拷贝硬链接目录树 (${stageDir})...`);
    const totalBytes = await directorySizeBytes(stageDir);
    const estimatedSizeKb = Math.max(1024, Math.round(totalBytes / 1024));

    const backendNodeModules = path.join(stageDir, 'backend', 'node_modules');
    const topEntries = await fsp.readdir(stageDir, { withFileTypes: true });
    await fsp.mkdir(layerCore, { recursive: true });
    await fsp.mkdir(layerDeps, { recursive: true });
    await fsp.mkdir(layerRuntime, { recursive: true });
    await fsp.mkdir(layerVendor, { recursive: true });

    for (const entry of topEntries) {
      const src = path.join(stageDir, entry.name);
      if (entry.name === 'runtime') {
        await linkOrCopyTree(src, path.join(layerRuntime, 'runtime'));
      } else if (entry.name === 'vendor' || entry.name === 'media') {
        await linkOrCopyTree(src, path.join(layerVendor, entry.name));
      } else {
        await linkOrCopyTree(src, path.join(layerCore, entry.name), (p) => p !== backendNodeModules);
      }
    }
    if (await exists(backendNodeModules)) {
      await linkOrCopyTree(backendNodeModules, path.join(layerDeps, 'backend', 'node_modules'));
    }
    console.error(`[2/4] 4 层硬链接目录就绪 (${((Date.now() - t0) / 1000).toFixed(2)}s)...`);

    const makensis = await findMakensis();
    const nsiScript = path.join(project, 'installer', 'matcha-installer.nsi');
    const commonDefines = [
      `/DLAYER_CORE=${layerCore}`,
      `/DLAYER_DEPS=${layerDeps}`,
      `/DLAYER_RUNTIME=${layerRuntime}`,
      `/DLAYER_VENDOR=${layerVendor}`,
      `/DVERSION=${version}`,
      `/DESTIMATED_SIZE_KB=${estimatedSizeKb}`,
      `/DDEPS_STAMP=${depsStamp}`,
      `/DRUNTIME_STAMP=${runtimeStamp}`,
      `/DVENDOR_STAMP=${vendorStamp}`,
    ];

    const tNsis = Date.now();
    console.error(`[3/4] 正在并行编译零子进程完整安装包与极速增量包 (${makensis})...`);
    await Promise.all([
      fsp.unlink(setupOut).catch(() => {}),
      fsp.unlink(patchOut).catch(() => {}),
    ]);

    await Promise.all([
      execFileAsync(
        makensis,
        [...commonDefines, `/DOUTFILE=${setupOut}`, nsiScript],
        { windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
      ),
      execFileAsync(
        makensis,
        [...commonDefines, '/DPATCH_ONLY=1', `/DOUTFILE=${patchOut}`, nsiScript],
        { windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
      ),
    ]);
    console.error(`      双安装包编译完成 (${((Date.now() - tNsis) / 1000).toFixed(1)}s)`);

    console.error('[4/4] 正在计算双包 SHA-256...');
    const [setupStat, patchStat, setupSha256, patchSha256] = await Promise.all([
      fsp.stat(setupOut),
      fsp.stat(patchOut),
      computeSha256(setupOut),
      computeSha256(patchOut),
    ]);

    const manifest = {
      version,
      stageDir,
      setup: {
        file: setupOut,
        fileName: path.basename(setupOut),
        sizeBytes: setupStat.size,
        sizeMiB: Number((setupStat.size / (1024 * 1024)).toFixed(2)),
        sha256: setupSha256,
      },
      patch: {
        file: patchOut,
        fileName: path.basename(patchOut),
        sizeBytes: patchStat.size,
        sizeMiB: Number((patchStat.size / (1024 * 1024)).toFixed(2)),
        sha256: patchSha256,
        minBaseVersion: '1.0.9',
      },
      stamps: { depsStamp, runtimeStamp, vendorStamp, steamppVer },
      estimatedSizeKb,
      totalElapsedSec: Number(((Date.now() - t0) / 1000).toFixed(2)),
    };
    await fsp.writeFile(
      path.join(outDir, `Matcha_${version}_release-manifest.json`),
      JSON.stringify(manifest, null, 2),
      'utf8',
    );
    console.log(JSON.stringify(manifest, null, 2));
  } finally {
    await fsp.rm(payloadDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
