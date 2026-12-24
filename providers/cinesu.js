var SPECS = {
  site: 'https://koddo.to',
  tmdbKey: '1865f43a0549ca50d341dd9ab8b29f49',
  cdns: ['https://openarachnid.click', 'https://useschwifty.cfd', 'https://arachnidly.click'],
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var site = String(cfg.site || SPECS.site).replace(/\/$/, '');
  var tmdbKey = cfg.tmdbKey || SPECS.tmdbKey;
  var tmdbId = String(ctx.tmdbId || '').trim();
  if (!tmdbId) return Promise.resolve([]);
  var isTv = ctx.type !== 'movie';
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
  var headers = {
    'User-Agent': ua,
    Referer: site + '/',
    Origin: site,
  };
  var cdns = Array.isArray(cfg.cdns) && cfg.cdns.length ? cfg.cdns : SPECS.cdns;

  function getTitle() {
    if (ctx.title) return Promise.resolve(String(ctx.title));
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
        return String((isTv ? d.name || d.original_name : d.title || d.original_title) || '');
      })
      .catch(function () {
        return '';
      });
  }

  function pickWatchUrl(html, title) {
    var $ = ctx.html(html);
    var want = String(title || '')
      .toLowerCase()
      .trim();
    var kind = isTv ? '/watch-tv/' : '/watch-movie/';
    var hit = '';
    $('a').each(function () {
      if (hit) return;
      var href = String($(this).attr('href') || '');
      if (href.indexOf(kind) < 0) return;
      var text = String($(this).text() || '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
      if (want && text.indexOf(want) === 0) hit = href;
    });
    if (!hit) {
      $('a').each(function () {
        if (hit) return;
        var href = String($(this).attr('href') || '');
        if (href.indexOf(kind) >= 0) hit = href;
      });
    }
    if (!hit) return '';
    if (/^https?:/i.test(hit)) {
      /* keep */
    } else if (hit.charAt(0) === '/') hit = site + hit;
    else hit = site + '/' + hit;
    if (isTv) {
      hit +=
        (hit.indexOf('?') >= 0 ? '&' : '?') +
        'season=' +
        encodeURIComponent(String(ctx.season || 1)) +
        '&episode=' +
        encodeURIComponent(String(ctx.episode || 1));
    }
    return hit;
  }

  function titleToken(page) {
    var m = String(page || '').match(/\/watch-(?:tv|movie)\/([A-Za-z0-9]+)/i);
    if (!m) return '';
    if (!isTv) return m[1];
    return m[1] + '.' + (ctx.season || 1) + '.' + (ctx.episode || 1);
  }

  function parseJson(text) {
    var s = String(text || '').trim();
    if (!s) return null;
    if (s.charAt(0) !== '{' && s.charAt(0) !== '[') {
      var m = s.match(/\{[\s\S]*\}/);
      if (m) s = m[0];
    }
    try {
      return JSON.parse(s);
    } catch (e) {
      return null;
    }
  }

  function rowsFromGrant(grant) {
    var rows = [];
    var seen = {};
    (cdns || []).forEach(function (cdn) {
      var base = String(cdn || '').replace(/\/$/, '');
      if (!base) return;
      var u = base + '/c/v2/' + encodeURIComponent(grant) + '/master.m3u8';
      if (seen[u]) return;
      seen[u] = 1;
      rows.push({
        url: u,
        name: 'Koddo',
        quality: '1080p',
        headers: headers,
      });
    });
    return rows;
  }

  function sniff(page) {
    if (typeof ctx.browserSniff !== 'function') return Promise.resolve([]);
    return ctx.browserSniff(page, { timeoutMs: 22000 }).then(function (r) {
      var urls = (r && r.urls) || [];
      var rows = [];
      var seen = {};
      urls.forEach(function (u) {
        if (!u || seen[u] || !/\/master\.m3u8/i.test(u)) return;
        seen[u] = 1;
        rows.push({
          url: u,
          name: 'Koddo',
          quality: '1080p',
          headers: headers,
        });
      });
      return rows;
    });
  }

  function mint(page) {
    var token = titleToken(page);
    if (!token || typeof ctx.browserFetch !== 'function') return sniff(page);
    var gate = site + '/api/player-gate/status?t=' + encodeURIComponent(token);
    ctx.log('koddo gate ' + gate);
    var http =
      typeof ctx.chromeFetch === 'function' ? ctx.chromeFetch.bind(ctx) : ctx.fetch.bind(ctx);
    return ctx
      .browserFetch(page)
      .then(function () {
        return http(gate, {
          headers: {
            Accept: 'application/json',
            Referer: page,
            Origin: site,
            'User-Agent': ua,
          },
        });
      })
      .then(function (r) {
        return r.text().then(function (text) {
          return { status: r.status, text: text };
        });
      })
      .then(function (got) {
        var j = parseJson(got.text);
        if (!(j && j.ok && j.grant) && typeof ctx.browserFetch === 'function') {
          return ctx.browserFetch(gate).then(function (r) {
            return r.text().then(function (text) {
              return { status: r.status, text: text };
            });
          });
        }
        return got;
      })
      .then(function (got) {
        var j = parseJson(got && got.text);
        var grant = j && j.ok && j.grant ? String(j.grant) : '';
        if (!grant) {
          ctx.log(
            'koddo gate miss status=' +
              (got && got.status) +
              ' body=' +
              String((got && got.text) || '').slice(0, 180),
          );
          return sniff(page);
        }
        ctx.log('koddo grant ok');
        return rowsFromGrant(grant);
      })
      .catch(function () {
        return sniff(page);
      });
  }

  if (typeof ctx.browserFetch !== 'function') {
    ctx.log('koddo: browserFetch missing');
    return Promise.resolve([]);
  }

  return getTitle().then(function (title) {
    if (!title) return [];
    var searchUrl = site + '/en/search?q=' + encodeURIComponent(title);
    ctx.log('koddo search ' + searchUrl);
    return ctx.browserFetch(searchUrl).then(function (r) {
      return r.text().then(function (html) {
        var page = pickWatchUrl(html, title);
        if (!page) {
          ctx.error('koddo no search hit');
          return [];
        }
        ctx.log('koddo page=' + page);
        return mint(page);
      });
    });
  });
}
