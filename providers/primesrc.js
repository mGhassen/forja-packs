var SPECS = {
  origin: 'https://primesrc.me',
  tmdbKey: '439c478a771f35c05022f9feabcca01c',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var origin = cfg.origin.replace(/\/$/, '');
  var tmdbKey = cfg.tmdbKey;
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
  var isTv = ctx.type !== 'movie';
  var tmdbId = String(ctx.tmdbId || '').trim();
  if (!tmdbId) return Promise.resolve([]);

  var http =
    typeof ctx.chromeFetch === 'function' ? ctx.chromeFetch.bind(ctx) : ctx.fetch.bind(ctx);

  var embedReferer = isTv
    ? origin +
      '/embed/tv?tmdb=' +
      encodeURIComponent(tmdbId) +
      '&season=' +
      (ctx.season || 1) +
      '&episode=' +
      (ctx.episode || 1)
    : origin + '/embed/movie?tmdb=' + encodeURIComponent(tmdbId);
  var headers = {
    'User-Agent': ua,
    Accept: 'application/json, text/plain, */*',
    Referer: embedReferer,
    Origin: origin,
  };

  function getJson(url) {
    return http(url, { headers: headers }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function tmdbImdb() {
    var kind = isTv ? 'tv' : 'movie';
    return ctx
      .fetch(
        'https://tmdb.forjahq.xyz/3/' +
          kind +
          '/' +
          encodeURIComponent(tmdbId) +
          '?api_key=' +
          encodeURIComponent(tmdbKey) +
          '&append_to_response=external_ids',
        { headers: { Accept: 'application/json', 'User-Agent': ua } },
      )
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        return (d.external_ids && d.external_ids.imdb_id) || '';
      })
      .catch(function () {
        return '';
      });
  }

  function listServers(imdbId) {
    var q =
      origin +
      '/api/v1/s?type=' +
      (isTv ? 'tv' : 'movie') +
      '&tmdb=' +
      encodeURIComponent(tmdbId);
    if (imdbId) q += '&imdb=' + encodeURIComponent(imdbId);
    if (isTv) {
      q +=
        '&season=' +
        encodeURIComponent(String(ctx.season || 1)) +
        '&episode=' +
        encodeURIComponent(String(ctx.episode || 1));
    }
    return getJson(q);
  }

  function pickUrl(j) {
    if (!j) return '';
    var url = j.url || j.link || j.file || j.src || j.embed || '';
    if (!url && j.data) {
      url = j.data.url || j.data.link || j.data.embed || j.data.file || '';
    }
    if (!url && j.result) {
      url = j.result.url || j.result.link || j.result.embed || '';
    }
    return url ? String(url) : '';
  }

  function rank(name) {
    var n = String(name || '').toLowerCase();
    if (n.indexOf('mixdrop') >= 0) return 0;
    if (n.indexOf('filemoon') >= 0 || n.indexOf('byse') >= 0) return 1;
    if (n.indexOf('dood') >= 0) return 2;
    if (n.indexOf('lulu') >= 0) return 3;
    if (n.indexOf('primevid') >= 0) return 4;
    return 5;
  }

  function sniffUrl(url, serverName) {
    if (typeof ctx.browserSniff !== 'function') return Promise.resolve([]);
    return ctx.browserSniff(url, { timeoutMs: 18000 }).then(function (sn) {
      var urls = (sn && sn.urls) || [];
      return urls
        .filter(function (u) {
          return u && /\.m3u8|\.mp4/i.test(u);
        })
        .map(function (u) {
          return {
            url: u,
            name: 'PrimeSrc ' + (serverName || ''),
            headers: headers,
            pngStrip: 'auto',
          };
        });
    });
  }

  return tmdbImdb()
    .then(function (imdbId) {
      return listServers(imdbId);
    })
    .then(function (payload) {
      var servers = ((payload && payload.servers) || []).slice().sort(function (a, b) {
        return rank(a && a.name) - rank(b && b.name);
      });
      if (!servers.length) return [];
      var seen = {};
      var sniffLater = [];
      return servers
        .reduce(function (prev, s) {
          return prev.then(function (acc) {
            if (acc.length) return acc;
            if (!s || !s.key || seen[s.key]) return acc;
            seen[s.key] = true;
            return getJson(origin + '/api/v1/l?key=' + encodeURIComponent(s.key))
              .then(function (j) {
                var url = pickUrl(j);
                if (!url) return acc;
                if (/\.m3u8|\.mp4/i.test(url)) {
                  return [{ url: url, name: 'PrimeSrc ' + (s.name || ''), headers: headers }];
                }
                if (/byseraguci|bxpway|primevid|primesunny|byse/i.test(url)) {
                  sniffLater.push({ url: url, name: s.name || '' });
                }
                return ctx.hop(url).then(function (rows) {
                  var mapped = (rows || []).map(function (r) {
                    return Object.assign({}, r, {
                      name: 'PrimeSrc ' + (s.name || r.name || ''),
                    });
                  });
                  return mapped.length ? mapped : acc;
                });
              })
              .catch(function () {
                return acc;
              });
          });
        }, Promise.resolve([]))
        .then(function (rows) {
          if (rows.length) return rows;
          return sniffLater.reduce(function (prev, item) {
            return prev.then(function (acc) {
              if (acc.length) return acc;
              return sniffUrl(item.url, item.name);
            });
          }, Promise.resolve([]));
        });
    })
    .catch(function () {
      return [];
    });
}
