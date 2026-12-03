'use strict';
const VERSION = 'v31';
const SHELL = `shell-${VERSION}`;
const STORIES = `stories-${VERSION}`;
const SHELL_FILES = ['/', '/index.html', '/style.css', '/app.js', '/vendor/qrcode.js', '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, STORIES].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;           // ฟอนต์ ฯลฯ ให้เบราว์เซอร์จัดการเอง

  // เนื้อหานิทาน (สาธารณะ): ใช้เน็ตก่อน ถ้าเน็ตหลุดใช้ที่เคยเปิดไว้
  if (url.pathname === '/api/stories' || /^\/api\/stories\/\d+$/.test(url.pathname)) {
    e.respondWith(
      fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(STORIES).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }
  // ข้อมูลส่วนตัว (/api/me ...) ไม่เก็บแคช
  if (url.pathname.startsWith('/api/')) return;

  // ไฟล์หน้าเว็บ: ใช้ของเดิมทันที แล้วอัปเดตเบื้องหลัง
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => hit || caches.match('/index.html'));
      return hit || net;
    })
  );
});
