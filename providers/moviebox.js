var SPECS = {
  api: 'https://h5-api.aoneroom.com/wefeed-h5api-bff',
  origin: 'https://movieboxhd.net',
  tmdbKey: '1865f43a0549ca50d341dd9ab8b29f49',
};

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var api = String(cfg.api || SPECS.api).replace(/\/$/, '');
  var origin = String(cfg.origin || SPECS.origin).replace(/\/$/, '');
  var tmdbKey = cfg.tmdbKey || SPECS.tmdbKey;
  var ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  var isTv = ctx.type !== 'movie';
  var season = isTv ? Number(ctx.season) || 1 : 0;
  var episode = isTv ? Number(ctx.episode) || 1 : 0;
  var authToken = '';

  function apiHeaders(extra) {
    return Object.assign(
      {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': ua,
        Referer: origin + '/',
        Origin: origin,
        'x-client-info': '{"timezone":"Asia/Calcutta"}',
      },
      authToken ? { Authorization: 'Bearer ' + authToken } : {},
      extra || {},
    );
  }

  function takeToken(r) {
    var raw = r && r.headers && r.headers.get ? r.headers.get('x-user') : '';
    if (!raw) return;
    try {
      var tok = JSON.parse(raw).token || '';
      if (tok) authToken = tok;
    } catch (e) {}
  }

  function payloadData(j) {
    var d = (j && j.data) || {};
    if (d && typeof d === 'object' && d.data && typeof d.data === 'object' && !Array.isArray(d.data)) {
      if (d.data.items || d.data.streams || d.data.subject) return d.data;
    }
    return d;
  }

  function normalizeTitle(s) {
    return String(s || '')
      .replace(/\[.*?\]/g, ' ')
      .replace(/\(.*?\)/g, ' ')
      .replace(/\b(dub|dubbed|hd|4k|hindi|tamil|telugu|dual audio)\b/gi, ' ')
      .trim()
      .toLowerCase()
      .replace(/:/g, ' ')
      .replace(/[^\w\s]/g, ' ')
      .replace(/\s+/g, ' ');
  }

  function tmdbDetails() {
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
        return {
          title: (isTv ? d.name || d.original_name : d.title || d.original_title) || String(ctx.title || ''),
          year: String((isTv ? d.first_air_date : d.release_date) || ctx.year || '').substring(0, 4),
          originalTitle: d.original_title || d.original_name || '',
        };
      });
  }

  function mintToken() {
    if (authToken) return Promise.resolve(authToken);
    return ctx.fetch(api + '/country-code', { headers: apiHeaders() }).then(function (r) {
      takeToken(r);
      if (!authToken) throw new Error('moviebox h5 token missing');
      return authToken;
    });
  }

  function searchSubjects(query) {
    var body = JSON.stringify({ page: 1, perPage: 20, keyword: query, subjectType: 0 });
    return ctx
      .fetch(api + '/subject/search', { method: 'POST', headers: apiHeaders(), body: body })
      .then(function (r) {
        takeToken(r);
        return r.json();
      })
      .then(function (j) {
        var data = payloadData(j);
        return Array.isArray(data.items) ? data.items : [];
      })
      .catch(function () {
        return [];
      });
  }

  function pickSubject(subjects, details) {
    var want = normalizeTitle(details.title);
    var alt = normalizeTitle(details.originalTitle);
    var rawWant = String(details.title || '').trim().toLowerCase();
    var targetType = isTv ? 2 : 1;
    var best = null;
    var bestScore = 0;
    (subjects || []).forEach(function (s) {
      if (Number(s.subjectType) !== targetType) return;
      var rawTitle = String(s.title || '').trim();
      var title = normalizeTitle(rawTitle);
      var year = String(s.year || (s.releaseDate || '').substring(0, 4) || '');
      var score = 0;
      if (title === want || title === alt) score += 50;
      else if (title.indexOf(want) >= 0 || want.indexOf(title) >= 0) score += 15;
      if (details.year && year === details.year) score += 35;
      if (rawTitle.toLowerCase() === rawWant) score += 20;
      if (/\[|\(|hindi|tamil|telugu|dub/i.test(rawTitle)) score -= 10;
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    });
    return bestScore >= 40 ? best : null;
  }

  function isStub(url, duration) {
    var u = String(url || '');
    if (/macdn\.aoneroom\.com\/other\//i.test(u)) return true;
    if (Number(duration) > 0 && Number(duration) < 60) return true;
    return false;
  }

  function playStreams(subject) {
    var detailPath = String(subject.detailPath || '');
    var qs =
      '?subjectId=' +
      encodeURIComponent(String(subject.subjectId)) +
      '&se=' +
      encodeURIComponent(String(season)) +
      '&ep=' +
      encodeURIComponent(String(episode)) +
      (detailPath ? '&detailPath=' + encodeURIComponent(detailPath) : '') +
      '&streamSignType=1';
    var referer = detailPath ? origin + '/detail/' + detailPath : origin + '/';
    return ctx
      .fetch(api + '/subject/play' + qs, {
        headers: apiHeaders({ Referer: referer }),
      })
      .then(function (r) {
        takeToken(r);
        return r.json();
      })
      .then(function (j) {
        var data = payloadData(j);
        var out = [];
        (data.streams || []).forEach(function (s) {
          if (!s || !s.url || isStub(s.url, s.duration)) return;
          var qn = String(s.resolutions || s.quality || '').match(/(\d{3,4})/);
          out.push({
            url: String(s.url),
            name: 'MovieBox',
            quality: qn ? qn[1] + 'p' : 'Auto',
            headers: {
              Referer: origin + '/',
              Origin: origin,
              'User-Agent': ua,
            },
          });
        });
        return out;
      });
  }

  return tmdbDetails()
    .then(function (details) {
      if (!details.title) return [];
      return mintToken()
        .then(function () {
          return searchSubjects(details.title);
        })
        .then(function (subjects) {
          var match = pickSubject(subjects, details);
          if (!match && details.originalTitle && details.originalTitle !== details.title) {
            return searchSubjects(details.originalTitle).then(function (more) {
              return pickSubject(more, details);
            });
          }
          return match;
        })
        .then(function (match) {
          if (!match || !match.subjectId) return [];
          if (match.detailPath) return playStreams(match);
          return ctx
            .fetch(api + '/detail?subjectId=' + encodeURIComponent(String(match.subjectId)), {
              headers: apiHeaders(),
            })
            .then(function (r) {
              takeToken(r);
              return r.json();
            })
            .then(function (j) {
              var data = payloadData(j);
              var subject = data.subject || data;
              if (subject && subject.detailPath) match.detailPath = subject.detailPath;
              return playStreams(match);
            });
        });
    })
    .catch(function () {
      return [];
    });
}
