/* ============================================================
   Z LAB — UX module (shared asset, item 19)
   Items: 4 mobile hero + «ابدأ الآن» · 8 PWA (manifest + SW +
   install prompt) · 10 accessibility/display toggles ·
   20 Cairo font.
   ONE shared file for hub + all labs — do NOT inline copies
   into pages (copies drift). Reference it relatively, e.g.
     hub        labs/index.html        <script src="../zlab-ux.js?v=1" defer></script>
     lab        labs/<lab>/index.html  <script src="../../zlab-ux.js?v=1" defer></script>
     model      labs/<lab>/models/*.   <script src="../../../zlab-ux.js?v=1" defer></script>
     circuit    index.html (root)      <script src="zlab-ux.js?v=1" defer></script>
   Put it in <head> (defer) so saved display prefs apply before
   first paint. Bump ?v= on every change (cache-busting; see
   perf-budget.md for cache-header notes).
   Path detection: script src first, pathname fallback, so the
   file also works if pasted inline during testing.
   NOTE: labs/sw.js can only control pages under labs/ — the
   root circuit page gets font/toggles/manifest link but no SW
   control (browser scope rule, not a bug).
   ============================================================ */
(function () {
  'use strict';
  if (window.__zlabUx) return; window.__zlabUx = true;

  /* ---------- locate labs/ base ---------- */
  var path = location.pathname;
  var labsBase = null; // absolute path of labs/ dir, e.g. /-mrzkey-server-/labs/
  try {
    var src = document.currentScript && document.currentScript.src;
    if (src) labsBase = new URL('labs/', src).pathname;
  } catch (e) {}
  if (!labsBase) {
    var i = path.indexOf('/labs/');
    if (i >= 0) labsBase = path.slice(0, i + 6);
    else labsBase = path.replace(/[^/]*$/, '') + 'labs/'; // root circuit page
  }
  var inLabs = path.indexOf(labsBase) === 0;
  var isHub = inLabs && (path === labsBase || path === labsBase + 'index.html');

  /* ---------- 20) Cairo font (display=swap) ---------- */
  var head = document.head || document.documentElement;
  function link(rel, href, extra) {
    var l = document.createElement('link');
    l.rel = rel; l.href = href;
    if (extra) for (var k in extra) l.setAttribute(k, extra[k]);
    head.appendChild(l); return l;
  }
  if (!document.querySelector('link[href*="fonts.googleapis.com"]')) {
    link('preconnect', 'https://fonts.googleapis.com');
    link('preconnect', 'https://fonts.gstatic.com', { crossorigin: '' });
    link('stylesheet',
      'https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap');
  }

  /* ---------- 8) manifest + theme ---------- */
  if (!document.querySelector('link[rel="manifest"]'))
    link('manifest', labsBase + 'manifest.webmanifest');
  if (!document.querySelector('meta[name="theme-color"]')) {
    var tc = document.createElement('meta');
    tc.name = 'theme-color'; tc.content = '#060d1f'; head.appendChild(tc);
  }

  /* ---------- 10) saved prefs, applied immediately ---------- */
  var KEY = 'zlab-ux';
  var prefs = { font: 'm', contrast: false, light: false, installOff: false };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) {} }
  function applyPrefs() {
    var h = document.documentElement;
    h.setAttribute('data-zux-font', prefs.font);
    h.classList.toggle('zux-contrast', !!prefs.contrast);
    h.classList.toggle('zux-light', !!prefs.light);
  }
  applyPrefs();

  /* ---------- styles ---------- */
  var css = document.createElement('style');
  css.id = 'zlab-ux-css';
  css.textContent = [
    /* 20 font stack override (keeps Gochi Hand signature: it sets its own family) */
    'body{font-family:"Cairo","Segoe UI",Tahoma,system-ui,-apple-system,"Noto Kufi Arabic",Arial,sans-serif}',
    'button,input,select,textarea{font-family:inherit}',

    /* 10 font size: root rem + zoom (pages are px-based, rem alone would not move them) */
    'html[data-zux-font="s"]{font-size:14px} html[data-zux-font="s"] body{zoom:.92}',
    'html[data-zux-font="m"]{font-size:16px}',
    'html[data-zux-font="l"]{font-size:18.5px} html[data-zux-font="l"] body{zoom:1.12}',

    /* 10 high contrast: variable overrides + stronger lines/links */
    'html.zux-contrast{--ink:#ffffff;--text:#ffffff;--muted:#dbe7ff;--faint:#bcd0f2;',
    '  --gold:#ffd873;--gold2:#ffeeb0;--line:rgba(255,216,115,.65);--line2:rgba(255,255,255,.38)}',
    'html.zux-contrast a{text-decoration:underline;text-underline-offset:3px}',
    'html.zux-contrast .card,html.zux-contrast .soon{border-width:2px}',

    /* 10 light mode: variable overrides. Canvas/SVG stages keep their own
       colours (dark islands) — QA each lab before ever making this default. */
    'html.zux-light{--bg:#eef2fa;--bg2:#e2e9f6;--card:rgba(255,255,255,.88);',
    '  --card1:#ffffff;--card2:#eef2fa;--ink:#12203d;--text:#12203d;',
    '  --muted:#3c4f73;--faint:#5a6f92;--gold:#9a741f;--gold2:#7a5a12;--gold3:#7a5a12;',
    '  --line:rgba(154,116,31,.45);--line2:rgba(18,32,61,.18)}',
    'html.zux-light body{background:linear-gradient(180deg,var(--bg2),var(--bg) 340px)!important;color:var(--ink)}',
    'html.zux-light body::before{opacity:.18}',
    'html.zux-light .card,html.zux-light .soon{background:rgba(255,255,255,.88)}',
    'html.zux-light h1{background:linear-gradient(180deg,#12203d,#7a5a12 70%,#9a741f);',
    '  -webkit-background-clip:text;background-clip:text}',
    'html.zux-light.zux-contrast{--ink:#000;--text:#000;--muted:#1c2c4a;--faint:#2c3f63;',
    '  --gold:#6e5208;--gold2:#5c4406;--line:rgba(110,82,8,.7);--line2:rgba(0,0,0,.4)}',

    /* settings button + panel */
    '.zux-btn{position:fixed;inset-inline-end:14px;bottom:calc(14px + env(safe-area-inset-bottom));',
    '  z-index:99993;width:52px;height:52px;border-radius:50%;border:1.5px solid rgba(217,180,91,.6);',
    '  background:rgba(7,17,38,.94);color:#f3da8f;font-size:17px;font-weight:900;cursor:pointer;',
    '  box-shadow:0 10px 26px rgba(0,0,0,.45);font-family:inherit}',
    '.zux-btn:active{transform:scale(.95)}',
    'html.zux-light .zux-btn{background:#fff;color:#7a5a12}',
    '.zux-panel{position:fixed;inset-inline-end:14px;z-index:99994;width:min(300px,calc(100vw - 28px));',
    '  bottom:calc(76px + env(safe-area-inset-bottom));border-radius:20px;padding:16px;',
    '  background:rgba(8,20,44,.97);border:1.5px solid rgba(217,180,91,.5);color:#f6f0dd;',
    '  box-shadow:0 24px 54px rgba(0,0,0,.55);direction:rtl;display:none}',
    '.zux-panel.open{display:block}',
    'html.zux-light .zux-panel{background:#fff;color:#12203d}',
    '.zux-panel h2{font-size:16px;margin:0 0 12px;color:#f3da8f}',
    'html.zux-light .zux-panel h2{color:#7a5a12}',
    '.zux-row{display:flex;align-items:center;justify-content:space-between;gap:10px;',
    '  padding:9px 0;border-top:1px solid rgba(255,255,255,.09);font-size:15px;font-weight:700}',
    'html.zux-light .zux-row{border-top-color:rgba(18,32,61,.12)}',
    '.zux-seg{display:flex;gap:6px}',
    '.zux-seg button,.zux-tog{min-width:46px;min-height:44px;padding:8px 12px;border-radius:12px;',
    '  border:1.5px solid rgba(217,180,91,.5);background:rgba(255,255,255,.05);color:inherit;',
    '  font-family:inherit;font-size:15px;font-weight:800;cursor:pointer}',
    '.zux-seg button.on,.zux-tog.on{background:linear-gradient(180deg,#f3da8f,#d9b45b);color:#241a04;border-color:transparent}',
    '.zux-install{display:none;width:100%;margin-top:12px;min-height:50px;border:0;border-radius:14px;',
    '  background:linear-gradient(180deg,#f3da8f,#d9b45b 55%,#bd923a);color:#241a04;',
    '  font-family:inherit;font-size:16px;font-weight:900;cursor:pointer}',
    '.zux-install.show{display:block}',

    /* 8 install banner (once, dismissible, persisted) */
    '.zux-banner{position:fixed;inset-inline:14px;bottom:calc(14px + env(safe-area-inset-bottom));',
    '  z-index:99995;display:none;align-items:center;gap:12px;padding:14px 16px;border-radius:18px;',
    '  background:rgba(8,20,44,.97);border:1.5px solid rgba(217,180,91,.55);color:#f6f0dd;',
    '  box-shadow:0 24px 54px rgba(0,0,0,.55);direction:rtl}',
    '.zux-banner.show{display:flex}',
    '.zux-banner p{flex:1;margin:0;font-size:14.5px;line-height:1.7;font-weight:700}',
    '.zux-banner .go{min-height:46px;padding:10px 18px;border:0;border-radius:12px;cursor:pointer;',
    '  background:linear-gradient(180deg,#f3da8f,#d9b45b);color:#241a04;font-family:inherit;',
    '  font-size:15px;font-weight:900}',
    '.zux-banner .x{min-width:44px;min-height:44px;border:0;border-radius:12px;cursor:pointer;',
    '  background:rgba(255,255,255,.07);color:inherit;font-size:16px;font-family:inherit}',

    /* 4 mobile hero shrink + sticky start CTA (hub only, ≤560px) */
    '.zux-start{display:none}',
    '@media(max-width:560px){',
    '  .hero{padding-top:26px!important}',
    '  .logo-wrap{width:84px!important;height:84px!important;margin-bottom:12px!important}',
    '  .logo{width:84px!important;height:84px!important}',
    '  .hero h1 .zlab{font-size:40px!important;letter-spacing:2px}',
    '  .hero h1{font-size:24px}',
    '  .sig{font-size:22px!important;margin-top:6px!important}',
    '  .tagline{font-size:15px;margin-top:10px}',
    '  .stats{margin-top:16px} .stat{font-size:12.5px;padding:7px 12px}',
    '  .cine-panel{margin-top:16px}',
    '  body.zux-hub{padding-bottom:calc(84px + env(safe-area-inset-bottom))}',
    '  body.zux-hub .zux-btn{bottom:calc(88px + env(safe-area-inset-bottom))}',
    '  body.zux-hub .zux-panel{bottom:calc(150px + env(safe-area-inset-bottom))}',
    '  .zux-start{position:fixed;inset-inline:14px;z-index:99992;',
    '    bottom:calc(12px + env(safe-area-inset-bottom));display:flex;align-items:center;',
    '    justify-content:center;gap:10px;min-height:58px;border-radius:17px;text-decoration:none;',
    '    font-size:18px;font-weight:900;color:#241a04;',
    '    background:linear-gradient(180deg,#f3da8f,#d9b45b 55%,#bd923a);',
    '    box-shadow:0 14px 32px rgba(217,180,91,.4),0 10px 26px rgba(0,0,0,.45);',
    '    transition:opacity .25s ease,transform .25s ease}',
    '  .zux-start.hide{opacity:0;pointer-events:none;transform:translateY(14px)}',
    '  .zux-start:active{transform:scale(.98)}',
    '}',
    '#zux-labs{scroll-margin-top:76px}',
    '@media(prefers-reduced-motion:reduce){.zux-start{transition:none}html{scroll-behavior:auto}}'
  ].join('\n');
  head.appendChild(css);

  /* ---------- 8) service worker (labs/ scope only) ---------- */
  if (inLabs && 'serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register(labsBase + 'sw.js', { scope: labsBase })
        .catch(function () { /* offline is a bonus, never break the lab */ });
    });
  }

  /* ---------- UI (settings, install, hub CTA) ---------- */
  var deferredPrompt = null;
  function build() {
    if (!document.body) return;

    var btn = document.createElement('button');
    btn.className = 'zux-btn'; btn.type = 'button';
    btn.textContent = 'Aa';
    btn.setAttribute('aria-label', 'إعدادات العرض: حجم الخط والتباين والوضع الفاتح');
    btn.setAttribute('aria-expanded', 'false');

    var panel = document.createElement('div');
    panel.className = 'zux-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'إعدادات العرض');
    panel.innerHTML =
      '<h2>⚙️ إعدادات العرض</h2>' +
      '<div class="zux-row"><span>حجم الخط</span><div class="zux-seg" role="group" aria-label="حجم الخط">' +
      '<button type="button" data-font="s" aria-label="خط أصغر">A−</button>' +
      '<button type="button" data-font="m" aria-label="خط عادي">A</button>' +
      '<button type="button" data-font="l" aria-label="خط أكبر">A+</button></div></div>' +
      '<div class="zux-row"><span>تباين عالٍ</span>' +
      '<button type="button" class="zux-tog" data-tog="contrast" aria-pressed="false">تشغيل</button></div>' +
      '<div class="zux-row"><span>الوضع الفاتح ☀️</span>' +
      '<button type="button" class="zux-tog" data-tog="light" aria-pressed="false">تشغيل</button></div>' +
      '<button type="button" class="zux-install">📲 ثبّت Z LAB على موبايلك</button>';

    var banner = document.createElement('div');
    banner.className = 'zux-banner';
    banner.innerHTML =
      '<p>📲 ثبّت <b>Z LAB</b> على شاشتك الرئيسية وافتح المعامل من غير نت.</p>' +
      '<button type="button" class="go">تثبيت</button>' +
      '<button type="button" class="x" aria-label="إغلاق">✕</button>';

    document.body.appendChild(btn);
    document.body.appendChild(panel);
    document.body.appendChild(banner);

    function sync() {
      panel.querySelectorAll('[data-font]').forEach(function (b) {
        b.classList.toggle('on', b.getAttribute('data-font') === prefs.font);
        b.setAttribute('aria-pressed', b.getAttribute('data-font') === prefs.font);
      });
      panel.querySelectorAll('[data-tog]').forEach(function (b) {
        var on = !!prefs[b.getAttribute('data-tog')];
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on);
        b.textContent = on ? 'إيقاف' : 'تشغيل';
      });
      panel.querySelector('.zux-install').classList.toggle('show', !!deferredPrompt);
    }
    sync();

    btn.addEventListener('click', function () {
      var open = panel.classList.toggle('open');
      btn.setAttribute('aria-expanded', open);
    });
    document.addEventListener('click', function (e) {
      if (panel.classList.contains('open') &&
          !panel.contains(e.target) && e.target !== btn) {
        panel.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
      }
    });
    panel.querySelectorAll('[data-font]').forEach(function (b) {
      b.addEventListener('click', function () {
        prefs.font = b.getAttribute('data-font'); save(); applyPrefs(); sync();
      });
    });
    panel.querySelectorAll('[data-tog]').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-tog');
        prefs[k] = !prefs[k]; save(); applyPrefs(); sync();
      });
    });

    /* install prompt: banner once (dismiss persisted) + panel button always */
    function doInstall() {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function () {
        deferredPrompt = null;
        banner.classList.remove('show'); sync();
      });
    }
    panel.querySelector('.zux-install').addEventListener('click', doInstall);
    banner.querySelector('.go').addEventListener('click', doInstall);
    banner.querySelector('.x').addEventListener('click', function () {
      prefs.installOff = true; save();
      banner.classList.remove('show');
    });
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredPrompt = e; sync();
      if (!prefs.installOff) banner.classList.add('show');
    });
    window.addEventListener('appinstalled', function () {
      deferredPrompt = null;
      banner.classList.remove('show'); sync();
    });

    /* 4) hub sticky «ابدأ الآن» → labs section; hides once reached */
    if (isHub) {
      document.body.classList.add('zux-hub');
      var labsSec = document.querySelector('.sec') ||
                    document.getElementById('zlFind');
      if (labsSec) {
        if (!labsSec.id) labsSec.id = 'zux-labs';
        var cta = document.createElement('a');
        cta.className = 'zux-start';
        cta.href = '#' + labsSec.id;
        cta.innerHTML = 'ابدأ الآن <span aria-hidden="true">←</span>';
        cta.setAttribute('aria-label', 'ابدأ الآن — انزل لقسم المعامل');
        document.body.appendChild(cta);
        if ('IntersectionObserver' in window) {
          new IntersectionObserver(function (en) {
            cta.classList.toggle('hide', en[0].isIntersecting ||
              en[0].boundingClientRect.top < 0);
          }, { threshold: 0.08 }).observe(labsSec);
        }
      }
    }
  }
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', build);
  else build();
})();
