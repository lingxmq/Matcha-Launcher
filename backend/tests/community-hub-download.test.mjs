import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { downloadCommunityMod } from '../mods/community-hub.mjs';

test('community download persists 4 MiB completed chunks across interruption and resumes only remaining ranges', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'matcha-hub-resume-'));
  // 10 MiB payload => 3 chunks: [0..4MiB-1], [4MiB..8MiB-1], [8MiB..10MiB-1]
  const totalSize = 10 * 1024 * 1024;
  const payload = randomBytes(totalSize);
  const sha256 = createHash('sha256').update(payload).digest('hex');

  const requestedRanges = [];
  let failChunkTwoOnce = true;

  const fakeFetch = async (_url, opts = {}) => {
    const rangeHeader = opts.headers?.Range || opts.headers?.range || '';
    const m = /^bytes=(\d+)-(\d+)$/.exec(rangeHeader);
    assert.ok(m, `expected Range header, got ${rangeHeader}`);
    const start = Number(m[1]);
    const end = Math.min(totalSize - 1, Number(m[2]));
    requestedRanges.push(`${start}-${end}`);

    // Probe request bytes=0-0
    if (start === 0 && end === 0) {
      return {
        status: 206,
        ok: true,
        headers: new Map([['content-range', `bytes 0-0/${totalSize}`]]),
        body: { cancel: async () => {} },
      };
    }

    // Fail chunk #2 (8MiB..10MiB-1) on the first attempt after chunks #0 and #1 succeed
    if (failChunkTwoOnce && start === 8 * 1024 * 1024) {
      failChunkTwoOnce = false;
      return {
        status: 503,
        ok: false,
        headers: new Map(),
        body: { cancel: async () => {} },
      };
    }

    const slice = payload.subarray(start, end + 1);
    return {
      status: 206,
      ok: true,
      headers: new Map([
        ['content-range', `bytes ${start}-${end}/${totalSize}`],
        ['content-length', String(slice.length)],
      ]),
      body: Readable.from([slice]),
    };
  };

  const progressEvents = [];
  const makeCtx = () => ({
    signal: new AbortController().signal,
    progress: (ev) => progressEvents.push(ev),
    takeBytes: async (n) => n,
    commit: async (fn) => fn(),
  });

  try {
    // 1st attempt: fails on chunk #2, while chunks #0 and #1 (8 MiB) persist in .part + .part.json
    await assert.rejects(
      downloadCommunityMod(
        {
          id: '204',
          title: 'GodDamIt',
          mapTitle: 'GodDamIt',
          downloadUrl: 'https://dl.matchamods.com/maps/hub_204.vpk',
          fileName: 'hub_204.vpk',
          expectedSize: totalSize,
          sha256,
          maxChunkRetries: 0,
        },
        makeCtx(),
        { downloadRoot: root, fetchImpl: fakeFetch },
      ),
    );

    const mapDir = path.join(root, '204_GodDamIt');
    const metaRaw = JSON.parse(await fs.readFile(path.join(mapDir, 'hub_204.vpk.part.json'), 'utf8'));
    assert.deepEqual(metaRaw.completed, [0, 1]);

    // 2nd attempt (even with a refreshed presigned URL query string!): only fetches probe 0-0 + missing chunk #2!
    requestedRanges.length = 0;
    progressEvents.length = 0;
    const res = await downloadCommunityMod(
      {
        id: '204',
        title: 'GodDamIt',
        mapTitle: 'GodDamIt',
        downloadUrl: 'https://dl.matchamods.com/maps/hub_204.vpk?new_sig=2',
        fileName: 'hub_204.vpk',
        expectedSize: totalSize,
        sha256,
      },
      makeCtx(),
      { downloadRoot: root, fetchImpl: fakeFetch },
    );

    assert.equal(res.done, totalSize);
    assert.deepEqual(requestedRanges, [
      '0-0',
      `${8 * 1024 * 1024}-${totalSize - 1}`,
    ]);
    assert.equal(progressEvents[0].done, 8 * 1024 * 1024);

    // Sidecar .part.json must be cleaned up after final rename
    await assert.rejects(fs.access(path.join(mapDir, 'hub_204.vpk.part.json')));
    const finalBytes = await fs.readFile(path.join(mapDir, 'hub_204.vpk'));
    assert.equal(Buffer.compare(finalBytes, payload), 0);

    // 3rd attempt: instant SHA-256 cache hit with 0 HTTP requests
    requestedRanges.length = 0;
    const cached = await downloadCommunityMod(
      {
        id: '204',
        title: 'GodDamIt',
        mapTitle: 'GodDamIt',
        downloadUrl: 'https://dl.matchamods.com/maps/hub_204.vpk?new_sig=3',
        fileName: 'hub_204.vpk',
        expectedSize: totalSize,
        sha256,
      },
      makeCtx(),
      { downloadRoot: root, fetchImpl: fakeFetch },
    );
    assert.equal(cached.done, totalSize);
    assert.equal(requestedRanges.length, 0);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('community download automatically retries transient chunk failure and switches to downloadUrlAlt seamlessly', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'matcha-hub-failover-'));
  const totalSize = 10 * 1024 * 1024;
  const payload = randomBytes(totalSize);
  const sha256 = createHash('sha256').update(payload).digest('hex');

  const hitHosts = [];
  const fakeFetch = async (url, opts = {}) => {
    const host = new URL(url).hostname;
    const rangeHeader = opts.headers?.Range || opts.headers?.range || '';
    const m = /^bytes=(\d+)-(\d+)$/.exec(rangeHeader);
    assert.ok(m);
    const start = Number(m[1]);
    const end = Math.min(totalSize - 1, Number(m[2]));
    hitHosts.push(`${host}:${start}-${end}`);

    if (start === 0 && end === 0) {
      return {
        status: 206,
        ok: true,
        headers: new Map([['content-range', `bytes 0-0/${totalSize}`]]),
        body: { cancel: async () => {} },
      };
    }

    // Primary CDN throws 503 on chunk #1 (4MiB..8MiB-1); backup R2 URL succeeds!
    if (host === 'dl.matchamods.com' && start === 4 * 1024 * 1024) {
      return {
        status: 503,
        ok: false,
        headers: new Map(),
        body: { cancel: async () => {} },
      };
    }

    const slice = payload.subarray(start, end + 1);
    return {
      status: 206,
      ok: true,
      headers: new Map([
        ['content-range', `bytes ${start}-${end}/${totalSize}`],
        ['content-length', String(slice.length)],
      ]),
      body: Readable.from([slice]),
    };
  };

  try {
    const res = await downloadCommunityMod(
      {
        id: '209',
        title: '广州增城',
        mapTitle: '广州增城',
        downloadUrl: 'https://dl.matchamods.com/maps/209/v8.06/hub_209_ZengCheng_v8.06.zip',
        downloadUrlAlt: 'https://r2-backup.matchamods.com/maps/209/v8.06/hub_209_ZengCheng_v8.06.zip?sig=ok',
        fileName: 'hub_209_ZengCheng_v8.06.zip',
        expectedSize: totalSize,
        sha256,
      },
      {
        signal: new AbortController().signal,
        progress: () => {},
        takeBytes: async (n) => n,
        commit: async (fn) => fn(),
      },
      { downloadRoot: root, fetchImpl: fakeFetch },
    );

    assert.equal(res.done, totalSize);
    assert.ok(hitHosts.some((h) => h.startsWith('r2-backup.matchamods.com:')));
    const saved = await fs.readFile(res.output);
    assert.equal(Buffer.compare(saved, payload), 0);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
