const CACHE_VERSION = '__NOVALIFE_SW_VERSION__';
const CACHE_PREFIX = 'novalife-shell-';
const LEGACY_CACHE_PREFIX = 'kychu-shell-';
const PRECACHE_URLS = /*__NOVALIFE_PRECACHE_URLS__*/ ['/', '/index.html', '/manifest.webmanifest', '/icon.svg', '/icon-512.png'];
const SHARED_RECEIPT_CACHE = 'novalife-shared-receipt-v1';
const SHARED_RECEIPT_URL = '/__shared-receipt__';
const NAVIGATE_TIMEOUT_MS = 3500;

function isValidResponseForPath(pathname, response) {
  if (!response || !response.ok) return false;
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (pathname === '/' || pathname === '/index.html' || pathname.endsWith('.html')) {
    return contentType.includes('text/html');
  }
  if (/\.(?:m?js)$/i.test(pathname)) {
    return contentType.includes('javascript') || contentType.includes('ecmascript');
  }
  if (/\.css$/i.test(pathname)) {
    return contentType.includes('text/css');
  }
  if (/\.svg$/i.test(pathname)) {
    return contentType.includes('image/svg');
  }
  if (/\.(?:webmanifest|json)$/i.test(pathname)) {
    return contentType.includes('json') || contentType.includes('manifest');
  }
  return !contentType.includes('text/html');
}

function isCorePrecachePath(url) {
  return url === '/index.html' || /\.(?:m?js|css)$/i.test(url);
}

async function precacheAppShell() {
  const cache = await caches.open(CACHE_VERSION);
  const results = await Promise.all(
    PRECACHE_URLS.map(async (url) => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (!isValidResponseForPath(url, res)) {
          return { url, ok: false };
        }
        await cache.put(url, res.clone());
        return { url, ok: true };
      } catch {
        return { url, ok: false };
      }
    }),
  );

  const coreFailed = results.some((item) => isCorePrecachePath(item.url) && !item.ok);
  if (coreFailed) {
    throw new Error('Core app shell precache incomplete');
  }
}

async function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getCachedShellHtml() {
  const cache = await caches.open(CACHE_VERSION);
  const cachedIndex = await cache.match('/index.html');
  if (cachedIndex && isValidResponseForPath('/index.html', cachedIndex)) {
    return cachedIndex;
  }
  const cachedRoot = await cache.match('/');
  if (cachedRoot && isValidResponseForPath('/', cachedRoot)) {
    return cachedRoot;
  }
  const fallback = await caches.match('/index.html');
  if (fallback && isValidResponseForPath('/index.html', fallback)) {
    return fallback;
  }
  return Response.error();
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precacheAppShell().then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith(CACHE_PREFIX) || key.startsWith(LEGACY_CACHE_PREFIX)) &&
                key !== CACHE_VERSION,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Web Share Target: receive shared receipt image from Android Gallery/Zalo and hand off to Finance OCR
  if (request.method === 'POST' && url.pathname === '/share-receipt') {
    event.respondWith(
      (async () => {
        try {
          const formData = await request.formData();
          const file = formData.get('receipt');
          if (file && typeof file === 'object' && 'arrayBuffer' in file) {
            const mime = String(file.type || 'image/jpeg').toLowerCase();
            const size = Number(file.size || 0);
            if (size > 0 && size <= 15 * 1024 * 1024 && (mime.startsWith('image/') || mime === '')) {
              const cache = await caches.open(SHARED_RECEIPT_CACHE);
              const headers = new Headers({
                'Content-Type': mime || 'image/jpeg',
                'X-Receipt-Name': encodeURIComponent(String(file.name || 'shared-receipt.jpg').slice(0, 80)),
              });
              await cache.put(SHARED_RECEIPT_URL, new Response(await file.arrayBuffer(), { headers }));
            }
          }
        } catch {
          // Ignore malformed share payloads and still redirect to Finance
        }
        return Response.redirect('/finance?action=shared-receipt', 303);
      })(),
    );
    return;
  }

  if (request.method !== 'GET') return;
  if (url.pathname === '/sw.js') return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetchWithTimeout(request, NAVIGATE_TIMEOUT_MS)
        .then((response) => {
          if (isValidResponseForPath('/index.html', response)) {
            return response;
          }
          return getCachedShellHtml();
        })
        .catch(() => getCachedShellHtml()),
    );
    return;
  }

  const isStaticAsset =
    url.pathname.startsWith('/assets/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/icon.svg' ||
    /\.(?:m?js|css|svg|png|jpg|jpeg|webp|woff2?)$/i.test(url.pathname);

  if (!isStaticAsset) return;

  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached && isValidResponseForPath(url.pathname, cached)) {
        return cached;
      }
      if (cached) {
        await cache.delete(request);
      }
      try {
        const response = await fetch(request);
        if (response.type === 'basic' && isValidResponseForPath(url.pathname, response)) {
          await cache.put(request, response.clone());
          return response;
        }
        return response;
      } catch {
        return Response.error();
      }
    }),
  );
});
