var SPECS = {
  origin: 'https://lmscript.xyz',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var origin = String(cfg.origin || '').replace(/\/$/, '');
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var headers = {
    'User-Agent': ua,
    Accept: 'application/json',
  };
  var playHeaders = { 'User-Agent': ua };
  var isTv = ctx.type === 'tv' || ctx.type === 'series' || ctx.season != null;
  var title = String(ctx.title || '');
  if (!title) return Promise.resolve([]);
  var tmdbId = ctx.tmdbId != null && String(ctx.tmdbId).trim() ? String(ctx.tmdbId).trim() : '';

  function rowsFromStreams(streams, prefix) {
    var out = [];
    if (!streams || typeof streams !== 'object') return out;
    Object.keys(streams).forEach(function (quality) {
      var streamUrl = streams[quality] != null ? String(streams[quality]) : '';
      if (!streamUrl) return;
      out.push({
        url: streamUrl,
        name: prefix + ' · ' + quality,
        quality: quality,
        headers: playHeaders,
      });
    });
    return out;
  }

  function pickByTmdbOrTitle(items, titleKeys) {
    var i;
    if (tmdbId) {
      for (i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it || typeof it !== 'object') continue;
        if (String(it.tmdb_prefix) === tmdbId || String(it.tmdb_id) === tmdbId) return it;
      }
    }
    var lower = title.toLowerCase();
    for (i = 0; i < items.length; i++) {
      var row = items[i];
      if (!row) continue;
      for (var k = 0; k < titleKeys.length; k++) {
        if (row[titleKeys[k]] != null && String(row[titleKeys[k]]).toLowerCase() === lower) return row;
      }
    }
    return items[0] || null;
  }

  if (isTv) {
    var season = Number(ctx.season) || 1;
    var episode = Number(ctx.episode) || 1;
    return ctx
      .fetch(
        origin +
          '/v1/shows?filters[q]=' +
          encodeURIComponent(title) +
          '&expand=episodes.streams',
        { headers: headers },
      )
      .then(function (r) {
        if (!r.ok) return [];
        return r.json();
      })
      .then(function (data) {
        if (!data || !Array.isArray(data.items) || !data.items.length) return [];
        var show = pickByTmdbOrTitle(data.items, ['title', 'name']);
        var eps = show && Array.isArray(show.episodes) ? show.episodes : [];
        var hit = null;
        for (var i = 0; i < eps.length; i++) {
          var ep = eps[i];
          if (!ep) continue;
          if (Number(ep.season) === season && Number(ep.episode) === episode) {
            hit = ep;
            break;
          }
        }
        return rowsFromStreams(hit && hit.streams, 'LMScript');
      })
      .catch(function () {
        return [];
      });
  }

  return ctx
    .fetch(
      origin +
        '/v1/movies?filters[q]=' +
        encodeURIComponent(title) +
        '&expand=streams',
      { headers: headers },
    )
    .then(function (r) {
      if (!r.ok) return [];
      return r.json();
    })
    .then(function (data) {
      if (!data || !Array.isArray(data.items) || !data.items.length) return [];
      var movie = pickByTmdbOrTitle(data.items, ['title']);
      return rowsFromStreams(movie && movie.streams, 'LMScript');
    })
    .catch(function () {
      return [];
    });
}
