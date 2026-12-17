/* Service Worker：预缓存应用外壳，部署到 https 后实现离线可打开；
   采用“网络优先、离线回退缓存”策略，在线始终获取最新静态资源，断网时无缝离线可用。
   数据本身存于 localStorage 与 IndexedDB，与网络无关。file:// 下不会注册本文件。 */
var CACHE_NAME = 'diary-shell-v26';

var PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/variables.css',
  './css/base.css',
  './css/record.css',
  './css/calendar.css',
  './css/stats.css',
  './css/theme.css',
  './css/data.css',
  './css/studio.css',
  './vendor/chart.umd.min.js',
  './js/constants.js',
  './js/utils.js',
  './js/toastService.js',
  './js/visualEngine.js',
  './js/mediaService.js',
  './js/storage.js',
  './js/charts.js',
  './js/router.js',
  './js/app.js',
  './js/themeService.js',
  './js/backupService.js',
  './js/breathService.js',
  './js/posterService.js',
  './js/searchService.js',
  './js/models/recordRepository.js',
  './js/models/moodService.js',
  './js/models/taskService.js',
  './js/models/statsService.js',
  './js/views/recordView.js',
  './js/views/calendarView.js',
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

/* 网络优先：在线拉取最新资源并同步更新缓存；断网或请求失败时回退本地缓存 */
self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') {
    return;
  }
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then(function (response) {
        if (response && response.status === 200 && response.type === 'basic') {
          var clone = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(event.request, clone);
          });
        }
        return response;
      })
      .catch(function () {
        return caches.match(event.request);
      })
  );
});
