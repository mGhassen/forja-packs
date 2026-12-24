var SPECS = {
  origin: 'https://zxcstream.cc',
  aesKey: '7f4c9e2a81d63b05c4f7a9e8126d3b50e1a8c7f23d9465ab0c6e9f1d4a7b832c',
  servers: ['alatreon', 'valstrax', 'orion', 'berkas'],
  fields: {
    id: 'a8f31c9e72d64b05f341a3ecb310',
    fToken: 'd5b92e71a4c3348306e9263384c20',
    ts: '7c4e91b2d8f5360343ae671285f306',
    token: 'e2a76d4c91b343843506d9c523b8406',
    title: '9f3b72d1c6e8534032b9e43c6583f20',
    year: 'b6d28f41a94c370e3c34a926b310',
    season: '3e8a51d347cf94a643e5f7293c410',
    episode: 'f1c74b3492a806831f5a729b640d',
    imdbId: '6d2f91ac534e7ba6334d1f82e3745c10',
    path: 'c8a35f719e20f134a3c6e73429d5310',
    mediaType: '2b7e4683433503e19d234a337b548c610',
    date: 'a4d82f61eb7d93af246c8154e720',
  },
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var origin = String(cfg.origin || '').replace(/\/$/, '');
  var aesKey = cfg.aesKey || SPECS.aesKey;
  var servers = cfg.servers || SPECS.servers;
  var fields = cfg.fields || SPECS.fields;
  if (!origin) return Promise.resolve([]);

  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var headers = {
    'User-Agent': ua,
    Referer: origin + '/',
    Origin: origin,
    Accept: 'application/json, text/plain, */*',
  };

  var isTv = ctx.type === 'tv' || ctx.type === 'series';
  var mediaType = isTv ? 'tv' : 'movie';
  var tmdbId = ctx.tmdbId;
  if (tmdbId == null || tmdbId === '') return Promise.resolve([]);
  var season = ctx.season || 1;
  var episode = ctx.episode || 1;

  function encryptFrontendToken(payload) {
    if (!ctx.crypto || !ctx.crypto.AES) return '';
    try {
      return ctx.crypto.AES.encrypt(JSON.stringify(payload), aesKey).toString();
    } catch (e) {
      return '';
    }
  }

  function decryptLink(ciphertext) {
    if (!ctx.crypto || !ctx.crypto.AES || !ciphertext) return '';
    try {
      return ctx.crypto.AES.decrypt(String(ciphertext), aesKey).toString(ctx.crypto.enc.Utf8) || '';
    } catch (e) {
      return '';
    }
  }

  function details() {
    var kind = isTv ? 'tv' : 'movie';
    return ctx
      .fetch(origin + '/backend/xxxx/details/' + kind + '/' + encodeURIComponent(String(tmdbId)) + '?language=en-US', {
        headers: headers,
      })
      .then(function (r) {
        return r.json();
      })
      .catch(function () {
        return {};
      });
  }

  function probe(server, info) {
    var payload = {
      id: String(tmdbId),
      media_type: mediaType,
      path: server,
    };
    if (isTv) {
      payload.season = season;
      payload.episode = episode;
    }
    var fToken = encryptFrontendToken(payload);
    if (!fToken) return Promise.resolve([]);

    var mint = {};
    mint[fields.id] = String(tmdbId);
    mint[fields.mediaType] = mediaType;
    mint[fields.path] = server;
    mint[fields.fToken] = fToken;
    if (isTv) {
      mint[fields.season] = season;
      mint[fields.episode] = episode;
    }

    return ctx
      .fetch(origin + '/backend_/gay', {
        method: 'POST',
        headers: Object.assign({}, headers, { 'Content-Type': 'application/json' }),
        body: JSON.stringify(mint),
      })
      .then(function (r) {
        return r.json();
      })
      .then(function (tokenData) {
        if (!tokenData || !tokenData.token) return [];
        var title = info.title || ctx.title || '';
        var date = info.date || '';
        var year = info.year || String(ctx.year || '').substring(0, 4);
        var q = [];
        q.push(fields.id + '=' + encodeURIComponent(String(tmdbId)));
        q.push(fields.path + '=' + encodeURIComponent(server));
        q.push(fields.mediaType + '=' + encodeURIComponent(mediaType));
        q.push(fields.ts + '=' + encodeURIComponent(String(tokenData.ts || '')));
        q.push(fields.token + '=' + encodeURIComponent(String(tokenData.token)));
        q.push(fields.title + '=' + encodeURIComponent(title));
        q.push(fields.year + '=' + encodeURIComponent(year));
        q.push(fields.date + '=' + encodeURIComponent(date));
        if (isTv) {
          q.push(fields.season + '=' + encodeURIComponent(String(season)));
          q.push(fields.episode + '=' + encodeURIComponent(String(episode)));
        }
        if (info.imdbId) q.push(fields.imdbId + '=' + encodeURIComponent(info.imdbId));
        return ctx
          .fetch(origin + '/backend_/sources/' + server + '?' + q.join('&'), { headers: headers })
          .then(function (r) {
            return r.json();
          })
          .then(function (sourcesData) {
            var links = sourcesData && sourcesData.links;
            if (!Array.isArray(links)) return [];
            var rows = [];
            for (var i = 0; i < links.length; i++) {
              var item = links[i] || {};
              var url = decryptLink(item.link);
              if (!url || url.indexOf('http') !== 0) continue;
              rows.push({
                url: url,
                name: 'ZxcStream · ' + server,
                quality: item.quality || item.name || '1080p',
                headers: headers,
              });
            }
            return rows;
          });
      })
      .catch(function () {
        return [];
      });
  }

  return details()
    .then(function (data) {
      var date = isTv ? data.first_air_date || data.release_date || '' : data.release_date || data.first_air_date || '';
      var info = {
        title: (isTv ? data.name || data.title : data.title || data.name) || ctx.title || '',
        date: String(date || ''),
        year: String(date || ctx.year || '').substring(0, 4),
        imdbId: data.imdb_id || ctx.imdbId || '',
      };
      return Promise.all(servers.map(function (server) {
        return probe(server, info);
      }));
    })
    .then(function (chunks) {
      var rows = [];
      var seen = {};
      for (var i = 0; i < chunks.length; i++) {
        var part = chunks[i] || [];
        for (var j = 0; j < part.length; j++) {
          var item = part[j];
          if (!item || !item.url || seen[item.url]) continue;
          seen[item.url] = true;
          rows.push(item);
        }
      }
      return rows;
    })
    .catch(function () {
      return [];
    });
}
