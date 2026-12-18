(function () {
  try {
    var appTitle = (window.env && window.env.VITE_APP_TITLE) || 'Waifu API';
    document.title = appTitle;
    var ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', appTitle);
    var twitterTitle = document.querySelector('meta[name="twitter:title"]');
    if (twitterTitle) twitterTitle.setAttribute('content', appTitle);
  } catch {}

  try {
    var root = document.documentElement;
    var cookieDesign = /(?:^|;\s*)waifu_design=manga(?:;|$)/.test(document.cookie);
    if (cookieDesign && root.getAttribute('data-design') === 'collector') {
      root.setAttribute('data-design', 'manga');
    }
  } catch {}

  try {
    var savedTheme = localStorage.getItem('theme');
    var systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var mode = ['light', 'dark', 'midnight'].indexOf(savedTheme) !== -1 ? savedTheme : systemDark ? 'dark' : 'light';
    document.documentElement.classList.toggle('dark', mode !== 'light');
    document.documentElement.classList.toggle('midnight', mode === 'midnight');
    var themeColor = document.querySelector('meta[name="theme-color"]');
    var manga = document.documentElement.getAttribute('data-design') === 'manga';
    var color = themeColor && ((manga && themeColor.getAttribute('data-manga-' + mode)) || themeColor.getAttribute('data-' + mode) || themeColor.getAttribute('data-dark'));
    if (color) themeColor.setAttribute('content', color);
  } catch {}

  try {
    var fonts = document.querySelector('meta[name="font-preload"]');
    var design = document.documentElement.getAttribute('data-design') || 'collector';
    var files = fonts ? (fonts.getAttribute('data-' + design) || '').split(' ') : [];
    files.forEach(function (href) {
      if (!/^\/assets\/[\w.-]+\.woff2$/.test(href)) return;
      var link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'font';
      link.type = 'font/woff2';
      link.href = href;
      link.crossOrigin = 'anonymous';
      document.head.appendChild(link);
    });
  } catch {}

  try {
    var accent = localStorage.getItem('accent');
    if (['pink', 'orange', 'green', 'blue', 'mono'].indexOf(accent) !== -1) {
      document.documentElement.setAttribute('data-accent', accent);
    }
  } catch {}

  try {
    var motion = null;
    try {
      motion = localStorage.getItem('motion');
    } catch {}
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (motion === 'off' || (motion !== 'on' && reduceMotion)) {
      document.documentElement.setAttribute('data-motion', 'off');
    }
  } catch {}

  try {
    if (localStorage.getItem('blur-nsfw') === 'on') {
      document.documentElement.setAttribute('data-blur-nsfw', '');
    }
  } catch {}

  try {
    var env = window.env || {};
    var seen = {};
    var preconnects = [[env.VITE_API_URL, 'anonymous'], [env.VITE_CDN_ORIGIN, null]];
    String(env.VITE_CDN_ENDPOINTS || '').split(';').forEach(function (option) {
      var parts = option.split('|');
      if (parts.length === 3) preconnects.push([parts[2], null]);
    });
    String(env.VITE_CDN_OPTIONS || '').split(';').forEach(function (option) {
      var divider = option.indexOf('|');
      if (divider > 0) preconnects.push([option.slice(divider + 1), null]);
    });
    preconnects.forEach(function (entry) {
      if (!entry[0]) return;
      var url = new URL(entry[0], window.location.href);
      if (!/^https?:$/.test(url.protocol) || url.origin === window.location.origin) return;
      var key = url.origin + '|' + entry[1];
      if (seen[key]) return;
      seen[key] = true;
      var link = document.createElement('link');
      link.rel = 'preconnect';
      link.href = url.origin;
      if (entry[1]) link.crossOrigin = entry[1];
      document.head.appendChild(link);
    });
  } catch {}
})();
