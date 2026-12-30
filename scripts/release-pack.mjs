// One-Command Desktop Release & 360 Whitelist Bundle Packager (`npm run release:pack`)
// 1. Runs `npm run desktop:build` (audio + Vite desktop + Tauri Matcha.exe) unless `--skip-build` is passed
// 2. Runs `node scripts/package-desktop.mjs` (slim runtime + stamps)
// 3. Runs `node scripts/build-installer.mjs` (zero-subprocess Matcha_<ver>_x64-setup.exe + Matcha_<ver>_x64-patch.exe)
// 4. Packs unencrypted `Matcha_<ver>_360_whitelist_bundle.zip` (setup.exe + patch.exe + Matcha.exe) & ready-to-paste remark text
import { execFile } from 'node:child_process';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const project = fileURLToPath(new URL('../', import.meta.url));
const skipBuild = process.argv.includes('--skip-build');

async function runInherit(cmd, args, cwd = project) {
  const { spawn } = await import('node:child_process');
  await new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: 'inherit', shell: cmd.endsWith('.cmd') });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(' ')} exited with ${code}`))));
  });
}

async function main() {
  if (!skipBuild) {
    console.error('=== [1/4] 编译前端与 Tauri 主程序 Matcha.exe ===');
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    await runInherit(npmCmd, ['run', 'desktop:build']);
  }

  console.error('=== [2/4] 组装精简桌面目录与运行环境指纹 ===');
  const { stdout: pkgOut } = await execFileAsync(process.execPath, [path.join(project, 'scripts/package-desktop.mjs')], {
    cwd: project,
    maxBuffer: 16 * 1024 * 1024,
  });
  const pkg = JSON.parse(pkgOut.trim().split(/\r?\n/).pop());
  const stageDir = pkg.directory;

  // Clean older stage directories of the same version
  const relDir = path.join(project, 'release');
  const cfg = JSON.parse(await fsp.readFile(path.join(project, 'src-tauri/tauri.conf.json'), 'utf8'));
  const prefix = `${cfg.productName}-${cfg.version}-`;
  for (const e of await fsp.readdir(relDir, { withFileTypes: true })) {
    if (e.isDirectory() && e.name.startsWith(prefix)) {
      const full = path.join(relDir, e.name);
      if (path.resolve(full) !== path.resolve(stageDir)) {
        await fsp.rm(full, { recursive: true, force: true });
      }
    }
  }

  console.error('=== [3/4] 并行封装零子进程完整安装包 (setup.exe) 与极速增量包 (patch.exe) ===');
  await runInherit(process.execPath, [path.join(project, 'scripts/build-installer.mjs'), '--stage', stageDir]);

  const manifestPath = path.join(relDir, `Matcha_${cfg.version}_release-manifest.json`);
  const manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8'));

  console.error('=== [4/4] 打包 360 免费白名单三合一未加密压缩包 ===');
  const zipOut = path.join(relDir, `Matcha_${manifest.version}_360_whitelist_bundle.zip`);
  await fsp.unlink(zipOut).catch(() => {});
  const stageExe = path.join(manifest.stageDir, 'Matcha.exe');
  await execFileAsync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -LiteralPath '${manifest.setup.file.replace(/'/g, "''")}','${manifest.patch.file.replace(/'/g, "''")}','${stageExe.replace(/'/g, "''")}' -DestinationPath '${zipOut.replace(/'/g, "''")}' -CompressionLevel Optimal`,
    ],
    { windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
  );

  const noteText =
    `Matcha 社区版 v${manifest.version}（官网 https://matchamods.com ），面向 Steam《求生之路2》玩家的免费地图社区与 Mod 管理桌面启动器（Tauri + NSIS 原生构建）。附件含官方完整安装包、在线增量升级包及主程序 Matcha.exe，正常版本覆盖升级自身主程序时触发 360 文件防护误报提示，申请加入安全白名单。`;
  const noteFile = path.join(relDir, `Matcha_${manifest.version}_360_备注.txt`);
  await fsp.writeFile(noteFile, noteText + '\r\n', 'utf8');

  const zipStat = await fsp.stat(zipOut);
  console.log(
    JSON.stringify(
      {
        version: manifest.version,
        setupExe: manifest.setup,
        patchExe: manifest.patch,
        whitelistZip: {
          file: zipOut,
          sizeMiB: Number((zipStat.size / (1024 * 1024)).toFixed(2)),
          reportUrl: 'https://open.soft.360.cn/report.php',
          noteFile,
        },
        nextStep: '过白后执行: npm run release:upload -- --publish',
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
