// Pure in-process Node.js streaming .tar.gz extractor (POSIX ustar + PAX + GNU LongLink)
// Eliminates spawning C:\Windows\System32\tar.exe so domestic AV / HIPS (360 / Huorong) never sees LOLBin archive extraction.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

function parseOctal(buf, start, len) {
  let str = '';
  for (let i = start; i < start + len; i++) {
    const c = buf[i];
    if (c === 0) break;
    str += String.fromCharCode(c);
  }
  str = str.trim();
  if (!str) return 0;
  return parseInt(str, 8) || 0;
}

function readCString(buf, start, len) {
  let end = start;
  const max = start + len;
  while (end < max && buf[end] !== 0) end++;
  return buf.subarray(start, end).toString('utf8');
}

function parsePaxRecords(buf) {
  const out = {};
  const text = buf.toString('utf8');
  let pos = 0;
  while (pos < text.length) {
    const spaceIdx = text.indexOf(' ', pos);
    if (spaceIdx < 0) break;
    const recLen = parseInt(text.slice(pos, spaceIdx), 10);
    if (!Number.isFinite(recLen) || recLen <= 0) break;
    const rec = text.slice(spaceIdx + 1, pos + recLen - 1);
    const eqIdx = rec.indexOf('=');
    if (eqIdx > 0) {
      out[rec.slice(0, eqIdx)] = rec.slice(eqIdx + 1);
    }
    pos += recLen;
  }
  return out;
}

function resolveSafeDest(destRoot, entryName) {
  const cleaned = entryName.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^\.\//, '');
  if (!cleaned) return null;
  const parts = cleaned.split('/').filter(Boolean);
  if (!parts.length || parts.some((p) => p === '..' || p.includes(':'))) {
    throw new Error(`拒绝不安全的归档路径: ${entryName}`);
  }
  const full = path.resolve(destRoot, ...parts);
  const rel = path.relative(destRoot, full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`归档路径越界: ${entryName}`);
  }
  return full;
}

