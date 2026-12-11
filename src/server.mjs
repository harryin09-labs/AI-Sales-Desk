import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const maxBody = 8_100_000;
const mediaTypes = new Set([
  'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif',
  'audio/aac', 'audio/flac', 'audio/mp3', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav',
  'audio/webm', 'audio/x-m4a'
]);
const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const digest = value => createHash('sha256').update(value).digest();

function normalizePayload(body, speech) {
  if (!object(body) || !Array.isArray(body.contents) || body.contents.length !== 1) return null;
  const parts = body.contents[0]?.parts;
  if (!Array.isArray(parts) || parts.length < 1 || parts.length > (speech ? 1 : 2)) return null;
  if (typeof parts[0]?.text !== 'string' || !parts[0].text.trim() || parts[0].text.length > 60_000) return null;
  const content = [{ text: parts[0].text }];
  if (parts.length === 2) {
    const media = parts[1]?.inlineData;
    if (!mediaTypes.has(media?.mimeType) || typeof media.data !== 'string' ||
        media.data.length > 8_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(media.data)) return null;
    content.push({ inlineData: { mimeType: media.mimeType, data: media.data } });
  }
  const payload = { contents: [{ role: 'user', parts: content }] };
  if (speech) {
    if (parts[0].text.length > 6500) return null;
    payload.generationConfig = {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } }
    };
    return payload;
  }
  const system = body.systemInstruction?.parts?.[0]?.text;
  if (system !== undefined) {
    if (typeof system !== 'string' || system.length > 12_000) return null;
    payload.systemInstruction = { parts: [{ text: system }] };
  }
  payload.generationConfig = { maxOutputTokens: 8192 };
  const config = body.generationConfig;
  if (config?.responseMimeType === 'application/json') {
    const schema = config.responseSchema;
    if (!object(schema) || JSON.stringify(schema).length > 12_000) return null;
    Object.assign(payload.generationConfig, { responseMimeType: 'application/json', responseSchema: schema });
  }
  return payload;
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBody) return null;
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function startServer({
  env = process.env, fetchGemini = globalThis.fetch, port = Number(env.PORT || 8787)
} = {}) {
  const key = env.GEMINI_API_KEY?.trim();
  const token = env.SALES_DESK_ACCESS_TOKEN?.trim();
  const live = Boolean(key && token && !key.startsWith('replace_') && !token.startsWith('replace_'));
  if (live && token.length < 32) throw new Error('Access token must contain at least 32 characters.');
  const model = env.GEMINI_MODEL || 'gemini-3.8-flash';
  const speechModel = env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts';
  for (const name of [model, speechModel]) {
    if (!/^gemini-[a-z0-9.-]+$/.test(name)) throw new Error('Invalid configured Gemini model.');
  }
  const expectedToken = live ? digest(token) : null;
  const html = (await readFile(new URL('ai_sales_desk.html', root), 'utf8'))
    .replace('name="hsl-runtime" content="demo"', live ? 'name="hsl-runtime" content="live"' : 'name="hsl-runtime" content="demo"');
  const logo = await readFile(new URL('assets/hsl-logo.png', root));
  const assets = new Map([
    ['/', ['text/html; charset=utf-8', html]],
    ['/ai_sales_desk.html', ['text/html; charset=utf-8', html]],
    ['/docs/index.html', ['text/html; charset=utf-8', await readFile(new URL('docs/index.html', root))]],
    ['/assets/hsl-logo.png', ['image/png', logo]]
  ]);
  let calls = [];
  let active = 0;

  const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    const host = '127.0.0.1:' + server.address().port;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', csp);
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const fail = (status, message) => {
      res.writeHead(status, { 'Content-Type': 'application/json', Connection: 'close' });
      res.end(JSON.stringify({ error: { message } }));
    };

    if (req.headers.host !== host) return fail(403, 'Invalid host.');
    if (req.method === 'GET' && assets.has(req.url)) {
      const [type, content] = assets.get(req.url);
      res.writeHead(200, { 'Content-Type': type });
      return res.end(content);
    }
    if (!['/api/generate', '/api/speech'].includes(req.url)) return fail(404, 'Route unavailable.');
    if (req.method !== 'POST') return fail(405, 'Use POST.');
    if (!live) return fail(503, 'Live Gemini is disabled.');
    if (req.headers.origin !== 'http://' + host) return fail(403, 'Invalid origin.');
    const authorization = req.headers.authorization || '';
    if (!authorization.startsWith('Bearer ') || !timingSafeEqual(digest(authorization.slice(7)), expectedToken)) {
      return fail(401, 'Invalid local access token.');
    }
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return fail(415, 'Use JSON.');
    if (Number(req.headers['content-length']) > maxBody) return fail(413, 'Request exceeds size limit.');

    const now = Date.now();
    calls = calls.filter(time => time > now - 60_000);
    if (calls.length >= 120 || active >= 2) return fail(429, 'Local request limit reached.');
    calls.push(now);
    active++;
    const speech = req.url === '/api/speech';
    try {
      let raw;
      try {
        raw = await readBody(req);
      } catch {
        return fail(400, 'Invalid JSON body.');
      }
      if (raw === null) return fail(413, 'Request exceeds size limit.');
      const payload = normalizePayload(raw, speech);
      if (!payload) return fail(400, 'Invalid request format or media.');

      const upstream = await fetchGemini(
        'https://generativelanguage.googleapis.com/v1beta/models/' + (speech ? speechModel : model) + ':generateContent',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify(payload),
          redirect: 'error',
          signal: AbortSignal.timeout(30_000)
        }
      );
      if (!upstream.ok) {
        await upstream.body?.cancel();
        if (upstream.status === 429) return fail(429, 'Gemini quota or rate limit reached.');
        if (upstream.status >= 500) return fail(502, 'Gemini is temporarily unavailable.');
        return fail(422, 'Gemini rejected the request. Check the configured model, key and input.');
      }
      const result = await upstream.json();
      const parts = result?.candidates?.[0]?.content?.parts;
      const safe = Array.isArray(parts) ? parts.flatMap(part => {
        if (speech && typeof part?.inlineData?.data === 'string' && /^audio\//i.test(part.inlineData.mimeType || '')) {
          return [{ inlineData: { data: part.inlineData.data, mimeType: part.inlineData.mimeType } }];
        }
        return !speech && !part?.thought && typeof part?.text === 'string' ? [{ text: part.text }] : [];
      }) : [];
      if (!safe.length) return fail(422, 'Gemini returned no usable content.');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: safe } }] }));
    } catch (error) {
      fail(error.name === 'TimeoutError' ? 504 : 502, 'Gemini request could not be completed.');
    } finally {
      active--;
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await startServer();
  console.log('AI Sales Desk: http://127.0.0.1:' + server.address().port);
}
