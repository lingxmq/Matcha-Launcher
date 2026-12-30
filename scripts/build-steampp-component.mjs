// Build standalone on-demand Steam++ component archive for dl.matchamods.com/components/
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import manifest from '../backend/community/steampp-manifest.json' with { type: 'json' };

const execFileAsync = promisify(execFile);
const project = fileURLToPath(new URL('../', import.meta.url));

async function main() {
  const ver = manifest.version;
  const srcDir = path.join(project, 'vendor', 'steampp', ver);
  const outDir = path.join(project, 'release', 'components');
  await fsp.mkdir(outDir, { recursive: true });
  const outFile = path.join(outDir, `steampp-${ver}-win-x64.tar.gz`);
  const tarExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');

  await fsp.unlink(outFile).catch(() => {});
  const entries = ['Steam++.exe', 'Steam++.exe.config', 'assemblies', 'dotnet', 'native', 'modules/Accelerator'];
  for (const e of entries) await fsp.access(path.join(srcDir, e));

  const t0 = Date.now();
  await execFileAsync(tarExe, ['-czf', outFile, '-C', srcDir, ...entries], {
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  });

  const stat = await fsp.stat(outFile);
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(outFile, { highWaterMark: 1024 * 1024 })) {
    hash.update(chunk);
  }
  const sha256 = hash.digest('hex').toLowerCase();

  console.log(
    JSON.stringify(
      {
        version: ver,
        file: outFile,
        componentUrl: `https://dl.matchamods.com/components/steampp-${ver}-win-x64.tar.gz`,
        componentBytes: stat.size,
        sizeMiB: Number((stat.size / (1024 * 1024)).toFixed(2)),
        componentSha256: sha256,
        elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(2)),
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
