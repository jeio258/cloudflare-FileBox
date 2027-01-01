import { escapeHtml } from '../utils';
import { STYLE_MIN } from './style.min';

export const DEFAULT_DESCRIPTION =
  'Cloudflare FileBox：上传文件或文本，生成 5 位取件码，凭取件码下载。';

export function layout(
  title: string,
  content: string,
  wide = false,
  wallpaper = '',
  description = DEFAULT_DESCRIPTION,
  headExtra = '',
): string {
  const footer = `<footer class="footer">
        <a href="/">Cloudflare FileBox</a> · 文件与文本临时分享
        <a href="https://github.com/jeio258/cloudflare-FileBox" target="_blank" rel="noopener" class="github-link">
          <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
          GitHub
        </a>
      </footer>`;
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#f5f5f7" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#101012" media="(prefers-color-scheme: dark)">
  <title>${title}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="icon" href="https://q1.qlogo.cn/g?b=qq&nk=2847495839&s=100">
  <script type="speculationrules">
  {"prefetch":[{"source":"document","where":{"and":[{"href_matches":"/*"},{"not":{"href_matches":"/api/*"}},{"not":{"href_matches":"/admin/logout*"}},{"not":{"href_matches":"/admin/delete/*"}},{"not":{"href_matches":"/admin/cleanup*"}}]},"eagerness":"moderate"}]}
  </script>
  <style>${STYLE_MIN}</style>
  ${headExtra}
  ${wallpaper ? `<style>body.bg-ready{background-image:url("${wallpaper}")}</style>` : ''}
</head>
<body>
  <div class="nav-progress" id="navProgress" aria-hidden="true"></div>
  <div class="container${wide ? ' container-wide' : ''}" id="pageRoot">
    <main>${content}</main>
    ${footer}
  </div>
  <script>
  (function () {
    var custom = ${wallpaper ? 'true' : 'false'};
    var conn = navigator.connection || {};
    var slow = conn.saveData || /(^|-)2g$|^3g$/.test(conn.effectiveType || '');
    var narrow = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
    if (!custom && (narrow || slow)) return;
    function paint() { document.body.classList.add('bg-ready'); }
    if ('requestIdleCallback' in window) requestIdleCallback(paint, { timeout: 2000 });
    else setTimeout(paint, 600);
  })();
  (function () {
    var bar = document.getElementById('navProgress');
    var root = document.getElementById('pageRoot');
    if (!bar || !root) return;
    var navigating = false;
    function start() {
      if (navigating) return;
      navigating = true;
      bar.setAttribute('data-active', '1');
      root.classList.add('is-leaving');
    }
    function finish() {
      navigating = false;
      bar.setAttribute('data-active', '2');
      root.classList.remove('is-leaving');
      setTimeout(function () { bar.removeAttribute('data-active'); }, 260);
    }
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      if (a.target === '_blank' || a.hasAttribute('download')) return;
      var href = a.getAttribute('href') || '';
      if (!href || href.charAt(0) === '#' || /^(mailto|tel|javascript):/i.test(href)) return;
      if (a.origin && a.origin !== location.origin) return;
      start();
    }, true);
    document.addEventListener('submit', function (e) {
      if (e.defaultPrevented) return;
      start();
    }, true);
    window.addEventListener('pageshow', finish);
    window.addEventListener('pagehide', function () { bar.removeAttribute('data-active'); });
  })();
  (function () {
    if (window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) return;
    var seen = {};
    document.addEventListener('mouseover', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      if (a.origin !== location.origin) return;
      var href = a.getAttribute('href') || '';
      if (!href || href.charAt(0) === '#' || href.indexOf('/api/') === 0 || /logout|delete|cleanup/.test(href)) return;
      if (seen[href]) return;
      seen[href] = 1;
      var l = document.createElement('link');
      l.rel = 'prefetch';
      l.as = 'document';
      l.href = href;
      document.head.appendChild(l);
    }, { passive: true });
  })();
  function codeCopy(el, t) {
    navigator.clipboard.writeText(t).then(function () {
      var hint = el.querySelector('.click-hint');
      var target = hint || el.querySelector('span') || el;
      var prev = hint ? '点击复制' : target.textContent;
      target.textContent = '已复制';
      setTimeout(function () { target.textContent = prev; }, 1500);
    });
  }
  </script>
</body>
</html>`;
}
