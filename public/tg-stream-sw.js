// public/tg-stream-sw.js
const SW_VERSION = 'tg-stream-v2';
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

const askPage = async (clientId, payload) => {
  const client = clientId ? await self.clients.get(clientId) : null;
  const targets = client ? [client] : await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  let lastError = null;
  for (const target of targets) {
    try {
      return await new Promise((resolve, reject) => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => reject(new Error('tg-range timeout')), 60000);
        channel.port1.onmessage = (event) => {
          clearTimeout(timer);
          resolve(event.data);
        };
        target.postMessage(payload, [channel.port2]);
      });
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('no page for tg-range');
};

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (!url.pathname.startsWith('/tg-stream/')) return;
  const token = decodeURIComponent(url.pathname.slice('/tg-stream/'.length));
  event.respondWith((async () => {
    const range = event.request.headers.get('range') || '';
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    let start = null;
    let end = null;
    if (match) {
      if (match[1] === '' && match[2] !== '') {
        start = -Number(match[2]);
      } else {
        start = match[1] === '' ? 0 : Number(match[1]);
        end = match[2] === '' ? null : Number(match[2]);
      }
    }
    try {
      const result = await askPage(event.clientId, {
        type: 'tg-range',
        token,
        start,
        end,
        head: event.request.method === 'HEAD',
      });
      if (!result || !result.ok) {
        const status = result && result.status ? result.status : 502;
        const headers = { 'Accept-Ranges': 'bytes' };
        if (status === 416 && result && result.size) {
          headers['Content-Range'] = `bytes */${result.size}`;
        }
        return new Response(null, { status, headers });
      }
      const headers = {
        'Content-Type': result.mime || 'video/mp4',
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${result.start}-${result.end}/${result.size}`,
        'Content-Length': String(result.end - result.start + 1),
        'Cache-Control': 'no-store',
      };
      if (event.request.method === 'HEAD') {
        return new Response(null, { status: 206, headers });
      }
      return new Response(result.buffer, { status: 206, headers });
    } catch {
      return new Response(null, { status: 502, headers: { 'Accept-Ranges': 'bytes' } });
    }
  })());
});
