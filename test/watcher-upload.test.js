const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { uploadCamera } = require('../src/watcher-upload.js');

const entry = {
  ballVideoId: 7, group: 'ball_35', camera: 'camera1', scoringMatchId: 'm1',
  relativePath: 'match_01/ball_35/mp4/cam1.mp4', tag: 'match_01/ball_35',
};
const file = { path: '/pulls/match_01/ball_35/mp4/cam1.mp4', size: 1234, type: 'video/mp4' };
const S3_KEY = 'matches/m1/match_01/ball_35/mp4/cam1.mp4';

// A real HTTP server standing in for scoring; `routes` maps a path to [status, body].
async function withScoring(routes, run) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      calls.push({ path: req.url, auth: req.headers.authorization, body: JSON.parse(raw) });
      const [status, body] = routes[req.url] || [404, { message: 'No endpoint' }];
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    await run(`http://127.0.0.1:${server.address().port}`, calls);
  } finally {
    server.close();
  }
}
const INIT = '/api/v1/matches/m1/video-upload/init';
const CONFIRM = '/api/v1/matches/m1/video-upload';
const initOk = [200, { s3_key: S3_KEY, upload_url: 'https://s3.test/put?sig=1', content_type: 'video/mp4' }];
const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer tok' };

test('gets a link, sends the whole file to it, then confirms the key', async () => {
  await withScoring({ [INIT]: initOk, [CONFIRM]: [200, {}] }, async (baseUrl, calls) => {
    const puts = [];
    const key = await uploadCamera({
      baseUrl, headers, entry, file,
      putFile: async (put) => puts.push({ ...put, confirmedYet: calls.some((c) => c.path === CONFIRM) }),
      urlFor: () => null,
    });

    assert.equal(key, S3_KEY);
    assert.deepEqual(calls.map((c) => c.path), [INIT, CONFIRM]);
    assert.ok(calls.every((c) => c.auth === 'Bearer tok'));
    assert.deepEqual(calls[0].body, {
      ball_video_id: 7, group: 'ball_35', camera: 'camera1', size: 1234, content_type: 'video/mp4',
    });
    assert.deepEqual(puts, [{
      presignedUrl: 'https://s3.test/put?sig=1', filePath: file.path, start: 0, end: 1234,
      partNumber: 1, type: 'video/mp4', confirmedYet: false,
    }]);
    assert.deepEqual(calls[1].body, {
      ball_video_id: 7, group: 'ball_35', camera: 'camera1',
      relative_path: entry.relativePath, s3_key: S3_KEY, tag: entry.tag,
    });
  });
});

test('does not confirm a camera whose file failed to reach S3', async () => {
  await withScoring({ [INIT]: initOk, [CONFIRM]: [200, {}] }, async (baseUrl, calls) => {
    await assert.rejects(
      uploadCamera({
        baseUrl, headers, entry, file, urlFor: () => null,
        putFile: async () => { throw new Error('Upload failed (403)'); },
      }),
      /Upload failed \(403\)/,
    );
    assert.deepEqual(calls.map((c) => c.path), [INIT]);
  });
});

test("shows the server's reason when no link is given, and sends nothing", async () => {
  await withScoring({ [INIT]: [413, { error: 'File is larger than 5 GB' }] }, async (baseUrl) => {
    let sent = false;
    await assert.rejects(
      uploadCamera({
        baseUrl, headers, entry, file, urlFor: () => null,
        putFile: async () => { sent = true; },
      }),
      /start upload HTTP 413: File is larger than 5 GB/,
    );
    assert.equal(sent, false);
  });
});

test('includes the durable url when one is configured', async () => {
  await withScoring({ [INIT]: initOk, [CONFIRM]: [200, {}] }, async (baseUrl, calls) => {
    await uploadCamera({
      baseUrl, headers, entry, file, putFile: async () => {}, urlFor: (k) => `https://cdn.test/${k}`,
    });
    assert.equal(calls[1].body.url, `https://cdn.test/${S3_KEY}`);
  });
});

// Scoring's confirm route reads the row, adds one camera and saves it back, so
// two confirms for one ball at the same time lose a camera.
test('cameras of one ball finishing together are all recorded', async () => {
  let row = {};
  let failOnce = true;
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', async () => {
      const body = JSON.parse(raw);
      const reply = (status, out) =>
        res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(out));
      if (req.url === INIT) return reply(200, { ...initOk[1], s3_key: body.camera });
      if (body.camera === 'camera1' && failOnce) {
        failOnce = false;
        return reply(500, { error: 'busy' });
      }
      const read = { ...row };
      await new Promise((r) => setTimeout(r, 20));
      row = { ...read, [body.camera]: body.s3_key };
      return reply(200, {});
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const results = await Promise.allSettled(['camera1', 'camera2', 'camera3', 'camera4'].map((camera) => uploadCamera({
      baseUrl: `http://127.0.0.1:${server.address().port}`, headers, file,
      entry: { ...entry, camera }, putFile: async () => {}, urlFor: () => null,
    })));
    // One camera's failed confirm must not hold up or fail the others.
    assert.deepEqual(results.map((r) => r.status), ['rejected', 'fulfilled', 'fulfilled', 'fulfilled']);
    assert.deepEqual(Object.keys(row).sort(), ['camera2', 'camera3', 'camera4']);
  } finally {
    server.close();
  }
});
