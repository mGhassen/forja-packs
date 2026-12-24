var SPECS = {
  "apiBase": "https://vuflix.co",
  "playApi": "https://www.chillflix.pw",
  "referer": "https://vuflix.co/",
  "origin": "https://vuflix.co"
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var apiBase = String(cfg.apiBase || '').replace(/\/$/, '');
  var playApi = String(cfg.playApi || SPECS.playApi).replace(/\/$/, '');
  var referer = cfg.referer || 'https://vuflix.co/';
  var origin = cfg.origin || 'https://vuflix.co';
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var headers = {
    'User-Agent': ua,
    Referer: referer,
    Origin: origin,
    Accept: 'application/json, text/plain, */*',
  };
  var playHeaders = {
    'User-Agent': ua,
    Referer: playApi + '/',
    Origin: playApi,
  };
  var isTv = ctx.type === 'tv' || ctx.type === 'series';
  var mediaType = isTv ? 'tv' : 'movie';
  var tmdbId = String(ctx.tmdbId || '').trim();
  if (!tmdbId) return Promise.resolve([]);

  function rowsFromPlayApi() {
    var q =
      'type=' +
      encodeURIComponent(mediaType) +
      '&tmdbId=' +
      encodeURIComponent(tmdbId);
    if (isTv) {
      q +=
        '&season=' +
        encodeURIComponent(String(ctx.season || 1)) +
        '&episode=' +
        encodeURIComponent(String(ctx.episode || 1));
    }
    return ctx
      .fetch(playApi + '/api/cinepro/sources?' + q, {
        headers: {
          'User-Agent': ua,
          Accept: 'application/json, text/plain, */*',
          Referer: playApi + '/embed/' + mediaType + '/' + tmdbId,
          Origin: playApi,
        },
      })
      .then(function (r) {
        if (!r.ok) return [];
        return r.json();
      })
      .then(function (data) {
        var srcs = (data && data.sources) || [];
        var out = [];
        var seen = {};
        srcs.forEach(function (item) {
          if (!item || !item.url) return;
          var url = String(item.url).trim();
          if (!url || seen[url]) return;
          seen[url] = true;
          var provider =
            (item.provider && (item.provider.name || item.provider.id)) || 'Vuflix';
          var quality = String(item.quality || 'Auto');
          out.push({
            url: url,
            name: '[Vuflix - ' + provider + '] ' + quality,
            quality: quality,
            headers: playHeaders,
            pngStrip: 'auto',
          });
        });
        return out;
      })
      .catch(function () {
        return [];
      });
  }

  function unwrapUrl(rawUrl) {
    var fallback = {
      'User-Agent': ua,
      Referer: referer,
      Origin: origin,
    };
    if (!rawUrl) return { url: '', headers: fallback };
    if (rawUrl.indexOf('v-relay?t=') < 0 && rawUrl.indexOf('a-relay?t=') < 0) {
      return { url: rawUrl, headers: fallback };
    }
    try {
      var uri = new URL(rawUrl);
      var t = uri.searchParams.get('t');
      if (!t) return { url: rawUrl, headers: fallback };
      var b64 = t.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4 !== 0) b64 += '=';
      var parsed = JSON.parse(atob(b64));
      if (parsed && typeof parsed === 'object') {
        var directUrl = String(parsed.u || '').trim();
        var headersMap = {
          'User-Agent': ua,
          Referer: referer,
          Origin: origin,
        };
        if (parsed.h && typeof parsed.h === 'object') {
          Object.keys(parsed.h).forEach(function (k) {
            headersMap[k] = String(parsed.h[k]);
          });
        }
        if (directUrl) return { url: directUrl, headers: headersMap };
      }
    } catch (e) {}
    return { url: rawUrl, headers: fallback };
  }

  function rowsFromLegacyApi() {
    var baseParams = 'type=' + mediaType + '&tmdbId=' + encodeURIComponent(tmdbId);
    if (isTv) {
      baseParams +=
        '&season=' + (ctx.season || 1) + '&episode=' + (ctx.episode || 1);
    }
    return ctx
      .fetch(apiBase + '/api/player/providers', { headers: headers })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (data) {
        var providers =
          data && data.ok === true && Array.isArray(data.providers)
            ? data.providers
            : [];
        var seen = {};
        return Promise.all(
          providers.map(function (prov) {
            var id = String((prov && prov.id) || '').trim();
            if (!id) return [];
            return ctx
              .fetch(
                apiBase +
                  '/api/player/sources?' +
                  baseParams +
                  '&provider=' +
                  encodeURIComponent(id),
                { headers: headers },
              )
              .then(function (r) {
                return r.ok ? r.json() : null;
              })
              .then(function (body) {
                if (!body || body.ok !== true || !Array.isArray(body.sources)) {
                  return [];
                }
                var out = [];
                body.sources.forEach(function (item) {
                  var raw = String((item && item.url) || '').trim();
                  if (!raw) return;
                  var unwrapped = unwrapUrl(raw);
                  if (!unwrapped.url || seen[unwrapped.url]) return;
                  seen[unwrapped.url] = true;
                  out.push({
                    url: unwrapped.url,
                    name:
                      '[Vuflix - ' +
                      String(item.providerName || id) +
                      '] ' +
                      String(item.quality || 'HD'),
                    quality: String(item.quality || ''),
                    headers: unwrapped.headers,
                  });
                });
                return out;
              })
              .catch(function () {
                return [];
              });
          }),
        ).then(function (groups) {
          return [].concat.apply([], groups);
        });
      })
      .catch(function () {
        return [];
      });
  }

  return rowsFromPlayApi().then(function (rows) {
    if (rows.length) return rows;
    return rowsFromLegacyApi();
  });
}
