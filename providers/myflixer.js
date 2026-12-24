var SPECS = {
  base: 'https://myflixer.sc',
  tmdbKey: '1865f43a0549ca50d341dd9ab8b29f49',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var base = String(cfg.base || '').replace(/\/$/, '');
  var tmdbKey = cfg.tmdbKey;
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
  var hdrs = { 'User-Agent': ua, Referer: base + '/', Accept: 'text/html,application/xhtml+xml' };
  var ajax = {
    'User-Agent': ua,
    Referer: base + '/',
    Accept: 'application/json, text/javascript, */*; q=0.01',
    'X-Requested-With': 'XMLHttpRequest',
  };
  var isTv = ctx.type !== 'movie';

  function fetchText(url, extra) {
    return ctx.fetch(url, { headers: Object.assign({}, hdrs, extra || {}) }).then(function (r) {
      return r.text();
    });
  }

  function fetchJson(url) {
    return ctx.fetch(url, { headers: ajax }).then(function (r) {
      return r.json();
    });
  }

  function normalize(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .trim();
  }

  function titleFromTmdb() {
    var have = String(ctx.title || '').trim();
    if (have) return Promise.resolve(have);
    var kind = isTv ? 'tv' : 'movie';
    return ctx
      .fetch(
        'https://tmdb.forjahq.xyz/3/' +
          kind +
          '/' +
          encodeURIComponent(String(ctx.tmdbId || '')) +
          '?api_key=' +
          encodeURIComponent(tmdbKey),
        { headers: { Accept: 'application/json', 'User-Agent': ua } },
      )
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        return (isTv ? d.name : d.title) || d.original_title || d.original_name || '';
      });
  }

  function abs(href) {
    if (!href) return '';
    if (/^https?:/i.test(href)) return href;
    return base + (href.charAt(0) === '/' ? '' : '/') + href;
  }

  function pickWatchUrl(html, title) {
    var target = normalize(title);
    var best = '';
    var re = /href=["']([^"']*(?:\/movie\/|\/tv\/)[^"']*)["']/gi;
    var m;
    while ((m = re.exec(html)) !== null) {
      var href = abs(m[1]);
      if (!href || /\/genre\/|\/country\/|\/search/i.test(href)) continue;
      var slug = href.split('/').pop() || '';
      if (normalize(slug).indexOf(target) === 0) return href;
      if (!best) best = href;
    }
    return best;
  }

  function firstAttr(html, re) {
    var m = String(html || '').match(re);
    return m ? m[1] : '';
  }

  function seasonId(html, season) {
    var re = /data-id=["']([^"']+)["'][^>]*>\s*Season\s*(\d+)/gi;
    var m;
    var fallback = '';
    while ((m = re.exec(html)) !== null) {
      if (!fallback) fallback = m[1];
      if (Number(m[2]) === Number(season)) return m[1];
    }
    return fallback;
  }

  function episodeId(html, episode) {
    var re = /data-id=["']([^"']+)["'][^>]*title=["']Eps\s*(\d+)/gi;
    var m;
    var fallback = '';
    while ((m = re.exec(html)) !== null) {
      if (!fallback) fallback = m[1];
      if (Number(m[2]) === Number(episode)) return m[1];
    }
    return fallback || firstAttr(html, /data-id=["']([^"']+)["']/i);
  }

  function sourceIds(html) {
    var ids = [];
    var re = /data-id=["']([^"']+)["']/gi;
    var m;
    while ((m = re.exec(html)) !== null) {
      if (ids.indexOf(m[1]) < 0) ids.push(m[1]);
    }
    return ids;
  }

  function sniffPlayable(page) {
    if (typeof ctx.browserSniff !== 'function') return Promise.resolve([]);
    return ctx.browserSniff(page, { timeoutMs: 28000 }).then(function (payload) {
      var urls = (payload && payload.urls) || [];
      var cookie = (payload && payload.cookie) || '';
      var headers = { 'User-Agent': ua, Referer: page };
      if (cookie) headers.Cookie = cookie;
      var rows = [];
      var seen = {};
      urls.forEach(function (u) {
        u = String(u || '');
        if (!/\.m3u8(\?|$)/i.test(u) && !/\.mp4(\?|$)/i.test(u)) return;
        if (seen[u]) return;
        seen[u] = true;
        rows.push({ url: u, name: 'MyFlixer', quality: '1080p', headers: headers });
      });
      return rows;
    });
  }

  function resolveVixsrc(link) {
    if (!/vixsrc\.to/i.test(link)) return Promise.resolve([]);
    return ctx
      .fetch(link, {
        headers: {
          'User-Agent': ua,
          Accept: 'text/html,application/xhtml+xml',
          Referer: 'https://vixsrc.to/',
        },
      })
      .then(function (r) {
        return r.text();
      })
      .then(function (html) {
        var tokenMatch = html.match(/masterPlaylist[\s\S]*?['"]token['"]\s*:\s*['"]([^'"]+)['"]/);
        var expiresMatch = html.match(/masterPlaylist[\s\S]*?['"]expires['"]\s*:\s*['"]([^'"]+)['"]/);
        if (!tokenMatch || !expiresMatch) return [];
        var baseUrl = '';
        var streamsMatch = html.match(/window\.streams\s*=\s*(\[[\s\S]*?\]);/);
        if (streamsMatch) {
          try {
            var streams = JSON.parse(streamsMatch[1]);
            var i;
            for (i = 0; i < streams.length; i++) {
              if (streams[i] && streams[i].active && streams[i].url) {
                baseUrl = streams[i].url;
                break;
              }
            }
            if (!baseUrl && streams[0] && streams[0].url) baseUrl = streams[0].url;
          } catch (e) {}
        }
        if (!baseUrl) {
          var urlMatch = html.match(/masterPlaylist[\s\S]*?url:\s*['"]([^'"]+)['"]/);
          if (urlMatch) baseUrl = urlMatch[1];
        }
        if (!baseUrl) return [];
        var master =
          baseUrl +
          (baseUrl.indexOf('?') >= 0 ? '&' : '?') +
          'token=' +
          encodeURIComponent(tokenMatch[1]) +
          '&expires=' +
          encodeURIComponent(expiresMatch[1]);
        return [
          {
            url: master,
            name: 'MyFlixer',
            quality: '1080p',
            headers: {
              'User-Agent': ua,
              Referer: 'https://vixsrc.to/',
              Origin: 'https://vixsrc.to',
            },
          },
        ];
      })
      .catch(function () {
        return [];
      });
  }

  function resolveLinks(links) {
    var ordered = (links || []).slice().sort(function (a, b) {
      var av = /vixsrc\.to/i.test(a) ? 0 : 1;
      var bv = /vixsrc\.to/i.test(b) ? 0 : 1;
      return av - bv;
    });
    function next(i) {
      if (i >= ordered.length) return Promise.resolve([]);
      return resolveVixsrc(ordered[i]).then(function (rows) {
        if (rows && rows.length) return rows;
        return sniffPlayable(ordered[i]).then(function (sniffed) {
          if (sniffed && sniffed.length) return sniffed;
          return next(i + 1);
        });
      });
    }
    return next(0);
  }

  function linksFromServerHtml(html, fallbackId) {
    var ids = sourceIds(html);
    if (!ids.length && fallbackId) ids = [fallbackId];
    return Promise.all(
      ids.slice(0, 4).map(function (id) {
        return fetchJson(base + '/ajax/episode/sources/' + encodeURIComponent(id)).catch(function () {
          return null;
        });
      }),
    ).then(function (rows) {
      var links = [];
      rows.forEach(function (j) {
        var link = j && j.link ? String(j.link) : '';
        if (/^https?:\/\//i.test(link) && links.indexOf(link) < 0) links.push(link);
      });
      return links;
    });
  }

  function linksFromEpisode(epid) {
    return fetchText(base + '/ajax/episode/servers/' + encodeURIComponent(epid), ajax).then(function (html) {
      return linksFromServerHtml(html, epid);
    });
  }

  return titleFromTmdb()
    .then(function (title) {
      if (!title) return [];
      var searchUrl = base + '/search/' + encodeURIComponent(title.split(':')[0].trim());
      return fetchText(searchUrl).then(function (searchHtml) {
        var detail = pickWatchUrl(searchHtml, title);
        if (!detail) return [];
        var showId = (detail.split('/').pop() || '').split('-').pop();
        if (isTv) {
          return fetchText(base + '/ajax/season/list/' + encodeURIComponent(showId), ajax).then(function (seasonsHtml) {
            var sid = seasonId(seasonsHtml, ctx.season || 1);
            if (!sid) return [];
            return fetchText(base + '/ajax/season/episodes/' + encodeURIComponent(sid), ajax).then(function (epsHtml) {
              var epid = episodeId(epsHtml, ctx.episode || 1);
              if (!epid) return [];
              return linksFromEpisode(epid);
            });
          });
        }
        var movieId = showId;
        return fetchText(base + '/ajax/episode/list/' + encodeURIComponent(movieId), ajax).then(function (html) {
          return linksFromServerHtml(html, movieId);
        });
      });
    })
    .then(function (links) {
      if (!links || !links.length) return [];
      return resolveLinks(links);
    })
    .catch(function () {
      return [];
    });
}
