/*
 * FamLi Hub service worker: lets the app open with no signal and show the
 * lists it last loaded. Read-only by design — writes are never queued.
 *
 * Two caches:
 *   shell — the pages' HTML and the JS/CSS/images they need. Rebuilt whenever a
 *           deploy changes the HTML, and the previous one is dropped.
 *   data  — the last successful Supabase reads, for one signed-in user. Wiped
 *           on sign-out and whenever a different user's request is seen.
 *
 * Online behaviour is unchanged: pages and data are always fetched from the
 * network first, and the caches are only a fallback.
 */
const SHELL_PREFIX = 'famli-shell-';
const DATA = 'famli-data-v1';
const META = 'famli-meta-v1';
const ROUTES = ['/', '/todos', '/groceries', '/meals', '/recipes', '/notes', '/inventory', '/calendar', '/credit-cards', '/maintenance'];
const EXTRAS = ['/manifest.json', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/logo3.png'];
const NETWORK_TIMEOUT_MS = 4000;

const shellNames = async () => (await caches.keys()).filter(k => k.startsWith(SHELL_PREFIX)).sort();
const currentShell = async () => (await shellNames()).pop() || null;

/** Every same-origin asset a page's HTML refers to. */
function assetsIn(html) {
  const found = new Set();
  for (const m of html.matchAll(/\/_next\/static\/[^"'\\\s)<>]+/g)) found.add(m[0]);
  for (const m of html.matchAll(/\/_next\/image\?[^"'\s<>]+/g)) found.add(m[0].replace(/&amp;/g, '&'));
  return found;
}

/**
 * Fetch every route and everything it needs into a fresh shell cache, then drop
 * the older ones. Building into a new cache means a deploy can never leave a
 * mix of old and new files behind, and the cache cannot grow without bound.
 */
let building = null;
function rebuildShell() {
  if (building) return building;
  building = (async () => {
    const name = SHELL_PREFIX + Date.now();
    const cache = await caches.open(name);
    const assets = new Set(EXTRAS);
    let pages = 0;
    for (const route of ROUTES) {
      try {
        const res = await fetch(route, { cache: 'no-store', credentials: 'same-origin' });
        if (!res.ok || res.redirected) continue;
        const html = await res.clone().text();
        await cache.put(route, res);
        for (const a of assetsIn(html)) assets.add(a);
        pages++;
      } catch { /* offline mid-build: keep what we have */ }
    }
    if (pages === 0) { await caches.delete(name); return; }
    await Promise.all([...assets].map(async url => {
      try {
        const res = await fetch(url);
        if (res.ok) await cache.put(url, res);
      } catch { /* a missing asset only matters offline */ }
    }));
    for (const old of await shellNames()) if (old !== name) await caches.delete(old);
  })().finally(() => { building = null; });
  return building;
}

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(rebuildShell().catch(() => {}));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      const ours = key.startsWith('famli-');
      const known = key.startsWith(SHELL_PREFIX) || key === DATA || key === META;
      if (ours && !known) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SIGNED_OUT') {
    epoch++;
    event.waitUntil(enqueue(() => Promise.all([caches.delete(DATA), caches.delete(META)])));
  }
});

/** Resolve with the network response, or with `fallback()` if the network fails or stalls. */
async function networkFirst(request, fallback) {
  const network = fetch(request);
  let timer;
  const stalled = new Promise(resolve => { timer = setTimeout(() => resolve(null), NETWORK_TIMEOUT_MS); });
  try {
    const first = await Promise.race([network, stalled]);
    if (first) return first;
    // Slow network: use the cached copy if there is one, else keep waiting.
    return (await fallback()) || (await network);
  } catch (err) {
    const cached = await fallback();
    if (cached) return cached;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function handleNavigation(event) {
  const path = new URL(event.request.url).pathname.replace(/\/$/, '') || '/';
  const fromShell = async () => {
    const name = await currentShell();
    if (!name) return null;
    const cache = await caches.open(name);
    return (await cache.match(path)) || (await cache.match('/'));
  };
  const res = await networkFirst(event.request, fromShell);
  if (res.ok && !res.redirected && ROUTES.includes(path) && res.type === 'basic') {
    // A page that differs from the cached copy means a new deploy: rebuild.
    // Cloned now, before the page starts reading the body.
    const copy = res.clone();
    event.waitUntil((async () => {
      const name = await currentShell();
      const cached = name ? await (await caches.open(name)).match(path) : null;
      const fresh = await copy.text();
      if (!cached || (await cached.text()) !== fresh) await rebuildShell();
    })().catch(() => {}));
  }
  return res;
}

async function handleStatic(event) {
  const cached = await caches.match(event.request, { ignoreVary: true });
  if (cached) return cached;
  const res = await fetch(event.request);
  if (res.ok) {
    const copy = res.clone(); // before the page starts reading the body
    event.waitUntil((async () => {
      const name = await currentShell();
      if (name) await (await caches.open(name)).put(event.request, copy);
    })().catch(() => {}));
  }
  return res;
}

/** The signed-in user's id from a Supabase bearer token; null for the anon key. */
function userIdFrom(request) {
  try {
    const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const payload = token.split('.')[1];
    if (!payload) return null;
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof json.sub === 'string' && json.sub ? json.sub : null;
  } catch { return null; }
}

function dataKey(request) {
  const url = new URL(request.url);
  if (request.method === 'HEAD') url.searchParams.set('__famli_head', '1');
  return new Request(url.toString());
}

/** Keep the data cache to a single user: a different user's request empties it. */
// Saves and the sign-out wipe run one at a time, in order. A page fires several
// reads at once, and a read still in flight when the user signs out must not be
// written back after the wipe — `epoch` marks which sign-in a read belonged to.
let epoch = 0;
let queue = Promise.resolve();
const enqueue = fn => (queue = queue.catch(() => {}).then(fn));

function saveData(userId, key, response, startedEpoch) {
  return enqueue(async () => {
    if (startedEpoch !== epoch) return; // signed out while this read was in flight
    const meta = await caches.open(META);
    const owner = await meta.match('/owner');
    // Keep the cache to a single user: a different user's read empties it first.
    if (!owner || (await owner.text()) !== userId) {
      await caches.delete(DATA);
      await meta.put('/owner', new Response(userId));
    }
    await (await caches.open(DATA)).put(key, response);
  });
}

async function handleData(event) {
  const request = event.request;
  const key = dataKey(request);
  const startedEpoch = epoch;
  const fromData = async () => {
    const hit = await (await caches.open(DATA)).match(key);
    if (!hit) return null;
    // HEAD (count) requests are stored as header-only records.
    return request.method === 'HEAD' ? new Response(null, { status: 200, headers: hit.headers }) : hit;
  };
  const res = await networkFirst(request.clone(), fromData);
  const userId = userIdFrom(request);
  if (res.ok && userId && res.type !== 'opaque') {
    const copy = request.method === 'HEAD'
      ? new Response('', { headers: { 'content-range': res.headers.get('content-range') || '' } })
      : res.clone();
    event.waitUntil(saveData(userId, key, copy, startedEpoch).catch(() => {}));
  }
  return res;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' && request.method !== 'HEAD') return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (request.method !== 'GET') return;
    if (request.mode === 'navigate') { event.respondWith(handleNavigation(event)); return; }
    // Route-data (RSC) requests are left alone: when one fails offline, Next
    // falls back to a full page load, which the navigation handler serves.
    if (url.searchParams.has('_rsc') || request.headers.get('rsc')) return;
    if (url.pathname.startsWith('/_next/static/') || url.pathname === '/_next/image' || EXTRAS.includes(url.pathname)) {
      event.respondWith(handleStatic(event));
    }
    return; // /api/* and anything else: straight to the network
  }

  // Supabase reads. Identified by shape rather than hostname so the worker
  // needs no build-time configuration.
  if (url.pathname.startsWith('/rest/v1/') && request.headers.has('apikey')) {
    event.respondWith(handleData(event));
  }
});
