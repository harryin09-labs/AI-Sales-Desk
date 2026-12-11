import assert from 'node:assert/strict';
import test from 'node:test';
import { request as httpRequest } from 'node:http';
import { startServer } from '../src/server.mjs';

const token = 'test-only-' + 'x'.repeat(32);
const key = 'stub-key-used-only-by-mock';

async function setup(t, fetchGemini, live = true) {
  const server = await startServer({
    env: live ? { GEMINI_API_KEY: key, SALES_DESK_ACCESS_TOKEN: token } : {},
    fetchGemini, port: 0
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port;
  const headers = { 'Content-Type': 'application/json', Origin: url, Authorization: 'Bearer ' + token };
  return { url, headers };
}
const request = { contents: [{ parts: [{ text: 'Fictional test' }] }] };

test('offline server serves the application and disables the proxy', async t => {
  const { url, headers } = await setup(t, () => assert.fail('unexpected upstream call'), false);
  assert.match(await (await fetch(url)).text(), /hsl-runtime" content="demo/);
  assert.match(await (await fetch(url + '/docs/index.html')).text(), /illustrative/);
  assert.equal((await fetch(url + '/api/generate', { method: 'POST', headers, body: JSON.stringify(request) })).status, 503);
  for (const file of ['/.env', '/src/server.mjs', '/.git/config']) {
    assert.equal((await fetch(url + file)).status, 404);
  }
});

test('request gates reject invalid origins, authorization, media and sizes', async t => {
  const { url, headers } = await setup(t, () => assert.fail('unexpected upstream call'));
  const send = (overrides, body = request) => fetch(url + '/api/generate', {
    method: 'POST', headers: { ...headers, ...overrides }, body: JSON.stringify(body)
  });
  assert.equal((await send({ Origin: 'https://example.invalid' })).status, 403);
  assert.equal((await send({ Authorization: 'Bearer invalid' })).status, 401);
  assert.equal((await send({ 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await send({}, { ...request, contents: [{ parts: [{ text: 'test' }, { inlineData: { mimeType: 'text/html', data: 'SGk=' } }] }] })).status, 400);
  const oversizedStatus = await new Promise((resolve, reject) => {
    const req = httpRequest(url + '/api/generate', {
      method: 'POST', headers: { ...headers, 'Content-Length': 8_100_001 }
    }, response => {
      response.resume();
      resolve(response.statusCode);
    });
    req.on('error', reject);
    req.end();
  });
  assert.equal(oversizedStatus, 413);
});

test('valid requests use fixed configured endpoints, scope payloads and strip thought content', async t => {
  const seen = [];
  const { url, headers } = await setup(t, async (destination, options) => {
    const body = JSON.parse(options.body);
    seen.push(destination);
    assert.equal(options.headers['x-goog-api-key'], key);
    assert.equal(body.tools, undefined);
    assert.equal(body.model, undefined);
    assert.equal(options.redirect, 'error');
    const parts = destination.includes('tts')
      ? [{ inlineData: { data: 'SGk=', mimeType: 'audio/L16;rate=24000' } }]
      : [{ text: 'internal', thought: true }, { text: '{"ok":true}' }];
    return Response.json({ candidates: [{ content: { parts } }] });
  });
  const html = await (await fetch(url)).text();
  assert.match(html, /hsl-runtime" content="live/);
  assert.ok(!html.includes(token) && !html.includes(key));
  for (const kind of ['generate', 'speech']) {
    const response = await fetch(url + '/api/' + kind, {
      method: 'POST', headers, body: JSON.stringify({ ...request, tools: [{}], model: 'client-choice' })
    });
    assert.equal(response.status, 200);
    assert.doesNotMatch(await response.text(), /internal|client-choice/);
  }
  assert.deepEqual(seen, [
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent'
  ]);
});

test('quota, rejected and malformed responses return sanitized errors', async t => {
  const upstream = [
    new Response('private details', { status: 429 }),
    new Response('private details', { status: 400 }),
    Response.json({ candidates: [] }),
    new Response('invalid upstream format', { status: 200 })
  ];
  const { url, headers } = await setup(t, async () => upstream.shift());
  for (const status of [429, 422, 422, 502]) {
    const result = await fetch(url + '/api/generate', { method: 'POST', headers, body: JSON.stringify(request) });
    assert.equal(result.status, status);
    assert.doesNotMatch(await result.text(), /private details|upstream format/);
  }
});
