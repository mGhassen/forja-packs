var SPECS = {
  "api": "https://promox.vidnest.fun",
  "origin": "https://vidnest.fun",
  "secret": "K3p8vQ2mX9rL5wZ0fN7bG1sH4tJ6dC9_y8S3wM1nQ5pL2",
  "alphabet": "RB0fpH8ZEyVLkv7c2i6MAJ5u3IKFDxlS1NTsnGaqmXYdUrtzjwObCgQP94hoeW+/="
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var api = cfg.api;
  var origin = cfg.origin;
  var secret = cfg.secret || SPECS.secret;
  var alphabet = cfg.alphabet;
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';
  var headers = {
    'User-Agent': ua,
    Accept: 'application/json, text/plain, */*',
    Origin: origin,
    Referer: origin + '/',
  };
  var tmdbId = String(ctx.tmdbId || '');
  var isMovie = ctx.type === 'movie';
  var isAnime = ctx.type === 'anime';
  // Paths match vidnest.fun player (2026-09): Lamda/Zeta/Filxer/Ophim/…
  var servers = cfg.servers || [
    { id: 'lamda', name: 'Lamda', movie: 'allmovies/movie', tv: 'allmovies/tv', preferLang: 'english' },
    { id: 'zeta', name: 'Zeta', movie: 'nextgencloudfabric/movie', tv: 'nextgencloudfabric/tv' },
    { id: 'filxer', name: 'Filxer', movie: 'rogflix/movie', tv: 'rogflix/tv' },
    { id: 'ophim', name: 'Ophim', movie: 'klikxxi/movie', tv: 'klikxxi/tv' },
    { id: 'prime', name: 'Prime', movie: 'vidrock/movie', tv: 'vidrock/tv' },
    { id: 'alfa', name: 'Alfa', movie: 'videasy/movie', tv: 'videasy/tv' },
    { id: 'beta', name: 'Beta', movie: 'vidxyz/movie', tv: 'vidxyz/tv' },
    { id: 'sigma', name: 'Sigma', movie: 'hollymoviehd/movie', tv: 'hollymoviehd/tv' },
    { id: 'gama', name: 'Gama', movie: 'vidzee/movie', tv: 'vidzee/tv' },
    { id: 'catflix', name: 'Catflix', movie: 'yflix/movie', tv: 'yflix/tv' },
    { id: 'hexa', name: 'Hexa', movie: 'vidlink/movie', tv: 'vidlink/tv' },
    { id: 'delta', name: 'Delta', movie: 'allmovies/movie', tv: 'allmovies/tv', preferLang: 'hindi' },
  ];

  function decryptCipher(data) {
    var index = {};
    for (var i = 0; i < alphabet.length; i++) index[alphabet[i]] = i;
    var out = [];
    for (var t = 0; t < data.length; t += 4) {
      var chunk = data.substring(t, Math.min(t + 4, data.length));
      while (chunk.length < 4) chunk += '=';
      var l = [0, 1, 2, 3].map(function (e) {
        return index[chunk[e]] == null ? 64 : index[chunk[e]];
      });
      out.push((l[0] << 2) | (l[1] >> 4));
      if (l[2] !== 64) out.push(((l[1] & 15) << 4) | (l[2] >> 2));
      if (l[3] !== 64) out.push(((l[2] & 3) << 6) | l[3]);
    }
    var bytes = new Uint8Array(out);
    var s = '';
    for (var j = 0; j < bytes.length; j++) s += String.fromCharCode(bytes[j]);
    try {
      return decodeURIComponent(escape(s));
    } catch (e) {
      return s;
    }
  }

  function b64urlToB64(s) {
    var t = String(s || '')
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    while (t.length % 4) t += '=';
    return t;
  }

  function streamNonce() {
    var s = '';
    for (var i = 0; i < 16; i++) s += String.fromCharCode(Math.floor(Math.random() * 256));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function withNonce(uri) {
    return uri + (uri.indexOf('?') >= 0 ? '&' : '?') + '_n=' + encodeURIComponent(streamNonce());
  }

  function decryptV2(d, n) {
    var C = ctx.crypto;
    if (!C || !d || !n || !secret) return '';
    try {
      var hex = C.enc.Hex.stringify(C.enc.Base64.parse(b64urlToB64(d)));
      if (hex.length < 56) return '';
      var iv = C.enc.Hex.parse(hex.substring(0, 24));
      var ct = C.enc.Hex.parse(hex.substring(24));
      var key = C.SHA256(String(n) + '|' + secret);
      var pt = C.AES.decrypt(
        { ciphertext: ct },
        key,
        { iv: iv, mode: C.mode.GCM },
      );
      return C.enc.Utf8.stringify(pt) || '';
    } catch (e) {
      return '';
    }
  }

  function decodeBody(body) {
    try {
      var map = JSON.parse(body);
      if (!map || typeof map !== 'object') return null;
      if (Number(map.v) === 2 && map.d) {
        var plain = decryptV2(map.d, map.n);
        if (!plain) return null;
        var parsedV2 = JSON.parse(plain);
        return parsedV2 && typeof parsedV2 === 'object' ? parsedV2 : null;
      }
      if (map.encrypted === true && map.data) {
        var plainOld = decryptCipher(String(map.data));
        var parsed = JSON.parse(plainOld);
        return parsed && typeof parsed === 'object' ? parsed : null;
      }
      return map;
    } catch (e) {
      return null;
    }
  }

  function isDirect(u) {
    return (
      /\.m3u8(\?|$)/i.test(u) ||
      /\.mp4(\?|$)/i.test(u) ||
      /\/mp4\//i.test(u) ||
      /master\.txt(\?|$)/i.test(u) ||
      /\/hls\d*\//i.test(u)
    );
  }

  function preferLangMatch(want, language) {
    if (!want) return true;
    var w = String(want).toLowerCase();
    var l = String(language || '').toLowerCase();
    if (!l) return true;
    return l === w || l.indexOf(w) === 0;
  }

  function emit(json, server) {
    var rows = [];
    var prefer = server && server.preferLang;
    function push(u, name, quality, language, hdrs) {
      if (!u) return;
      if (prefer && !preferLangMatch(prefer, language)) return;
      rows.push({
        url: u,
        name: name || server.name,
        quality: quality || '',
        language: language || '',
        headers: hdrs || { 'User-Agent': ua },
        pngStrip: 'auto',
      });
    }
    var urlField = json.url;
    if (Array.isArray(urlField)) {
      urlField.forEach(function (row) {
        var link = (row && (row.link || row.url)) || '';
        if (!link) return;
        push(link, server.name, String(row.resolution || ''), String(row.lang || ''));
      });
    } else if (typeof urlField === 'string' && urlField) {
      push(urlField, server.name, '', '', json.headers || { 'User-Agent': ua });
    }
    (json.streams || []).forEach(function (row) {
      var u = row && row.url;
      if (!u) return;
      push(
        u,
        server.name,
        String(row.quality || row.type || ''),
        String(row.language || row.lang || ''),
        row.headers,
      );
    });
    (json.sources || []).forEach(function (row) {
      var u = row && (row.file || row.url);
      if (!u) return;
      push(
        u,
        server.name,
        String(row.quality || row.type || ''),
        String(row.language || row.lang || ''),
        row.headers || json.headers,
      );
    });
    return rows;
  }

  function resolveRows(rows) {
    return Promise.all(
      rows.map(function (r) {
        if (isDirect(r.url)) return Promise.resolve([r]);
        return ctx.hop(r.url).then(function (hopped) {
          return hopped && hopped.length ? hopped : [r];
        });
      }),
    ).then(function (groups) {
      return [].concat.apply([], groups);
    });
  }

  function anilistId() {
    if (ctx.anilistId) return Number(ctx.anilistId) || 0;
    var fromHost = globalThis.__engineCtxAnilist && globalThis.__engineCtxAnilist(ctx);
    return fromHost ? Number(fromHost) || 0 : 0;
  }

  function animeExtract() {
    var al = anilistId();
    if (!al) return Promise.resolve([]);
    var ep = Number(ctx.mappedEpisode || ctx.episode || 1) || 1;
    // Paths + referers match the vidnest.fun anime player (2026-10):
    // Anitaku → hianime/…/hd-2 (CDN 403s without the megaplay referer),
    // Aniwave → aniwave_hls (per-source referer), Megaplay → animehub.
    var animeServers = (cfg.servers || []).filter(function (s) {
      return s && s.path;
    });
    if (!animeServers.length) {
      animeServers = [
        { id: 'anitaku', name: 'Anitaku', path: 'hianime/anime/{al}/{ep}/{cat}/hd-2', referer: 'https://megaplay.buzz/', pngStrip: 'auto' },
        { id: 'aniwave', name: 'Aniwave', path: 'aniwave_hls/{al}/{ep}/{cat}', referer: 'https://play.echovideo.ru/' },
        { id: 'megaplay', name: 'Megaplay', path: 'animehub/{al}/{ep}/{cat}', pngStrip: 'auto' },
      ];
    }
    var cats =
      (globalThis.__engineAudioCategories &&
        globalThis.__engineAudioCategories(ctx)) ||
      ['sub', 'dub'];

    function streamHeaders(referer) {
      var h = { 'User-Agent': ua };
      if (!referer) return h;
      h.Referer = referer;
      var m = String(referer).match(/^(https?:\/\/[^/]+)/i);
      if (m) h.Origin = m[1];
      return h;
    }

    function animeRows(json, server, cat) {
      var rows = [];
      var srcs = [].concat(json.sources || [], json.multiSrc || []);
      srcs.forEach(function (src) {
        var u = src && (src.file || src.url);
        if (!u) return;
        var row = {
          url: u,
          name: (server.name || server.id) + ' (' + cat.toUpperCase() + ')',
          quality: String(src.quality || ''),
          language: cat === 'dub' ? 'Dub' : 'Sub',
          headers: streamHeaders(src.referer || server.referer),
        };
        if (server.pngStrip) row.pngStrip = server.pngStrip;
        rows.push(row);
      });
      return rows;
    }

    var tasks = [];
    animeServers.forEach(function (server) {
      cats.forEach(function (cat) {
        var uri = withNonce(
          api +
            '/' +
            String(server.path)
              .replace('{al}', al)
              .replace('{ep}', ep)
              .replace('{cat}', cat),
        );
        tasks.push(
          ctx
            .fetch(uri, { headers: headers })
            .then(function (r) {
              if (!r.ok) return [];
              return r.text();
            })
            .then(function (body) {
              var json = decodeBody(body);
              if (!json) return [];
              return resolveRows(animeRows(json, server, cat));
            })
            .catch(function () {
              return [];
            }),
        );
      });
    });
    return Promise.all(tasks).then(function (groups) {
      var out = [];
      var seen = {};
      groups.forEach(function (rows) {
        (rows || []).forEach(function (r) {
          if (!r || !r.url || seen[r.url]) return;
          seen[r.url] = true;
          out.push(r);
        });
      });
      return out;
    });
  }

  if (isAnime) {
    return animeExtract().then(function (out) {
      if (out.length) return out;
      return [];
    });
  }

  var tasks = servers.map(function (server) {
    var path = isMovie ? server.movie : server.tv;
    if (!path) return Promise.resolve([]);
    var suffix = isMovie
      ? '/' + tmdbId
      : '/' + tmdbId + '/' + (ctx.season || 1) + '/' + (ctx.episode || 1);
    var uri = withNonce(api + '/' + path + suffix);
    return ctx
      .fetch(uri, { headers: headers })
      .then(function (r) {
        if (!r.ok) return [];
        return r.text();
      })
      .then(function (body) {
        var json = decodeBody(body);
        if (!json) return [];
        return resolveRows(emit(json, server));
      })
      .catch(function () {
        return [];
      });
  });

  return Promise.all(tasks).then(function (groups) {
    var out = [];
    var seen = {};
    groups.forEach(function (rows) {
      (rows || []).forEach(function (r) {
        if (!r || !r.url || seen[r.url]) return;
        seen[r.url] = true;
        out.push(r);
      });
    });
    if (out.length) {
      out.sort(function (a, b) {
        var ah = String((a && a.url) || '').toLowerCase();
        var bh = String((b && b.url) || '').toLowerCase();
        var aBox = ah.indexOf('hakunaymatata.com') >= 0;
        var bBox = bh.indexOf('hakunaymatata.com') >= 0;
        if (aBox !== bBox) return aBox ? 1 : -1;
        return 0;
      });
      return out;
    }
    return [];
  });
}
