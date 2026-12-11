/* ============================================================================
   Z LAB — 24h Welcome Premium trial  (MR. Z KEY · Mr. Saleh El-Zoghby)
   ----------------------------------------------------------------------------
   INTEGRATION POINT (discovered in circuit-solver/index.html, do not guess):
     • The ONLY premium gate is localStorage:  premiumOn()  (index.html ~L2444,
       inside the UI IIFE, not exported) returns
           localStorage.getItem('zlabPremium') === '1'
       requirePremium()/syncPremium() and the preset 🔒 chips all read that.
     • A valid activation code (window.CS.validatePremiumCode, exported L1410)
       makes #premiumBtn set localStorage 'zlabPremium'='1' permanently.
   So this module integrates SAFELY by setting that exact same flag for 24h,
   and removing it on expiry ONLY if the grant came from the trial — a real
   code entered during the trial is detected (via CS.validatePremiumCode on
   #premiumBtn click) and recorded as paid, so expiry never revokes it.
   No existing file is edited by this module; add ONE script tag:
       <script src="zlab-welcome.js" defer></script>          (circuit page)
       <script src="../zlab-welcome.js" defer></script>       (labs/* pages)
   Loading order: defer/after-body is fine — if the UI already ran
   syncPremium(), this module mirrors its DOM updates (status text, form
   visibility, 🔒 chips via window.CS.PRESETS/PREMIUM_PRESETS). If loaded
   before the UI script, syncPremium() simply reads the flag itself.
   Standalone surface (works on pages with no premium UI, e.g. labs hub):
       window.ZLabTrialActive : boolean
       window.ZLabTrial = { active, until, remainingMs(), isPremium(),
                            grant(), resetForTest() }
   localStorage keys: zlabTrialStart, zlabTrialUntil, zlabPremiumPaid,
                      zlabPremium (existing gate — trial sets/removes it)
   ============================================================================ */
