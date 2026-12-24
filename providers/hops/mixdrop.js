function extract(ctx) {
  var url = String((ctx && ctx.url) || '');
  if (!url) return Promise.resolve([]);
  var cfg = ctx.config || {};
  var ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
  var headers = { 'User-Agent': ua, Referer: url, Accept: 'text/html,application/xhtml+xml' };
  function row(u, extra) {
    extra = extra || {};
    return { url: u, name: extra.name || cfg.name || '', quality: extra.quality || '', headers: extra.headers || { 'User-Agent': ua, Referer: extra.referer || url } };
  }
  function cf(html) { return /just a moment|cf-challenge|challenge-platform/i.test(String(html || '')); }
  function toBase(n, a) {
    var alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (n === 0) return '0';
    var s = '';
    while (n > 0) {
      s = alphabet.charAt(n % a) + s;
      n = Math.floor(n / a);
    }
    return s;
  }
  function unpackPacked(src) {
    var s = String(src || '');
    var m = s.match(
      /eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\('((?:\\.|[^'])*)',(\d+),(\d+),'((?:\\.|[^'])*)'\.split\('\|'\)/,
    );
    if (!m) {
      m = s.match(
        /eval\(function\(p,a,c,k,e,r\)\{[\s\S]*?\}\('((?:\\.|[^'])*)',(\d+),(\d+),'((?:\\.|[^'])*)'\.split\('\|'\)/,
      );
    }
    if (!m) return '';
    var p = m[1].replace(/\\'/g, "'");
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

  return ctx.fetch(url, { headers: headers }).then(function (r) { return r.text(); }).then(function (html) {
    if (cf(html) || /can't find the (file|video)/i.test(html)) return [];
    var unpacked =
      unpackPacked(html) ||
      (globalThis.__engineUnpack && globalThis.__engineUnpack(html)) ||
      html;
    var wurl = (unpacked.match(/MDCore\.wurl\s*=\s*["']([^"']+)["']/) || html.match(/MDCore\.wurl\s*=\s*["']([^"']+)["']/) || [])[1];
    if (!wurl) return [];
    if (wurl.indexOf('//') === 0) wurl = 'https:' + wurl;
    return [row(wurl, { name: 'MixDrop', referer: url })];
  }).catch(function () { return []; });
}
