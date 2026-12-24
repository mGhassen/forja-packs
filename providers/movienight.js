var SPECS = {
  origin: 'https://movienig.ht',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var origin = String(cfg.origin || '').replace(/\/$/, '');
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var playHeaders = {
    'User-Agent': ua,
    Referer: origin + '/',
  };
  var isTv = ctx.type === 'tv';
  var imdbId = ctx.imdbId ? String(ctx.imdbId) : '';
  if (!imdbId || imdbId.indexOf('tt') !== 0) return Promise.resolve([]);

  var page = isTv
    ? origin +
      '/watch/series/' +
      encodeURIComponent(imdbId) +
      '?season=' +
      encodeURIComponent(String(ctx.season || 1)) +
      '&episode=' +
      encodeURIComponent(String(ctx.episode || 1))
    : origin + '/watch/movie/' + encodeURIComponent(imdbId);

  function rowsFromSniff(payload) {
    var urls = [];
    var cookie = '';
    if (payload && typeof payload === 'object') {
      urls = payload.urls || [];
      cookie = payload.cookie || '';
    }
    var headers = cookie ? Object.assign({}, playHeaders, { Cookie: cookie }) : playHeaders;
    var seen = {};
    var rows = [];
    (urls || []).forEach(function (u) {
      u = String(u || '');
      if (!/\/api\/stream\/proxy\?/i.test(u)) return;
      if (seen[u]) return;
      seen[u] = true;
      rows.push({
        url: u,
        name: 'MovieNight',
        quality: '1080p',
        headers: headers,
      });
    });
    return rows;
  }

  if (typeof ctx.browserSniff !== 'function') return Promise.resolve([]);
  return ctx
    .browserSniff(page, { timeoutMs: 35000 })
    .then(function (payload) {
      return rowsFromSniff(payload);
    })
    .catch(function () {
      return [];
    });
}
