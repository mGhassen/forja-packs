var SPECS = {
  origin: 'https://vidvault.to',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var origin = String(cfg.origin || '').replace(/\/$/, '');
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var headers = {
    Accept: 'application/json',
    Referer: origin + '/',
    'User-Agent': ua,
  };
  var isTv = ctx.type === 'tv';
  var tmdbId = ctx.tmdbId != null && String(ctx.tmdbId).trim() ? String(ctx.tmdbId).trim() : '';
  if (!tmdbId) return Promise.resolve([]);

  var path = isTv
    ? '/api/tv/' + tmdbId + '/' + (ctx.season || 1) + '/' + (ctx.episode || 1)
    : '/api/movie/' + tmdbId;

  return ctx
    .fetch(origin + path, { headers: headers })
    .then(function (r) {
      if (!r.ok) return [];
      return r.json();
    })
    .then(function (data) {
      var files = data && Array.isArray(data.files) ? data.files : [];
      var out = [];
      files.forEach(function (f) {
        if (!f || typeof f !== 'object') return;
        var url = f.url != null ? String(f.url) : '';
        if (!/^https?:\/\//i.test(url)) return;
        var quality = f.quality != null ? String(f.quality).trim() : '';
        var lang = f.language != null ? String(f.language).trim() : '';
        var country = f.country != null ? String(f.country).trim() : '';
        var size = f.size != null ? String(f.size).trim() : '';
        var parts = ['VidVault'];
        if (lang) parts.push(lang);
        if (country && country !== lang) parts.push(country);
        if (quality) parts.push(quality);
        if (size) parts.push(size);
        out.push({
          url: url,
          name: parts.join(' · '),
          quality: quality,
          headers: {
            'User-Agent': ua,
            Referer: origin + '/',
          },
        });
      });
      return out;
    })
    .catch(function () {
      return [];
    });
}