(function () {
  'use strict';
  var TRIAL_MS = 24 * 60 * 60 * 1000;
  var K_START = 'zlabTrialStart', K_UNTIL = 'zlabTrialUntil',
      K_PAID = 'zlabPremiumPaid', K_GATE = 'zlabPremium';
  var BANNER_ID = 'zlabTrialBanner';

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} }
  function del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function num(k) { var v = parseInt(get(k), 10); return isFinite(v) ? v : 0; }

  /* Paid = code-activated. Either we recorded it, or the gate was already on
     before any trial existed (legacy activation on this device). */
  function isPaid() {
    if (get(K_PAID) === '1') return true;
    if (get(K_GATE) === '1' && !num(K_START)) { set(K_PAID, '1'); return true; }
    return false;
  }
  function trialUntil() { return num(K_UNTIL); }
  function trialActive() { return !isPaid() && trialUntil() > Date.now(); }

  function grant() {
    if (isPaid() || num(K_START)) return false;      /* once per device, ever */
    var now = Date.now();
    set(K_START, now); set(K_UNTIL, now + TRIAL_MS); set(K_GATE, '1');
    return true;
  }
  function expire() {
    if (isPaid()) return;                             /* never revoke a code */
    if (trialUntil() && trialUntil() <= Date.now()) del(K_GATE); /* lock back */
  }

  /* Mirror of index.html syncPremium() DOM effects (that fn is IIFE-private). */
  function syncPremiumUI() {
    var on = get(K_GATE) === '1';
    var st = document.getElementById('premiumStatus');
    var form = document.getElementById('premiumForm');
    if (st) st.textContent = on
      ? (trialActive()
          ? '🎁 بريميوم ترحيبي شغال لمدة ٢٤ ساعة من أول زيارة — كل الأمثلة ووضع الامتحان مفتوحين دلوقتي.'
          : '⭐ البريميوم مفعّل على الجهاز ده — كل الأمثلة ووضع الامتحان مفتوحين.')
      : 'المجاني: المعامل الأساسية والأمثلة البسيطة وبناء أي دائرة وحلها. البريميوم بيفتح: الأمثلة المعقدة، وضع الامتحان، وتصوير الدائرة وتصحيح الحل بخط اليد بالذكاء الاصطناعي.';
    if (form) form.style.display = on ? 'none' : 'flex';
    if (window.CS && CS.PRESETS && CS.PREMIUM_PRESETS) {
      document.querySelectorAll('#presets .chip').forEach(function (ch) {
        var id = ch.getAttribute('data-preset');
        var p = CS.PRESETS.filter(function (x) { return x.id === id; })[0];
        if (p) ch.textContent = p.chip +
          (CS.PREMIUM_PRESETS.indexOf(id) >= 0 && !on ? ' 🔒' : '');
      });
    }
  }

  /* A real code typed during the trial must survive expiry. Capture-phase
     listener runs before the page's own #premiumBtn handler; validation uses
     the page's exported checker, so seal logic is never duplicated here. */
  function watchCodeActivation() {
    document.addEventListener('click', function (e) {
      if (!e.target || e.target.id !== 'premiumBtn') return;
      var input = document.getElementById('premiumCode');
      if (input && window.CS && CS.validatePremiumCode &&
          CS.validatePremiumCode(input.value).ok) {
        set(K_PAID, '1'); del(K_START); del(K_UNTIL);
        setTimeout(function () { hideBanner(); syncPremiumUI(); }, 0);
      }
    }, true);
  }

  function fmtLeft(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return p(h) + ':' + p(m) + ':' + p(sec);
  }

  function banner() {
    var b = document.getElementById(BANNER_ID);
    if (b) return b;
    b = document.createElement('div');
    b.id = BANNER_ID; b.dir = 'rtl'; b.setAttribute('role', 'status');
    b.style.cssText = 'position:sticky;top:0;z-index:9999;display:flex;gap:10px;' +
      'align-items:center;justify-content:center;flex-wrap:wrap;text-align:center;' +
      'padding:10px 14px;font-family:inherit;font-weight:800;font-size:15px;' +
      'color:#101a30;background:linear-gradient(135deg,#f3da8f,#e9c25e 55%,#b98a2e);' +
      'box-shadow:0 4px 18px rgba(0,0,0,.35)';
    var close = document.createElement('button');
    close.type = 'button'; close.textContent = '✕'; close.setAttribute('aria-label', 'إغلاق');
    close.style.cssText = 'border:0;background:rgba(16,26,48,.14);color:#101a30;' +
      'width:34px;height:34px;border-radius:50%;font-weight:900;cursor:pointer;flex:0 0 auto';
    close.onclick = hideBanner;
    var txt = document.createElement('span'); txt.id = BANNER_ID + 'Text';
    b.appendChild(txt); b.appendChild(close);
    document.body.insertBefore(b, document.body.firstChild);
    return b;
  }
  function hideBanner() {
    var b = document.getElementById(BANNER_ID);
    if (b) b.remove();
    if (timer) { clearInterval(timer); timer = null; }
  }

  var timer = null;
  function tick(firstGrant) {
    expire();
    window.ZLabTrialActive = trialActive();
    if (isPaid()) { hideBanner(); return; }
    var left = trialUntil() - Date.now();
    var txt = document.getElementById(BANNER_ID + 'Text') ||
              banner().querySelector('span');
    if (left > 0) {
      txt.innerHTML = (firstGrant ? '🎁 أهلًا بيك في Z LAB! فتحنالك البريميوم هدية لمدة ٢٤ ساعة. ' : '🎁 البريميوم الترحيبي شغال — ') +
        'المتبقي: <b dir="ltr">' + fmtLeft(left) + '</b>';
    } else if (num(K_START)) {
      /* Just locked back: say so once, point at the activation card. */
      txt.innerHTML = '⌛ خلصت الـ٢٤ ساعة الترحيبية ورجع البريميوم مقفول. ' +
        '<a href="#premiumCard" style="color:#101a30;text-decoration:underline">فعّل بكود</a> عشان تكمّل كل المزايا.';
      syncPremiumUI();
      if (timer) { clearInterval(timer); timer = null; }
      setTimeout(hideBanner, 30000);
    }
  }

  function init() {
    var first = grant();
    expire();                                   /* returning after 24h: relock */
    window.ZLabTrialActive = trialActive();
    watchCodeActivation();
    syncPremiumUI();
    if (!isPaid() && num(K_START)) {
      banner(); tick(first);
      if (trialActive()) timer = setInterval(function () { tick(false); }, 1000);
    }
  }

  window.ZLabTrial = {
    get active() { return trialActive(); },
    get until() { return trialUntil() || null; },
    remainingMs: function () { return Math.max(0, trialUntil() - Date.now()); },
    isPremium: function () { return get(K_GATE) === '1'; },
    grant: grant,
    /* QA only — clears trial+gate so first-visit can be re-tested. */
    resetForTest: function () { del(K_START); del(K_UNTIL); del(K_PAID); del(K_GATE); hideBanner(); }
  };
  window.ZLabTrialActive = false;

  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', init);
  else init();
})();
