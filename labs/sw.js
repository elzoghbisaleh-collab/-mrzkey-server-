/* Z LAB service worker — cache-first for labs pages/assets.
   Scope: labs/ only (browser rule; root circuit page is outside).
   Bump VERSION on every publish that changes a precached page,
   otherwise students keep the old cached copy (background
   revalidation below also refreshes navigations on next visit). */
'use strict';

var VERSION = 'zlab-v27-identity-light';
var CACHE = VERSION;

var PRECACHE = [
  './',
  './index.html',
  './magnetism/',
  './induction-ac/',
  './modern/',
  './mechanics/',
  './waves-optics/',
  './heat-gases/',
  './manifest.webmanifest',
  './og-zlab.png',
  './og-zlab.svg',
  './zlab-ux.js','./zlab-learn2.js','./zlab-welcome.js','./zlab-share.js',
  '../zlab-katex.css', '../zlab-katex.js', './quiz-room/'
];

var OFFLINE_HTML =
  '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>Z LAB — مفيش نت</title></head>' +
  '<body style="margin:0;min-height:100dvh;display:grid;place-items:center;' +
  'background:#eef9f8;color:#073b3f;font-family:Cairo,Tahoma,sans-serif;text-align:center;padding:24px">' +
  '<div><div style="font-size:44px;font-weight:900;color:#0e7c86">Z LAB</div>' +
  '<p style="font-size:17px;line-height:1.9">مفيش اتصال بالنت دلوقتي 📡<br>' +
  'المعامل اللي فتحتها قبل كده شغالة من غير نت — ارجع للرئيسية وجرّب.</p>' +
  '<a href="./" style="display:inline-block;margin-top:10px;padding:14px 30px;border-radius:16px;' +
  'background:linear-gradient(180deg,#f3da8f,#d9b45b);color:#241a04;font-weight:900;' +
  'font-size:17px;text-decoration:none">🏠 الرئيسية</a></div></body></html>';

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) {
        /* one missing file must not kill the whole install */
        return Promise.all(PRECACHE.map(function (u) {
          return c.add(u).catch(function () {});
        }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (k) {
          return k === CACHE ? null : caches.delete(k);
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

function putInCache(req, res) {
  if (!res || (res.status !== 200 && res.type !== 'opaque')) return res;
  var copy = res.clone();
  caches.open(CACHE).then(function (c) { c.put(req, copy); });
  return res;
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  /* Cairo font: cache-first (immutable-ish, versioned by Google) */
  var isFont = url.hostname === 'fonts.googleapis.com' ||
               url.hostname === 'fonts.gstatic.com';
  if (url.origin !== self.location.origin && !isFont) return;

  if (req.mode === 'navigate') {
    /* cache-first; refresh in background so fixes land next visit;
       offline + never-visited page -> cached hub, else offline page */
    e.respondWith(
      caches.match(req, { ignoreSearch: true }).then(function (hit) {
        var net = fetch(req)
          .then(function (res) { return putInCache(req, res); })
          .catch(function () { return null; });
        if (hit) { e.waitUntil(net); return hit; }
        return net.then(function (res) {
          if (res) return res;
          return caches.match('./index.html').then(function (hub) {
            return hub || new Response(OFFLINE_HTML, {
              headers: { 'Content-Type': 'text/html; charset=utf-8' }
            });
          });
        });
      })
    );
    return;
  }

  /* assets (pages' js/css/img/font): cache-first, fill on miss */
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) { return putInCache(req, res); });
    })
  );
});
