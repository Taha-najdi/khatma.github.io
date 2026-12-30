// Applies saved language, colour palette & theme before first paint to avoid any flash.
(function () {
  try {
    var lang = localStorage.getItem('khatma.lang') || 'ar';
    var html = document.documentElement;
    html.lang = lang;
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
    var palette = localStorage.getItem('khatma.palette') || 'emerald';
    if (['emerald', 'sapphire', 'plum', 'terracotta'].indexOf(palette) === -1) palette = 'emerald';
    html.dataset.palette = palette;
    var pref = localStorage.getItem('khatma.theme') || 'light';
    var dark =
      pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    html.classList.toggle('dark', dark);
  } catch (e) {}
})();
