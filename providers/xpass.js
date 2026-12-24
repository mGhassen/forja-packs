var SPECS = {
  origin: 'https://play.xpass.top',
  authToken:
    'de21073d24bca9b50f189b402ac870734cf945f2085cb7e1a4fc453fcfe4f57e',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var origin = String(cfg.origin || '').replace(/\/$/, '');
  var authToken = String(cfg.authToken || '');
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var isTv = ctx.type === 'tv';
  var tmdbId = ctx.tmdbId != null && String(ctx.tmdbId).trim() ? String(ctx.tmdbId).trim() : '';
  if (!tmdbId) return Promise.resolve([]);

  var page =
    origin +
    '/e/' +
    (isTv ? 'tv/' + tmdbId + '/' + (ctx.season || 1) + '/' + (ctx.episode || 1) : 'movie/' + tmdbId) +
    '?autostart=true';
  var reqHeaders = {
    Accept: '*/*',
    'User-Agent': ua,
    Origin: origin,
    Referer: page,
    Cookie: 'auth_token=' + authToken,
  };
  var playHeaders = {
    Origin: origin,
    Referer: origin + '/',
    'User-Agent': ua,
  };

  function isDecoyHost(url) {
    return /(^|\.)(vid|tik)\.1x2\.space$/i.test(String(url || '').replace(/^https?:\/\//, '').split('/')[0]);
  }

  function resolveSource(src, playHdrs) {
    if (!src || typeof src !== 'object' || src.url == null) return Promise.resolve([]);
    var sUrl = String(src.url);
    var sName = src.name != null ? String(src.name) : 'Server';
    var playlistUrl = sUrl.indexOf('http') === 0 ? sUrl : origin + sUrl;
    if (playlistUrl.indexOf('playlist.json') < 0 && /\/playlist\/?$/.test(playlistUrl)) {
      playlistUrl += '.json';
    } else if (playlistUrl.indexOf('playlist.json') < 0 && playlistUrl.indexOf('/mdata/') >= 0) {
      playlistUrl = playlistUrl.replace(/\/?$/, '') + '.json';
    }
    return ctx
      .fetch(playlistUrl, { headers: reqHeaders })
      .then(function (r) {
        if (!r.ok) return [];
        return r.json();
      })
      .then(function (mdata) {
        if (!mdata || !Array.isArray(mdata.playlist) || !mdata.playlist.length) return [];
        var pl0 = mdata.playlist[0];
        if (!pl0 || !Array.isArray(pl0.sources) || !pl0.sources.length) return [];
        var list = pl0.sources;
        var target = null;
        var i;
        for (i = 0; i < list.length; i++) {
          if (list[i] && list[i].type === 'hls') {
            target = list[i];
            break;
          }
        }
        if (!target) {
          for (i = 0; i < list.length; i++) {
            if (list[i] && typeof list[i] === 'object') {
              target = list[i];
              break;
            }
          }
        }
        if (!target || target.file == null) return [];
        var streamUrl = String(target.file);
        if (!/^https?:\/\//i.test(streamUrl) || isDecoyHost(streamUrl) || /\/video\/error/i.test(streamUrl)) {
          return [];
        }
        if (/tok\.1x2\.space/i.test(streamUrl)) return [];
        return promoteHls(streamUrl, playHdrs).then(function (playUrl) {
          if (!playUrl) return [];
          return [
            {
              url: playUrl,
              name: 'XPass · ' + sName,
              quality: '1080p',
              headers: playHdrs,
            },
          ];
        });
      })
      .catch(function () {
        return [];
      });
  }

  function fromBackups(sources, playHdrs) {
    if (!Array.isArray(sources) || !sources.length) return Promise.resolve([]);
    var ranked = sources.slice().sort(function (a, b) {
      var an = String((a && a.name) || '');
      var bn = String((b && b.name) || '');
      var as = /^LUL\b/i.test(an) ? 0 : /^VIP\b/i.test(an) ? 1 : /^VID\b|^TIK\b/i.test(an) ? 3 : 2;
      var bs = /^LUL\b/i.test(bn) ? 0 : /^VIP\b/i.test(bn) ? 1 : /^VID\b|^TIK\b/i.test(bn) ? 3 : 2;
      return as - bs;
    });
    return Promise.all(ranked.slice(0, 8).map(function (src) {
      return resolveSource(src, playHdrs);
    })).then(function (groups) {
      return [].concat.apply([], groups);
    });
  }

  function promoteHls(url, hdrs) {
    if (/\.m3u8(\?|$)/i.test(url) || /\.mp4(\?|$)/i.test(url)) return Promise.resolve(url);
    return ctx
      .fetch(url, { headers: hdrs })
      .then(function (r) {
        if (!r.ok) return '';
        return r.text().then(function (body) {
          var text = String(body || '');
          if (text.indexOf('#EXTM3U') < 0) return '';
          var lines = text.split(/\r?\n/);
          var i;
          for (i = 0; i < lines.length; i++) {
            var line = String(lines[i] || '').trim();
            if (!line || line.charAt(0) === '#') continue;
            if (!/\.m3u8(\?|$)/i.test(line)) continue;
            if (/^https?:\/\//i.test(line)) return line;
            if (line.charAt(0) === '/') {
              var host = url.match(/^https?:\/\/[^/]+/i);
              if (host) return host[0] + line;
            }
            return url.replace(/[^/]+$/, '') + line;
          }
          return '';
        });
      })
      .catch(function () {
        return '';
      });
  }

  function b64urlToB64(s) {
    var out = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
    while (out.length % 4) out += '=';
    return out;
  }

  function queryParam(url, name) {
    var re = new RegExp('[?&]' + name + '=([^&]+)');
    var m = String(url || '').match(re);
    if (!m) return '';
    try {
      return decodeURIComponent(m[1]);
    } catch (e) {
      return m[1];
    }
  }

  function pathOnly(url) {
    var s = String(url || '').replace(/^https?:\/\/[^/]+/i, '');
    var q = s.indexOf('?');
    return q >= 0 ? s.slice(0, q) : s;
  }

  function decryptData(dataUrl, body) {
    var C = ctx.crypto;
    if (!C || typeof C.SHA256 !== 'function' || !C.AES || !C.enc) return [];
    var token = queryParam(dataUrl, 'token');
    var path = pathOnly(dataUrl);
    var parts = token.split('.');
    if (path.indexOf('/data/') !== 0 || parts.length !== 2 || !/^[0-9a-fA-F]{64}$/.test(parts[1])) {
      return [];
    }
    try {
      var build = 'spv3-build-1787821613-50e5fc97c9dce367';
      var key = C.SHA256('spv3-data-response|' + build + '|' + path + '|' + token);
      var hex = C.enc.Hex.stringify(C.enc.Base64.parse(b64urlToB64(String(body || '').trim())));
      if (hex.length < 56) return [];
      var iv = C.enc.Hex.parse(hex.substring(0, 24));
      var ct = C.enc.Hex.parse(hex.substring(24));
      var pt = C.AES.decrypt({ ciphertext: ct }, key, { iv: iv, mode: C.mode.GCM });
      var plain = C.enc.Utf8.stringify(pt) || '';
      var parsed = JSON.parse(plain);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function sniffRows() {
    if (typeof ctx.browserSniff !== 'function') return Promise.resolve([]);
    ctx.log('xpass sniff ' + page);
    return ctx.browserSniff(page, { timeoutMs: 28000 }).then(function (payload) {
      var urls = (payload && payload.urls) || [];
      var hdrs = playHeaders;
      var seen = {};
      var out = [];
      urls.forEach(function (u) {
        u = String(u || '');
        if (!/^https?:\/\//i.test(u) || seen[u]) return;
        if (!/\/master\.m3u8(\?|$)/i.test(u) && !/\.mp4(\?|$)/i.test(u)) return;
        if (isDecoyHost(u) || /tiktokcdn\.com/i.test(u) || /\/video\/error/i.test(u)) return;
        if (/tok\.1x2\.space/i.test(u)) return;
        seen[u] = 1;
        out.push({
          url: u,
          name: 'XPass',
          quality: '1080p',
          headers: hdrs,
        });
      });
      ctx.log('xpass sniff streams=' + out.length);
      return out;
    });
  }

  function loadHttpSources() {
    return ctx.fetch(page, { headers: reqHeaders }).then(function (r) {
      if (!r.ok) return [];
      return r.text().then(function (body) {
        var html = String(body || '');
        var match = html.match(/var backups=(\[[\s\S]*?\])/);
        if (match && match[1]) {
          try {
            var parsed = JSON.parse(match[1]);
            if (Array.isArray(parsed) && parsed.length) return parsed;
          } catch (e) {}
        }
        var dataMatch = html.match(/var dataUrl="([^"]+)"/);
        if (!dataMatch || !dataMatch[1]) return [];
        var dataUrl = dataMatch[1];
        if (dataUrl.indexOf('http') !== 0) dataUrl = origin + dataUrl;
        return ctx.fetch(dataUrl, { headers: reqHeaders }).then(function (dr) {
          if (!dr.ok) return [];
          return dr.text().then(function (raw) {
            try {
              var j = JSON.parse(raw);
              if (Array.isArray(j)) return j;
              if (j && Array.isArray(j.backups)) return j.backups;
              if (j && Array.isArray(j.playlist)) return [];
            } catch (e2) {}
            return decryptData(dataUrl, raw);
          });
        });
      });
    });
  }

  return loadHttpSources()
    .then(function (sources) {
      return fromBackups(sources, playHeaders);
    })
    .then(function (rows) {
      if (rows && rows.length) return rows;
      return sniffRows();
    })
    .catch(function () {
      return sniffRows();
    });
}
