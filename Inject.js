/* ============================================================
   BLAST FLIX : INJECTEUR DE FICHIERS
   - Liste locale : BF_INJECT = ["promo.css", "noel.js"]  (fichiers de ce site)
   - Fichiers distants : choisis dans la page /admin du proxy (GitHub ou telephone)
   - Interrupteur ON/OFF : quand l'admin coupe, les fichiers sont RETIRES de la page
     en direct (toutes les 20 s). Un script injecte peut s'enregistrer pour nettoyer :
        (window.BF_UNINJECT = window.BF_UNINJECT || []).push(function(){ ...annuler vos effets... });
   - Chaque utilisateur peut couper pour lui (page injection.html).
   ============================================================ */
window.BF_INJECT = https://blastproxyh.vercel.app/[
];
window.BF_INJECT_VERSION = "1";   // changez pour forcer la mise a jour du cache

(function () {
  var local = window.BF_INJECT || [], v = window.BF_INJECT_VERSION || '1', loaded = {}, hooksDone = false;

  try { if (localStorage.getItem('bf_inject_off') === '1') return; } catch (e) {}

  function url(f) { return /[?&]v=/.test(f) ? f : f + (f.indexOf('?') > -1 ? '&' : '?') + 'v=' + encodeURIComponent(v); }
  function kind(f) { var m = /[?&]t=(\.[a-z]+)/.exec(f); return (m ? m[1] : f.split('?')[0]).toLowerCase(); }
  function add(key, f) {
    return new Promise(function (ok) {
      try {
        var k = kind(f), el;
        if (/\.css$/.test(k)) { el = document.createElement('link'); el.rel = 'stylesheet'; el.href = url(f); }
        else if (/\.js$/.test(k)) { el = document.createElement('script'); el.src = url(f); el.async = false; }
        else if (/\.json$/.test(k)) {
          fetch(url(f)).then(function (r) { return r.json(); }).then(function (j) {
            window.BF_DATA = window.BF_DATA || {}; window.BF_DATA[key] = j; loaded[key] = { json: true }; ok();
          }).catch(ok); return;
        } else { ok(); return; }
        loaded[key] = { el: el };
        el.onload = el.onerror = function () { ok(); };
        (document.head || document.documentElement).appendChild(el);
      } catch (e) { ok(); }
    });
  }
  function drop(key) {
    var o = loaded[key]; if (!o) return;
    if (o.el && o.el.parentNode) o.el.parentNode.removeChild(o.el);
    if (o.json && window.BF_DATA) delete window.BF_DATA[key];
    delete loaded[key];
  }
  function uninject() {
    (window.BF_UNINJECT || []).forEach(function (fn) { try { fn(); } catch (e) {} });
    window.BF_UNINJECT = [];
  }
  function apply(want) {            // want : { cle: fichier }
    Object.keys(loaded).forEach(function (k) { if (!want[k]) drop(k); });
    if (!Object.keys(want).length && !hooksDone) { uninject(); hooksDone = true; }
    if (Object.keys(want).length) hooksDone = false;
    return Object.keys(want).filter(function (k) { return !loaded[k]; })
      .reduce(function (p, k) { return p.then(function () { return add(k, want[k]); }); }, Promise.resolve());
  }
  function localWant() { var w = {}; local.forEach(function (f) { w['local:' + f] = f; }); return w; }

  var px = window.BF_API && BF_API.proxy;
  if (!px) { apply(localWant()); return; }
  px = px.replace(/\/?$/, '/');

  function sync(first) {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, 3000);
    return fetch(px + 'config', { signal: c.signal, cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) {
        clearTimeout(t);
        if (j.on === false) return apply({});
        var w = localWant();
        (j.files || []).forEach(function (f) {
          if (f && f.on === true) w['remote:' + f.name + ':' + (j.rev || 1)] = px + 'f/' + encodeURIComponent(f.name) + '?t=.' + f.type + '&v=' + (j.rev || 1);
        });
        return apply(w);
      })
      .catch(function () { clearTimeout(t); if (first) return apply(localWant()); });
  }
  sync(true);
  setInterval(function () { if (!document.hidden) sync(false); }, window.BF_POLL || 20000);
})();
