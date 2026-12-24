var SPECS = {
  api: 'https://api.thugtv.cc/api',
  origin: 'https://embed.thugtv.cc',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var api = String(cfg.api || SPECS.api).replace(/\/$/, '');
  var origin = String(cfg.origin || SPECS.origin).replace(/\/$/, '');
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var headers = {
    'User-Agent': ua,
    Accept: 'application/json, text/plain, */*',
    Origin: origin,
    Referer: origin + '/',
  };
  var playHeaders = {
    'User-Agent': ua,
    Referer: origin + '/',
    Origin: origin,
  };
  var isTv = ctx.type === 'tv' || ctx.type === 'series';
  var tmdbId = String(ctx.tmdbId || '').trim();
  if (!tmdbId) return Promise.resolve([]);

  function abs(u) {
    var s = String(u || '').trim();
    if (!s) return '';
    if (/^https?:/i.test(s)) return s;
    if (s.charAt(0) === '/') return origin + s;
    return s;
  }

  function isDirect(url, type) {
    if (!url || !/^https?:/i.test(url)) return false;
    if (String(type || '').toLowerCase() === 'embed') return false;
    return /\.m3u8|\.mp4|\.mkv|\/hls\/|\/hls_mps\//i.test(url);
  }

  function rowsFromSource(src) {
    var out = [];
    if (!src || typeof src !== 'object') return out;
    var name = String(src.name || src.label || 'PeeStream');
    var type = src.type || src.format || '';
    var variants = Array.isArray(src.qualityVariants) ? src.qualityVariants : [];
    var items = variants.length ? variants : [{ url: src.url, label: src.quality }];
    var subs = [];
    if (typeof forjaCaptionsToSubtitles === 'function') {
      subs = forjaCaptionsToSubtitles(src.subtitles || src.captions, 'PeeStream', {
        referer: origin + '/',
        origin: origin,
      });
    }
    items.forEach(function (item) {
      var url = abs(item && (item.url || item.file));
      if (!isDirect(url, type)) return;
      var quality = String((item && (item.label || item.quality)) || src.quality || 'Auto');
      var row = {
        url: url,
        name: 'PeeStream · ' + name + ' · ' + quality,
        quality: quality,
        type: 'hls',
        pngStrip: 'auto',
        headers: playHeaders,
      };
      if (subs.length) row.subtitles = subs;
      out.push(row);
    });
    if (!out.length && src.url && isDirect(abs(src.url), type)) {
      out.push({
        url: abs(src.url),
        name: 'PeeStream · ' + name,
        quality: String(src.quality || 'Auto'),
        type: 'hls',
        pngStrip: 'auto',
        headers: playHeaders,
      });
    }
    return out;
  }

  function resolvePending(src) {
    var path = src && (src.resolvePath || src.path);
    if (!path) return Promise.resolve([]);
    var clean = String(path).charAt(0) === '/' ? String(path) : '/' + String(path);
    var url = clean.indexOf('/api/') === 0 ? origin + clean : api.replace(/\/api$/, '') + '/api' + clean;
    return ctx
      .fetch(url, { headers: headers })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (j) {
        var source = (j && (j.source || j)) || {};
        return rowsFromSource(source.url ? source : src);
      })
      .catch(function () {
        return [];
      });
  }

  var path = isTv
    ? '/stream/tv/' +
      encodeURIComponent(tmdbId) +
      '/' +
      encodeURIComponent(String(ctx.season || 1)) +
      '/' +
      encodeURIComponent(String(ctx.episode || 1))
    : '/stream/movie/' + encodeURIComponent(tmdbId);

  return ctx
    .fetch(api + path, { headers: headers })
    .then(function (r) {
      if (!r.ok) return [];
      return r.json();
    })
    .then(function (data) {
      var sources = (data && data.sources) || [];
      var pending = (data && data.pending) || [];
      var direct = [];
      sources.forEach(function (src) {
        direct = direct.concat(rowsFromSource(src));
      });
      if (direct.length) return direct;
      var jobs = sources.concat(pending).map(resolvePending);
      return Promise.all(jobs).then(function (groups) {
        return [].concat.apply([], groups);
      });
    })
    .then(function (rows) {
      var out = [];
      var seen = {};
      (rows || []).forEach(function (row) {
        if (!row || !row.url || seen[row.url]) return;
        seen[row.url] = true;
        out.push(row);
      });
      return out;
    })
    .catch(function () {
      return [];
    });
}
