/**
 * 传输进度与策略公共脚本：体积格式化、速率采样、网络档位、并发与重试参数。
 * 首页上传（/static/home.js）与取件页下载（内联脚本）共用同一份实现，避免两处各写一遍。
 */
import {
  DOWNLOAD_CONCURRENCY,
  TRANSFER_MAX_ATTEMPTS,
  TRANSFER_RETRY_BASE_MS,
  UPLOAD_CONCURRENCY,
} from '../utils';

export const TRANSFER_JS = `
    function fmtBytes(n) {
      if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB';
      if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
      if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
      return n + ' B';
    }

    // 实时速率：0.25s 采样 + 指数平滑，避免数字乱跳；每次传输重新采样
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
    var UPLOAD_CONCURRENCY = ${UPLOAD_CONCURRENCY};
    function transferNetwork() {
      var conn = navigator.connection || {};
      return {
        saveData: Boolean(conn.saveData),
        slow: /(^|-)2g$|^3g$/.test(conn.effectiveType || ''),
        mobile: (window.matchMedia && window.matchMedia('(max-width: 640px)').matches) ||
          /Mobi|Android/i.test(navigator.userAgent || '')
      };
    }
    function downloadConcurrency(net) {
      return net.slow ? ${DOWNLOAD_CONCURRENCY.slow} : (net.mobile ? ${DOWNLOAD_CONCURRENCY.mobile} : ${DOWNLOAD_CONCURRENCY.desktop});
    }
    function transferRetryDelay(attempt) {
      return attempt * ${TRANSFER_RETRY_BASE_MS};
    }
`;
