import {
  DOWNLOAD_CONCURRENCY,
  TRANSFER_MAX_ATTEMPTS,
  TRANSFER_PAINT_INTERVAL_MS,
  TRANSFER_STALL_MS,
  TRANSFER_RETRY_BASE_MS,
  UPLOAD_CONCURRENCY,
  UPLOAD_LANES_MAX,
  UPLOAD_SPEED_DOWN_BPS,
  UPLOAD_SPEED_UP_BPS,
  UPLOAD_MAX_ATTEMPTS,
} from '../utils';

export const TRANSFER_JS = `
    function fmtBytes(n) {
      if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB';
      if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
      if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
      return n + ' B';
    }

    function speedMeter() {
      var lastT = 0, lastB = 0, ema = 0;
      return function (loaded) {
        var now = window.performance ? performance.now() : Date.now();
        if (!lastT) { lastT = now; lastB = loaded; return ''; }
        var dt = (now - lastT) / 1000;
        if (dt < 0.25) return ema ? fmtBytes(Math.round(ema)) + '/s' : '';
        var inst = (loaded - lastB) / dt;
        if (!(inst > 0)) inst = 0;
        ema = ema ? ema * 0.6 + inst * 0.4 : inst;
        lastT = now; lastB = loaded;
        return ema > 0 ? fmtBytes(Math.round(ema)) + '/s' : '';
      };
    }

    var TRANSFER_MAX_ATTEMPTS = ${TRANSFER_MAX_ATTEMPTS};
    var UPLOAD_LANES_MAX = ${UPLOAD_LANES_MAX};
    var UPLOAD_SPEED_UP_BPS = ${UPLOAD_SPEED_UP_BPS};
    var UPLOAD_SPEED_DOWN_BPS = ${UPLOAD_SPEED_DOWN_BPS};
    var TRANSFER_PAINT_INTERVAL_MS = ${TRANSFER_PAINT_INTERVAL_MS};
    var TRANSFER_STALL_MS = ${TRANSFER_STALL_MS};
    function transferNetwork() {
      var conn = navigator.connection || {};
      return {
        saveData: Boolean(conn.saveData),
        slow: /(^|-)2g$|^3g$/.test(conn.effectiveType || ''),
        mobile: (window.matchMedia && window.matchMedia('(max-width: 640px)').matches) ||
          /Mobi|Android/i.test(navigator.userAgent || '')
      };
    }
    function uploadConcurrency(net) {
      return net.saveData || net.slow ? ${UPLOAD_CONCURRENCY.slow} : (net.mobile ? ${UPLOAD_CONCURRENCY.mobile} : ${UPLOAD_CONCURRENCY.desktop});
    }
    function uploadMaxAttempts(net) {
      return net.saveData || net.slow ? ${UPLOAD_MAX_ATTEMPTS.slow} : (net.mobile ? ${UPLOAD_MAX_ATTEMPTS.mobile} : ${UPLOAD_MAX_ATTEMPTS.desktop});
    }
    function downloadConcurrency(net) {
      return net.slow ? ${DOWNLOAD_CONCURRENCY.slow} : (net.mobile ? ${DOWNLOAD_CONCURRENCY.mobile} : ${DOWNLOAD_CONCURRENCY.desktop});
    }
    function transferRetryDelay(attempt) {
      return attempt * ${TRANSFER_RETRY_BASE_MS};
    }
    function uploadRetryDelay(attempt) {
      return transferRetryDelay(attempt) + Math.floor(Math.random() * 250);
    }
    function waitForOnline() {
      return new Promise(function (resolve) {
        if (typeof navigator === 'undefined' || navigator.onLine !== false) { resolve(); return; }
        var done = false;
        function finish() {
          if (done) return;
          done = true;
          window.removeEventListener('online', finish);
          resolve();
        }
        window.addEventListener('online', finish);
        setTimeout(finish, 15000);
      });
    }
    function transferThrottle(fn, force) {
      var last = 0;
      return function () {
        var now = Date.now();
        if (!force && now - last < TRANSFER_PAINT_INTERVAL_MS) return;
        last = now;
        return fn.apply(null, arguments);
      };
    }
`;
