/* ============================================================
   BLAST FLIX : API SESSION  (un seul endroit pour vos API)
   Mettez vos URL ici. Laissez url:"" tant que vous n'avez rien.
   ATTENTION : une clé écrite ici est visible par tout visiteur.
   Pour une clé secrète, passez par votre propre serveur (proxy).
   ============================================================ */
window.BF_API =https://blastproxyh.vercel.app/ {

  /* --- PROXY : URL de votre proxy (Vercel : "https://blastflix-proxy.vercel.app/", ou Cloudflare/Railway).
     Laissez "" tant qu'il n'est pas cree.
     App Android autorisee par le proxy : com.blastproxy.app (variable APP_ID cote Vercel). */
  proxy: "com.dts.freefireth",

  /* --- 1) API FILMS : une liste JSON de films ----------------
     list    : chemin vers le tableau dans la réponse ("" = la réponse est le tableau, ex "data.items")
     map     : nom du champ chez vous  ->  champ BLAST FLIX            */
  films: {
    url: "",                 // ex: "https://votre-api.com/films"
    headers: {},             // ex: { "Authorization": "Bearer XXX" }
    list: "",
    map: { subjectId:"subjectId", title:"title", poster:"poster", year:"year", rating:"rating",
           type:"type", genre:"genre", detailPath:"detailPath", desc:"desc" }
  },

  /* --- 2) API SPORT : matchs / scores -------------------------- */
  /* Bases fournies (sporty-tech). Il manque le CHEMIN exact du endpoint des matchs :
       liveApiBaseUrl : https://hg-push-api-prod.sporty-tech.net/
       eventApiBaseUrl: https://hg-event-api-prod.sporty-tech.net/api/
     Collez ici l'URL complète d'un endpoint qui renvoie les matchs en JSON. */
  sport: {
    iframeUrl: "https://spa.sportslivetoday.com/?from=home_top_tab&utm_source=mb_app_inner",   // page affichée dans l'iframe ("" = pas d'iframe)
    pageUrl: "https://spa.sportslivetoday.com/?from=home_top_tab&utm_source=mb_app_inner",   // page web Sport (lien externe)
    viaProxy: true,          // passer par le proxy si "proxy" est rempli (evite les erreurs CORS)
    url: "",                 // ex: "https://votre-api-sport.com/matches"
    headers: {},             // ex: { "x-apisports-key": "XXX" }
    list: "",                // ex: "response"
    refreshSec: 60,          // rafraîchir toutes les 60 s
    max: 12,                 // nombre de matchs affichés
    map: { league:"league", home:"home", away:"away", homeScore:"homeScore", awayScore:"awayScore",
           status:"status", time:"time", live:"live" }
  }
};

/* ---------- moteur (ne rien modifier en dessous) ---------- */
(function () {
  var get = function (o, p) {
    if (!p) return o;
    return String(p).split('.').reduce(function (a, k) { return a == null ? a : a[k]; }, o);
  };
  function fetchJson(cfg) {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, 8000);
    var px = window.BF_API && BF_API.proxy, u = (px && cfg.viaProxy) ? px + (px.indexOf('?') > -1 ? '&' : '?') + 'url=' + encodeURIComponent(cfg.url) : cfg.url;
    return fetch(u, { headers: cfg.headers || {}, signal: c.signal })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { clearTimeout(t); var l = get(j, cfg.list); return Array.isArray(l) ? l : []; })
      .catch(function (e) { clearTimeout(t); return []; });
  }
  function norm(list, map) {
    return list.map(function (x) {
      var o = {}; Object.keys(map).forEach(function (k) { o[k] = get(x, map[k]); }); return o;
    });
  }
  window.BF_loadFilms = function () {
    var c = window.BF_API && BF_API.films; if (!c || !c.url) return Promise.resolve([]);
    return fetchJson(c).then(function (l) {
      return norm(l, c.map).filter(function (m) { return m.subjectId && m.title; }).map(function (m) {
        m.subjectId = String(m.subjectId); m.type = m.type === 'series' ? 'series' : 'movie';
        m.genre = m.genre || ''; m.year = String(m.year || ''); m.rating = String(m.rating || '0'); m.desc = m.desc || ''; return m;
      });
    });
  };
  window.BF_loadSport = function () {
    var c = window.BF_API && BF_API.sport; if (!c || !c.url) return Promise.resolve(null);
    return fetchJson(c).then(function (l) { return norm(l, c.map).slice(0, c.max || 12); });
  };
})();
