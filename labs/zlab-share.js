/* ============================================================================
   Z LAB — Weekly-challenge share card (16) + Reel link per lab (17)
   MR. Z KEY · Mr. Saleh El-Zoghby · no phone number anywhere.
   Add ONE script tag (defer) to hub/lab/circuit pages:
       <script src="zlab-share.js" defer></script>       (circuit page)
       <script src="../zlab-share.js" defer></script>    (labs/* pages)
       <script src="zlab-share.js" defer></script>       (labs hub, if copied)
   Opt out of auto-injected cards:  window.ZLabShareNoAuto = true  (before load)
   API: window.ZLabShare = { weekNumber, challengeForWeek, makeCard(opts),
                             download(opts), share(opts), REELS, reelFor(slug) }
   opts = { name, score, lab } — all optional.
   ============================================================================ */
(function () {
  'use strict';
  var CHANNEL = 'https://www.youtube.com/@Mrzkey-t6r';

  /* ---- 17) Reel link per lab -------------------------------------------
     No playlist IDs are invented: each entry is a channel-search link on the
     official channel, so it lands on that lab's reels as they are published.
     Replace `url` with a real playlist URL when one exists — one line each. */
  function search(q) { return CHANNEL + '/search?query=' + encodeURIComponent(q); }
  var REELS = {
    'circuit':      { title: 'حلّال الدوائر الكهربية', grade: '٣ث · ٢ث ترم ثاني', query: 'دوائر كهربية',        url: search('دوائر كهربية') },
    'magnetism':    { title: 'معمل المغناطيسية',       grade: '٣ث',               query: 'مغناطيسية',          url: search('مغناطيسية') },
    'induction-ac': { title: 'معمل الحث والتيار المتردد', grade: '٣ث',            query: 'حث كهرومغناطيسي تيار متردد', url: search('حث كهرومغناطيسي تيار متردد') },
    'modern':       { title: 'معمل الفيزياء الحديثة',  grade: '٣ث',               query: 'فيزياء حديثة',       url: search('فيزياء حديثة') },
    'mechanics':    { title: 'معمل الميكانيكا',        grade: '٢ث ترم أول',       query: 'ميكانيكا',           url: search('ميكانيكا') },
    'waves-optics': { title: 'معمل الموجات والبصريات', grade: '٢ث',               query: 'موجات بصريات',       url: search('موجات بصريات') },
    'heat-gases':   { title: 'معمل الحرارة والغازات',  grade: '٢ث ترم ثاني',      query: 'حرارة غازات',        url: search('حرارة غازات') }
  };
  function reelFor(slug) { return REELS[slug] || null; }
  function currentSlug() {
    var p = location.pathname;
    var m = p.match(/\/labs\/([a-z-]+)\//);
    if (m && REELS[m[1]]) return m[1];
    if (/circuit-solver/.test(p)) return 'circuit';
    return null; /* hub */
  }

  /* ---- 16) Weekly challenge -------------------------------------------- */
  function weekNumber(d) {                 /* ISO-8601 week */
    d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day);
    var start = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d - start) / 864e5 + 1) / 7);
  }
  var CHALLENGES = [
    'ابنِ دائرة فيها مقاومة ملغية بسلك… واكتشف ليه مش بيعدّي فيها تيار',
    'خلي التيار في فرع يساوي صفر من غير ما تفصل الدائرة',
    'غيّر قيمة واحدة بس وخلي مصباحين ينوروا بنفس الشدة',
    'اوصل لنقطة التعادل بين سلكين وشوف المجال بيختفي فين',
    'جرّب تخلي قراءة الأميتر أكبر ما يمكن… من غير ما تحرق الفيوز',
    'بدّل مكان مصدرين ولاحظ إيه اللي اتغير في التيار',
    'حرّك منزلق واحد لحد ما تتساوى قراءتين مختلفتين',
    'ابنِ أصعب دائرة تقدر تحلها في أقل من دقيقة'
  ];
  function challengeForWeek(w) {
    return CHALLENGES[((w % CHALLENGES.length) + CHALLENGES.length) % CHALLENGES.length];
  }

  function wrap(ctx, text, maxW) {
    var words = String(text).split(/\s+/), lines = [], line = '';
    words.forEach(function (w) {
      var t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; }
      else line = t;
    });
    if (line) lines.push(line);
    return lines;
  }

  /* 1080×1350 (4:5, feed/story friendly), navy/gold cinematic. */
  function makeCard(opts) {
    opts = opts || {};
    var W = 1080, H = 1350, c = document.createElement('canvas');
    c.width = W; c.height = H;
    var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d1f42'); g.addColorStop(.55, '#0a1730'); g.addColorStop(1, '#050d1f');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    /* gold key-ring motif + frame */
    x.strokeStyle = 'rgba(233,194,94,.9)'; x.lineWidth = 6;
    x.strokeRect(36, 36, W - 72, H - 72);
    x.strokeStyle = 'rgba(233,194,94,.35)'; x.lineWidth = 2;
    x.strokeRect(56, 56, W - 112, H - 112);
    x.beginPath(); x.arc(W / 2, 300, 128, 0, Math.PI * 2);
    x.strokeStyle = '#e9c25e'; x.lineWidth = 10; x.stroke();
    x.beginPath(); x.arc(W / 2, 300, 104, 0, Math.PI * 2);
    x.strokeStyle = 'rgba(233,194,94,.4)'; x.lineWidth = 3; x.stroke();
    x.textAlign = 'center'; x.direction = 'rtl';
    x.fillStyle = '#f3da8f';
    x.font = '900 150px Arial, sans-serif'; x.direction = 'ltr';
    x.fillText('Z', W / 2, 356);
    x.direction = 'rtl';
    x.fillStyle = '#ffffff'; x.font = '900 64px Arial, sans-serif';
    x.fillText('Z LAB', W / 2, 520);
    x.fillStyle = '#e9c25e'; x.font = '800 40px Arial, sans-serif';
    x.fillText('MR. Z KEY', W / 2, 578);
    var week = opts.week || weekNumber(new Date());
    x.fillStyle = '#ffffff'; x.font = '900 92px Arial, sans-serif';
    x.fillText('🏆 تحدي الأسبوع', W / 2, 730);
    x.fillStyle = '#f3da8f'; x.font = '800 48px Arial, sans-serif';
    x.fillText('الأسبوع ' + week, W / 2, 800);
    x.fillStyle = '#e8edf7'; x.font = '700 46px Arial, sans-serif';
    var lines = wrap(x, opts.challenge || challengeForWeek(week), W - 220);
    lines.slice(0, 4).forEach(function (ln, i) { x.fillText(ln, W / 2, 890 + i * 68); });
    var y = 890 + Math.min(lines.length, 4) * 68 + 30;
    if (opts.name) {
      x.fillStyle = '#ffffff'; x.font = '900 52px Arial, sans-serif';
      x.fillText(opts.name, W / 2, y); y += 70;
    }
    if (opts.score != null && opts.score !== '') {
      x.fillStyle = '#f3da8f'; x.font = '900 56px Arial, sans-serif';
      x.fillText('نتيجتي: ' + opts.score, W / 2, y); y += 70;
    }
    x.fillStyle = 'rgba(232,237,247,.85)'; x.font = '700 36px Arial, sans-serif';
    x.fillText('جرّب بنفسك في معامل Z LAB', W / 2, H - 150);
    x.fillStyle = '#e9c25e'; x.font = '800 34px Arial, sans-serif';
    x.fillText('Mr. Saleh El-Zoghby', W / 2, H - 100);
    return c;
  }
  function toBlob(canvas) {
    return new Promise(function (res) { canvas.toBlob(res, 'image/png'); });
  }
  function download(opts) {
    return toBlob(makeCard(opts)).then(function (blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'zlab-week-' + weekNumber(new Date()) + '-challenge.png';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      return blob;
    });
  }
  function share(opts) {
    return toBlob(makeCard(opts)).then(function (blob) {
      var file = new File([blob], 'zlab-week-' + weekNumber(new Date()) + '-challenge.png',
                          { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: 'تحدي الأسبوع — Z LAB',
          text: '🏆 تحدي الأسبوع ' + weekNumber(new Date()) + ' في Z LAB — جرّب بنفسك!' });
      }
      return download(opts);              /* desktop / unsupported: save PNG */
    });
  }

  /* ---- Card injection --------------------------------------------------- */
  var CARD_CSS = 'max-width:880px;margin:18px auto;padding:0 16px;font-family:inherit';
  var BOX = 'border:1.5px solid rgba(233,194,94,.5);border-radius:20px;padding:18px;' +
            'background:linear-gradient(160deg,rgba(13,31,66,.92),rgba(5,13,31,.92));color:#e8edf7';
  var BTN = 'display:inline-block;padding:12px 22px;border-radius:14px;border:0;cursor:pointer;' +
            'background:linear-gradient(135deg,#e9c25e,#b98a2e);color:#101a30;' +
            'font-weight:900;font-size:16px;text-decoration:none;font-family:inherit';

  function inject() {
    if (window.ZLabShareNoAuto || document.querySelector('[data-zlab-share-card]')) return;
    var main = document.querySelector('main') || document.body;
    var slug = currentSlug(), reel = slug && reelFor(slug);
    var sec = document.createElement('section');
    sec.setAttribute('data-zlab-share-card', '1'); sec.dir = 'rtl';
    sec.style.cssText = CARD_CSS;
    var week = weekNumber(new Date());
    var reelHtml = reel
      ? '<p style="margin:0 0 12px;line-height:1.9">شوف ريلز <b>' + reel.title +
        '</b> على قناة MR. Z KEY، وبعدين جرّب التجربة بنفسك هنا.</p>' +
        '<a style="' + BTN + '" target="_blank" rel="noopener" href="' + reel.url +
        '">▶️ ريلز ' + reel.title + '</a> '
      : Object.keys(REELS).map(function (k) {
          return '<a style="' + BTN + ';margin:0 0 10px 8px" target="_blank" rel="noopener" href="' +
            REELS[k].url + '">▶️ ' + REELS[k].title + '</a>';
        }).join('');
    sec.innerHTML = '<div style="' + BOX + '">' +
      '<h2 style="margin:0 0 6px">🏆 تحدي الأسبوع ' + week + '</h2>' +
      '<p style="margin:0 0 14px;line-height:1.9">' + challengeForWeek(week) + '</p>' +
      reelHtml +
      '<button type="button" data-zlab-share-btn style="' + BTN + '">📤 شارك بطاقة التحدي</button>' +
      '<button type="button" data-zlab-download-btn style="' + BTN +
      ';background:rgba(255,255,255,.08);color:#f3da8f;border:1.5px solid rgba(233,194,94,.6);margin-inline-start:8px">⬇️ نزّل الصورة</button>' +
      '</div>';
    main.appendChild(sec);
    var labTitle = reel ? reel.title : '';
    sec.querySelector('[data-zlab-share-btn]').onclick = function () { share({ lab: labTitle }); };
    sec.querySelector('[data-zlab-download-btn]').onclick = function () { download({ lab: labTitle }); };
  }

  window.ZLabShare = { CHANNEL: CHANNEL, REELS: REELS, reelFor: reelFor,
    weekNumber: weekNumber, challengeForWeek: challengeForWeek,
    makeCard: makeCard, download: download, share: share, inject: inject };

  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', inject);
  else inject();
})();
