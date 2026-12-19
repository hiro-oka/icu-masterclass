/* ICU・外来ノート offline cache. Version is rewritten by the build script. */
"use strict";
var VERSION = "20261219-104707";
var PREFIX = "icu-app-";
var CACHE = PREFIX + VERSION;
var BASE = "/icu-masterclass/";
var PRECACHE = [
  BASE + "app/",
  BASE + "app/manifest.webmanifest",
  BASE + "app/icons/icon-192.png",
  BASE + "app/icons/icon-512.png",
  BASE + "app/icons/icon-512-maskable.png",
  BASE + "app/icons/apple-touch-icon-180.png"
];
var TIMEOUT = 3000;

var OFFLINE_HTML = '<!doctype html><html lang="ja"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' +
  '<meta name="robots" content="noindex, nofollow"><title>電波がありません</title>' +
  '<style>body{margin:0;font-family:-apple-system,"Hiragino Sans","Noto Sans JP",Roboto,sans-serif;background:#f5f7fb;color:#16202e;' +
  'display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;text-align:center}' +
  'a{display:inline-block;margin-top:18px;background:#003399;color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px;font-weight:700}' +
  '@media (prefers-color-scheme:dark){body{background:#11151f;color:#e8ecf4}}</style></head>' +
  '<body><div><p>いまは電波がありません。前に開いた資料は見られます。</p><a href="' + BASE + 'app/">入口へ戻る</a></div></body></html>';

function offline() {
  return new Response(OFFLINE_HTML, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/* Safari refuses a navigation answered by a response that went through a redirect. */
function clean(res) {
  if (!res || !res.redirected) return Promise.resolve(res);
  return res.blob().then(function (b) {
    return new Response(b, { status: res.status, statusText: res.statusText, headers: res.headers });
  });
}

function put(req, res) {
  try {
    if (!res || !res.ok || res.type !== "basic") return;
    var copy = res.clone();
    caches.open(CACHE).then(function (c) { return c.put(req, copy); }).catch(function () {});
  } catch (e) {}
}

function fromCache(req) {
  return caches.match(req, { ignoreSearch: true }).then(function (r) {
    if (r) return r;
    var u = req.url.split("#")[0].split("?")[0];
    if (!u.endsWith("/") && u.lastIndexOf(".") < u.lastIndexOf("/")) return caches.match(u + "/");
    return null;
  }).then(clean).catch(function () { return null; });
}

function networkFirst(req) {
  return new Promise(function (resolve) {
    var done = false;
    function finish(r) { if (!done && r) { done = true; resolve(r); } }
    var timer = setTimeout(function () { fromCache(req).then(finish); }, TIMEOUT);
    fetch(req).then(function (res) {
      clearTimeout(timer);
      put(req, res);
      finish(res);
    }).catch(function () {
      clearTimeout(timer);
      fromCache(req).then(function (r) { finish(r || offline()); });
    });
  });
}

function staleWhileRevalidate(req) {
  return caches.match(req).then(function (hit) {
    var net = fetch(req).then(function (res) { put(req, res); return res; });
    if (hit) { net.catch(function () {}); return hit; }
    return net;
  });
}

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(PRECACHE); })
      .catch(function () {})
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf(PREFIX) === 0 && k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).catch(function () {}).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  try {
    var req = e.request;
    if (req.method !== "GET") return;
    if (req.headers.has("range")) return;
    var url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname.indexOf(BASE) !== 0) return;
    if (url.pathname === BASE + "sw.js") return;
    var p = req.mode === "navigate" ? networkFirst(req) : staleWhileRevalidate(req);
    e.respondWith(p.catch(function () { return fetch(req); }));
  } catch (err) {
    /* fall through to the network */
  }
});
