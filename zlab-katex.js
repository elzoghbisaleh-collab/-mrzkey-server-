/* Z LAB — equation enhancer (Feature 4/8). Tiny, defer-loaded.
   Static equations are pre-rendered KaTeX MathML and need no JS;
   if this file fails, equations still read correctly. It only:
   1) reveals the plain-text fallback on browsers without MathML,
   2) shrinks an over-wide .formula to fit 390px (no clipping/overlap),
   3) wraps Arabic runs inside dynamic subs/steps in <bdi dir=rtl>
      so a substitution line can never scramble (Ω60=20+40 defect). */
(function () {
  'use strict';

  /* 1) MathML support probe: a real <math> with mfrac has height > 1 line */
  function mathmlOK() {
    try {
      var d = document.createElement('div');
      d.style.cssText = 'position:absolute;visibility:hidden;font-size:20px';
      d.innerHTML = '<math><mfrac><mn>1</mn><mn>2</mn></mfrac></math> <math><mn>1</mn></math>';
      document.body.appendChild(d);
      var m = d.querySelectorAll('math');
      var ok = m[0].getBoundingClientRect().height >
               m[1].getBoundingClientRect().height * 1.25;
      d.remove();
      return ok;
    } catch (e) { return false; }
  }
  if (!mathmlOK()) {
    document.querySelectorAll('.zk').forEach(function (z) {
      var fb = z.querySelector('.zk-fb');
      if (fb) { fb.hidden = false; z.querySelectorAll('math').forEach(function (m) { m.remove(); }); }
    });
  }

  /* 2) fit-to-width: only .formula, only when it actually overflows */
  function fit(el) {
    if (!el || !el.clientWidth) return;
    el.style.fontSize = '';
    var size = parseFloat(getComputedStyle(el).fontSize) || 22, guard = 0;
    while (el.scrollWidth > el.clientWidth + 1 && size > 13 && guard++ < 12) {
      size -= 1.5;
      el.style.fontSize = size + 'px';
    }
  }
  function fitAll() { document.querySelectorAll('.formula').forEach(fit); }

  /* 3) Arabic <bdi> wrapping for dynamic substitution/step text.
     Text nodes only; never touches MathML, SVG, canvas or controls. */
  var AR = /[\u0600-\u06FF]/;
  function wrapArabic(root) {
    if (!root || root.dataset.zkBusy) return;
    root.dataset.zkBusy = '1';
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!AR.test(n.nodeValue)) return NodeFilter.FILTER_REJECT;
        var p = n.parentElement;
        if (!p || p.closest('math,bdi,svg,canvas,script,style,.zk')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (n) {
      var parts = n.nodeValue.split(/([\u0600-\u06FF][\u0600-\u06FF\sًّ]*[\u0600-\u06FF]|[\u0600-\u06FF]+)/)
        .filter(function (p) { return p !== ''; });
      if (parts.length < 2 && !AR.test(parts[0] || '')) return;
      var frag = document.createDocumentFragment();
      parts.forEach(function (p) {
        if (AR.test(p)) {
          var b = document.createElement('bdi');
          b.setAttribute('dir', 'rtl');
          b.textContent = p;
          frag.appendChild(b);
        } else frag.appendChild(document.createTextNode(p));
      });
      n.parentNode.replaceChild(frag, n);
    });
    delete root.dataset.zkBusy;
  }

  var queued = false;
  function refresh() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () {
      queued = false;
      document.querySelectorAll('#subs,.subs,.zst li .b').forEach(wrapArabic);
      fitAll();
    });
  }

  function init() {
    refresh();
    /* subs/result/steps are rewritten on slider input: observe only
       those subtrees, coalesced through rAF, no layout thrash. */
    var targets = document.querySelectorAll('#subs,.subs,#result,.result,.zst,.formula');
    if ('MutationObserver' in window && targets.length) {
      var mo = new MutationObserver(refresh);
      targets.forEach(function (t) { mo.observe(t, { childList: true, subtree: true }); });
    }
    addEventListener('resize', refresh, { passive: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