export async function extractTarGz(tarGzPath, destDir) {
  const root = path.resolve(destDir);
  await fsp.mkdir(root, { recursive: true });

  const gunzip = zlib.createGunzip({ chunkSize: 256 * 1024 });
  const source = fs.createReadStream(tarGzPath, { highWaterMark: 256 * 1024 });
  source.on('error', (err) => gunzip.destroy(err));
  const stream = source.pipe(gunzip);

  let chunks = [];
  let buffered = 0;

  const pullBytes = (n) => {
    if (n === 0) return Buffer.alloc(0);
    const out = Buffer.allocUnsafe(n);
    let offset = 0;
    while (offset < n) {
      const head = chunks[0];
      const take = Math.min(head.length, n - offset);
      head.copy(out, offset, 0, take);
      offset += take;
      buffered -= take;
      if (take === head.length) chunks.shift();
      else chunks[0] = head.subarray(take);
    }
    return out;
  };

  let state = 'header';
  let entrySize = 0;
  let padBytes = 0;
  let entryType = '0';
  let currentWriteStream = null;
  let specialBufs = [];
  let nextPaxPath = '';
  let nextLongLinkPath = '';
  let globalPaxPath = '';
  const createdDirs = new Set([root]);

  const ensureParentDir = async (filePath) => {
    const dir = path.dirname(filePath);
    if (createdDirs.has(dir)) return;
    await fsp.mkdir(dir, { recursive: true });
    createdDirs.add(dir);
  };

  const closeCurrentStream = async () => {
    if (!currentWriteStream) return;
    const ws = currentWriteStream;
    currentWriteStream = null;
    await new Promise((resolve, reject) => {
      ws.once('error', reject);
      ws.end(resolve);
    });
  };

  try {
    for await (const chunk of stream) {
      chunks.push(chunk);
      buffered += chunk.length;

      let progressed = true;
      while (progressed) {
        progressed = false;
        if (state === 'header') {
          if (buffered < 512) break;
          progressed = true;
          const hdr = pullBytes(512);
          let allZero = true;
          for (let i = 0; i < 512; i++) {
            if (hdr[i] !== 0) {
              allZero = false;
              break;
            }
          }
          if (allZero) continue;

          const name = readCString(hdr, 0, 100);
          const prefix = readCString(hdr, 345, 155);
          const rawSize = hdr[124] & 0x80
            ? Number(hdr.readBigUInt64BE(128))
            : parseOctal(hdr, 124, 12);
          const typeFlag = hdr[156] === 0 ? '0' : String.fromCharCode(hdr[156]);

          let fullPath = nextPaxPath || nextLongLinkPath || (prefix ? `${prefix}/${name}` : name) || globalPaxPath;
          if (typeFlag !== 'x' && typeFlag !== 'L') {
            nextPaxPath = '';
            nextLongLinkPath = '';
          }

          entrySize = rawSize;
          padBytes = (512 - (entrySize % 512)) % 512;
          entryType = typeFlag;

          if (typeFlag === 'x' || typeFlag === 'g' || typeFlag === 'L') {
            specialBufs = [];
            state = entrySize > 0 ? 'special_data' : 'pad';
          } else if (typeFlag === '5' || fullPath.endsWith('/')) {
            const safeDir = resolveSafeDest(root, fullPath);
            if (safeDir && !createdDirs.has(safeDir)) {
              await fsp.mkdir(safeDir, { recursive: true });
              createdDirs.add(safeDir);
            }
            state = entrySize > 0 ? 'skip_data' : 'pad';
          } else if (typeFlag === '0' || typeFlag === '') {
            const safeFile = resolveSafeDest(root, fullPath);
            if (safeFile) {
              await ensureParentDir(safeFile);
              if (entrySize === 0) {
                await fsp.writeFile(safeFile, '');
                state = 'pad';
              } else {
                currentWriteStream = fs.createWriteStream(safeFile);
                state = 'file_data';
              }
            } else {
              state = entrySize > 0 ? 'skip_data' : 'pad';
            }
          } else {
            // Skip symlinks / fifos / unknown special types safely
            state = entrySize > 0 ? 'skip_data' : 'pad';
          }
        } else if (state === 'special_data') {
          if (buffered < entrySize) break;
          progressed = true;
          const data = pullBytes(entrySize);
          if (entryType === 'x' || entryType === 'g') {
            const pax = parsePaxRecords(data);
            if (pax.path) {
              if (entryType === 'g') globalPaxPath = pax.path;
              else nextPaxPath = pax.path;
            }
          } else if (entryType === 'L') {
            nextLongLinkPath = readCString(data, 0, data.length);
          }
          specialBufs = [];
          state = 'pad';
        } else if (state === 'skip_data') {
          if (buffered === 0) break;
          const take = Math.min(buffered, entrySize);
          pullBytes(take);
          entrySize -= take;
          if (entrySize === 0) {
            progressed = true;
            state = 'pad';
          }
        } else if (state === 'file_data') {
          if (buffered === 0) break;
          const take = Math.min(buffered, entrySize);
          const slice = pullBytes(take);
          entrySize -= take;
          if (!currentWriteStream.write(slice)) {
            await new Promise((resolve, reject) => {
              const onDrain = () => {
                currentWriteStream.off('error', onErr);
                resolve();
              };
              const onErr = (err) => {
                currentWriteStream.off('drain', onDrain);
                reject(err);
              };
              currentWriteStream.once('drain', onDrain);
              currentWriteStream.once('error', onErr);
            });
          }
          if (entrySize === 0) {
            await closeCurrentStream();
            progressed = true;
            state = 'pad';
          }
        } else if (state === 'pad') {
          if (buffered < padBytes) break;
          progressed = true;
          if (padBytes > 0) pullBytes(padBytes);
          padBytes = 0;
          state = 'header';
        }
      }
    }
    await closeCurrentStream();
  } catch (err) {
    if (currentWriteStream) {
      currentWriteStream.destroy();
      currentWriteStream = null;
    }
    throw err;
  }
}
