function extract(ctx) {
  var url = String((ctx && ctx.url) || '');
  if (!url) return Promise.resolve([]);
  var cfg = ctx.config || {};
  var ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
  var headers = { 'User-Agent': ua, Referer: url, Accept: 'text/html,application/xhtml+xml' };
  function row(u, extra) {
    extra = extra || {};
    var ref = extra.referer || url;
    var origin = '';
    try {
      origin = new URL(ref).origin;
    } catch (e) {}
    return {
      url: u,
      name: extra.name || cfg.name || '',
      quality: extra.quality || '',
      headers: extra.headers || { 'User-Agent': ua, Referer: ref, Origin: origin || ref },
    };
  }
  function cf(html) { return /just a moment|cf-challenge|challenge-platform/i.test(String(html || '')); }
  function abs(u, base) {
    if (!u) return '';
    if (/^https?:/i.test(u)) return u;
    try { return new URL(u, base).toString(); } catch (e) { return u; }
  }

  return ctx.fetch(url, { headers: headers }).then(function (r) { return r.text(); }).then(function (html) {
    if (cf(html) || /File Not Found|File is no longer available/i.test(html)) return [];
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
    function unpackPacked(src) {
      var m = String(src || '').match(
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
    var unpacked =
      unpackPacked(html) ||
      (globalThis.__engineUnpack && globalThis.__engineUnpack(html)) ||
      html;
    var file =
      (unpacked.match(/"hls4"\s*:\s*"([^"]+)"/) ||
        unpacked.match(/"hls2"\s*:\s*"([^"]+)"/) ||
        unpacked.match(/"hls3"\s*:\s*"([^"]+)"/) ||
        unpacked.match(/file:\s*["'](https?:[^"']+)["']/) ||
        unpacked.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/) ||
        html.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/) ||
        [])[1];
    return file ? [row(file, { name: 'StreamWish' })] : [];
  }).catch(function () { return []; });
}
