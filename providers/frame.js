var SPECS = {
  site: 'https://framemovies.xyz',
  tvmaze: 'https://api.tvmaze.com',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var site = String(cfg.site || SPECS.site).replace(/\/$/, '');
  var tvmaze = String(cfg.tvmaze || SPECS.tvmaze).replace(/\/$/, '');
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var jsonHeaders = {
    'User-Agent': ua,
    Accept: 'application/json',
    Referer: site + '/',
  };
  var isTv = ctx.type === 'tv' || ctx.type === 'series';
  var imdb = String(ctx.imdbId || '').trim();
  var title = String(ctx.title || '').trim();
  var season = ctx.season || 1;
  var episode = ctx.episode || 1;

  function getJson(url) {
    return ctx.fetch(url, { headers: jsonHeaders }).then(function (r) {
      if (!r || !r.ok) return null;
      return r.json();
    });
  }

  function playHeaders(embedUrl) {
    var origin = 'https://cinesrc.st';
    try {
      origin = new URL(embedUrl).origin;
    } catch (_) {}
    return {
      'User-Agent': ua,
      Referer: origin + '/',
      Origin: origin,
    };
  }

  function sniff(embedUrl, label) {
    if (!embedUrl || typeof ctx.browserSniff !== 'function') {
      ctx.log('frame sniff missing ' + label);
      return Promise.resolve([]);
    }
    ctx.log('frame sniff ' + label + ' ' + embedUrl);
    return ctx.browserSniff(embedUrl, { timeoutMs: 22000 }).then(function (r) {
      var urls = (r && r.urls) || [];
      var rows = [];
      var seen = {};
      var headers = playHeaders(embedUrl);
      urls.forEach(function (u) {
        if (!u || seen[u] || !/\.m3u8|\.mp4|\.mkv/i.test(u)) return;
        seen[u] = 1;
        rows.push({
          url: u,
          name: 'FRAME ' + label,
          quality: '1080p',
          headers: headers,
          pngStrip: 'auto',
        });
      });
      ctx.log('frame ' + label + ' streams=' + rows.length);
      return rows;
    });
  }

  function pickEmbeds(sources) {
    var preferred = [];
    var rest = [];
    (sources || []).forEach(function (s) {
      if (!s || !s.url) return;
      var id = String(s.providerId || '');
      if (id === 'cinesrc') preferred.push(s);
      else rest.push(s);
    });
    return preferred.concat(rest);
  }

  function sniffSources(sources) {
    var list = pickEmbeds(sources);
    var chain = Promise.resolve([]);
    list.forEach(function (s) {
      chain = chain.then(function (rows) {
        if (rows.length) return rows;
        return sniff(String(s.url), String(s.providerName || s.providerId || 'Server'));
      });
    });
    return chain;
  }

  function movieContentId() {
    if (imdb) return Promise.resolve('imdb-' + imdb);
    return Promise.resolve('');
  }

  function tvIds() {
    if (!title) return Promise.resolve(null);
    return getJson(tvmaze + '/singlesearch/shows?q=' + encodeURIComponent(title)).then(
      function (show) {
        var showId = show && show.id;
        if (!showId) return null;
        return getJson(
          tvmaze +
            '/shows/' +
            encodeURIComponent(String(showId)) +
            '/episodebynumber?season=' +
            encodeURIComponent(String(season)) +
            '&number=' +
            encodeURIComponent(String(episode)),
        ).then(function (ep) {
          if (!ep || !ep.id) return null;
          return {
            contentId: 'tvmaze-' + showId,
            episodeId: 'tvmaze-episode-' + ep.id,
          };
        });
      },
    );
  }

  var idsP = isTv ? tvIds() : movieContentId().then(function (id) {
    return id ? { contentId: id } : null;
  });

  return idsP
    .then(function (ids) {
      if (!ids || !ids.contentId) return [];
      var qs = 'contentId=' + encodeURIComponent(ids.contentId);
      if (ids.episodeId) qs += '&episodeId=' + encodeURIComponent(ids.episodeId);
      return getJson(site + '/api/v1/playback/sources?' + qs).then(function (data) {
        var sources = data && data.sources;
        if (!sources || !sources.length) {
          ctx.log('frame sources miss ' + ids.contentId);
          return [];
        }
        return sniffSources(sources);
      });
    })
    .catch(function (e) {
      ctx.log('frame fail ' + (e && e.message ? e.message : e));
      return [];
    });
}
