var SPECS = {
  origin: 'https://v2.watchplay.shop',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var origin = String(cfg.origin || '').replace(/\/$/, '');
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var headers = {
    'User-Agent': ua,
    Referer: origin + '/',
    Accept: 'text/html,application/xhtml+xml',
  };
  var playHeaders = {
    'User-Agent': ua,
    Referer: origin + '/',
    Origin: origin,
  };
  var isTv = ctx.type === 'tv';
  var tmdbId = ctx.tmdbId != null && String(ctx.tmdbId).trim() ? String(ctx.tmdbId).trim() : '';
  var imdbId = ctx.imdbId ? String(ctx.imdbId) : '';
  if (!origin) return Promise.resolve([]);

  var page = '';
  if (isTv) {
    if (!tmdbId) return Promise.resolve([]);
    page = origin + '/tvshow/' + encodeURIComponent(tmdbId) + '/' + (ctx.season || 1) + '/' + (ctx.episode || 1);
  } else {
    if (!imdbId || imdbId.indexOf('tt') !== 0) {
      if (!tmdbId) return Promise.resolve([]);
    }
    page = imdbId && imdbId.indexOf('tt') === 0
      ? origin + '/movie/' + encodeURIComponent(imdbId)
      : origin + '/movie/' + encodeURIComponent(tmdbId);
  }

  return ctx
    .fetch(page, { headers: headers })
    .then(function (r) {
      return r.text();
    })
    .then(function (html) {
      var m = String(html || '').match(/url:\s*"(https:[^"]+\.m3u8[^"]*)"/);
      if (!m) return [];
      var url = m[1].replace(/\\\//g, '/');
      return [
        {
          url: url,
          name: 'MegaSource',
          quality: '1080p',
          headers: playHeaders,
        },
      ];
    })
    .catch(function () {
      return [];
    });
}
