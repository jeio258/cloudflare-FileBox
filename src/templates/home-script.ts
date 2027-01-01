import { TRANSFER_JS } from './transfer';
import {
  REQUEST_TIMEOUT_MS,
  CHUNK_SIZE,
  CHUNK_STALE_MS,
  CHUNK_THRESHOLD,
  DEFAULT_EXPIRE_DAYS,
  MAX_TEXT_BYTES,
  MAX_THUMB_BYTES,
} from '../utils';

const KEEPALIVE_MAX_BYTES = 60 * 1024;

const HOME_SCRIPT = `
    ${TRANSFER_JS}
    var CFG = window.__fcb || {};
    var CHUNK_THRESHOLD = CFG.chunkThreshold || ${CHUNK_THRESHOLD};
    var CHUNK_SIZE = CFG.chunkSize || ${CHUNK_SIZE};
    var MAX_TEXT_BYTES = CFG.maxTextBytes || ${MAX_TEXT_BYTES};
    var MAX_THUMB_BYTES = ${MAX_THUMB_BYTES};
    var PENDING_TTL_MS = ${CHUNK_STALE_MS};
    var pendingFiles = [];
    var SEND_LABEL = '发件并获取取件码';

    function switchTab(name) {
      document.querySelectorAll('.tab').forEach(function (t) {
        t.classList.toggle('active', t.getAttribute('data-tab') === name);
      });
      document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
      var panel = document.getElementById('tab-' + name);
      if (panel) panel.classList.add('active');
    }

    function maxBytes() {
      var dz = document.getElementById('dropZone');
      var n = dz ? parseInt(dz.getAttribute('data-max-bytes'), 10) : 0;
      return Number.isFinite(n) && n > 0 ? n : Infinity;
    }

    function notice(msg) {
      var el = document.getElementById('uploadNotice');
      if (!el) return;
      el.textContent = msg || '';
      el.hidden = !msg;
    }

    function overLimit() {
      return pendingFiles.some(function (f) { return f.size > maxBytes(); });
    }

    function reportOverLimit() {
      if (!overLimit()) { notice(''); return false; }
      notice('文件超过 ' + fmtBytes(maxBytes()) + ' 上限，点击发件不会开始上传');
      return true;
    }

    function setFiles(list) {
      pendingFiles = Array.prototype.slice.call(list || []);
      pendingFiles.forEach(prepareThumb);
      renderChips();
      reportOverLimit();
    }

    function renderChips() {
      var box = document.getElementById('fileList');
      if (!box) return;
      box.textContent = '';
      pendingFiles.forEach(function (file, idx) {
        var over = file.size > maxBytes();
        var chip = document.createElement('div');
        chip.className = over ? 'file-chip chip-over' : 'file-chip';
        var name = document.createElement('span');
        name.className = 'chip-name';
        name.textContent = file.name;
        var size = document.createElement('span');
        size.className = 'chip-size';
        size.textContent = over ? fmtBytes(file.size) + ' · 超上限' : fmtBytes(file.size);
        var rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'chip-remove';
        rm.setAttribute('aria-label', '移除 ' + file.name);
        rm.textContent = '×';
        rm.onclick = function () {
          pendingFiles.splice(idx, 1);
          renderChips();
          reportOverLimit();
        };
        chip.appendChild(name); chip.appendChild(size); chip.appendChild(rm);
        box.appendChild(chip);
      });
    }

    function initDropZone() {
      var dz = document.getElementById('dropZone');
      var input = document.getElementById('fileInput');
      if (!dz || !input) return;
      dz.addEventListener('click', function (e) { if (e.target !== input) input.click(); });
      dz.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
      });
      ['dragenter', 'dragover'].forEach(function (ev) {
        dz.addEventListener(ev, function (e) { e.preventDefault(); dz.setAttribute('data-dragging', 'true'); });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        dz.addEventListener(ev, function (e) { e.preventDefault(); dz.removeAttribute('data-dragging'); });
      });
      dz.addEventListener('drop', function (e) {
        if (e.dataTransfer && e.dataTransfer.files.length) setFiles(e.dataTransfer.files);
      });
      input.addEventListener('change', function () {
        if (input.files.length) setFiles(input.files);
        input.value = '';
      });
      ['dragover', 'drop'].forEach(function (ev) {
        window.addEventListener(ev, function (e) { e.preventDefault(); });
      });
      window.addEventListener('paste', function (e) {
        var target = e.target;
        if (target && target.closest && target.closest('input, textarea, [contenteditable]')) return;
        var files = e.clipboardData && e.clipboardData.files;
        if (files && files.length) { e.preventDefault(); setFiles(files); }
      });
    }

    function bindExpire(valueId, styleId, maxId) {
      var value = document.getElementById(valueId);
      var style = document.getElementById(styleId);
      var max = maxId ? document.getElementById(maxId) : null;
      if (!style || !value) return;
      var control = style.closest('.expire-control');

      function sync() {
        var m = style.value;
        if (control) control.setAttribute('data-style', m);
        value.disabled = (m === 'forever');
        value.required = (m !== 'forever');
        if (max) {
          if (m === 'count') { max.value = value.value; max.disabled = true; }
          else { max.disabled = false; if (max.value === '') max.value = '-1'; }
        }
      }
      style.addEventListener('change', sync);
      value.addEventListener('input', function () {
        if (max && style.value === 'count') max.value = value.value;
      });
      if (control) {
        control.querySelectorAll('.stepper button').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var step = parseInt(btn.getAttribute('data-step'), 10);
            var n = parseInt(value.value, 10);
            if (!Number.isFinite(n)) n = 1;
            value.value = String(Math.max(1, n + step));
            value.dispatchEvent(new Event('input', { bubbles: true }));
          });
        });
      }
      sync();
    }

    function uploadParams() {
      var style = document.getElementById('fileExpireStyle');
      var value = document.getElementById('fileExpireValue');
      var max = document.getElementById('fileMaxDownloads');
      return {
        expire_style: style ? style.value : 'day',
        expire_value: value && value.value ? value.value : '${DEFAULT_EXPIRE_DAYS}',
        max_downloads: max && max.value ? max.value : '-1'
      };
    }

    function queryOf(p) {
      return Object.keys(p).map(function (k) { return k + '=' + encodeURIComponent(p[k]); }).join('&');
    }

    function fetchJson(url, init) {
      init = Object.assign({}, init || {});
      var ctrl = new AbortController();
      init.signal = ctrl.signal;
      var timer = setTimeout(function () { ctrl.abort(); }, ${REQUEST_TIMEOUT_MS});
      return fetch(url, init)
        .catch(function () {
          var e = new Error('网络错误');
          e.retryable = true;
          throw e;
        })
        .then(function (r) {
          return r.json().catch(function () { return null; }).then(function (j) {
            if (r.ok && j) return j;
            var e = new Error((j && (j.error || j.msg)) || ('请求失败（HTTP ' + r.status + '）'));
            e.status = r.status;
            e.retryable = r.status >= 500 || r.status === 408;
            throw e;
          });
        })
        .then(function (v) { clearTimeout(timer); return v; }, function (e) { clearTimeout(timer); throw e; });
    }

    function turnstileToken() {
      return (window.turnstile && window.turnstile.getResponse && window.turnstile.getResponse()) || '';
    }

    function xhrSend(o) {
      o = o || {};
      o.maxAttempts = o.maxAttempts || 1;
      var headers = o.headers || {};
      function once(attempt) {
        return new Promise(function (resolve, reject) {
          var xhr = new XMLHttpRequest();
          var uploaded = 0;
          var total = 0;
          xhr.open(o.method, o.url);
          Object.keys(headers).forEach(function (k) { if (headers[k]) xhr.setRequestHeader(k, headers[k]); });
          if (o.onUploadProgress) {
            xhr.upload.onprogress = function (e) {
              kick();
              if (!e.lengthComputable) return;
              uploaded = e.loaded;
              total = e.total;
              o.onUploadProgress(e.loaded, e.total);
            };
          }
          xhr.onload = function () {
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve({ status: xhr.status, text: xhr.responseText, etag: xhr.getResponseHeader('ETag') });
              return;
            }
            var data = null;
            try { data = JSON.parse(xhr.responseText); } catch (err) { data = null; }
            var err = new Error((data && (data.error || data.msg)) || (o.label + '（HTTP ' + xhr.status + '）'));
            err.status = xhr.status;
            err.retryable = o.idempotent !== false && (xhr.status >= 500 || xhr.status === 408);
            reject(err);
          };
          xhr.onerror = function () {
            clearTimeout(idle);
            var err = new Error(o.label + '：网络错误');
            err.retryable = o.idempotent !== false || !(total && uploaded >= total);
            reject(err);
          };
          var stalled = false;
          var idle = setTimeout(stall, TRANSFER_STALL_MS);
          function stall() {
            stalled = true;
            xhr.abort();
          }
          function kick() {
            clearTimeout(idle);
            idle = setTimeout(stall, TRANSFER_STALL_MS);
          }
          if (!o.onUploadProgress) xhr.upload.onprogress = kick;
          xhr.onprogress = kick;
          xhr.onloadend = function () { clearTimeout(idle); };
          xhr.onabort = function () {
            if (!stalled) return;
            var err = new Error(o.label + '：网络中断，正在重试');
            err.retryable = true;
            reject(err);
          };
          xhr.send(o.body);
        }).catch(function (e) {
          if (e && e.retryable && attempt + 1 < o.maxAttempts) {
            var next = attempt + 1;
            if (o.onRetry) o.onRetry();
            return waitForOnline()
              .then(function () { return new Promise(function (r) { setTimeout(r, uploadRetryDelay(next)); }); })
              .then(function () { return once(next); });
          }
          throw e;
        });
      }
      return once(0);
    }

    function uploadOne(file, params, code, onProgress, reserved, maxAttempts) {
      var token = turnstileToken();
      var headers = {
        'X-Filename': encodeURIComponent(file.name),
        'X-File-Size': String(file.size),
        'Content-Type': file.type || 'application/octet-stream'
      };
      if (token) headers['X-Turnstile-Token'] = token;
      var report = transferThrottle(onProgress, false);
      var qs = queryOf(params) + '&code=' + encodeURIComponent(code || '') + (reserved ? '&reserved=1' : '');

      function directR2(uploadCode, uploadReserved, extra) {
        var url = '/api/upload?' + queryOf(params) + '&storage=r2&code=' + encodeURIComponent(uploadCode || '') + (uploadReserved ? '&reserved=1' : '') + (extra || '');
        return xhrSend({
          method: 'POST',
          url: url,
          headers: headers,
          body: file,
          maxAttempts: maxAttempts || 1,
          idempotent: false,
          label: '上传失败',
          onUploadProgress: report,
          onRetry: function () { onProgress(0, file.size); }
        }).then(function (res) {
          var data = null;
          try { data = JSON.parse(res.text); } catch (err) { data = null; }
          if (!data || !data.code) throw new Error((data && data.error) || '上传失败（响应格式错误）');
          return data;
        });
      }

      return fetchJson('/api/upload/url?' + qs, { method: 'POST', headers: headers }).then(function (plan) {
        if (!plan || plan.backend !== 'oss') return directR2(code, reserved);
        var t0 = Date.now();
        return xhrSend({
          method: 'PUT',
          url: plan.url,
          headers: {},
          body: file,
          maxAttempts: maxAttempts || 1,
          label: '上传失败',
          onUploadProgress: report,
          onRetry: function () { onProgress(0, file.size); }
        }).then(function () {
          var finalQs = queryOf(params) + '&code=' + encodeURIComponent(plan.code || code || '') + '&size=' + file.size + '&ms=' + (Date.now() - t0);
          return fetchJson('/api/upload/finalize?' + finalQs, {
            method: 'POST',
            headers: { 'X-Filename': encodeURIComponent(file.name), 'Content-Type': file.type || 'application/octet-stream' }
          });
        }, function () {
          // OSS 线路失败时自动回退到 R2；复用已预占的取件码
          onProgress(0, file.size);
          return directR2(plan.code || code, true, '&fallback=oss');
        });
      }).then(function (data) {
        if (!data || !data.code) throw new Error('上传失败（响应格式错误）');
        onProgress(file.size, file.size);
        return data;
      });
    }

    function putPart(s, file, n, onLoaded, maxAttempts) {
      var start = n * s.chunk_size;
      var blob = file.slice(start, Math.min(start + s.chunk_size, file.size));
      var token = turnstileToken();
      var headers = { 'Content-Type': 'application/octet-stream' };
      if (token) headers['X-Turnstile-Token'] = token;
      var base = '/api/upload/chunk/' + encodeURIComponent(s.upload_id) + '/' + n;
      if (s.storage === 'oss') {
        return fetchJson(base + '/url').then(function (issued) {
          return xhrSend({
            method: 'PUT',
            url: issued.url,
            headers: {},
            body: blob,
            maxAttempts: maxAttempts || 1,
            label: '分片 ' + (n + 1) + ' 上传失败',
            onUploadProgress: function (loaded) { onLoaded(n, loaded); },
            onRetry: function () { onLoaded(n, 0); }
          }).then(function (res) {
            if (!res.etag) throw new Error('分片 ' + (n + 1) + ' 缺少 ETag');
            return fetchJson(base + '/etag', { method: 'POST', headers: { 'X-Part-Etag': res.etag } });
          });
        }).then(function () { onLoaded(n, blob.size); });
      }
      return xhrSend({
        method: 'PUT',
        url: base,
        headers: headers,
        body: blob,
        maxAttempts: maxAttempts || 1,
        label: '分片 ' + (n + 1) + ' 上传失败',
        onUploadProgress: function (loaded) { onLoaded(n, loaded); },
        onRetry: function () { onLoaded(n, 0); }
      }).then(function () {
        onLoaded(n, blob.size);
      });
    }

    function runPartPool(s, file, todo, base, onProgress) {
      var net = transferNetwork();
      var maxAttempts = uploadMaxAttempts(net);
      var lanesMax = uploadConcurrency(net);
      var active = 0;
      var queue = todo.slice();
      var live = {};
      var finished = 0;
      var bail = null;
      var lastReport = 0;
      var settle;
      var done = new Promise(function (resolve) { settle = resolve; });
      function partSize(n) {
        var start = n * s.chunk_size;
        return Math.min(start + s.chunk_size, file.size) - start;
      }
      function report(force) {
        var now = Date.now();
        if (!force && now - lastReport < TRANSFER_PAINT_INTERVAL_MS) return;
        lastReport = now;
        var bytes = base;
        for (var k in live) bytes += live[k];
        onProgress(bytes, file.size, '分片 ' + finished + '/' + s.total_chunks);
      }
      function onLoaded(n, bytes) {
        if (live[n] === bytes) return;
        live[n] = bytes;
        report(false);
      }
      function startPart(n) {
        active += 1;
        var started = Date.now();
        putPart(s, file, n, onLoaded, maxAttempts).then(function () {
          active -= 1;
          live[n] = partSize(n);
          finished += 1;
          report(true);
          var secs = (Date.now() - started) / 1000;
          var speed = secs > 0 ? partSize(n) / secs : 0;
          if (speed >= UPLOAD_SPEED_UP_BPS && lanesMax < UPLOAD_LANES_MAX) lanesMax += 1;
          else if (speed < UPLOAD_SPEED_DOWN_BPS && lanesMax > 1) lanesMax -= 1;
          pump();
        }, function (e) {
          active -= 1;
          if (!bail) bail = e;
          pump();
        });
      }
      function pump() {
        while (!bail && active < lanesMax && queue.length) startPart(queue.shift());
        if (!queue.length && active === 0) settle();
      }
      report(true);
      pump();
      return done.then(function () { if (bail) throw bail; });
    }

    var PENDING_PREFIX = 'fcb_chunk_upload:';
    function pendingKey(file, params, code, reserved) {
      return PENDING_PREFIX + encodeURIComponent([
        file.name, file.size, file.lastModified || 0, file.type || '',
        code || '', params.expire_style, params.expire_value, params.max_downloads, reserved ? '1' : ''
      ].join('|'));
    }
    function loadPending(key) {
      try {
        var raw = window.localStorage && window.localStorage.getItem(key);
        if (!raw) return null;
        var value = JSON.parse(raw);
        if (!value || typeof value.upload_id !== 'string' || !value.upload_id ||
            !Number.isFinite(value.at) || Date.now() - value.at > PENDING_TTL_MS) {
          window.localStorage.removeItem(key);
          return null;
        }
        return value;
      } catch (e) { return null; }
    }
    function savePending(key, uploadId) {
      try { window.localStorage.setItem(key, JSON.stringify({ upload_id: uploadId, at: Date.now() })); } catch (e) {}
    }
    function dropPending(key) {
      try { window.localStorage.removeItem(key); } catch (e) {}
    }

    function normalizeChunkSession(st, withStatus) {
      return {
        upload_id: st.upload_id,
        chunk_size: Number(st.chunk_size) || CHUNK_SIZE,
        total_chunks: Number(st.total_chunks) || 0,
        storage: st.storage === 'oss' ? 'oss' : 'r2',
        received: withStatus && Array.isArray(st.received) ? st.received : null
      };
    }

    function chunkUpload(file, params, code, onProgress, reserved) {
      var storeKey = pendingKey(file, params, code, reserved);
      var handle = '';

      function initSession() {
        var headers = { 'Content-Type': 'application/json' };
        var token = turnstileToken();
        if (token) headers['X-Turnstile-Token'] = token;
        return fetchJson('/api/upload/chunk/init', {
          method: 'POST',
          headers: headers,
          body: JSON.stringify({
            filename: file.name,
            size: file.size,
            total_chunks: Math.ceil(file.size / CHUNK_SIZE),
            mime_type: file.type || 'application/octet-stream',
            code: code || '',
            reserved: Boolean(reserved),
            expire_style: params.expire_style,
            expire_value: params.expire_value,
            max_downloads: params.max_downloads
          })
        }).then(function (s) {
          if (!s || !s.upload_id) throw new Error('初始化失败');
          handle = s.upload_id;
          savePending(storeKey, handle);
          var session = normalizeChunkSession(s, false);
          if (!session.total_chunks) throw new Error('初始化失败');
          return session;
        });
      }

      function resumeSession() {
        var saved = loadPending(storeKey);
        if (!saved) return Promise.resolve(null);
        return fetchJson('/api/upload/chunk/status/' + encodeURIComponent(saved.upload_id)).then(function (st) {
          if (!st || st.upload_id !== saved.upload_id) throw new Error('上传任务已失效');
          var session = normalizeChunkSession(st, true);
          if (!session.total_chunks || session.total_chunks !== Math.ceil(file.size / session.chunk_size)) {
            throw new Error('上传任务参数不一致');
          }
          handle = session.upload_id;
          return session;
        }).catch(function (e) {
          if (e && e.status === 404) { dropPending(storeKey); return null; }
          throw e;
        });
      }

      return resumeSession().then(function (session) {
        return session || initSession();
      }).then(function (s) {
        var got = {};
        (s.received || []).forEach(function (n) { got[n] = true; });
        var todo = [];
        var base = 0;
        for (var n = 0; n < s.total_chunks; n++) {
          var start = n * s.chunk_size;
          var len = Math.min(start + s.chunk_size, file.size) - start;
          if (got[n]) base += len;
          else todo.push(n);
        }
        return runPartPool(s, file, todo, base, onProgress).then(function () {
          return fetchJson('/api/upload/chunk/complete/' + encodeURIComponent(handle), { method: 'POST' })
            .then(function (r) {
              dropPending(storeKey);
              return r;
            });
        });
      }).catch(function (e) {
        var status = e && e.status;
        if (status === 404) dropPending(storeKey);
        if (handle && status >= 400 && status < 500 && status !== 408 && status !== 409 && status !== 429) {
          dropPending(storeKey);
          return fetchJson('/api/upload/chunk/abort/' + encodeURIComponent(handle), { method: 'POST' })
            .catch(function () {})
            .then(function () { throw e; });
        }
        throw e;
      });
    }

    var thumbJobs = {};
    function thumbJobKey(file) {
      return file.name + '|' + file.size + '|' + (file.lastModified || 0);
    }
    function prepareThumb(file) {
      var key = thumbJobKey(file);
      if (thumbJobs[key]) return thumbJobs[key];
      if (!/^image\\//.test(file.type || '')) {
        thumbJobs[key] = Promise.resolve(null);
        return thumbJobs[key];
      }
      thumbJobs[key] = new Promise(function (resolve) {
        var url = URL.createObjectURL(file);
        var img = new Image();
        img.onload = function () {
          var maxEdge = 720;
          var scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
          var w = Math.max(1, Math.round(img.width * scale));
          var h = Math.max(1, Math.round(img.height * scale));
          var canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          var ctx = canvas.getContext('2d');
          if (!ctx) { URL.revokeObjectURL(url); resolve(null); return; }
          ctx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
          canvas.toBlob(function (blob) {
            resolve(blob && blob.size <= MAX_THUMB_BYTES ? blob : null);
          }, 'image/webp', 0.72);
        };
        img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
        img.src = url;
      });
      return thumbJobs[key];
    }
    function uploadThumb(file, code) {
      var job = thumbJobs[thumbJobKey(file)];
      if (!job) return;
      job.then(function (blob) {
        if (!blob) return;
        var url = '/api/thumb/' + encodeURIComponent(code);
        if (blob.size <= ${KEEPALIVE_MAX_BYTES}) {
          fetch(url, { method: 'POST', body: blob, keepalive: true }).catch(function () {});
        } else {
          fetch(url, { method: 'POST', body: blob }).catch(function () {});
        }
      }).catch(function () {});
    }

    function sendOne(file, params, code, onProgress, reserved) {
      if (file.size > CHUNK_THRESHOLD) return chunkUpload(file, params, code, onProgress, reserved);
      var net = transferNetwork();
      return uploadOne(file, params, code, onProgress, reserved, uploadMaxAttempts(net));
    }

    function handleUpload(e) {
      e.preventDefault();
      if (!pendingFiles.length) { notice('请先选择文件'); return false; }
      if (reportOverLimit()) return false;
      notice('');

      var btn = document.getElementById('submitBtn');
      var wrap = document.getElementById('uploadProgress');
      var bar = document.getElementById('uploadProgressBar');
      var status = document.getElementById('uploadStatus');
      var meta = document.getElementById('uploadMeta');
      var hiddenCode = document.getElementById('fileCode');
      var custom = hiddenCode ? hiddenCode.value.trim() : '';
      var files = pendingFiles.slice();
      var params = uploadParams();

      btn.disabled = true;
      btn.textContent = '上传中…';
      wrap.style.display = 'block';
      meta.hidden = false;

      var token = turnstileToken();
      var codesPromise;
      if (files.length > 1) {
        if (custom) notice('多文件上传时忽略自定义取件码');
        codesPromise = fetchJson('/api/codes/' + files.length)
          .then(function (r) { return r.codes; })
          .catch(function () { return files.map(function () { return ''; }); });
      } else {
        codesPromise = Promise.resolve([custom]);
      }

      codesPromise
        .then(function (codes) {
          var results = [];
          var chain = Promise.resolve();
          files.forEach(function (file, idx) {
            chain = chain.then(function () {
              btn.textContent = '上传中 ' + (idx + 1) + '/' + files.length + '…';
              var meter = speedMeter();
              return sendOne(file, params, codes[idx] || '', function (loaded, total, extra) {
                var pct = total ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
                var sp = meter(loaded);
                bar.style.width = pct + '%';
                status.style.display = 'block';
                status.textContent = '第 ' + (idx + 1) + '/' + files.length + ' 个：' + pct + '%' + (sp ? ' · ' + sp : '') + (extra ? ' · ' + extra : '');
                meta.textContent = fmtBytes(loaded) + ' / ' + fmtBytes(total);
              }, files.length > 1).then(function (data) {
                results.push(data);
                uploadThumb(file, data.code);
                return data;
              });
            });
          });
          return chain.then(function () { return results; });
        })
        .then(function (results) {
          if (results.length === 1) {
            status.textContent = '上传完成，跳转中…';
            window.location.href = '/r/' + results[0].code;
            return;
          }
          bar.style.width = '100%';
          status.textContent = '全部完成：' + results.length + ' 个文件';
          meta.hidden = true;
          var box = document.getElementById('fileList');
          box.textContent = '';
          results.forEach(function (r) {
            var a = document.createElement('a');
            a.className = 'batch-link';
            a.href = '/r/' + r.code;
            a.textContent = r.code + ' · ' + r.filename;
            box.appendChild(a);
          });
          btn.disabled = false;
          btn.textContent = SEND_LABEL;
        })
        .catch(function (err) {
          btn.disabled = false;
          btn.textContent = SEND_LABEL;
          wrap.style.display = 'none';
          meta.hidden = true;
          status.textContent = '上传中断';
          notice((err && err.message) || '上传失败');
        });
      return false;
    }

    function updateTextBytes(el) {
      var out = document.getElementById('textBytes');
      if (out) out.textContent = fmtBytes(new TextEncoder().encode(el.value).length);
    }

    function prepareTextSubmit(e) {
      var el = document.getElementById('textTurnstileToken');
      if (el) el.value = turnstileToken();
      var el = document.getElementById('textInput');
      var bytes = el ? new TextEncoder().encode(el.value).length : 0;
      if (bytes > MAX_TEXT_BYTES) {
        e.preventDefault();
        alert('文本过长，最大支持 ' + (MAX_TEXT_BYTES / 1024) + 'KB（当前 ' + fmtBytes(bytes) + '）');
        return false;
      }
      var b = document.getElementById('textSubmitBtn');
      if (b) { b.disabled = true; b.textContent = '保存中…'; }
      return true;
    }

    window.addEventListener('pageshow', function () {
      var b = document.getElementById('textSubmitBtn');
      if (b) { b.disabled = false; b.textContent = SEND_LABEL; }
      var ub = document.getElementById('submitBtn');
      if (ub) { ub.disabled = false; ub.textContent = SEND_LABEL; }
      var wrap = document.getElementById('uploadProgress');
      if (wrap) wrap.style.display = 'none';
      var bar = document.getElementById('uploadProgressBar');
      if (bar) bar.style.width = '0%';
      var meta = document.getElementById('uploadMeta');
      if (meta) meta.hidden = true;
      var status = document.getElementById('uploadStatus');
      if (status) status.textContent = '';
    });

    document.addEventListener('DOMContentLoaded', function () {
      initDropZone();
      bindExpire('fileExpireValue', 'fileExpireStyle', 'fileMaxDownloads');
      bindExpire('textExpireValue', 'textExpireStyle', 'textMaxDownloads');
      if (/[?&]send=1/.test(location.search)) {
        var dz = document.getElementById('dropZone');
        if (dz) { dz.scrollIntoView({ block: 'center' }); dz.focus(); }
      }
    });
`;

