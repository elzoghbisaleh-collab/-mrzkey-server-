/* Z LAB — مجاني بالكامل (قرار مستر صالح): كل المزايا مفتوحة لكل الطلبة،
   من غير اشتراك ولا أكواد تفعيل ولا فترة تجريبية. الملف ده بيفتح بوابة
   البريميوم القديمة على الجهاز بصمت عشان أي كود قديم يفضل شغال بلا ضرر. */
(function () {
  'use strict';
  try { localStorage.setItem('zlabPremium', '1'); } catch (e) {}
  window.ZLabTrialActive = false;
  window.ZLabFree = true;
  window.ZLabTrial = {
    active: false, until: null,
    remainingMs: function () { return 0; },
    isPremium: function () { return true; },
    grant: function () { return false; },
    resetForTest: function () {}
  };
})();
