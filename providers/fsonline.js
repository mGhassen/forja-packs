var SPECS = {
  origin: 'https://fsonline.one',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var origin = String(cfg.origin || '').replace(/\/$/, '');
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var headers = {
    'User-Agent': ua,
    Origin: origin,
    Referer: origin + '/',
  };
  var isTv = ctx.type === 'tv' || ctx.type === 'series';
  var title = String(ctx.title || '');
  if (!title) return Promise.resolve([]);
  var query = title;
  var season = Number(ctx.season) || 1;
  var episode = Number(ctx.episode) || 1;

  function pad2(n) {
    n = Number(n) || 0;
    return (n < 10 ? '0' : '') + n;
  }

  function absUrl(href) {
    href = String(href || '');
    if (!href) return '';
    if (/^https?:\/\//i.test(href)) return href;
    if (href.charAt(0) === '/') return origin + href;
    return origin + '/' + href;
  }

  function pickCatalogUrl(html) {
    var folder = isTv ? '/serial/' : '/film/';
    var slugTitle = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    var re = /href=["']([^"']+)["']/gi;
    var m;
    while ((m = re.exec(String(html || '')))) {
      var href = absUrl(m[1]).split('?')[0];
      var low = href.toLowerCase();
      if (low.indexOf(folder) < 0) continue;
      if (slugTitle && low.indexOf(slugTitle) >= 0) return href;
    }
    return '';
  }

  function tokenFrom(html) {
    var m =
      String(html || '').match(/data-token=["']([^"']+)["']/) ||
      String(html || '').match(/movie-id=["']([^"']+)["']/);
    return m ? m[1] : '';
  }

  function m3u8From(html) {
    var text = String(html || '').replace(/\\\//g, '/');
    var m =
      text.match(/https?:\/\/[^"'\\\s]+\.urlset\/master\.m3u8[^"'\\\s]*/i) ||
      text.match(/https?:\/\/[^"'\\\s]+\.m3u8[^"'\\\s]*/i) ||
      text.match(/file:\s*["'](https?:\/\/[^"']+\.m3u8[^"']*)["']/i);
    return m ? (m[1] || m[0]) : '';
  }

  function unlockEmbed(link, name) {
    if (!link) return Promise.resolve([]);
    if (/\.m3u8(\?|$)/i.test(link)) {
      return Promise.resolve([
        {
          url: link,
          name: 'FSOnline · ' + name,
          quality: '1080p',
          headers: { 'User-Agent': ua, Referer: origin + '/' },
        },
      ]);
    }
    return ctx
      .fetch(link, { headers: { 'User-Agent': ua, Referer: origin + '/' } })
      .then(function (r) {
        return r.ok ? r.text() : '';
      })
      .then(function (html) {
        var url = m3u8From(html);
        if (!url) return [];
        return [
          {
            url: url,
            name: 'FSOnline · ' + name,
            quality: '1080p',
            headers: { 'User-Agent': ua, Referer: link, Origin: (link.match(/^https?:\/\/[^/]+/i) || [''])[0] },
          },
        ];
      })
      .catch(function () {
        return [];
      });
  }

  function streamsFromPage(pageUrl) {
    return ctx.fetch(pageUrl, { headers: headers }).then(function (pr) {
      if (!pr.ok) return [];
      return pr.text().then(function (pageHtml) {
        var token = tokenFrom(pageHtml);
        if (!token) return [];
        return ctx
          .fetch(origin + '/ajax/ajax.php', {
            method: 'POST',
            headers: Object.assign({}, headers, {
              'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
              'X-Requested-With': 'XMLHttpRequest',
              Referer: pageUrl,
            }),
            body: 'players_show=' + encodeURIComponent(token),
          })
          .then(function (ar) {
            if (!ar.ok) return [];
            return ar.json();
          })
          .then(function (list) {
            var servers = Array.isArray(list) ? list : list ? [list] : [];
            servers.sort(function (a, b) {
              var an = String((a && a.name) || '').toLowerCase();
              var bn = String((b && b.name) || '').toLowerCase();
              if (an.indexOf('vidmoly') >= 0) return -1;
              if (bn.indexOf('vidmoly') >= 0) return 1;
              return 0;
            });
            return Promise.all(
              servers.map(function (s) {
                return unlockEmbed(s && s.link, (s && s.name) || 'Server');
              }),
            ).then(function (groups) {
              return [].concat.apply([], groups);
            });
          });
      });
    });
  }

  return ctx
    .fetch(origin + '/?s=' + encodeURIComponent(query), { headers: headers })
    .then(function (r) {
      if (!r.ok) return [];
      return r.text();
    })
    .then(function (searchHtml) {
      var catalogUrl = pickCatalogUrl(searchHtml);
      if (!catalogUrl && query !== title) {
        return ctx
          .fetch(origin + '/?s=' + encodeURIComponent(title), { headers: headers })
          .then(function (r2) {
            return r2.ok ? r2.text() : '';
          })
          .then(pickCatalogUrl);
      }
      return catalogUrl;
    })
    .then(function (catalogUrl) {
      if (!catalogUrl) return [];
      if (!isTv) return streamsFromPage(catalogUrl);
      return ctx.fetch(catalogUrl, { headers: headers }).then(function (sr) {
        if (!sr.ok) return [];
        return sr.text().then(function (serialHtml) {
          var slugM = catalogUrl.match(/\/serial\/([^/]+)\//);
          var slug = slugM ? slugM[1] : '';
          var epPath = '/episod/' + slug + '/s' + pad2(season) + '-e' + pad2(episode) + '/';
          var epUrl = serialHtml.indexOf(epPath) >= 0 ? origin + epPath : origin + epPath;
          return streamsFromPage(epUrl);
        });
      });
    })
    .catch(function () {
      return [];
    });
}
