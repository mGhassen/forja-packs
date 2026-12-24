var SPECS = {
  origin: 'https://flystream.net',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var origin = String(cfg.origin || '').replace(/\/$/, '');
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var playHeaders = {
    'User-Agent': ua,
    Referer: origin + '/',
    Origin: origin,
  };
  var isTv = ctx.type === 'tv' || ctx.type === 'series';
  var tmdbId = ctx.tmdbId != null && String(ctx.tmdbId).trim() ? String(ctx.tmdbId).trim() : '';
  if (!tmdbId) return Promise.resolve([]);

  var page = isTv
    ? origin +
      '/tv/' +
      encodeURIComponent(tmdbId) +
      '?play=1&season=' +
      encodeURIComponent(String(ctx.season || 1)) +
      '&episode=' +
      encodeURIComponent(String(ctx.episode || 1))
    : origin + '/movie/' + encodeURIComponent(tmdbId) + '?play=1';

  function rowsFromUrls(urls, cookie) {
    var headers = playHeaders;
    if (cookie) headers = Object.assign({}, playHeaders, { Cookie: cookie });
    var cv = [];
    var signed = [];
    var seen = {};
    (urls || []).forEach(function (u) {
      if (!u || seen[u]) return;
      if (u.indexOf('/source-hls/') < 0 || !/\/index\.m3u8(\?|$)/i.test(u)) return;
      if (/[?&]seg=png/i.test(u)) return;
      seen[u] = 1;
      var row = {
        url: u,
        name: 'FlyStream',
        quality: '1080p',
        headers: headers,
      };
      if (/[?&]cv=/i.test(u)) cv.push(row);
      else signed.push(row);
    });
    return cv.length ? cv : signed;
  }

  if (typeof ctx.browserSniff !== 'function') {
    ctx.log('flystream: browserSniff missing');
    return Promise.resolve([]);
  }
  ctx.log('flystream sniff ' + page);
  return ctx
    .browserSniff(page, { timeoutMs: 28000 })
    .then(function (sniff) {
      var rows = rowsFromUrls(sniff && sniff.urls, sniff && sniff.cookie);
      ctx.log('flystream streams=' + rows.length);
      return rows;
    })
    .catch(function () {
      return [];
    });
}
