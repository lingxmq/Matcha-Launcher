// Produce a self-contained portable folder. Existing releases are kept intact.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import steampp from '../backend/community/steampp-manifest.json' with { type: 'json' };
import { portableDocs, writePortableDocs } from './portable-docs.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const config = JSON.parse(await fs.readFile(path.join(project, 'src-tauri/tauri.conf.json'), 'utf8'));
const args = process.argv.slice(2);
function valueOf(flag) {
  const index = args.indexOf(flag);
  if (index < 0) return;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${flag} requires a path`);
  return value;
}

const beta = args.includes('--beta');
const variant = beta ? JSON.parse(await fs.readFile(path.join(project, 'src-tauri/tauri.beta.conf.json'), 'utf8')) : config;
const appName = config.productName;
const exeName = `${config.mainBinaryName}.exe`;
// The beta has a separate Tauri identifier (including WebView2). Keep the public entry point Matcha.exe.
const buildDir = path.resolve(project, 'src-tauri', process.env.CARGO_TARGET_DIR ?? 'target', 'release');
const executable = path.join(buildDir, variant.mainBinaryName+'.exe');
const output = valueOf('--output');
const outputDir = output && path.resolve(output);
if (outputDir && (!beta || path.basename(outputDir) !== '内测版')) throw new Error('Use a new 内测版 directory for the beta output');
const resources = Object.entries(config.bundle.resources).map(([source, dest]) =>
  [dest, path.resolve(project, 'src-tauri', source)]);
const docs = await portableDocs(project, { appName, beta, notes: valueOf('--notes') });

if (args.includes('--check')) {
  const { checkPortableSources } = await import('./check-portable-sources.mjs');
  const checked = await checkPortableSources(new Map(resources), docs);
  console.log(JSON.stringify({ status: 'checked', channel: beta ? 'beta' : 'stable', ...checked }));
} else {
  await packageDesktop();
}

async function packageDesktop() {
  const nodeRoot = path.dirname(process.execPath);
  const piCandidates = [
    process.env.BEACON_PI_PACKAGE,
    path.join(project, 'vendor/pi-coding-agent'),
    path.join(nodeRoot, 'node_modules/@earendil-works/pi-coding-agent'),
    process.env.APPDATA && path.join(process.env.APPDATA, 'npm/node_modules/@earendil-works/pi-coding-agent'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs/Matcha/runtime/node_modules/@earendil-works/pi-coding-agent'),
  ].filter(Boolean);
  let piRoot = piCandidates[0];
  for (const cand of piCandidates) {
    if (await fs.access(path.join(cand, 'package.json')).then(() => true, () => false)) {
      piRoot = cand;
      break;
    }
  }
  const pi = JSON.parse(await fs.readFile(path.join(piRoot, 'package.json'), 'utf8'));
  const nodeLicense = await fs.access(path.join(nodeRoot, 'LICENSE')).then(
    () => path.join(nodeRoot, 'LICENSE'),
    () => path.join(project, 'docs/licenses/Node-LICENSE.txt'),
  );
  // Steam++ 345MB 加速引擎已抽离为首次开启「社区加速」时的按需流式下载组件；
  // 基础安装包仅随附 292KB 的 steam_api64.dll 以保障「Steam 好友在玩」开箱即用，安装包直降 ~65%！
  const steamComponents = ['assemblies/steam_api64.dll'];
  const steamSource = path.join(project, 'vendor/steampp', steampp.version);
  const licenses = [
    ['docs/licenses/Pi-LICENSE.txt', 'licenses/Pi-LICENSE.txt'],
    ['public/fonts/maiyuan/OFL.txt', 'licenses/Kingnam-Maiyuan-OFL.txt'],
    ['docs/licenses/DSH-Browser-LICENSE.txt', 'licenses/DSH-Browser-LICENSE.txt'],
    ['docs/licenses/SteamTools-LICENSE.txt', 'licenses/SteamTools-LICENSE.txt'],
    ['docs/licenses/SteamTools-SOURCE.md', 'licenses/SteamTools-SOURCE.md'],
    ['src/lib/browser/dsh/SOURCE.md', 'licenses/DSH-Browser-SOURCE.md'],
    ['native/vendor/dr_wav/SOURCE.txt', 'licenses/dr_wav-SOURCE.txt'],
    ['native/vendor/dr_wav/dr_wav.h', 'licenses/dr_wav.h'],
  ];
  const files = [
    [exeName, executable],
    ...(await fs.readdir(buildDir)).filter(name => name.endsWith('.dll')).map(name => [name, path.join(buildDir, name)]),
    ...resources,
    // Copy upstream binaries and dependencies; runtime certificates, AppData and cache are per-machine.
    ...steamComponents.map(name => [`vendor/steampp/${steampp.version}/${name}`, path.join(steamSource, name)]),
    ['runtime/node.exe', process.execPath],
    ['runtime/node_modules/@earendil-works/pi-coding-agent', piRoot],
    ...licenses.map(([source, dest]) => [dest, path.join(project, source)]),
    ['licenses/Node-LICENSE.txt', nodeLicense],
  ];
  // Check all copy roots before creating a new release folder.
  for (const source of [
    ...files.map(([, source]) => source), ...docs.copies.values(),
    path.join(piRoot, 'dist/bundle/cli.js'), path.join(project, 'backend/servers/matcha-steam-friends.exe'),
  ]) await fs.access(source);

  // Authoritative update channel always points to our own matchamods.com release API + lingxmq fork (never upstream).
  const repository = process.env.MATCHA_UPDATE_REPOSITORY || 'lingxmq/Matcha-Launcher';
  if (!/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(repository)) throw new Error('Expected GitHub owner/repository');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const releases = path.join(project, 'release');
  const target = outputDir ?? path.join(releases, `${appName}-${config.version}-${stamp}`);
  if (!outputDir) await fs.mkdir(releases, { recursive: true });
  await fs.mkdir(target);
  const piNormRoot = piRoot.replaceAll('\\', '/').replace(/\/+$/, '');
  const shouldIncludeFile = p => {
    if (p === path.join(project, 'backend/node_modules/xmlrpc/tmp')) return false;
    const norm = p.replaceAll('\\', '/');

    // Deduplicate pi-coding-agent (~5,900 duplicate unbundled files -> ~160 bundled runtime files)
    if (norm.startsWith(piNormRoot + '/')) {
      const rel = norm.slice(piNormRoot.length + 1);
      if (rel === 'package.json' || /^LICENSE/i.test(rel)) return true;
      if (rel === 'schemas' || rel.startsWith('schemas/')) return true;
      if (rel === 'docs' || rel.startsWith('docs/')) return true;
      if (rel === 'dist') return true;
      if (rel === 'dist/bundle' || rel.startsWith('dist/bundle/')) return !/\.map$/i.test(rel);
      if (
        rel === 'dist/modes' ||
        rel === 'dist/modes/interactive' ||
        rel === 'dist/modes/interactive/theme' ||
        rel.startsWith('dist/modes/interactive/theme/') ||
        rel === 'dist/modes/interactive/assets' ||
        rel.startsWith('dist/modes/interactive/assets/') ||
        rel === 'dist/core' ||
        rel === 'dist/core/export-html' ||
        rel.startsWith('dist/core/export-html/')
      ) {
        return true;
      }
      if (rel === 'node_modules') return true;
      if (rel === 'node_modules/@silvia-odwyer' || rel === 'node_modules/@silvia-odwyer/photon-node' || rel.startsWith('node_modules/@silvia-odwyer/photon-node/')) {
        return !/\.(?:d\.ts|map)$/i.test(rel);
      }
      if (rel === 'node_modules/jiti' || rel.startsWith('node_modules/jiti/')) {
        return !/\.(?:d\.[mc]?ts|map)$/i.test(rel);
      }
      if (rel === 'node_modules/quickjs-wasi' || rel.startsWith('node_modules/quickjs-wasi/')) {
        return !/\.(?:d\.ts|map)$/i.test(rel);
      }
      if (
        rel === 'node_modules/@earendil-works' ||
        rel === 'node_modules/@earendil-works/pi-tui' ||
        rel === 'node_modules/@earendil-works/pi-tui/package.json' ||
        rel === 'node_modules/@earendil-works/pi-tui/native' ||
        rel === 'node_modules/@earendil-works/pi-tui/native/win32' ||
        rel.startsWith('node_modules/@earendil-works/pi-tui/native/win32/')
      ) {
        return true;
      }
      return false;
    }

    if (norm.includes('/node_modules/')) {
      // Drop 8.73 MB WASM fallback redundant with @img/sharp-win32-x64 native libvips on Windows x64
      if (norm.includes('/node_modules/@img/sharp-wasm32')) return false;
      // Strip non-runtime TypeScript declarations, sourcemaps, changelogs, and test/example folders (keep all LICENSE*!)
      if (/\.(?:d\.[mc]?ts|[mc]?js\.map|d\.ts\.map|tsbuildinfo)$/i.test(norm)) return false;
      if (/\/(?:CHANGELOG|HISTORY|README)\.md$/i.test(norm)) return false;
      if (/\/(?:__tests__|examples)\/(?:$|.)/i.test(norm)) return false;
    }
    return true;
  };
  const copy = async (source, dest) => {
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.cp(source, dest, { recursive: true, force: false, errorOnExist: true, filter: shouldIncludeFile });
  };
  for (const [dest, source] of files) await copy(source, path.join(target, dest));

  // Point staged pi-coding-agent package root exports directly to dist/bundle/index.js
  const stagedPiPkgPath = path.join(target, 'runtime/node_modules/@earendil-works/pi-coding-agent/package.json');
  const stagedPiPkg = JSON.parse(await fs.readFile(stagedPiPkgPath, 'utf8'));
  stagedPiPkg.main = './dist/bundle/index.js';
  stagedPiPkg.exports = {
    '.': { import: './dist/bundle/index.js' },
    './rpc-entry': { import: './dist/bundle/rpc-entry.js' },
  };
  await fs.writeFile(stagedPiPkgPath, JSON.stringify(stagedPiPkg, null, 2) + '\n', 'utf8');

  // Component stamps enable 0ms layer skipping during NSIS upgrades & fast delta patches
  const backendPkgRaw = await fs.readFile(path.join(project, 'backend/package.json'), 'utf8');
  const depsHash = crypto.createHash('sha256').update(backendPkgRaw).digest('hex').slice(0, 16);
  const stamps = {
    depsStamp: `deps-${depsHash}`,
    runtimeStamp: `node-${process.version}-pi-${pi.version}-slim2`,
    vendorStamp: `steamapi-${steampp.version}-media-v3`,
    steamppVersion: steampp.version,
    piVersion: pi.version,
    nodeVersion: process.version,
  };
  await fs.writeFile(path.join(target, 'backend/node_modules/.matcha-deps-stamp'), stamps.depsStamp + '\n', 'utf8');
  await fs.writeFile(path.join(target, 'runtime/.matcha-runtime-stamp'), stamps.runtimeStamp + '\n', 'utf8');
  await fs.writeFile(path.join(target, 'vendor/.matcha-vendor-stamp'), stamps.vendorStamp + '\n', 'utf8');
  await fs.writeFile(
    path.join(target, 'backend/desktop/release-channel.json'),
    JSON.stringify(
      {
        provider: 'matchamods',
        endpoints: [
          'https://api.matchamods.com/api/v1/client/latest',
          'http://api.matchamods.com/api/v1/client/latest',
        ],
        repository,
      },
      null,
      2,
    ),
  );
  await writePortableDocs(target, docs);

  await fs.writeFile(path.join(target, '恢复社区网络.cmd'),
    '@echo off\r\nsetlocal\r\nchcp 65001 >nul\r\n' +
    (beta ? `set "BEACON_DATA_DIR=%LOCALAPPDATA%\\${variant.identifier}"\r\n` : '') +
    'set "NODE_OPTIONS="\r\nset "NODE_PATH="\r\n"%~dp0runtime\\node.exe" "%~dp0backend\\community\\recover.mjs"\r\npause\r\n');
  const readme = (beta ? [
    'Matcha 内测版 · Windows x64',
    '请先完整解压，再双击 Matcha.exe。',
    '首次测试与启停步骤：docs\\platform\\MATCHA_DESKTOP.md',
    '',
  ] : [
    appName, '',
    `双击 ${exeName} 启动。请将整个文件夹一起保存和移动。`,
    `页面已内置，随包提供 Node.js ${process.version} 与 Pi CLI ${pi.version}。`,
    '运行环境：Windows x64、Microsoft Edge WebView2 Runtime（本机已有）。', '',
    '设置、方案与 Pi 独立配置继续使用：%LOCALAPPDATA%\\com.matcha.launcher',
    '桌面服务日志：%LOCALAPPDATA%\\com.matcha.launcher\\logs\\desktop-service.log', '',
    'Mod：在 Mod 页编辑并设为启动方案，再回主页用 L4N 平台启动。',
    '导入和手动应用在游戏退出后执行；启动游戏由用户确认。',
    'Pi：启动后后台自动连接；内置 Mod、DLL 和服务器整理技能。首次使用请在设置中配置模型。',
    '',
  ]).join('\r\n');
  await fs.writeFile(path.join(target, 'README.txt'), readme + `\r\n使用说明：${appName}使用说明.md\r\n`);
  await fs.writeFile(path.join(target, 'release.json'), JSON.stringify({
    version: config.version, ...(beta && { channel: 'beta', identifier: variant.identifier }),
    builtAt: new Date().toISOString(), node: process.version, pi: pi.version, steampp: steampp.version,
    stamps,
    platform: process.platform, architecture: process.arch,
  }, null, 2));
  const result = { directory: target, executable: path.join(target, exeName) };
  if (!beta && !args.includes('--candidate')) await fs.writeFile(path.join(releases, 'latest.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
}
