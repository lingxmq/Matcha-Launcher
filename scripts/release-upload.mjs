// One-Command R2 Direct Upload & Online Release Switcher (`npm run release:upload`)
// Usage:
//   npm run release:upload                   -> Dry-run check (prints R2 keys, hashes, sizes; touches NOTHING online)
//   npm run release:upload -- --stage-r2     -> Streams setup.exe, patch.exe, and steampp component directly from local PC to Cloudflare R2 via presigned URLs (0 bytes via l4d2-hk), WITHOUT switching live version
//   npm run release:upload -- --publish      -> Streams to R2 + verifies CDN HEAD + switches live version on l4d2-hk (/api/v1/client/latest)
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const project = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const doPublish = args.includes('--publish');
const doStageR2 = doPublish || args.includes('--stage-r2');
const sshHost = process.env.MATCHA_SSH_HOST || 'l4d2-hk';
const cdnBase = 'https://dl.matchamods.com';

function argValue(flag) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

async function headRemoteLength(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(10000) });
    if (!res.ok) return -1;
    return Number(res.headers.get('content-length') || -1);
  } catch {
    return -1;
  }
}

async function getPresignedPutUrlFromServer(objectKey, contentType = 'application/octet-stream') {
  const py = [
    'from module_community.config import CommunityConfig',
    'from module_community.downloads.r2_signer import R2SignerService',
    'c = R2SignerService._build_client()',
    `u = c.generate_presigned_url('put_object', Params={'Bucket': CommunityConfig.r2_public_files_bucket, 'Key': ${JSON.stringify(objectKey)}, 'ContentType': ${JSON.stringify(contentType)}}, ExpiresIn=3600)`,
    'print(u)',
  ].join('; ');
  const { stdout } = await execFileAsync(
    'ssh',
    [sshHost, `cd /opt/l4d2-hub/backend && /opt/l4d2-hub/backend/.venv/bin/python -c ${JSON.stringify(py)}`],
    { maxBuffer: 4 * 1024 * 1024 },
  );
  const url = stdout.trim().split(/\r?\n/).pop()?.trim();
  if (!url || !url.startsWith('https://')) {
    throw new Error(`未能从 ${sshHost} 生成 R2 预签名直传链接: ${objectKey}`);
  }
  return url;
}

async function uploadFileDirectToR2(localFile, objectKey, contentType = 'application/octet-stream') {
  const stat = await fsp.stat(localFile);
  const publicUrl = `${cdnBase}/${objectKey}`;
  const remoteLen = await headRemoteLength(publicUrl);
  if (remoteLen === stat.size) {
    console.error(`  [跳过] R2 已存在同体积文件: ${publicUrl} (${(stat.size / 1048576).toFixed(2)} MiB)`);
    return publicUrl;
  }
  console.error(`  [直传 R2] ${path.basename(localFile)} -> ${publicUrl} (${(stat.size / 1048576).toFixed(2)} MiB)...`);
  const putUrl = await getPresignedPutUrlFromServer(objectKey, contentType);
  const bodyStream = fs.createReadStream(localFile, { highWaterMark: 1024 * 1024 });
  const res = await fetch(putUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(stat.size),
    },
    body: bodyStream,
    duplex: 'half',
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`R2 PUT 失败 (${res.status}): ${errText.slice(0, 300)}`);
  }
  const verifyLen = await headRemoteLength(publicUrl);
  if (verifyLen !== stat.size) {
    throw new Error(`R2 CDN 校验大小不一致: 期望 ${stat.size}, 实际 ${verifyLen}`);
  }
  console.error(`  [就绪] ${publicUrl}`);
  return publicUrl;
}

