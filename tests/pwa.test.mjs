import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
const serviceWorker = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

test('the install manifest declares a standalone app and required icon sizes', () => {
  assert.equal(manifest.name, 'ChemE Academy');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.ok(manifest.icons.some((icon) => icon.sizes === '192x192' && icon.type === 'image/png'));
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.type === 'image/png'));
});

test('the service worker never intercepts account or owner API responses', () => {
  const handlers = new Map();
  const self = {
    location: { origin: 'https://academy.example' },
    clients: { claim: () => Promise.resolve() },
    addEventListener: (name, handler) => handlers.set(name, handler),
    skipWaiting: () => Promise.resolve()
  };
  const context = {
    self,
    caches: { open: () => Promise.resolve({ addAll: () => Promise.resolve() }), keys: () => Promise.resolve([]) },
    URL,
    fetch: globalThis.fetch,
    Response
  };
  vm.runInNewContext(serviceWorker, context);

  for (const path of ['/api/me', '/api/owner']) {
    let intercepted = false;
    handlers.get('fetch')({
      request: { method: 'GET', url: `https://academy.example${path}`, mode: 'cors' },
      respondWith: () => { intercepted = true; }
    });
    assert.equal(intercepted, false, `${path} must remain network-only`);
  }
});

test('offline navigation returns a static retry page and never stores signed-in HTML', async () => {
  const handlers = new Map();
  const cached = [];
  const shell = {
    match: async name => name === '/offline.html' ? new Response('Offline fallback') : undefined,
    put: async (...entry) => { cached.push(entry); }
  };
  let offline = false;
  vm.runInNewContext(serviceWorker, {
    self: { location: { origin: 'https://academy.example' }, addEventListener: (event, handler) => handlers.set(event, handler) },
    caches: { open: async () => shell },
    fetch: async () => { if (offline) throw Error('No connection'); return new Response('Online'); },
    URL, Response
  });
  const request = { method: 'GET', url: 'https://academy.example/?token=test-only', mode: 'navigate', destination: 'document' };
  async function navigate() {
    let result;
    handlers.get('fetch')({request,respondWith: promise => {result=promise;}});
    return (await result).text();
  }
  assert.equal(await navigate(), 'Online');
  offline=true;
  assert.equal(await navigate(), 'Offline fallback');
  assert.deepEqual(cached,[]);
});
