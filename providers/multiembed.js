// 2Embed / MultiEmbed — live front door is 2embed.stream (2embed.cc sinkholed).
// Movie alt path: altserver → videoplayback → dhcplay shell → hanerix (StreamWish) packed HLS.
// TV alt path: playertv → nontongo servers → nested embeds → hop / unpack.
// Shared stack still points at vidcore.io (was vidcore.net); used as a secondary hop target.
var SPECS = {
  origin: 'https://2embed.stream',
  vidcore: 'https://vidcore.io',
  playerMap: {
    'dhcplay.com': 'hanerix.com',
  },
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var origin = String(cfg.origin || '').replace(/\/$/, '');
  var vidcore = String(cfg.vidcore || '').replace(/\/$/, '');
  var playerMap = cfg.playerMap || {};
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var tmdbId = String(ctx.tmdbId || '').trim();
  if (!tmdbId) return Promise.resolve([]);
  var isMovie = ctx.type === 'movie';
  var season = ctx.season || 1;
  var episode = ctx.episode || 1;
  var headers = { 'User-Agent': ua, Referer: origin + '/', Accept: 'text/html,*/*' };
  var label = ctx.pluginId === 'multiembed' ? 'MultiEmbed' : '2Embed';

  function headerGet(r, name) {
    if (!r || !r.headers) return '';
    if (r.headers.get) {
      return r.headers.get(name) || r.headers.get(String(name).toLowerCase()) || '';
    }
    return '';
  }

  function getText(url, extra) {
    return ctx
      .fetch(url, { headers: Object.assign({}, headers, extra || {}), redirect: 'follow' })
      .then(function (r) {
        return r.text().then(function (t) {
          return { url: r.url || url, status: r.status, text: t };
        });
      });
  }

  function headLocation(url, extra) {
    return ctx
      .fetch(url, {
        headers: Object.assign({}, headers, extra || {}),
        redirect: 'manual',
      })
      .then(function (r) {
        return {
          url: r.url || url,
          status: r.status,
          location: headerGet(r, 'location'),
          text: '',
        };
      })
      .catch(function () {
        return { url: url, status: 0, location: '', text: '' };
      });
  }

  function originOf(url) {
    var m = String(url || '').match(/^(https?:\/\/[^/]+)/i);
    return m ? m[1] : '';
  }

  function hostOf(url) {
    var m = String(url || '').match(/^https?:\/\/([^/:]+)/i);
    return m ? m[1].toLowerCase() : '';
  }

  function absUrl(u, base) {
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return u;
    try {
      return new URL(u, base).toString();
    } catch (e) {
      return u;
    }
  }

  function mapPlayer(url) {
    var u = String(url || '');
    var host = hostOf(u);
    var mapped = playerMap[host];
    if (!mapped) return u;
    return u.replace(host, mapped);
  }

  function toBase(n, a) {
    var alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
    if (n === 0) return '0';
    var s = '';
    while (n > 0) {
      s = alphabet.charAt(n % a) + s;
      n = Math.floor(n / a);
    }
    return s;
  }

  // Dean Edwards packer without the trailing `,0,{}` args that __engineUnpack requires.
  function unpackPacked(html) {
    var m = String(html || '').match(
      /}\('((?:\\'|[^'])*)',(\d+),(\d+),'((?:\\'|[^'])*)'\.split\('\|'\)\)\)/
    );
    if (!m) return '';
    var p = m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
    var a = parseInt(m[2], 10) || 36;
    var c = parseInt(m[3], 10) || 0;
    var k = m[4].split('|');
    while (c--) {
      if (c < k.length && k[c]) {
        p = p.replace(new RegExp('\\b' + toBase(c, a) + '\\b', 'g'), k[c]);
      }
    }
    return p;
  }

  function unpackHtml(html) {
    var packed = unpackPacked(html);
    if (packed) return packed;
    try {
      if (globalThis.__engineUnpack) return globalThis.__engineUnpack(html) || html;
    } catch (e) {}
    return html;
  }

  function row(url, name, referer) {
    var ref = referer || origin + '/';
    var o = originOf(ref) || origin;
    var out = {
      url: url,
      name: name || label,
      headers: { 'User-Agent': ua, Referer: ref, Origin: o },
    };
    if (/\.m3u8(\?|$)/i.test(url)) out.pngStrip = 'force';
    return out;
  }

  function streamUrlsFromHtml(html, pageUrl) {
    var unpacked = unpackHtml(html);
    var urls = [];
    function push(u) {
      u = absUrl(String(u || '').replace(/\\u0026/g, '&').replace(/\\\//g, '/'), pageUrl);
      if (!u || !/^https?:/i.test(u)) return;
      if (/\/video\/error|youtube\.com|llvpn\.|histats\.|googletag|\.vtt(\?|$)/i.test(u)) return;
      if (urls.indexOf(u) >= 0) return;
      urls.push(u);
    }
    var m;
    // Prefer site primary playlist (hls4/hls2) before txt mirrors.
    m = unpacked.match(/"hls4"\s*:\s*"([^"]+)"/);
    if (m) push(m[1]);
    m = unpacked.match(/"hls2"\s*:\s*"([^"]+)"/);
    if (m) push(m[1]);
    m = unpacked.match(/"hls3"\s*:\s*"([^"]+)"/);
    if (m) push(m[1]);
    m = unpacked.match(/file\s*:\s*["'](https?:[^"']+)["']/);
    if (m) push(m[1]);
    if (!urls.length) {
      (unpacked.match(/https?:\/\/[^"'\s<>]+/g) || []).forEach(function (u) {
        if (/\.m3u8(\?|$)/i.test(u) || /\/master\.txt(\?|$)/i.test(u) || /\/hls[0-9]?\//i.test(u)) {
          push(u);
        }
      });
    }
    return urls;
  }

  function resolvePlayer(playerUrl) {
    var finalUrl = mapPlayer(playerUrl);
    var playerRef = originOf(finalUrl) + '/';
    return getText(finalUrl, { Referer: origin + '/' })
      .then(function (res) {
        var page = res.url || finalUrl;
        var urls = streamUrlsFromHtml(res.text, page);
        if (urls.length) {
          return urls.map(function (u) {
            return row(u, label, playerRef);
          });
        }
        if (typeof ctx.hop !== 'function') return [];
        return ctx.hop(finalUrl).then(function (hopped) {
          return hopped && hopped.length ? hopped : [];
        });
      })
      .catch(function () {
        return [];
      });
  }

  function isJunkFrame(u) {
    return /youtube\.com|llvpn\.|googletag|disable-devtool|cdnjs\.|jsdelivr|acscdn|histats|cloudflareinsights|accountut\.com|doubleclick|histats\.com/i.test(
      String(u || '')
    );
  }

  function followIframes(pageUrl, html, depth) {
    depth = depth || 0;
    if (depth > 4) return Promise.resolve([]);
    var frames = [];
    String(html || '').replace(
      /(?:src|data-src)=["']([^"']+)["']/gi,
      function (_, s) {
        var u = absUrl(s, pageUrl);
        if (u && /^https?:/i.test(u) && !isJunkFrame(u)) {
          frames.push(u);
        }
        return _;
      }
    );
    if (!frames.length) {
      var direct = streamUrlsFromHtml(html, pageUrl);
      if (direct.length) {
        return Promise.resolve(
          direct.map(function (u) {
            return row(u, label);
          })
        );
      }
      return resolvePlayer(pageUrl);
    }
    return Promise.all(
      frames.slice(0, 6).map(function (frame) {
        return getText(frame, { Referer: pageUrl })
          .then(function (res) {
            var urls = streamUrlsFromHtml(res.text, res.url || frame);
            if (urls.length) {
              return urls.map(function (u) {
                return row(u, label);
              });
            }
            return followIframes(res.url || frame, res.text, depth + 1);
          })
          .catch(function () {
            return resolvePlayer(frame);
          });
      })
    ).then(function (groups) {
      return [].concat.apply([], groups);
    });
  }

  function movieAlt() {
    var altUrl = origin + '/altserver/' + tmdbId;
    return getText(altUrl).then(function (res) {
      var ds = (res.text.match(/data-src=["']([^"']+)["']/i) || [])[1];
      if (!ds) {
        ctx.error('multiembed: movie altserver missing data-src');
        return [];
      }
      var vp = absUrl(ds.replace(/&amp;/g, '&'), res.url || altUrl);
      return headLocation(vp, { Referer: altUrl }).then(function (redir) {
        var player = redir.location || '';
        if (!player) {
          return getText(vp, { Referer: altUrl }).then(function (body) {
            var loc =
              (body.text.match(/https?:\/\/(?:dhcplay|hanerix)\.com\/e\/[A-Za-z0-9]+[^"'\s]*/i) ||
                [])[0] || '';
            if (loc) return resolvePlayer(loc);
            if (/dhcplay|hanerix/i.test(body.url || '')) return resolvePlayer(body.url);
            return followIframes(body.url || vp, body.text, 0);
          });
        }
        return resolvePlayer(player);
      });
    });
  }

  function parseNontongoServers(html) {
    var servers = [];
    var key = html.indexOf('const cfg =');
    if (key < 0) key = html.indexOf('const cfg=');
    if (key >= 0) {
      var start = html.indexOf('{', key);
      if (start >= 0) {
        var depth = 0;
        var inStr = false;
        var esc = false;
        for (var i = start; i < html.length; i++) {
          var ch = html.charAt(i);
          if (inStr) {
            if (esc) esc = false;
            else if (ch === '\\') esc = true;
            else if (ch === '"') inStr = false;
            continue;
          }
          if (ch === '"') {
            inStr = true;
            continue;
          }
          if (ch === '{') depth++;
          else if (ch === '}') {
            depth--;
            if (depth === 0) {
              try {
                var cfgObj = JSON.parse(html.slice(start, i + 1));
                (cfgObj.servers || []).forEach(function (s) {
                  if (s && s.url) servers.push({ name: s.name || '', url: s.url });
                });
              } catch (e) {}
              break;
            }
          }
        }
      }
    }
    if (!servers.length) {
      (html.match(/https?:\/\/nontongo\.win\/watch\/[A-Za-z0-9_-]+/g) || []).forEach(function (u) {
        if (!servers.some(function (s) { return s.url === u; })) servers.push({ name: '', url: u });
      });
    }
    return servers;
  }

  function tvAlt() {
    var altUrl =
      origin +
      '/altserver/playertv.php?id=' +
      encodeURIComponent(tmdbId) +
      '&season=' +
      encodeURIComponent(season) +
      '&episode=' +
      encodeURIComponent(episode);
    return getText(altUrl).then(function (res) {
      var html = res.text || '';
      var direct =
        (html.match(
          /src=["'](https?:\/\/(?:hanerix|dhcplay)\.com\/+e\/[^"']+)["']/i
        ) || [])[1] ||
        (html.match(/https?:\/\/(?:hanerix|dhcplay)\.com\/+e\/[A-Za-z0-9]+[^"'\s]*/i) ||
          [])[0] ||
        '';
      if (direct) {
        return resolvePlayer(direct.replace(/\.com\/\/+e\//i, '.com/e/'));
      }
      var nt =
        (html.match(/src=["'](https?:\/\/nontongo\.win\/embed\/[^"']+)["']/i) || [])[1] ||
        (html.match(/https?:\/\/nontongo\.win\/embed\/[^"'\s]+/i) || [])[0] ||
        '';
      if (!nt) {
        ctx.error('multiembed: tv altserver missing player embed');
        return [];
      }
      return getText(nt, { Referer: altUrl }).then(function (embed) {
        var servers = parseNontongoServers(embed.text);
        if (!servers.length) return followIframes(embed.url || nt, embed.text, 0);
        return Promise.all(
          servers.slice(0, 4).map(function (server) {
            return getText(server.url, { Referer: nt })
              .then(function (watch) {
                return followIframes(watch.url || server.url, watch.text, 0);
              })
              .catch(function () {
                return [];
              });
          })
        ).then(function (groups) {
          return [].concat.apply([], groups);
        });
      });
    });
  }

  // TV alt lands on nontongo → vidnest.fun; pull a few vidnest API servers directly.
  function vidnestFallback() {
    var api = 'https://new.vidnest.fun';
    var alphabet =
      'RB0fpH8ZEyVLkv7c2i6MAJ5u3IKFDxlS1NTsnGaqmXYdUrtzjwObCgQP94hoeW+/=';
    var index = {};
    for (var i = 0; i < alphabet.length; i++) index[alphabet[i]] = i;
    var paths = isMovie
      ? ['allmovies/movie/' + tmdbId, 'nextgencloudfabric/movie/' + tmdbId]
      : [
          'allmovies/tv/' + tmdbId + '/' + season + '/' + episode,
          'nextgencloudfabric/tv/' + tmdbId + '/' + season + '/' + episode,
          'rogflix/tv/' + tmdbId + '/' + season + '/' + episode,
        ];
    var hdrs = {
      'User-Agent': ua,
      Accept: 'application/json, text/plain, */*',
      Origin: 'https://vidnest.fun',
      Referer: 'https://vidnest.fun/',
    };

    function decrypt(data) {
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
      var s = '';
      for (var j = 0; j < out.length; j++) s += String.fromCharCode(out[j]);
      try {
        return decodeURIComponent(escape(s));
      } catch (e) {
        return s;
      }
    }

    function decodeBody(body) {
      try {
        var map = JSON.parse(body);
        if (map && map.encrypted === true && map.data) {
          return JSON.parse(decrypt(String(map.data)));
        }
        return map;
      } catch (e) {
        return null;
      }
    }

    function emit(json) {
      var rows = [];
      function push(u) {
        if (!u || !/^https?:/i.test(u)) return;
        rows.push(row(u, label + ' · Nest', 'https://vidnest.fun/'));
      }
      if (typeof json.url === 'string') push(json.url);
      (Array.isArray(json.url) ? json.url : []).forEach(function (r) {
        push(r && (r.link || r.url));
      });
      (json.streams || []).forEach(function (r) {
        push(r && r.url);
      });
      (json.sources || []).forEach(function (r) {
        push(r && (r.file || r.url));
      });
      return rows;
    }

    return Promise.all(
      paths.map(function (path) {
        return ctx
          .fetch(api + '/' + path, { headers: hdrs })
          .then(function (r) {
            return r.ok ? r.text() : '';
          })
          .then(function (body) {
            var json = body ? decodeBody(body) : null;
            return json ? emit(json) : [];
          })
          .catch(function () {
            return [];
          });
      })
    ).then(function (groups) {
      return [].concat.apply([], groups);
    });
  }

  ctx.log('start tmdb=' + tmdbId + ' type=' + (isMovie ? 'movie' : 'tv'));

  var primary = isMovie ? movieAlt() : tvAlt();
  return Promise.all([
    primary.catch(function () {
      return [];
    }),
    vidnestFallback().catch(function () {
      return [];
    }),
  ])
    .then(function (groups) {
      var seen = {};
      var out = [];
      [].concat.apply([], groups).forEach(function (r) {
        if (!r || !r.url || seen[r.url]) return;
        if (/\.vtt(\?|$)/i.test(r.url)) return;
        seen[r.url] = true;
        if (!r.name) r.name = label;
        out.push(r);
      });
      out.sort(function (a, b) {
        function rank(u) {
          u = String((u && u.url) || '');
          // Prefer edge HLS; hanerix /stream/ is sometimes an ad ladder.
          if (/premilkyway\.|mentalhealthfocus\.|supplychainhub\.|mediaexpressionhub\./i.test(u) && /\.m3u8(\?|$)/i.test(u))
            return 0;
          if (/\.m3u8(\?|$)/i.test(u) && !/hanerix\.com\/stream\//i.test(u)) return 1;
          if (/hanerix\.com\/stream\//i.test(u)) return 2;
          return 3;
        }
        return rank(a) - rank(b);
      });
      if (!out.length) ctx.error('multiembed: no playable streams');
      ctx.log('multiembed: streams=' + out.length);
      return out;
    })
    .catch(function (e) {
      ctx.error(e && e.message ? e.message : e);
      return [];
    });
}
