var SPECS = {
  "base": "https://4khdhub.lol",
  "name": "4KHDHub",
  "domainsUrl": "https://raw.githubusercontent.com/mGhassen/forja-packs/main/domains.json",
  "tmdbKey": "439c478a771f35c05022f9feabcca01c"
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var domain = cfg.base;
  var domainsUrl = cfg.domainsUrl;
  var tmdbKey = cfg.tmdbKey;
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
  var headers = { 'User-Agent': ua, Accept: 'text/html,application/xhtml+xml,*/*' };
  var isTv = ctx.type !== 'movie';

  function fetchText(url, extraHeaders) {
    return ctx.fetch(url, { headers: Object.assign({}, headers, extraHeaders || {}) }).then(function (r) {
      return r.text();
    });
  }

  function fetchJson(url) {
    return ctx.fetch(url, { headers: { 'User-Agent': ua, Accept: 'application/json' } }).then(function (r) {
      return r.json();
    });
  }

  function normalizeBase(url) {
    var u = String(url || domain || '').replace(/\/$/, '');
    // .one permanently redirects to .lol — prefer the live host.
    if (/4khdhub\.one$/i.test(u.replace(/^https?:\/\//i, '').split('/')[0])) {
      return 'https://4khdhub.lol';
    }
    return u || 'https://4khdhub.lol';
  }

  function latestDomain() {
    return fetchJson(domainsUrl)
      .then(function (j) {
        return normalizeBase((j && j['4khdhub']) || domain);
      })
      .catch(function () {
        return normalizeBase(domain);
      });
  }

  function getTmdbDetails() {
    var kind = isTv ? 'tv' : 'movie';
    return fetchJson(
      'https://tmdb.forjahq.xyz/3/' +
      kind +
      '/' +
      encodeURIComponent(String(ctx.tmdbId || '')) +
      '?api_key=' +
      encodeURIComponent(tmdbKey),
    ).then(function (data) {
      return {
        title: isTv ? data.name : data.title,
        year: parseInt(String(isTv ? data.first_air_date : data.release_date || '').split('-')[0], 10) || 0,
      };
    });
  }

  function normalizeTitle(title) {
    return String(title || '')
      .replace(/\[.*?\]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stripLeadingThe(title) {
    return String(title || '').replace(/^the\s+/, '').trim();
  }

  function titleDistance(cardTitle, name) {
    var left = normalizeTitle(name);
    var right = normalizeTitle(cardTitle);
    var strict = levenshtein(left, right);
    var relaxed = levenshtein(stripLeadingThe(left), stripLeadingThe(right));
    return {
      best: Math.min(strict, relaxed),
      strict: strict,
      relaxed: relaxed,
    };
  }

  function cardFormats(card, $) {
    var formats = [];
    card.find('.movie-card-format').each(function () {
      formats.push($(this).text().trim());
    });
    return formats;
  }

  function hasCardFormat(formats, target) {
    for (var i = 0; i < formats.length; i++) {
      if (formats[i] === target) return true;
    }
    return false;
  }

  function isDocumentaryCard(formats) {
    for (var i = 0; i < formats.length; i++) {
      if (/^documentary$/i.test(formats[i])) return true;
    }
    return false;
  }

  function searchQueries(name, year) {
    var queries = [name];
    if (year) queries.push(name + ' ' + year);
    var stripped = String(name || '').replace(/^the\s+/i, '').trim();
    if (stripped && stripped !== name) {
      queries.push(stripped);
      if (year) queries.push(stripped + ' ' + year);
    }
    var seen = {};
    return queries.filter(function (q) {
      var key = q.toLowerCase();
      if (seen[key]) return false;
      seen[key] = true;
      return !!q;
    });
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    var dp = [];
    for (var i = 0; i <= a.length; i++) {
      dp[i] = [i];
    }
    for (var j = 1; j <= b.length; j++) dp[0][j] = j;
    for (i = 1; i <= a.length; i++) {
      for (j = 1; j <= b.length; j++) {
        var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[a.length][b.length];
  }

  function parseBytes(text) {
    var m = String(text || '').match(/([0-9.]+)\s*([KMGTP]?B)/i);
    if (!m) return 0;
    var n = parseFloat(m[1]);
    var unit = m[2].toUpperCase();
    var pow = unit === 'TB' ? 4 : unit === 'GB' ? 3 : unit === 'MB' ? 2 : unit === 'KB' ? 1 : 0;
    return n * Math.pow(1024, pow);
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 B';
    var sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    var i = Math.floor(Math.log(bytes) / Math.log(1024));
    return (bytes / Math.pow(1024, i)).toFixed(2).replace(/\.00$/, '') + ' ' + sizes[i];
  }

  function atobCompat(input) {
    try {
      return atob(input);
    } catch (e) {
      return '';
    }
  }

  function rot13(str) {
    return String(str || '').replace(/[a-zA-Z]/g, function (c) {
      return String.fromCharCode((c <= 'Z' ? 90 : 122) >= (c = c.charCodeAt(0) + 13) ? c : c - 26);
    });
  }

  function decodeRedirectLink(html) {
    var regex =
      /s\s*\(\s*['"]o['"]\s*,\s*['"]([A-Za-z0-9+/=]+)['"]|ck\s*\(\s*['"]_wp_http_\d+['"]\s*,\s*['"]([^"']+)['"]/g;
    var combined = '';
    var m;
    while ((m = regex.exec(html)) !== null) combined += m[1] || m[2] || '';
    if (!combined) return null;
    try {
      var decoded = atobCompat(rot13(atobCompat(atobCompat(combined))));
      var obj = JSON.parse(decoded);
      return atobCompat(obj.o || '').trim() || null;
    } catch (e) {
      return null;
    }
  }

  // greenmotors / gadgetsweb gate pages — decode s('o',…) payload; never follow
  // the JS interstitial (homelander) which needs browser localStorage.
  function getRedirectLink(url, referer) {
    return fetchText(url, referer ? { Referer: referer } : undefined)
      .then(function (html) {
        var decoded = decodeRedirectLink(html);
        if (decoded) return decoded;
        var loc = String(html || '').match(/window\.location\.href\s*=\s*['"]([^'"]+)['"]/);
        if (
          loc &&
          loc[1] &&
          loc[1] !== url &&
          !/homelander|\/go\//i.test(loc[1])
        ) {
          return getRedirectLink(loc[1], url);
        }
        return null;
      })
      .catch(function () {
        return null;
      });
  }

  function resolveRedirect(url, referer) {
    if (/hubcloud|hubdrive/i.test(url)) return Promise.resolve(url);
    return getRedirectLink(url, referer || domain).then(function (redir) {
      if (redir) return redir;
      // Gate page with no s('o',…) payload — do not scrape greenmotors HTML as HubCloud.
      if (/greenmotors|gadgetsweb|techyboy|bloggingvector|[?&]id=/i.test(url)) {
        return '';
      }
      return url;
    });
  }

  function resolveHref(href, baseUrl) {
    if (!href) return null;
    return /^https?:/i.test(href) ? href : baseUrl + (href.charAt(0) === '/' ? '' : '/') + href;
  }

  function fetchPageUrl(name, year) {
    return latestDomain().then(function (baseUrl) {
      var queries = searchQueries(name, year);
      function tryQuery(index) {
        if (index >= queries.length) return null;
        return fetchText(baseUrl + '/?s=' + encodeURIComponent(queries[index])).then(function (html) {
          var articleMatch = findArticleMatch(html, baseUrl, name, year);
          if (articleMatch) return articleMatch;
          var cardMatch = findMovieCardMatch(html, baseUrl, name, year);
          if (cardMatch) return cardMatch;
          return tryQuery(index + 1);
        });
      }
      return tryQuery(0);
    });
  }

  function findMovieCardMatch(html, baseUrl, name, year) {
    var $ = ctx.html(html);
    var targetType = isTv ? 'Series' : 'Movies';
    var best = null;
    var bestScore = 999;
    $('.movie-card').each(function () {
      var card = $(this);
      var formats = cardFormats(card, $);
      if (!hasCardFormat(formats, targetType)) return;
      if (!isTv && isDocumentaryCard(formats)) return;
      var metaYear = parseInt(card.find('.movie-card-meta').text(), 10);
      if (!metaYear || !year) return;
      var yearDiff = Math.abs(metaYear - year);
      if (yearDiff > 1) return;
      var cardTitle = card.find('.movie-card-title').text().trim();
      var dist = titleDistance(cardTitle, name);
      if (dist.best >= 4) return;
      if (dist.strict >= 4 && yearDiff > 0) return;
      var score = dist.best * 10 + yearDiff;
      if (score >= bestScore) return;
      var href = resolveHref(card.attr('href') || card.find('a').attr('href') || '', baseUrl);
      if (!href) return;
      bestScore = score;
      best = href;
    });
    return best;
  }

  function findArticleMatch(html, baseUrl, name, year) {
    var $ = ctx.html(html);
    var best = null;
    var bestScore = 999;
    $('article h2 a').each(function () {
      var title = $(this).text().trim();
      var dist = titleDistance(title, name);
      if (dist.best >= 4) return;
      var yearDiff = 0;
      var yearMatch = title.match(/\((\d{4})\)/);
      if (year && yearMatch) yearDiff = Math.abs(parseInt(yearMatch[1], 10) - year);
      if (yearDiff > 1) return;
      if (dist.strict >= 4 && yearDiff > 0) return;
      var score = dist.best * 10 + yearDiff;
      if (score >= bestScore) return;
      var href = resolveHref($(this).attr('href') || '', baseUrl);
      if (!href) return;
      bestScore = score;
      best = href;
    });
    return best;
  }

  function extractSourceResult($, el) {
    var html = $(el).html() || '';
    var sizeMatch = html.match(/([\d.]+ ?[GM]B)/i);
    var heightMatch = html.match(/(\d{3,4})p/i);
    var title = $(el).find('.file-title, .episode-file-title').text().trim();
    var height = heightMatch ? parseInt(heightMatch[1], 10) : 0;
    if (!height && /4k/i.test(title + ' ' + html)) height = 2160;
    var meta = {
      bytes: sizeMatch ? parseBytes(sizeMatch[1]) : 0,
      height: height,
      title: title,
    };

    var hubCloudLink = '';
    var hubDriveLink = '';
    $(el)
      .find('a')
      .each(function () {
        var a = $(this);
        var text = a.text();
        var href = a.attr('href') || '';
        if (!hubCloudLink && (/HubCloud/i.test(text) || /hubcloud/i.test(href))) hubCloudLink = href;
        if (!hubDriveLink && (/HubDrive/i.test(text) || /hubdrive/i.test(href))) hubDriveLink = href;
      });

    var jobs = [];
    // HubDrive ajax → drive.usercontent (playable). HubCloud "Download File"
    // workers.dev wraps the same GDrive file and soft-404s on quota.
    if (hubDriveLink) {
      jobs.push(
        resolveRedirect(hubDriveLink, domain).then(function (u) {
          if (!u) return [];
          ctx.log('hubdrive=' + u);
          return extractHubDrive(u, meta);
        }),
      );
    }
    if (hubCloudLink) {
      jobs.push(
        resolveRedirect(hubCloudLink, domain).then(function (u) {
          if (!u) return [];
          ctx.log('hubcloud=' + u);
          return extractHubCloud(u, meta);
        }),
      );
    }
    if (!jobs.length) return Promise.resolve([]);
    return Promise.all(jobs).then(function (groups) {
      return [].concat.apply([], groups);
    });
  }

  function isHubCloudDrivePage(url) {
    try {
      return new URL(url).pathname.toLowerCase().indexOf('/drive/') >= 0;
    } catch (e) {
      return /\/drive\//i.test(String(url || ''));
    }
  }

  function appendDownloadQuery(apiUrl) {
    try {
      var u = new URL(apiUrl);
      u.searchParams.set('download', '');
      return u.href;
    } catch (e) {
      return apiUrl + (apiUrl.indexOf('?') >= 0 ? '&' : '?') + 'download=';
    }
  }

  function pixeldrainDownloadUrl(href) {
    var m = String(href || '').match(
      /pixeldrain\.(?:dev|net)\/(?:u|api\/file)\/([A-Za-z0-9]+)/i,
    );
    if (m) return appendDownloadQuery('https://pixeldrain.net/api/file/' + m[1]);
    var userUrl = href.replace('/api/file/', '/u/');
    return appendDownloadQuery(userUrl.replace('/u/', '/api/file/'));
  }

  // HubCloud workers.dev paths include raw spaces / brackets in the filename
  // segment — probes and players treat that as a soft 404. Encode path only.
  // Do not use `new URL()` here: it throws on unencoded spaces and we would
  // return the raw broken href unchanged.
  function encodeDownloadUrl(url) {
    var raw = String(url || '')
      .replace(/&amp;/g, '&')
      .trim();
    if (!raw) return '';
    var m = raw.match(/^(https?:\/\/[^\/?#]+)(\/[^?#]*)?(\?[^#]*)?(#.*)?$/i);
    if (!m) return raw;
    var origin = m[1];
    var path = m[2] || '';
    var query = m[3] || '';
    var hash = m[4] || '';
    var encodedPath = path
      .split('/')
      .map(function (seg) {
        if (!seg) return seg;
        try {
          seg = decodeURIComponent(seg);
        } catch (e) {}
        return encodeURIComponent(seg).replace(/%3A/gi, ':');
      })
      .join('/');
    return origin + encodedPath + query + hash;
  }

  function unwrapDlPhpLink(url) {
    var m = String(url || '').match(/[?&]link=([^&]+)/i);
    if (!m) return '';
    try {
      return decodeURIComponent(m[1]);
    } catch (e) {
      return m[1] || '';
    }
  }

  // gpdl/pixel.hubcloud → workers → gamerxyt.html interstitial — not playable.
  // Host fetch follows redirects; final URL still has ?link= to the real file.
  function isPlayableDirect(url) {
    var u = String(url || '');
    if (!u) return false;
    if (/video-downloads\.googleusercontent\.com/i.test(u)) return true;
    if (/drive\.usercontent\.google\.com\/download/i.test(u)) return true;
    if (/r2\.dev|r2\.cloudflarestorage\.com/i.test(u)) return true;
    if (/pixeldrain\.(?:net|dev)\/api\/file\//i.test(u)) return true;
    if (/\.(?:mp4|mkv|webm|m3u8)(?:$|[?#])/i.test(u)) return true;
    return false;
  }

  function googleFileIdFromUrl(url) {
    var u = String(url || '');
    var m =
      u.match(/\/file\/d\/([A-Za-z0-9_-]{20,})/i) ||
      u.match(/[?&]id=([A-Za-z0-9_-]{20,})(?:&|$)/i) ||
      u.match(/https?:\/\/[^\/?#]+\/([A-Za-z0-9_-]{25,})(?:\?|#|$)/i);
    return m ? m[1] : '';
  }

  function googleUserContentUrl(fileId) {
    return (
      'https://drive.usercontent.google.com/download?id=' +
      encodeURIComponent(fileId) +
      '&export=download&confirm=t'
    );
  }

  // HubDrive /file/<id> → POST ajax direct-download → GDrive file id → usercontent.
  function extractHubDrive(hubDriveUrl, baseMeta) {
    var fileId = '';
    var origin = '';
    try {
      var parsed = new URL(hubDriveUrl);
      origin = parsed.origin;
      var pm = parsed.pathname.match(/\/file\/(\d+)/i);
      if (pm) fileId = pm[1];
    } catch (e) {
      var m2 = String(hubDriveUrl || '').match(/\/file\/(\d+)/i);
      if (m2) fileId = m2[1];
    }
    if (!fileId || !origin) return Promise.resolve([]);
    return ctx
      .fetch(origin + '/ajax.php?ajax=direct-download', {
        method: 'POST',
        headers: Object.assign({}, headers, {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
          Referer: hubDriveUrl,
          Accept: 'application/json',
        }),
        body: 'id=' + encodeURIComponent(fileId),
      })
      .then(function (r) {
        return r.json();
      })
      .then(function (j) {
        if (!j || String(j.code) !== '200') return [];
        var gd = (j.data && j.data.gd) || '';
        var gfid = googleFileIdFromUrl(gd);
        if (!gfid) return [];
        var meta = {
          bytes: (j.data && j.data.s) || baseMeta.bytes,
          height: baseMeta.height,
          title: (j.data && j.data.n) || baseMeta.title,
        };
        ctx.log('hubdrive gfid=' + gfid);
        return [{ source: 'HubDrive', url: googleUserContentUrl(gfid), meta: meta }];
      })
      .catch(function () {
        return [];
      });
  }

  function needsHubCloudDirectize(url) {
    return /gpdl\.hubcloud\.|pixel\.hubcloud\.|gamerxyt\.com\/dl\.php|360news4u\.net\/dl\.php/i.test(
      String(url || ''),
    );
  }

  function directizeHubCloudUrl(url) {
    var u = String(url || '')
      .replace(/&amp;/g, '&')
      .trim();
    if (!u) return Promise.resolve('');
    var fromQuery = unwrapDlPhpLink(u);
    if (fromQuery && isPlayableDirect(fromQuery)) {
      return Promise.resolve(encodeDownloadUrl(fromQuery));
    }
    if (isPlayableDirect(u) || /workers\.dev\//i.test(u)) {
      return Promise.resolve(encodeDownloadUrl(u));
    }
    if (!needsHubCloudDirectize(u)) return Promise.resolve(encodeDownloadUrl(u));
    var start = fromQuery || u;
    // HEAD only — never GET the eventual googleusercontent body during extract.
    return ctx
      .fetch(start, { method: 'HEAD', headers: headers })
      .then(function (r) {
        var finalUrl = (r && r.url) || start;
        var unwrapped = unwrapDlPhpLink(finalUrl);
        if (unwrapped && isPlayableDirect(unwrapped)) return encodeDownloadUrl(unwrapped);
        if (isPlayableDirect(finalUrl)) return encodeDownloadUrl(finalUrl);
        return '';
      })
      .catch(function () {
        return '';
      });
  }

  function collectHubCloudLinks($, meta) {
    var results = [];
    $('a.btn, a').each(function () {
      var a = $(this);
      var text = a.text().trim();
      var href = a.attr('href') || '';
      if (!href || isHubCloudDrivePage(href)) return;
      // workers.dev "Download File" / ZipDisk → GDrive quota HTML soft-404. Skip.
      if (/workers\.dev/i.test(href) || /ZipDisk/i.test(text)) return;
      if (/PixelServer/i.test(text) || /pixeldrain\.(?:dev|net)\//i.test(href)) {
        results.push({
          source: 'HubCloud (PixelServer)',
          url: pixeldrainDownloadUrl(href),
          meta: meta,
        });
      } else if (/FSLv2/i.test(text)) {
        results.push({ source: 'FSLv2', url: href, meta: meta });
      } else if (/FSL/i.test(text)) {
        results.push({ source: 'FSL', url: href, meta: meta });
      } else if (/r2\.dev|r2\.cloudflarestorage\.com/i.test(href)) {
        results.push({ source: 'Direct R2', url: href, meta: meta });
      } else if (
        /10Gbps/i.test(text) ||
        /pixel\.hubcloud\.|gpdl\.hubcloud\./i.test(href)
      ) {
        results.push({ source: 'HubCloud 10Gbps', url: href, meta: meta });
      }
    });
    return results;
  }

  function directizeHubCloudLinks(results) {
    return Promise.all(
      (results || []).map(function (item) {
        if (!item || !item.url) return Promise.resolve(null);
        var raw = String(item.url || '');
        return directizeHubCloudUrl(raw).then(function (playUrl) {
          if (!playUrl) return null;
          // Hop URLs that need unwrap must land on a real file; other mirrors keep as-is.
          if (needsHubCloudDirectize(raw) && !isPlayableDirect(playUrl)) return null;
          return {
            source: item.source,
            url: playUrl,
            meta: item.meta,
          };
        });
      }),
    ).then(function (rows) {
      return rows.filter(Boolean);
    });
  }

  // HubCloud entry is often /drive/<id> now — that page is a hop to hubcloud.php,
  // not a playable URL. Follow it; still never emit /drive/ as a stream.
  function extractHubCloud(hubCloudUrl, baseMeta) {
    return fetchText(hubCloudUrl, { Referer: hubCloudUrl })
      .then(function (redirectHtml) {
        var $r = ctx.html(redirectHtml);
        var linksUrl = '';
        var redirectUrlMatch = String(redirectHtml || '').match(/var url ?= ?'(.*?)'/);
        if (redirectUrlMatch) linksUrl = redirectUrlMatch[1];
        if (!linksUrl) {
          linksUrl = $r('#download').attr('href') || '';
          if (linksUrl && !/^https?:/i.test(linksUrl)) {
            try {
              var base = new URL(hubCloudUrl);
              linksUrl = base.protocol + '//' + base.hostname + '/' + linksUrl.replace(/^\//, '');
            } catch (e) { }
          }
        }
        if (linksUrl && isHubCloudDrivePage(linksUrl)) linksUrl = '';
        var pageHtml = linksUrl
          ? fetchText(linksUrl, { Referer: hubCloudUrl })
          : Promise.resolve(redirectHtml);
        return pageHtml.then(function (linksHtml) {
          var $ = ctx.html(linksHtml);
          var sizeText = $('#size').text();
          var titleText = $('title').text().trim();
          var meta = {
            bytes: parseBytes(sizeText) || baseMeta.bytes,
            height: baseMeta.height,
            title: titleText || baseMeta.title,
          };
          var results = collectHubCloudLinks($, meta);
          if (!results.length && linksUrl) {
            results = collectHubCloudLinks($r, meta);
          }
          ctx.log(
            'hubcloud mirrors=' +
              results.length +
              (linksUrl ? ' via=' + linksUrl.split('?')[0] : ''),
          );
          return directizeHubCloudLinks(results);
        });
      })
      .catch(function () {
        return [];
      });
  }

  return getTmdbDetails()
    .then(function (media) {
      if (!media || !media.title) {
        ctx.error('no tmdb title');
        return [];
      }
      ctx.log(media.title + ' ' + media.year);
      return fetchPageUrl(media.title, media.year).then(function (pageUrl) {
        if (!pageUrl) {
          ctx.error('no page url');
          return [];
        }
        ctx.log('page=' + pageUrl);
        return fetchText(pageUrl).then(function (html) {
          var $ = ctx.html(html);
          var items = [];
          if (isTv && ctx.season && ctx.episode) {
            var seasonStr = 'S' + String(ctx.season).padStart(2, '0');
            var episodeStr = 'Episode-' + String(ctx.episode).padStart(2, '0');
            $('.episode-item').each(function () {
              if ($('.episode-title', this).text().indexOf(seasonStr) >= 0) {
                $('.episode-download-item', this).each(function () {
                  if ($(this).text().indexOf(episodeStr) >= 0) items.push(this);
                });
              }
            });
          } else {
            $('.download-item').each(function () {
              items.push(this);
            });
          }
          ctx.log('items=' + items.length + (isTv ? ' ' + seasonStr + ' ' + episodeStr : ''));
          return Promise.all(
            items.map(function (item) {
              return extractSourceResult($, item).then(function (links) {
                if (!links || !links.length) {
                  ctx.log('item skipped (no hub link)');
                  return [];
                }
                ctx.log('streams_from_hub=' + links.length);
                return links.map(function (link) {
                  var release = (link.meta && link.meta.title) || '';
                  var height = (link.meta && link.meta.height) || 0;
                  var sizeLabel = formatBytes((link.meta && link.meta.bytes) || 0);
                  var playUrl = encodeDownloadUrl(link.url);
                  var row = {
                    name:
                      '4KHDHub - ' +
                      link.source +
                      (height ? ' ' + height + 'p' : ''),
                    title: release || undefined,
                    url: playUrl,
                    quality: height ? String(height) + 'p' : undefined,
                    size: sizeLabel !== '0 B' ? sizeLabel : undefined,
                  };
                  if (/drive\.usercontent\.google\.com/i.test(playUrl)) {
                    row.headers = { 'User-Agent': ua };
                  }
                  return row;
                });
              });
            }),
          ).then(function (groups) {
            return [].concat.apply([], groups);
          });
        });
      });
    })
    .catch(function (e) {
      ctx.error(e && e.message ? e.message : e);
      return [];
    });
}
