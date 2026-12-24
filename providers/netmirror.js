var SPECS = {
  site: 'https://net89.cc',
  newtv: 'https://tv.imgcdn.kim',
  tmdbKey: '1865f43a0549ca50d341dd9ab8b29f49',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var site = String(cfg.site || SPECS.site).replace(/\/$/, '');
  var newtv = String(cfg.newtv || SPECS.newtv).replace(/\/$/, '');
  var tmdbKey = cfg.tmdbKey || SPECS.tmdbKey;
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var isTv = ctx.type === 'tv' || ctx.type === 'series';
  var season = ctx.season || 1;
  var episode = ctx.episode || 1;

  function log(msg) {
    try {
      if (typeof ctx.log === 'function') ctx.log(String(msg));
    } catch (_) {}
  }

  function chromeJson(url, headers) {
    var fetchFn = typeof ctx.chromeFetch === 'function' ? ctx.chromeFetch : ctx.fetch;
    return fetchFn(url, { headers: headers || {} }).then(function (r) {
      return r.json();
    });
  }

  function chromeText(url, headers) {
    var fetchFn = typeof ctx.chromeFetch === 'function' ? ctx.chromeFetch : ctx.fetch;
    return fetchFn(url, { headers: headers || {} }).then(function (r) {
      return r.text();
    });
  }

  function titleP() {
    var title = String(ctx.title || '').trim();
    if (title) return Promise.resolve(title);
    var kind = isTv ? 'tv' : 'movie';
    return chromeJson(
      'https://tmdb.forjahq.xyz/3/' +
        kind +
        '/' +
        encodeURIComponent(String(ctx.tmdbId || '')) +
        '?api_key=' +
        encodeURIComponent(tmdbKey),
      { Accept: 'application/json', 'User-Agent': ua },
    ).then(function (d) {
      return (isTv ? d.name : d.title) || '';
    });
  }

  function abs(path) {
    var p = String(path || '');
    if (/^https?:/i.test(p)) return p;
    if (p.charAt(0) === '/') return site + p;
    return site + '/' + p;
  }

  function isDecoy(text) {
    var s = String(text || '');
    return s.indexOf('in=unknown') >= 0 || s.indexOf('/files/220884/') >= 0;
  }

  function parseEpNum(ep) {
    if (!ep) return null;
    if (ep.ep) return parseInt(ep.ep, 10);
    if (ep.epNum) return parseInt(String(ep.epNum).replace('E', ''), 10);
    return null;
  }

  function resolveEpisodeId(postData) {
    var seasons = postData.season || [];
    var seasonEntry = seasons[Math.max(0, season - 1)];
    var seasonId = seasonEntry && seasonEntry.id;
    if (!seasonId && season === 1) seasonId = postData.nextPageSeason;
    var selectedIdx = seasons.findIndex(function (s) {
      return s && s.selected === true;
    });
    var activeSeason = selectedIdx >= 0 ? selectedIdx + 1 : null;
    var found = null;
    (postData.episodes || []).filter(Boolean).forEach(function (ep) {
      var sNum = ep.sNum ? parseInt(String(ep.sNum).replace('S', ''), 10) : activeSeason;
      if (sNum === season && parseEpNum(ep) === episode) found = ep.id;
    });
    if (found) return Promise.resolve(found);
    if (!seasonId) return Promise.resolve(null);
    return chromeJson(
      site +
        '/episodes.php?id=' +
        encodeURIComponent(String(seasonId)) +
        '&page=1',
      { 'User-Agent': ua, Referer: site + '/', Accept: 'application/json' },
    )
      .then(function (data) {
        var hit = null;
        (data.episodes || []).filter(Boolean).forEach(function (ep) {
          if (parseEpNum(ep) === episode) hit = ep.id;
        });
        return hit;
      })
      .catch(function () {
        return chromeJson(
          newtv +
            '/newtv/episodes.php?id=' +
            encodeURIComponent(String(seasonId)) +
            '&page=1',
          {
            'User-Agent': ua,
            Accept: 'application/json',
            Ott: 'nf',
            'X-Requested-With': 'NetmirrorNewTV v1.0',
          },
        ).then(function (data) {
          var hit = null;
          (data.episodes || []).filter(Boolean).forEach(function (ep) {
            if (parseEpNum(ep) === episode) hit = ep.id;
          });
          return hit;
        });
      });
  }

  function playlistRows(playId) {
    var url =
      site +
      '/playlist.php?id=' +
      encodeURIComponent(String(playId)) +
      '&t=Video&tm=' +
      Date.now();
    return chromeJson(url, {
      'User-Agent': ua,
      Referer: site + '/',
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    }).then(function (data) {
      var row = Array.isArray(data) ? data[0] : data;
      var sources = (row && row.sources) || [];
      var chain = Promise.resolve([]);
      sources.forEach(function (src) {
        chain = chain.then(function (rows) {
          if (rows.length) return rows;
          if (!src || !src.file) return rows;
          var master = abs(src.file);
          return chromeText(master, {
            'User-Agent': ua,
            Referer: site + '/',
          }).then(function (body) {
            if (!body || body.indexOf('#EXTM3U') < 0 || isDecoy(master) || isDecoy(body)) {
              log('netmirror decoy ' + master);
              return [];
            }
            var q = 'Auto';
            if (/1080|Full HD/i.test(String(src.label || ''))) q = '1080p';
            else if (/720|Mid HD/i.test(String(src.label || ''))) q = '720p';
            else if (/480|Low HD/i.test(String(src.label || ''))) q = '480p';
            return [
              {
                url: master,
                name: 'NetMirror',
                quality: q,
                headers: { 'User-Agent': ua, Referer: site + '/' },
                pngStrip: 'auto',
              },
            ];
          });
        });
      });
      return chain;
    });
  }

  function sessionThenExtract(title) {
    var headers = {
      'User-Agent': ua,
      Referer: site + '/',
      Accept: 'application/json',
    };
    return chromeJson(site + '/search.php?s=' + encodeURIComponent(title), headers).then(
      function (search) {
        var hit = ((search && search.searchResult) || [])[0];
        if (!hit || !hit.id) {
          log('netmirror search miss ' + title);
          return [];
        }
        return chromeJson(
          site + '/post.php?id=' + encodeURIComponent(String(hit.id)),
          headers,
        ).then(function (post) {
          var playId = hit.id;
          if (isTv) {
            return resolveEpisodeId(post || {}).then(function (epId) {
              if (!epId) {
                log('netmirror episode miss');
                return [];
              }
              return playlistRows(epId);
            });
          }
          if (post && post.main_id) playId = post.main_id;
          return playlistRows(playId);
        });
      },
    );
  }

  var boot =
    typeof ctx.browserFetch === 'function'
      ? ctx.browserFetch(site + '/home').catch(function (e) {
          log('netmirror browser ' + (e && e.message ? e.message : e));
          return null;
        })
      : Promise.resolve(null);

  return boot
    .then(function () {
      return titleP();
    })
    .then(function (title) {
      if (!title) return [];
      return sessionThenExtract(title);
    })
    .catch(function (e) {
      log('netmirror fail ' + (e && e.message ? e.message : e));
      return [];
    });
}
