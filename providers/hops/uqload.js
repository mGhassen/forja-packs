function extract(ctx) {
  var url = String((ctx && ctx.url) || '');
  if (!url) return Promise.resolve([]);
  var cfg = ctx.config || {};
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
  var headers = { 'User-Agent': ua, Referer: url, Accept: 'text/html,application/xhtml+xml' };
  function row(u) {
    return {
      url: u,
      name: cfg.name || 'Uqload',
      quality: '',
      headers: { 'User-Agent': ua, Referer: url },
    };
  }
  function cf(html) {
    return /just a moment|cf-challenge|challenge-platform/i.test(String(html || ''));
  }

  return ctx
    .fetch(url, { headers: headers })
    .then(function (r) {
      return r.text();
    })
    .then(function (html) {
      html = String(html || '');
      if (cf(html) || /File Not Found/i.test(html)) return [];
      var unpacked = (globalThis.__engineUnpack && globalThis.__engineUnpack(html)) || html;
      var src =
        (unpacked.match(/file:\s*["'](https?:[^"']+\.m3u8[^"']*)["']/) ||
          unpacked.match(/sources:\s*\[\s*["'](https?:[^"']+)/) ||
          unpacked.match(/src:\s*["'](https?:[^"']+\.mp4[^"']*)["']/) ||
          html.match(/sources:\s*\[\s*["'](https?:[^"']+)/) ||
          [])[1] || '';
      return src ? [row(src)] : [];
    })
    .catch(function () {
      return [];
    });
}
