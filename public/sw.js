/* Network-only for private workspaces. Never store authenticated pages, API data or documents. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
 const url = new URL(event.request.url);
 if (event.request.method !== 'GET' || event.request.mode !== 'navigate' || url.origin !== self.location.origin || url.pathname !== '/') return;
 event.respondWith(fetch(event.request).catch(() => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Next Role · Offline</title><style>body{margin:0;background:#f7f6f2;color:#20352c;font:16px system-ui;display:grid;min-height:100vh;place-items:center}main{max-width:360px;padding:24px}a{display:inline-block;background:#20352c;color:white;padding:12px 20px;border-radius:8px;text-decoration:none}</style><main><h1>You're offline.</h1><p>Reconnect to open your private job-search workspace. No application data is stored offline.</p><a href="/">Try again</a></main></html>`, {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"}})));
});
