/**
 * 传输进度公共脚本：体积格式化 + 速率采样。
 * 首页上传（/static/home.js）与取件页下载（内联脚本）共用同一份实现，避免两处各写一遍。
 */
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
`;
