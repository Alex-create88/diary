/* Service Worker：预缓存应用外壳，部署到 https 后实现离线可打开；
   数据本身存于 localStorage，与网络无关。file:// 下不会注册本文件。 */
var CACHE_NAME = 'diary-shell-v14';

var PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/variables.css',
  './css/base.css',
  './css/record.css',
  './css/stats.css',
  './css/theme.css',
  './css/data.css',
  './vendor/chart.umd.min.js',
  './js/constants.js',
  './js/utils.js',
  './js/storage.js',
  './js/charts.js',
  './js/router.js',
  './js/app.js',
  './js/themeService.js',
  './js/backupService.js',
  './js/searchService.js',
  './js/models/recordRepository.js',
  './js/models/moodService.js',
  './js/models/taskService.js',
  './js/models/statsService.js',
  './js/views/recordView.js',
  './js/views/statsView.js',
  './assets/rose-dark.png',
  './assets/icons/favicon-32.png',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-1024.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) { return cache.addAll(PRECACHE_URLS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(
          keys.filter(function (key) { return key !== CACHE_NAME; })
            .map(function (key) { return caches.delete(key); })
        );
      })
      .then(function () { return self.clients.claim(); })
  );
});

/* 缓存优先：命中直接返回，未命中走网络并把同源成功响应写入缓存 */
self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') {
    return;
  }
  event.respondWith(
    caches.match(event.request).then(function (cached) {
      if (cached) {
        return cached;
      }
      return fetch(event.request).then(function (response) {
        if (response && response.status === 200 && response.type === 'basic') {
          var clone = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(event.request, clone);
          });
        }
        return response;
      });
    })
  );
});