export const CODE_GROUPS_SCRIPT = `

    function codeGroupBoxes(group) {
      return Array.prototype.slice.call(group.querySelectorAll('.code-box'));
    }

    function syncCodeGroup(group) {
      var boxes = codeGroupBoxes(group);
      var hidden = document.getElementById(group.getAttribute('data-code-target'));
      if (!hidden) return;
      hidden.value = boxes.map(function (b) { return b.value; }).join('');
      boxes.forEach(function (b) { b.classList.toggle('filled', !!b.value); });
      autoSubmitPickup(group, hidden.value);
    }

    function fillCodeBoxes(group, digits, start) {
      var boxes = codeGroupBoxes(group);
      var text = String(digits || '').replace(/\\D/g, '').slice(0, boxes.length);
      if (!text) return;
      var from = text.length >= boxes.length ? 0 : Math.max(0, start || 0);
      if (from + text.length > boxes.length) from = Math.max(0, boxes.length - text.length);
      for (var j = 0; j < text.length; j++) boxes[from + j].value = text[j];
      var focusIndex = Math.min(from + text.length, boxes.length - 1);
      if (boxes[focusIndex]) boxes[focusIndex].focus();
      syncCodeGroup(group);
    }

    function autoSubmitPickup(group, value) {
      if (!group.hasAttribute('data-autosubmit') || !/^\\d{5}$/.test(value)) return;
      var form = group.closest('form');
      if (!form || form.dataset.submitting === '1') return;
      form.dataset.submitting = '1';
      group.classList.add('is-complete');
      setTimeout(function () {
        if (typeof form.requestSubmit === 'function') form.requestSubmit();
        else form.submit();
      }, 220);
    }

    function initCodeGroups() {
      document.querySelectorAll('.code-boxes[data-code-target]').forEach(function (group) {
        if (group.getAttribute('data-code-ready') === '1') return;
        group.setAttribute('data-code-ready', '1');
        var boxes = codeGroupBoxes(group);
        boxes.forEach(function (b, i) {
          b.addEventListener('input', function () {
            var digits = (b.value || '').replace(/\\D/g, '');
            if (digits.length > 1) {
              b.value = '';
              fillCodeBoxes(group, digits, i);
              return;
            }
            b.value = digits.slice(-1);
            if (b.value && i < boxes.length - 1) boxes[i + 1].focus();
            syncCodeGroup(group);
          });
          b.addEventListener('keydown', function (e) {
            if (/^[0-9]$/.test(e.key) && b.value) {
              e.preventDefault();
              b.value = e.key;
              if (i < boxes.length - 1) boxes[i + 1].focus();
              syncCodeGroup(group);
              return;
            }
            if (e.key === 'Backspace' && !b.value && i > 0) {
              e.preventDefault();
              boxes[i - 1].value = '';
              boxes[i - 1].focus();
              syncCodeGroup(group);
            } else if (e.key === 'ArrowLeft' && i > 0) boxes[i - 1].focus();
            else if (e.key === 'ArrowRight' && i < boxes.length - 1) boxes[i + 1].focus();
          });
          b.addEventListener('paste', function (e) {
            var raw = (e.clipboardData || window.clipboardData).getData('text') || '';
            var text = raw.replace(/\\D/g, '').slice(0, boxes.length);
            if (!text) return;
            e.preventDefault();
            fillCodeBoxes(group, text, i);
          });
        });
      });
    }

    function submitPickup(e) {
      var hidden = document.getElementById('pickupCode');
      if (!hidden || !/^\\d{5}$/.test(hidden.value)) {
        e.preventDefault();
        var boxes = document.querySelectorAll('#pickupBoxes .code-box');
        for (var i = 0; i < boxes.length; i++) {
          if (!boxes[i].value) { boxes[i].focus(); break; }
        }
        return false;
      }
      return true;
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initCodeGroups);
    else initCodeGroups();
  ;
`;

export const HOME_JS = `${HOME_SCRIPT}\n${CODE_GROUPS_SCRIPT}`;
