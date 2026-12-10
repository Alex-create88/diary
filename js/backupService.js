/* 数据管理服务：导出备份 / 导入恢复 / 清理旧记录。
   导出按设备能力渐进增强：
   1) File System Access：选/建专属文件夹直接写入（新版安卓 Chrome、桌面 Chromium）；
   2) Web Share：调系统分享，用户在面板选"存储到文件"并指定文件夹（iPhone Safari/PWA）；
   3) 兜底普通下载。面板 DOM 与事件自管理，业务视图只放一个入口按钮。 */
(function (global) {
  'use strict';

  global.Diary = global.Diary || {};
  var C = global.Diary.Constants;
  var U = global.Diary.Utils;
  var Storage = global.Diary.Storage;

  var IDB_NAME = 'diary-db';
  var IDB_STORE = 'kv';
  var DIR_KEY = 'backup-directory';

  var panelWrap = null;
  var fileInput = null;
  var pendingMode = null;

  /* ---------- 能力检测 ---------- */

  function supportsFsa() {
    return typeof global.showDirectoryPicker === 'function' &&
      typeof global.FileSystemHandle === 'function';
  }

  /* ---------- IndexedDB：持久化目录句柄，下次免选文件夹 ---------- */

  function openIdb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function () {
        req.result.createObjectStore(IDB_STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function idbGet(key) {
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function idbSet(key, value) {
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, key);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  /* ---------- 目录选择与权限 ---------- */

  function pickDirectory() {
    return global.showDirectoryPicker({ mode: 'readwrite' }).then(function (dirHandle) {
      return idbSet(DIR_KEY, dirHandle).catch(function () {}).then(function () {
        return dirHandle;
      });
    });
  }

  /* 取可写目录：优先用已授权的缓存句柄，否则重新选择 */
  function getWritableDirectory() {
    if (!supportsFsa()) {
      return Promise.resolve(null);
    }
    return idbGet(DIR_KEY).then(function (dirHandle) {
      if (!dirHandle) {
        return pickDirectory();
      }
      return Promise.resolve(dirHandle.queryPermission({ mode: 'readwrite' }))
        .then(function (state) {
          if (state === 'granted') {
            return dirHandle;
          }
          return dirHandle.requestPermission({ mode: 'readwrite' }).then(function (perm) {
            return perm === 'granted' ? dirHandle : pickDirectory();
          });
        });
    }).catch(function () {
      return pickDirectory();
    });
  }

  /* ---------- 导出 ---------- */

  function buildBackup() {
    return {
      app: C.BACKUP_APP,
      formatVersion: C.BACKUP_FORMAT_VERSION,
      exportedAt: U.nowIso(),
      meta: Storage.readMeta(),
      records: Storage.getAllRecords()
    };
  }

  function backupFileName() {
    return C.BACKUP_FILE_PREFIX + '-' + U.todayStr() + '.json';
  }

  function buildBlob(json) {
    return new Blob([json], { type: 'application/json' });
  }

  /* 普通下载兜底 */
  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* iOS Safari / PWA：检测能否把文件交给系统分享 */
  function canShareFile(blob, name) {
    if (typeof navigator.canShare !== 'function') {
      return false;
    }
    try {
      var file = new File([blob], name, { type: 'application/json' });
      return navigator.canShare({ files: [file] }) === true;
    } catch (e) {
      return false;
    }
  }

  function shareBlob(blob, name) {
    var file = new File([blob], name, { type: 'application/json' });
    return navigator.share({ files: [file], title: '日记备份' });
  }

  function exportBackup() {
    var json = JSON.stringify(buildBackup(), null, 2);
    var name = backupFileName();
    var blob = buildBlob(json);

    /* 1) 支持 File System Access：选/建文件夹直接写入 */
    if (supportsFsa()) {
      setStatus('正在导出…', false);
      return getWritableDirectory().then(function (dirHandle) {
        if (!dirHandle) {
          downloadBlob(blob, name);
          setStatus('已通过浏览器下载：' + name, false);
          return;
        }
        return dirHandle.getFileHandle(name, { create: true }).then(function (fileHandle) {
          return fileHandle.createWritable().then(function (writable) {
            return writable.write(json).then(function () {
              return writable.close();
            });
          });
        }).then(function () {
          setStatus('已写入你选择的文件夹：' + name, false);
        });
      }).catch(function (err) {
        if (err && err.name === 'AbortError') {
          setStatus('已取消导出', true);
        } else {
          console.error('导出失败', err);
          setStatus('导出失败，请重试', true);
        }
      });
    }

    /* 2) iOS 等：系统分享 → 存储到文件并指定文件夹 */
    if (canShareFile(blob, name)) {
      setStatus('正在打开分享…', false);
      return shareBlob(blob, name).then(function () {
        setStatus('已调出分享：请选“存储到文件”并指定文件夹', false);
      }).catch(function (err) {
        if (err && err.name === 'AbortError') {
          setStatus('已取消分享', true);
        } else {
          console.error('分享失败', err);
          downloadBlob(blob, name);
          setStatus('分享失败，已改用下载：' + name, true);
        }
      });
    }

    /* 3) 兜底：普通下载 */
    setStatus('正在下载…', false);
    downloadBlob(blob, name);
    setStatus('已通过浏览器下载：' + name, false);
  }

  /* ---------- 导入 ---------- */

  function triggerImport(mode) {
    pendingMode = mode;
    fileInput.value = '';
    fileInput.click();
  }

  function validateBackup(parsed) {
    if (!parsed || parsed.app !== C.BACKUP_APP) {
      return '不是有效的日记备份文件';
    }
    if (!Array.isArray(parsed.records)) {
      return '备份中缺少记录数据';
    }
    return '';
  }

  function handleImportFile(file) {
    var mode = pendingMode;
    var reader = new FileReader();
    setStatus('正在读取备份…', false);

    reader.onload = function () {
      var parsed;
      try {
        parsed = JSON.parse(reader.result);
      } catch (e) {
        setStatus('文件解析失败，请确认是 JSON 备份', true);
        return;
      }
      var invalid = validateBackup(parsed);
      if (invalid) {
        setStatus(invalid, true);
        return;
      }

      var validRecords = parsed.records.filter(function (item) {
        return item && item.date && item.data;
      });

      if (mode === 'overwrite') {
        Storage.bulkRemoveRecords(Storage.listRecordDates());
      }
      validRecords.forEach(function (item) {
        Storage.writeRecord(item.date, item.data);
      });
      if (parsed.meta && parsed.meta.customTags) {
        Storage.writeMeta(parsed.meta);
      }

      setStatus('导入完成：' + validRecords.length + ' 条记录（' +
        (mode === 'overwrite' ? '覆盖' : '合并') + '）', false);
      global.dispatchEvent(new Event('diary:data-changed'));
    };
    reader.onerror = function () {
      setStatus('读取文件失败', true);
    };
    reader.readAsText(file);
  }

  /* ---------- 清理旧记录 ---------- */

  function cleanupOld(keepDays) {
    var keep = Number(keepDays);
    if (isNaN(keep) || keep < C.CLEANUP_MIN_KEEP) {
      setStatus('保留天数至少为 ' + C.CLEANUP_MIN_KEEP + ' 天', true);
      return;
    }
    var cutoff = U.addDays(U.todayStr(), -keep);
    var stale = Storage.listRecordDates().filter(function (d) {
      return d < cutoff;
    });
    if (!stale.length) {
      setStatus('没有需要清理的旧记录', false);
      return;
    }
    var ok = global.confirm('将删除 ' + stale.length + ' 条早于 ' + cutoff + ' 的记录，此操作不可恢复，确定继续吗？');
    if (!ok) {
      setStatus('已取消清理', true);
      return;
    }
    Storage.bulkRemoveRecords(stale);
    setStatus('已清理 ' + stale.length + ' 条旧记录', false);
    global.dispatchEvent(new Event('diary:data-changed'));
  }

  /* ---------- 面板 ---------- */

  function setStatus(text, isError) {
    var el = panelWrap && panelWrap.querySelector('[data-role="data-status"]');
    if (!el) {
      return;
    }
    el.textContent = text;
    el.classList.toggle('is-error', !!isError);
  }

  function buildPanel() {
    var html =
      '<div class="data-overlay" data-data-close></div>' +
      '<div class="data-panel" role="dialog" aria-modal="true" aria-label="数据管理">' +
        '<div class="data-panel-head">' +
          '<span class="data-panel-title">数据管理</span>' +
          '<button class="data-x" type="button" data-data-close aria-label="关闭">×</button>' +
        '</div>' +

        '<div class="data-group">' +
          '<span class="data-group-label">备份与恢复</span>' +
          '<button type="button" class="data-action primary" data-data-action="export">导出备份</button>' +
          '<div class="data-row">' +
            '<button type="button" class="data-action" data-data-action="import-merge">合并导入</button>' +
            '<button type="button" class="data-action" data-data-action="import-overwrite">覆盖导入</button>' +
          '</div>' +
          '<p class="data-tip">合并：保留现有记录，按日期补入；覆盖：先清空再导入。</p>' +
        '</div>' +

        '<div class="data-group">' +
          '<span class="data-group-label">清理旧记录</span>' +
          '<div class="data-row">' +
            '<input type="number" class="data-number" data-role="keep-days" min="' +
              C.CLEANUP_MIN_KEEP + '" value="' + C.CLEANUP_DEFAULT_KEEP + '">' +
            '<button type="button" class="data-action" data-data-action="cleanup">清理</button>' +
          '</div>' +
          '<p class="data-tip">保留最近 N 天，删除更早的记录。</p>' +
        '</div>' +

        '<p class="data-status" data-role="data-status"></p>' +
      '</div>';

    panelWrap = document.createElement('div');
    panelWrap.className = 'data-wrap';
    panelWrap.innerHTML = html;
    document.body.appendChild(panelWrap);

    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'application/json,.json';
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);
    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) {
        handleImportFile(fileInput.files[0]);
      }
    });

    panelWrap.addEventListener('click', function (e) {
      if (e.target.closest('[data-data-close]')) {
        closePanel();
        return;
      }
      var btn = e.target.closest('[data-data-action]');
      if (!btn) {
        return;
      }
      var action = btn.dataset.dataAction;
      if (action === 'export') {
        exportBackup();
      } else if (action === 'import-merge') {
        triggerImport('merge');
      } else if (action === 'import-overwrite') {
        triggerImport('overwrite');
      } else if (action === 'cleanup') {
        cleanupOld(panelWrap.querySelector('[data-role="keep-days"]').value);
      }
    });
  }

  function openPanel() {
    if (panelWrap) {
      panelWrap.classList.add('is-open');
      panelWrap.querySelector('[data-role="data-status"]').textContent = '';
    }
  }

  function closePanel() {
    if (panelWrap) {
      panelWrap.classList.remove('is-open');
    }
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-action="open-data"]')) {
      openPanel();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      closePanel();
    }
  });

  function initPanel() {
    if (!document.body) {
      return;
    }
    buildPanel();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPanel);
  } else {
    initPanel();
  }

  global.Diary.BackupService = {
    openPanel: openPanel,
    closePanel: closePanel,
    exportBackup: exportBackup
  };
})(window);
