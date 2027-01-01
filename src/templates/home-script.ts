import { MAX_TEXT_BYTES } from '../utils';

const HOME_SCRIPT = `
    var CFG = window.__fcb || {};
    var MAX_TEXT_BYTES = CFG.maxTextBytes || ${MAX_TEXT_BYTES};
    var SEND_LABEL = '发件并获取取件码';
    var pendingFiles = [];
    var thumbJobs = {};

    function fmtBytes(n) {
      if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB';
      if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
      if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
      return n + ' B';
    }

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
        chip.appendChild(name);
        chip.appendChild(size);
        chip.appendChild(rm);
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
        expire_value: value && value.value ? value.value : '7',
        max_downloads: max && max.value ? max.value : '-1'
      };
    }

    function turnstileToken() {
      return window.turnstile && window.turnstile.getResponse ? window.turnstile.getResponse() : '';
    }

    function jsonFetch(url, init, timeoutMs) {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || 30000);
      init = Object.assign({}, init || {}, { signal: ctrl.signal });
      return fetch(url, init).then(function (res) {
        return res.text().then(function (text) {
          clearTimeout(timer);
          var data = null;
          try { data = JSON.parse(text); } catch (e) {}
          if (res.ok && data) return data;
          var err = new Error((data && (data.error || data.msg)) || ('请求失败（HTTP ' + res.status + '）'));
          err.status = res.status;
          throw err;
        });
      }, function (err) {
        clearTimeout(timer);
        var e = new Error('网络错误');
        e.network = true;
        throw e;
      });
    }

    function netProfile() {
      var c = navigator.connection || {};
      var narrow = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
      var mobile = narrow || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || '');
      var slow = c.saveData || /(^|-)2g$|^3g$/.test(c.effectiveType || '');
      return { mobile: mobile, slow: slow, start: slow ? 1 : mobile ? 2 : 3, max: 4 };
    }

    function xhrRequest(method, url, body, headers, onProgress) {
      return new Promise(function (resolve, reject) {
        var xhr = new XMLHttpRequest();
        var done = false;
        var stallTimer = null;
        function finish() {
          if (done) return false;
          done = true;
          if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
          return true;
        }
        function touch() {
          if (done) return;
          if (stallTimer) clearTimeout(stallTimer);
          stallTimer = setTimeout(function () {
            if (!finish()) return;
            try { xhr.abort(); } catch (e) {}
            var err = new Error('上传停滞，正在重试');
            err.network = true;
            reject(err);
          }, 30000);
        }
        xhr.open(method, url, true);
        xhr.timeout = 300000;
        Object.keys(headers || {}).forEach(function (k) {
          if (headers[k]) xhr.setRequestHeader(k, headers[k]);
        });
        if (xhr.upload) {
          xhr.upload.onprogress = function (e) {
            touch();
            if (onProgress && e.lengthComputable) onProgress(e.loaded, e.total);
          };
        }
        xhr.onprogress = touch;
        xhr.onload = function () {
          if (!finish()) return;
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve({ text: xhr.responseText, etag: xhr.getResponseHeader('ETag') || '' });
            return;
          }
          var msg = '上传失败（HTTP ' + xhr.status + '）';
          try {
            var data = JSON.parse(xhr.responseText);
            if (data && (data.error || data.msg)) msg = data.error || data.msg;
          } catch (e) {}
          var err = new Error(msg);
          err.status = xhr.status;
          reject(err);
        };
        xhr.onerror = function () {
          if (!finish()) return;
          var err = new Error('上传网络错误');
          err.network = true;
          reject(err);
        };
        xhr.ontimeout = function () {
          if (!finish()) return;
          var err = new Error('上传超时');
          err.network = true;
          reject(err);
        };
        xhr.onabort = function () {
          if (!finish()) return;
          var err = new Error('上传已中断');
          err.network = true;
          reject(err);
        };
        touch();
        xhr.send(body);
      });
    }

    function withRetry(fn, attempts) {
      var max = attempts || 3;
      function run(n) {
        return fn().catch(function (err) {
          var retryable = err && (err.network || !err.status || err.status >= 500 || err.status === 408 || err.status === 429);
          if (!retryable || n + 1 >= max) throw err;
          return new Promise(function (resolve) { setTimeout(resolve, 400 * (n + 1)); }).then(function () {
            return run(n + 1);
          });
        });
      }
      return run(0);
    }

    function runPool(items, sizeOf, worker, lanes) {
      var index = 0;
      var active = 0;
      var limit = lanes.start || 3;
      var max = lanes.max || 4;
      var results = new Array(items.length);
      var settled = false;
      return new Promise(function (resolve, reject) {
        function pump() {
          if (settled) return;
          while (active < limit && index < items.length) {
            (function (i) {
              active += 1;
              var started = Date.now();
              Promise.resolve(worker(items[i], i)).then(function (value) {
                active -= 1;
                results[i] = value;
                var ms = Date.now() - started;
                var bytes = sizeOf(items[i]);
                if (ms > 0 && bytes > 0) {
                  var bps = bytes / (ms / 1000);
                  if (bps >= 1.2 * 1048576 && limit < max) limit += 1;
                  else if (bps < 120 * 1024 && limit > 1) limit -= 1;
                }
                pump();
              }, function (err) {
                settled = true;
                reject(err);
              });
            })(index++);
          }
          if (index >= items.length && active === 0) {
            settled = true;
            resolve(results);
          }
        }
        pump();
      });
    }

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
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          if (!ctx) { URL.revokeObjectURL(url); resolve(null); return; }
          ctx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
          canvas.toBlob(function (blob) {
            resolve(blob && blob.size <= 131072 ? blob : null);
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
        var opts = { method: 'POST', body: blob };
        if (blob.size <= 61440) opts.keepalive = true;
        fetch('/api/thumb/' + encodeURIComponent(code), opts).catch(function () {});
      }).catch(function () {});
    }

    function uploadFile(file, params, customCode, onProgress) {
      var token = turnstileToken();
      var profile = netProfile();
      var attempts = profile.slow ? 4 : 3;
      var lanes = { start: profile.start, max: profile.max };
      return jsonFetch('/api/uploads/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          size: file.size,
          mime: file.type || 'application/octet-stream',
          expire_style: params.expire_style,
          expire_value: params.expire_value,
          max_downloads: params.max_downloads,
          code: customCode || '',
          turnstile: token
        })
      }).then(function (plan) {
        var uploadId = plan.uploadId;
        var completeBody = {};
        var chain = Promise.resolve();
        if (plan.storage === 'oss' && plan.mode === 'single') {
          chain = withRetry(function () {
            return xhrRequest('PUT', plan.uploadUrl, file, {}, onProgress);
          }, attempts);
        } else if (plan.storage === 'oss' && plan.mode === 'multipart') {
          var parts = plan.parts || [];
          var total = plan.totalParts;
          var partSize = plan.partSize;
          var loaded = new Array(total).fill(0);
          var report = function () {
            var sum = 0;
            for (var j = 0; j < loaded.length; j++) sum += loaded[j] || 0;
            onProgress(sum, file.size);
          };
          chain = runPool(parts, function (part) {
            var start = (part.partNumber - 1) * partSize;
            return Math.min(file.size, start + partSize) - start;
          }, function (part) {
            var start = (part.partNumber - 1) * partSize;
            var blob = file.slice(start, Math.min(file.size, start + partSize));
            return withRetry(function () {
              return xhrRequest('PUT', part.url, blob, {}, function (l) {
                loaded[part.partNumber - 1] = l;
                report();
              });
            }, attempts).then(function (res) {
              var etag = (res.etag || '').replace(/^"|"$/g, '');
              if (!etag) throw new Error('分片缺少 ETag');
              loaded[part.partNumber - 1] = blob.size;
              report();
              return { partNumber: part.partNumber, etag: etag };
            });
          }, lanes).then(function (done) {
            completeBody = { parts: done };
          });
        } else {
          var indices = [];
          for (var i = 0; i < plan.totalParts; i++) indices.push(i);
          var r2Loaded = new Array(plan.totalParts).fill(0);
          var r2Report = function () {
            var sum = 0;
            for (var j = 0; j < r2Loaded.length; j++) sum += r2Loaded[j] || 0;
            onProgress(sum, file.size);
          };
          chain = runPool(indices, function (idx) {
            var start = idx * plan.partSize;
            return Math.min(file.size, start + plan.partSize) - start;
          }, function (idx) {
            var start = idx * plan.partSize;
            var blob = file.slice(start, Math.min(file.size, start + plan.partSize));
            return withRetry(function () {
              return xhrRequest('PUT', '/api/uploads/' + encodeURIComponent(uploadId) + '/parts/' + idx, blob, {
                'Content-Type': 'application/octet-stream'
              }, function (l) {
                r2Loaded[idx] = l;
                r2Report();
              });
            }, attempts).then(function (res) {
              var data = null;
              try { data = JSON.parse(res.text); } catch (e) {}
              var etag = data && data.etag ? String(data.etag).replace(/^"|"$/g, '') : '';
              if (!etag) throw new Error('分片缺少 ETag');
              r2Loaded[idx] = blob.size;
              r2Report();
              return { partNumber: idx + 1, etag: etag };
            });
          }, lanes).then(function (done) {
            completeBody = { parts: done };
          });
        }
        return chain.then(function () {
          return jsonFetch('/api/uploads/' + encodeURIComponent(uploadId) + '/complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(completeBody)
          }, 60000);
        }, function (err) {
          fetch('/api/uploads/' + encodeURIComponent(uploadId) + '/abort', { method: 'POST' }).catch(function () {});
          throw err;
        }).then(function (result) {
          uploadThumb(file, result.code);
          return result;
        });
      });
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
      var results = [];
      var chain = Promise.resolve();
      files.forEach(function (file, idx) {
        chain = chain.then(function () {
          btn.textContent = '上传中 ' + (idx + 1) + '/' + files.length + '…';
          bar.style.width = '0%';
          status.style.display = 'block';
          status.textContent = '第 ' + (idx + 1) + '/' + files.length + ' 个：0%';
          meta.textContent = '0 B / ' + fmtBytes(file.size);
          var lastPaint = 0;
          return uploadFile(file, params, files.length === 1 ? custom : '', function (loaded, total) {
            var now = Date.now();
            if (now - lastPaint < 120) return;
            lastPaint = now;
            var pct = total ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
            bar.style.width = pct + '%';
            status.textContent = '第 ' + (idx + 1) + '/' + files.length + ' 个：' + pct + '%';
            meta.textContent = fmtBytes(loaded) + ' / ' + fmtBytes(total);
          }).then(function (res) {
            results.push(res);
          });
        });
      });
      chain.then(function () {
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
      }).catch(function (err) {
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
      var token = document.getElementById('textTurnstileToken');
      if (token) token.value = turnstileToken();
      var input = document.getElementById('textInput');
      var bytes = input ? new TextEncoder().encode(input.value).length : 0;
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
      var tb = document.getElementById('textSubmitBtn');
      if (tb) { tb.disabled = false; tb.textContent = SEND_LABEL; }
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
`;

export const HOME_JS = HOME_SCRIPT;
