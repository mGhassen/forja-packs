// Nakios (nakios.live): French VF / VOSTFR embeds keyed by title slug. Pack prelude: _fr_anime_embeds.js.
var SPECS = {
  domain: 'https://nakios.live',
  tmdbKey: '1865f43a0549ca50d341dd9ab8b29f49',
};

var NAKIOS_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';

function nakiosSlug(title) {
  return String(title || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var domain = String(cfg.domain || '').replace(/\/$/, '');
  var tmdbKey = cfg.tmdbKey || SPECS.tmdbKey;
  var isTv = ctx.type === 'tv';
  var season = Number(ctx.season) || 1;
  var episode = Number(ctx.episode) || 1;
  if (!domain) return Promise.resolve([]);

  function titleReady() {
    var have = String(ctx.title || '').trim();
    if (have) return Promise.resolve(have);
    var tmdb = String(ctx.tmdbId || '').trim();
    if (!tmdb) return Promise.resolve('');
    var kind = isTv ? 'tv' : 'movie';
    return ctx
      .fetch(
        'https://tmdb.forjahq.xyz/3/' +
          kind +
          '/' +
          encodeURIComponent(tmdb) +
          '?api_key=' +
          encodeURIComponent(tmdbKey),
        { headers: { Accept: 'application/json', 'User-Agent': NAKIOS_UA } },
      )
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        return (isTv ? d.name : d.title) || d.original_title || d.original_name || '';
      });
  }

  function embedUrls(html) {
    var text = String(html || '').replace(/\\\//g, '/');
    var found = text.match(/https?:\/\/[^"'\\\s<>]+/g) || [];
    var seen = {};
    var out = [];
    found.forEach(function (u) {
      u = u.replace(/&quot;.*$/, '').replace(/&amp;/g, '&');
      if (!/^https?:\/\//i.test(u)) return;
      if (/youtube\.com|youtu\.be|image\.tmdb\.org/i.test(u)) return;
      if (!/embed|\/e\/|player|vidzy|uqload|dood|lulu|filemoon|voe|multiup|flixeo/i.test(u)) return;
      if (seen[u]) return;
      seen[u] = true;
      out.push(u);
    });
    return out;
  }

  return titleReady()
    .then(function (title) {
      var slug = nakiosSlug(title);
      if (!slug) return [];
      var page = isTv
        ? domain + '/episode/' + slug + '/' + season + '-' + episode
        : domain + '/movie/' + slug;
      return ctx
        .fetch(page, {
          headers: {
            'User-Agent': NAKIOS_UA,
            Referer: domain + '/',
            Accept: 'text/html,application/xhtml+xml',
          },
        })
        .then(function (r) {
          return r.ok ? r.text() : '';
        })
        .then(function (html) {
          var embeds = embedUrls(html);
          if (!embeds.length) return [];
          return Promise.all(
            embeds.map(function (embed) {
              return frAnimeResolveEmbed(ctx, embed, domain + '/').then(function (rows) {
                return (rows || [])
                  .filter(function (r) {
                    return r && r.url && /\.(m3u8|mp4)(\?|$)/i.test(r.url);
                  })
                  .map(function (r) {
                    return Object.assign({}, r, {
                      name: 'Nakios · ' + (r.name || frAnimeHostName(embed)),
                    });
                  });
              });
            }),
          ).then(function (groups) {
            var seen = {};
            return [].concat.apply([], groups).filter(function (r) {
              if (!r || !r.url || seen[r.url]) return false;
              seen[r.url] = true;
              return true;
            });
          });
        });
    })
    .catch(function () {
      return [];
    });
}
