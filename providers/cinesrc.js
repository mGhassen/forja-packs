var SPECS = {
  site: 'https://cinesrc.st',
  referer: 'https://cinesrc.st/',
  origin: 'https://cinesrc.st',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var tmdbId = parseInt(String(ctx.tmdbId || ''), 10);
  if (!isFinite(tmdbId) || tmdbId <= 0) return Promise.resolve([]);
  var site = String(cfg.site || SPECS.site).replace(/\/$/, '');
  var isTv = ctx.type !== 'movie';
  var page = isTv
    ? site +
      '/embed/tv/' +
      tmdbId +
      '?s=' +
      (ctx.season || 1) +
      '&e=' +
      (ctx.episode || 1)
    : site + '/embed/movie/' + tmdbId;
  var headers = {
    Referer: cfg.referer || SPECS.referer,
    Origin: cfg.origin || SPECS.origin,
  };
  if (typeof ctx.browserSniff !== 'function') {
    ctx.log('cinesrc: browserSniff missing');
    return Promise.resolve([]);
  }
  ctx.log('cinesrc sniff ' + page);
  return ctx.browserSniff(page, { timeoutMs: 22000 }).then(function (r) {
    var urls = (r && r.urls) || [];
    var rows = [];
    var seen = {};
    urls.forEach(function (u) {
      if (!u || seen[u] || !/\.m3u8/i.test(u)) return;
      seen[u] = 1;
      rows.push({
        url: u,
        name: 'CineSrc',
        quality: '1080p',
        headers: headers,
        pngStrip: 'auto',
      });
    });
    ctx.log('cinesrc streams=' + rows.length);
    return rows;
  });
}
