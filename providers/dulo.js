var SPECS = {
  base: 'https://dulo.foo',
  // API still emits stale zstream-proxy1.spiderswith… hosts; live site rewrites to VITE_PROXY_URL.
  proxy: 'https://zstream-proxy3.chandlerjaramillojxcs.workers.dev',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var base = String(cfg.base || SPECS.base).replace(/\/$/, '');
  var proxyOrigin = String(cfg.proxy || SPECS.proxy).replace(/\/$/, '');
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var playbackHeaders = {
    'User-Agent': ua,
    Referer: base + '/',
    Origin: base,
  };
  var tmdbId = String(ctx.tmdbId || '').trim();
  if (!tmdbId) return Promise.resolve([]);

  var isTv = ctx.type === 'tv' || ctx.type === 'series';
  var season = Number(ctx.season || 1) || 1;
  var episode = Number(ctx.episode || 1) || 1;
  var title = String(ctx.title || '').trim();
  var year = ctx.year ? String(ctx.year) : '';
  var runtime = Number(ctx.runtime || 0) || 0;

  function encodeQs(params) {
    return Object.keys(params)
      .filter(function (k) {
        return params[k] !== '' && params[k] != null;
      })
      .map(function (k) {
        return encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k]));
      })
      .join('&');
  }

  function qualityFromLabel(label) {
    var text = String(label || '');
    if (/\b4k\b/i.test(text) || /\b2160p\b/i.test(text)) return '2160p';
    var m = text.match(/\b(\d{3,4})p\b/i);
    return m ? m[1] + 'p' : '1080p';
  }

  function rewriteProxyUrl(url) {
    var raw = String(url || '');
    if (!raw || raw.indexOf('http') !== 0) return '';
    // EngineJS has no URL(); rewrite stale zstream hosts with string replace.
    // Live site injects VITE_PROXY_URL (proxy3 on PROXY_WORKER_DOMAIN).
    var m = raw.match(/^(https?:\/\/)([^/?#]+)(\/.*)?$/i);
    if (!m) return raw;
    var host = m[2];
    if (/^zstream-proxy\d+\./i.test(host) || /spiderswithwebswithhallowness\.online$/i.test(host)) {
      return proxyOrigin + (m[3] || '/');
    }
    return raw;
  }

  function subtitlesFrom(item) {
    var caps = item && Array.isArray(item.captions) ? item.captions : [];
    var rows = [];
    for (var i = 0; i < caps.length; i++) {
      var cap = caps[i];
      var url = rewriteProxyUrl(cap && String(cap.url || ''));
      if (!url || url.indexOf('http') !== 0) continue;
      rows.push({
        url: url,
        lang: String(cap.display || cap.language || 'Unknown'),
      });
    }
    return rows;
  }

  function parsePayload(data, seen) {
    var rows = [];
    var list = data && Array.isArray(data.sources) ? data.sources : [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || typeof item !== 'object') continue;
      var url = rewriteProxyUrl(item.url || '');
      if (!url || url.indexOf('http') !== 0 || seen[url]) continue;
      seen[url] = true;
      var label = String(item.label || 'Stream');
      var quality = qualityFromLabel(label);
      var row = {
        url: url,
        name: 'Dulo · ' + label,
        quality: quality,
        headers: playbackHeaders,
      };
      var subs = subtitlesFrom(item);
      if (subs.length) row.subtitles = subs;
      rows.push(row);
    }
    return rows;
  }

  function getJson(path) {
    return ctx
      .fetch(base + path, {
        headers: {
          'User-Agent': ua,
          Accept: 'application/json',
          Referer: base + '/',
          Origin: base,
        },
      })
      .then(function (r) {
        if (!r.ok) return null;
        return r.json().catch(function () {
          return null;
        });
      })
      .catch(function () {
        return null;
      });
  }

  function delay(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function fetchSources(path, extra, seen, attemptsLeft) {
    var params = { tmdbId: tmdbId, type: isTv ? 'tv' : 'movie' };
    if (isTv) {
      params.seasonId = String(season);
      params.episodeId = String(episode);
    }
    Object.assign(params, extra || {});
    return getJson(path + '?' + encodeQs(params)).then(function (data) {
      var rows = parsePayload(data, seen);
      var pending = !!(data && data.pending);
      if (pending && attemptsLeft > 0) {
        return delay(rows.length ? 4000 : 2500).then(function () {
          return fetchSources(path, extra, seen, attemptsLeft - 1).then(function (more) {
            return rows.concat(more);
          });
        });
      }
      return rows;
    });
  }

  var extra = { progressive: 'true' };
  if (title) extra.title = title;
  if (year) extra.year = year;
  if (runtime > 0) extra.runtime = String(Math.round(runtime));

  var seen = {};
  return Promise.all([fetchSources('/api/sources/additional', extra, seen, 3)])
    .then(function (groups) {
      var out = [];
      for (var i = 0; i < groups.length; i++) {
        if (groups[i] && groups[i].length) out = out.concat(groups[i]);
      }
      return out;
    })
    .catch(function () {
      return [];
    });
}
