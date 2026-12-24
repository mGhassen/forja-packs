// Wavewatch: WWEmbed source list, then Moviez HLS.
// Pack prelude: _fr_anime_embeds.js.
var SPECS = {
  apiBase: 'https://wwembed.wavewatch.bond',
  moviezOrigin: 'https://api.moviez.ac',
  maxEmbeds: 40,
};

var WAVEWATCH_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';

// VOSTFR and VO have original audio: no `language`, so Sources chips do not read them as French audio.
var WAVEWATCH_LANGS = {
  vf: { title: 'VF', language: 'French' },
  vfq: { title: 'VFQ', language: 'French' },
  vostfr: { title: 'VOSTFR', language: '' },
  multi: { title: 'MULTI', language: 'French' },
  vo: { title: 'VO', language: '' },
};

// Hosts with no resolver in this pack (SPA players, per-hostname obfuscation, dead hosts).
var WAVEWATCH_SKIP_HOSTS =
  /(^|\.)(fembed\.com|multiup\.us|younetu\.org|uptostream\.link|upvid\.co|bysebuho\.com|embedseek\.com|fsvid\.lol|vidzy\.cc|blinkflux\.lol|upn\.one|waaw\.to|upns\.pro|lecteurvideo\.com)$/;

function wavewatchLangKey(raw) {
  var k = String(raw || '').toLowerCase();
  if (k.indexOf('vostfr') >= 0) return 'vostfr';
  if (k.indexOf('vfq') >= 0) return 'vfq';
  if (k.indexOf('vf') >= 0) return 'vf';
  if (k.indexOf('multi') >= 0) return 'multi';
  return 'vo';
}

function wavewatchDecode(b64) {
  var s = String(b64 || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  try {
    return atob(s);
  } catch (e) {
    return '';
  }
}

// Each `<button class="src">` carries the base64 target in `u=`, its format and a language tag.
// Direct m3u8/mp4 must stay on `playerix.php?px=1&u=…` — the peeled CDN host is CF-walled.
function wavewatchParse(html) {
  var out = [];
  var re = /<button class="src"([\s\S]*?)<\/button>/g;
  var m;
  while ((m = re.exec(html))) {
    var block = m[1];
    var raw = ((block.match(/data-url="([^"]+)"/) || [])[1] || '').replace(/&amp;/g, '&');
    var fmt = ((block.match(/data-fmt="([^"]*)"/) || [])[1] || '').toLowerCase();
    var alive = (block.match(/data-alive="([^"]*)"/) || [])[1];
    var lang = (block.match(/class="lang">([^<]*)</) || [])[1] || '';
    var b64 = (raw.match(/[?&]u=([^&]+)/) || [])[1];
    var target = wavewatchDecode(b64 ? decodeURIComponent(b64) : '').trim();
    if (alive === '0' || !/^https?:\/\//i.test(target)) continue;
    var proxied = (fmt === 'm3u8' || fmt === 'mp4') && /[?&]px=1(?:&|$)/.test(raw);
    out.push({
      url: proxied ? raw : target,
      hostUrl: target,
      fmt: fmt,
      lang: wavewatchLangKey(lang),
    });
  }
  return out;
}

function extract(ctx) {
  var cfg = Object.assign({}, SPECS, ctx.config || {});
  var api = String(cfg.apiBase || '').replace(/\/$/, '');
  var tmdb = String(ctx.tmdbId || '').trim();
  var isTv = ctx.type === 'tv';
  var season = Number(ctx.season) || 1;
  var episode = Number(ctx.episode) || 1;
  if (!api || !/^\d+$/.test(tmdb)) return Promise.resolve([]);

  var page = isTv
    ? api + '/api/v1/streaming/ww-tv-' + tmdb + '-s' + season + '-e' + episode
    : api + '/api/v1/streaming/ww-movie-' + tmdb;
  var moviezOrigin = String(cfg.moviezOrigin || SPECS.moviezOrigin).replace(/\/$/, '');
  var playHeaders = {
    'User-Agent': WAVEWATCH_UA,
    Referer: moviezOrigin + '/',
    Origin: moviezOrigin,
  };

  function parseSources(html) {
    var m = String(html || '').match(/var _src=(\[[\s\S]*?\]);/);
    if (!m) return [];
    try {
      var parsed = JSON.parse(m[1]);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function resolveMoviez(embedUrl, lang) {
    return ctx
      .fetch(embedUrl, { headers: { 'User-Agent': WAVEWATCH_UA, Referer: api + '/' } })
      .then(function (r) {
        return r.ok ? r.text() : '';
      })
      .then(function (html) {
        var m = String(html || '').match(/window\.P2\s*=\s*(\{[\s\S]*?\});/);
        if (!m) return [];
        var token = '';
        try {
          token = String((JSON.parse(m[1]) || {}).t || '');
        } catch (e) {
          return [];
        }
        if (!token) return [];
        return ctx
          .fetch(moviezOrigin + '/api/v2/stream', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'User-Agent': WAVEWATCH_UA,
              Origin: moviezOrigin,
              Referer: embedUrl,
            },
            body: JSON.stringify({ t: token }),
          })
          .then(function (sr) {
            return sr.ok ? sr.json() : null;
          })
          .then(function (data) {
            var hls = data && data.hls ? String(data.hls) : '';
            if (!/^https?:\/\//i.test(hls)) return [];
            var meta = WAVEWATCH_LANGS[wavewatchLangKey(lang)] || WAVEWATCH_LANGS.vf;
            var row = {
              url: hls,
              name: 'Wavewatch · Moviez',
              title: meta.title,
              quality: 'HD',
              headers: playHeaders,
            };
            if (meta.language) row.language = meta.language;
            return [row];
          });
      })
      .catch(function () {
        return [];
      });
  }

  return ctx
    .fetch(page, { headers: { 'User-Agent': WAVEWATCH_UA, Referer: 'https://wavewatch.bond/' } })
    .then(function (r) {
      return r.ok ? r.text() : '';
    })
    .then(function (html) {
      var sources = parseSources(html);
      var moviez = null;
      for (var i = 0; i < sources.length; i++) {
        var url = String((sources[i] && sources[i].url) || '');
        if (/api\.moviez\.ac/i.test(url)) {
          moviez = sources[i];
          break;
        }
      }
      if (!moviez) return [];
      return resolveMoviez(moviez.url, moviez.language);
    })
    .catch(function () {
      return [];
    });
}