async function main() {
  const cfg = JSON.parse(await fsp.readFile(path.join(project, 'src-tauri/tauri.conf.json'), 'utf8'));
  const ver = argValue('--version') || cfg.version;
  const relDir = path.join(project, 'release');
  const manifestPath = path.join(relDir, `Matcha_${ver}_release-manifest.json`);
  const manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8'));
  const steamppManifest = JSON.parse(
    await fsp.readFile(path.join(project, 'backend/community/steampp-manifest.json'), 'utf8'),
  );
  const steamppLocal = path.join(relDir, 'components', `steampp-${steamppManifest.version}-win-x64.tar.gz`);

  const setupKey = `releases/v${ver}/${manifest.setup.fileName}`;
  const patchKey = `releases/v${ver}/${manifest.patch.fileName}`;
  const compKey = `components/steampp-${steamppManifest.version}-win-x64.tar.gz`;

  const plan = {
    mode: doPublish ? 'PUBLISH_LIVE' : doStageR2 ? 'STAGE_R2_ONLY' : 'DRY_RUN',
    version: ver,
    uploads: [
      { local: manifest.setup.file, r2Key: setupKey, url: `${cdnBase}/${setupKey}`, sizeBytes: manifest.setup.sizeBytes, sha256: manifest.setup.sha256 },
      { local: manifest.patch.file, r2Key: patchKey, url: `${cdnBase}/${patchKey}`, sizeBytes: manifest.patch.sizeBytes, sha256: manifest.patch.sha256 },
      { local: steamppLocal, r2Key: compKey, url: `${cdnBase}/${compKey}`, sizeBytes: steamppManifest.componentBytes, sha256: steamppManifest.componentSha256 },
    ],
  };

  for (const item of plan.uploads) {
    await fsp.access(item.local);
  }

  if (!doStageR2) {
    console.log(JSON.stringify({ ...plan, tip: '预演通过！传 --stage-r2 仅预传 CDN，传 --publish 正式切线上版本。' }, null, 2));
    return;
  }

  console.error(`=== [1/2] 本机直传 Cloudflare R2 (${cdnBase}) ===`);
  for (const item of plan.uploads) {
    await uploadFileDirectToR2(
      item.local,
      item.r2Key,
      item.r2Key.endsWith('.tar.gz') ? 'application/gzip' : 'application/vnd.microsoft.portable-executable',
    );
  }

  if (!doPublish) {
    console.log(JSON.stringify({ status: 'staged_r2_only', version: ver, tip: 'CDN 文件已就绪，线上版本号未切换。' }, null, 2));
    return;
  }

  const defaultNotes = [
    '祝大家元旦快乐！',
    '',
    '- 大幅降低安装包体积与运行内存占用',
    '- 优化在线更新与服务器列表刷新体验',
    '- 修复了一些已知问题',
  ].join('\\n');
  const notesRaw = argValue('--notes') ? argValue('--notes').replace(/\r?\n/g, '\\n') : defaultNotes;

  console.error(`=== [2/2] 切换 ${sshHost} 线上客户端最新版本至 v${ver} ===`);
  const envUpdates = {
    COMMUNITY_CLIENT_LATEST_VERSION: ver,
    COMMUNITY_CLIENT_DOWNLOAD_URL: `${cdnBase}/${setupKey}`,
    COMMUNITY_CLIENT_PORTABLE_URL: '',
    COMMUNITY_CLIENT_SHA256: manifest.setup.sha256,
    COMMUNITY_CLIENT_SIZE_BYTES: String(manifest.setup.sizeBytes),
    COMMUNITY_CLIENT_PATCH_URL: `${cdnBase}/${patchKey}`,
    COMMUNITY_CLIENT_PATCH_SHA256: manifest.patch.sha256,
    COMMUNITY_CLIENT_PATCH_SIZE_BYTES: String(manifest.patch.sizeBytes),
    COMMUNITY_CLIENT_PATCH_MIN_VERSION: manifest.patch.minBaseVersion || '1.0.9',
    COMMUNITY_CLIENT_PUBLISHED_AT: new Date().toISOString(),
    COMMUNITY_CLIENT_NOTES: notesRaw,
  };
  const remotePy = [
    'from pathlib import Path',
    `updates = ${JSON.stringify(envUpdates)}`,
    "env_path = Path('/opt/l4d2-hub/backend/.env')",
    "lines = env_path.read_text('utf-8').splitlines() if env_path.exists() else []",
    'seen = set()',
    'out = []',
    'for line in lines:',
    "    k = line.split('=', 1)[0].strip() if '=' in line and not line.lstrip().startswith('#') else ''",
    '    if k in updates:',
    '        if k not in seen:',
    "            out.append(f'{k}={updates[k]}')",
    '            seen.add(k)',
    '    else:',
    '        out.append(line)',
    'for k, v in updates.items():',
    '    if k not in seen:',
    "        out.append(f'{k}={v}')",
    "env_path.write_text('\\n'.join(out) + '\\n', 'utf-8')",
    "print('ENV_UPDATED_OK')",
  ].join('\n');

  const remotePyB64 = Buffer.from(remotePy, 'utf8').toString('base64');
  await execFileAsync(
    'ssh',
    [sshHost, `python3 -c "import base64; exec(base64.b64decode('${remotePyB64}').decode('utf-8'))" && sudo systemctl restart l4d2-hub-api.service`],
    { maxBuffer: 4 * 1024 * 1024 },
  );

  let checkJson = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    await new Promise((r) => setTimeout(r, 2500));
    const checkRes = await fetch('https://api.matchamods.com/api/v1/client/latest?current_version=1.0.8&channel=stable');
    if (checkRes.ok) {
      checkJson = await checkRes.json();
      break;
    }
  }
  if (!checkJson) throw new Error('等待后端重启超时，请检查 l4d2-hub-api.service 状态');
  console.log(JSON.stringify({ status: 'published', liveApiCheck: checkJson }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
