var SPECS = {
  origin: 'https://vidfast.vc',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var origin = String(cfg.origin || '').replace(/\/$/, '');
  var tmdbId = String(ctx.tmdbId || '');
  if (!tmdbId || !origin) return Promise.resolve([]);

  var page =
    ctx.type === 'movie'
      ? origin + '/movie/' + tmdbId
      : origin + '/tv/' + tmdbId + '/' + (ctx.season || 1) + '/' + (ctx.episode || 1);
  var headers = {
    Referer: origin + '/',
    Origin: origin,
  };

  if (typeof ctx.browserSniff !== 'function') {
    ctx.log('vidfast: browserSniff missing');
    return Promise.resolve([]);
  }
  ctx.log('vidfast sniff ' + page);
  return ctx.browserSniff(page, { timeoutMs: 22000 }).then(function (r) {
    var urls = (r && r.urls) || [];
    var rows = [];
    var seen = {};
    urls.forEach(function (u) {
      if (!u || seen[u] || !/\.m3u8/i.test(u)) return;
      seen[u] = 1;
      rows.push({
        url: u,
        name: 'VidFast',
        quality: /2160/.test(u) ? '4K' : '1080p',
        headers: headers,
        pngStrip: 'auto',
      });
    });
    ctx.log('vidfast streams=' + rows.length);
    return rows;
  });
}
