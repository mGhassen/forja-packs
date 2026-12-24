var SPECS = {
  origin: 'https://1movies.stream',
  tmdbKey: '439c478a771f35c05022f9feabcca01c',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var origin = String(cfg.origin || SPECS.origin).replace(/\/$/, '');
  var tmdbKey = cfg.tmdbKey || SPECS.tmdbKey;
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
  var htmlHeaders = {
    'User-Agent': ua,
    Accept: 'text/html,application/xhtml+xml',
    Referer: origin + '/',
  };
  var ajaxHeaders = {
    'User-Agent': ua,
    Accept: 'application/json, text/javascript, */*; q=0.01',
    Referer: origin + '/',
    'X-Requested-With': 'XMLHttpRequest',
  };
  var isTv = ctx.type === 'tv' || ctx.type === 'series';
  var tmdbId = String(ctx.tmdbId || '').trim();

  function pad(n) {
    n = parseInt(n, 10) || 1;
    return n < 10 ? '0' + n : String(n);
  }

  function abs(u, base) {
    if (!u) return '';
    if (/^https?:/i.test(u)) return u;
    try {
      return new URL(u, base || origin + '/').toString();
    } catch (e) {
      return u;
    }
  }

  function getText(url, headers) {
    return ctx.fetch(url, { headers: headers || htmlHeaders }).then(function (r) {
      return r.text();
    });
  }

  function mediaMeta() {
    var title = String(ctx.title || '').trim();
    var year = String(ctx.year || '').substring(0, 4);
    if (title) return Promise.resolve({ title: title, year: year });
    if (!tmdbId) return Promise.resolve({ title: '', year: '' });
    var kind = isTv ? 'tv' : 'movie';
    return ctx
      .fetch(
        'https://tmdb.forjahq.xyz/3/' +
          kind +
          '/' +
          encodeURIComponent(tmdbId) +
          '?api_key=' +
          encodeURIComponent(tmdbKey),
        { headers: { Accept: 'application/json', 'User-Agent': ua } },
      )
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        return {
          title: (isTv ? d.name : d.title) || '',
          year: String((isTv ? d.first_air_date : d.release_date) || '').substring(0, 4),
        };
      })
      .catch(function () {
        return { title: '', year: '' };
      });
  }

  function pickHit(html, meta) {
    var want = isTv ? '/watch-series/' : '/watch-movie/';
    var year = String(meta.year || '');
    var hits = [];
    String(html || '').replace(/href=["']([^"']+)["']/gi, function (_, href) {
      var u = abs(href, origin + '/');
      if (u.indexOf(want) >= 0) hits.push(u);
      return _;
    });
    if (!hits.length) return '';
    if (year) {
      for (var i = 0; i < hits.length; i++) {
        if (hits[i].indexOf('-' + year + '-') >= 0 || hits[i].indexOf('-' + year + '/') >= 0) {
          return hits[i];
        }
      }
    }
    return hits[0];
  }

  function slugFromWatch(url) {
    var m = String(url || '').match(/\/watch-(?:movie|series)\/([^/?#]+)/i);
    return m ? m[1] : '';
  }

  function watchUrl(meta) {
    return getText(origin + '/livesearch?q=' + encodeURIComponent(meta.title), {
      'User-Agent': ua,
      Accept: 'text/html',
      Referer: origin + '/',
      'X-Requested-With': 'XMLHttpRequest',
    }).then(function (html) {
      var hit = pickHit(html, meta);
      if (hit) return hit;
      var slug = String(meta.title || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      return getText(origin + '/search/' + encodeURIComponent(slug) + '/').then(function (page) {
        return pickHit(page, meta);
      });
    });
  }

  function playPage(watch, meta) {
    if (!isTv) return Promise.resolve(watch);
    var slug = slugFromWatch(watch);
    if (!slug) return Promise.resolve('');
    var ep =
      origin +
      '/episode/' +
      slug +
      '/s' +
      pad(ctx.season || 1) +
      '-e' +
      pad(ctx.episode || 1) +
      '/';
    return Promise.resolve(ep);
  }

  function tokenFrom(html) {
    var m = String(html || '').match(/data-token=["']([^"']+)["']/i);
    return m ? m[1] : '';
  }

  function serversFromToken(token, referer) {
    var body = 'players_show=' + encodeURIComponent(token);
    return ctx
      .fetch(origin + '/ajax/ajax.php', {
        method: 'POST',
        headers: Object.assign({}, ajaxHeaders, {
          Referer: referer || origin + '/',
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        }),
        body: body,
      })
      .then(function (r) {
        return r.json();
      })
      .then(function (arr) {
        return Array.isArray(arr) ? arr : [];
      })
      .catch(function () {
        return [];
      });
  }

  function extractPlayable(html, embedUrl) {
    var text = String(html || '');
    var unpacked = (globalThis.__engineUnpack && globalThis.__engineUnpack(text)) || text;
    var src =
      (unpacked.match(/file:\s*["'](https?:[^"']+)["']/) ||
        unpacked.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/) ||
        unpacked.match(/(https?:\/\/[^"'\s]+\.mp4[^"'\s]*)/) ||
        [])[1] || '';
    return src;
  }

  function row(url, name, referer) {
    return {
      url: url,
      name: 'YFlix ' + (name || 'Server'),
      quality: url.indexOf('.m3u8') >= 0 ? 'Adaptive' : 'Auto',
      headers: { 'User-Agent': ua, Referer: referer || origin + '/' },
    };
  }

  function resolveEmbed(server) {
    var link = server && server.link ? String(server.link) : '';
    var name = (server && server.name) || 'Server';
    if (!link) return Promise.resolve([]);
    if (/\.m3u8|\.mp4/i.test(link)) return Promise.resolve([row(link, name, origin + '/')]);
    function fromHtml(html) {
      var file = extractPlayable(html, link);
      if (!file) return [];
      var r = row(file, name, link);
      r.pngStrip = 'auto';
      return [r];
    }
    function hopRows() {
      if (typeof ctx.hop !== 'function') return Promise.resolve([]);
      return ctx.hop(link).then(function (rows) {
        return (rows || [])
          .filter(function (r) {
            return r && r.url && !/r66nv9ed\.com/i.test(r.url);
          })
          .map(function (r) {
            return {
              url: r.url,
              name: 'YFlix ' + name,
              quality: r.quality || '',
              pngStrip: 'auto',
              headers: r.headers || { 'User-Agent': ua, Referer: link },
            };
          });
      });
    }
    var embedHeaders = {
      'User-Agent': ua,
      Accept: 'text/html,application/xhtml+xml',
      Referer: origin + '/',
    };
    return getText(link, embedHeaders)
      .then(function (html) {
        var rows = fromHtml(html);
        if (rows.length) return rows;
        if (typeof ctx.chromeFetch === 'function') {
          return ctx.chromeFetch(link, { headers: embedHeaders }).then(function (r) {
            return r.text();
          }).then(function (html2) {
            var rows2 = fromHtml(html2);
            return rows2.length ? rows2 : hopRows();
          });
        }
        return hopRows();
      })
      .catch(function () {
        return hopRows();
      });
  }

  return mediaMeta()
    .then(function (meta) {
      if (!meta.title) return [];
      return watchUrl(meta).then(function (watch) {
        if (!watch) return [];
        return playPage(watch, meta).then(function (page) {
          if (!page) return [];
          return getText(page).then(function (html) {
            var token = tokenFrom(html);
            if (!token) return [];
            return serversFromToken(token, page).then(function (servers) {
              var ordered = servers.slice().sort(function (a, b) {
                var an = String((a && a.name) || '').toLowerCase();
                var bn = String((b && b.name) || '').toLowerCase();
                if (an.indexOf('vidmoly') >= 0) return -1;
                if (bn.indexOf('vidmoly') >= 0) return 1;
                return 0;
              });
              return Promise.all(ordered.map(resolveEmbed)).then(function (groups) {
                var out = [];
                var seen = {};
                for (var i = 0; i < groups.length; i++) {
                  var rows = groups[i] || [];
                  for (var j = 0; j < rows.length; j++) {
                    var r = rows[j];
                    if (!r || !r.url || seen[r.url]) continue;
                    seen[r.url] = true;
                    out.push(r);
                  }
                }
                return out;
              });
            });
          });
        });
      });
    })
    .catch(function () {
      return [];
    });
}
