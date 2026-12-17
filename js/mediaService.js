/* 本地媒体服务：客户端 Canvas 压缩 + IndexedDB 持久化图片记忆，
   避免占满 localStorage 5MB 配额；兼容降级并缓存 DataURL/ObjectURL */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};

  var DB_NAME = 'diary-media-db';
  var DB_VERSION = 1;
  var STORE_NAME = 'photos';
  var MAX_EDGE = 1280;
  var QUALITY = 0.82;

  var dbPromise = null;
  var urlCache = {};

  function openDb() {
    if (dbPromise) {
      return dbPromise;
    }
    dbPromise = new Promise(function (resolve, reject) {
      if (!global.indexedDB) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbPromise;
  }

  function createPhotoId() {
    return 'img_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  }

  /* 将上传图片等比压缩为轻巧 JPEG DataURL（长边 <= 1280px） */
  function compressFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('读取图片失败')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('无法解析该图片格式')); };
        img.onload = function () {
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          if (!w || !h) {
            reject(new Error('无效图片尺寸'));
            return;
          }
          var ratio = Math.min(1, MAX_EDGE / Math.max(w, h));
          var tw = Math.max(1, Math.round(w * ratio));
          var th = Math.max(1, Math.round(h * ratio));

          var canvas = document.createElement('canvas');
          canvas.width = tw;
          canvas.height = th;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, tw, th);
          ctx.drawImage(img, 0, 0, tw, th);

          try {
            var dataUrl = canvas.toDataURL('image/jpeg', QUALITY);
            resolve({ dataUrl: dataUrl, width: tw, height: th });
          } catch (e) {
            reject(e);
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function putDataUrl(id, dataUrl) {
    urlCache[id] = dataUrl;
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(dataUrl, id);
        tx.oncomplete = function () { resolve(id); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function saveImage(file) {
    if (!file || !file.type || file.type.indexOf('image/') !== 0) {
      return Promise.reject(new Error('请选择图片文件'));
    }
    var id = createPhotoId();
    return compressFile(file).then(function (result) {
      return putDataUrl(id, result.dataUrl).then(function () {
        return { id: id, url: result.dataUrl };
      });
    });
  }

  function getImage(id) {
    if (!id) {
      return Promise.resolve(null);
    }
    if (urlCache[id]) {
      return Promise.resolve(urlCache[id]);
    }
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readonly');
        var req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = function () {
          var val = req.result || null;
          if (val) {
            urlCache[id] = val;
          }
          resolve(val);
        };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function () {
      return null;
    });
  }

  function deleteImage(id) {
    delete urlCache[id];
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
      });
    }).catch(function () {
      return false;
    });
  }

  global.Diary.MediaService = {
    saveImage: saveImage,
    getImage: getImage,
    deleteImage: deleteImage
  };
})(window);
