/* BLAST FLIX : proxy pour Railway (Node 18+, aucune dependance)
   Railway donne le port dans process.env.PORT. Vous n'avez PAS besoin de choisir un port ni une IP. */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ALLOW = [
  'pbcdnw.aoneroom.com',
  'pbcdn.aoneroom.com',
  'hg-event-api-prod.sporty-tech.net',
  'hg-push-api-prod.sporty-tech.net'
  // ajoutez ici d'autres domaines que VOUS avez le droit d'utiliser
];
const PORT = process.env.PORT || 3000;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': '*'
};

/* ---------- INJECTION : interrupteur + fichiers pris sur GitHub ----------
   Variables Railway :
     ADMIN_KEY     = mot de passe admin (obligatoire pour modifier)
     GH_REPO       = "proprietaire/depot"     (ex: faketech/blastflix)
     GH_BRANCH     = branche (defaut: main)
     GH_PATH       = dossier du depot ou sont les fichiers (defaut: racine)
     GITHUB_TOKEN  = (optionnel) seulement si le depot est PRIVE
     INJECT_DEFAULT= on|off  etat de depart                                       */
const STATE_FILE = path.join(__dirname, 'state.json');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');   /* sur Railway : montez un Volume ici pour garder les fichiers */
try { fs.mkdirSync(UPLOAD_DIR, { recursive: true }); } catch (e) {}
const GH_API = process.env.GH_API || 'https://api.github.com';
let state = { on: (process.env.INJECT_DEFAULT || 'on') !== 'off', rev: 1, files: [] };
try { const j = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); if (typeof j.on === 'boolean' && Array.isArray(j.files)) state = { on: j.on, rev: j.rev || 1, files: j.files }; } catch (e) {}
const NAME_OK = /^[A-Za-z0-9_.~=%+\-]{1,160}$/;
const TYPES = ['js', 'css', 'json'];
const MIME = { js: 'application/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8' };
const okKey = k => { const a = Buffer.from(String(k || '')), b = Buffer.from(process.env.ADMIN_KEY || ''); return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b); };
function json(res, code, obj) { res.writeHead(code, { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }
function readBody(req, cb, max) { let b = ''; req.on('data', c => { b += c; if (b.length > (max || 20000)) req.destroy(); }); req.on('end', () => { try { cb(JSON.parse(b)); } catch (e) { cb(null); } }); }

const cache = new Map();   // url -> {t, code, body}
function gh(pathname, raw, cb) {
  const repo = process.env.GH_REPO;
  if (!repo) return cb(500, 'GH_REPO non defini');
  const dir = (process.env.GH_PATH || '').replace(/^\/|\/$/g, '');
  const full = `/repos/${repo}/contents/${dir ? dir + '/' : ''}${pathname}${pathname === '' ? '' : ''}?ref=${encodeURIComponent(process.env.GH_BRANCH || 'main')}`;
  const url = GH_API + full.replace('contents//', 'contents/');
  const hit = cache.get(url + raw);
  if (hit && Date.now() - hit.t < 60000) return cb(hit.code, hit.body);
  const u = new URL(url);
  const lib = u.protocol === 'http:' ? http : https;
  lib.get(u, { headers: { 'User-Agent': 'blastflix-proxy', 'Accept': raw ? 'application/vnd.github.raw' : 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { Authorization: 'Bearer ' + process.env.GITHUB_TOKEN } : {}) }, timeout: 10000 }, r => {
    const ch = []; r.on('data', c => ch.push(c));
    r.on('end', () => { const body = Buffer.concat(ch); cache.set(url + raw, { t: Date.now(), code: r.statusCode, body }); cb(r.statusCode, body); });
  }).on('error', () => cb(502, 'GitHub injoignable')).on('timeout', function () { this.destroy(); });
}
const guessType = n => (/\.css$/i.test(n) ? 'css' : /\.json$/i.test(n) ? 'json' : 'js');

function send(res, code, text) { res.writeHead(code, { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' }); res.end(text); }

http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  const U = new URL(req.url, 'http://x');
  if (U.pathname === '/admin' && req.method === 'GET') {
    try { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(fs.readFileSync(path.join(__dirname, 'admin.html'))); }
    catch (e) { return send(res, 404, 'admin.html manquant'); }
  }
  if (U.pathname === '/config' && req.method === 'GET') return json(res, 200, state);
  if (U.pathname === '/github/list' && req.method === 'POST') {
    return readBody(req, j => {
      if (!j || !okKey(j.key)) return json(res, 401, { error: 'Mot de passe incorrect' });
      gh('', false, (code, body) => {
        if (code !== 200) return json(res, 502, { error: 'GitHub a repondu ' + code + (code === 500 ? ' : ' + body : '') });
        let l; try { l = JSON.parse(body); } catch (e) { return json(res, 502, { error: 'Reponse GitHub illisible' }); }
        json(res, 200, { files: (Array.isArray(l) ? l : []).filter(f => f.type === 'file' && NAME_OK.test(f.name)).map(f => ({ name: f.name, size: f.size, type: guessType(f.name) })) });
      });
    });
  }
  if (U.pathname === '/upload' && req.method === 'POST') {
    return readBody(req, j => {
      if (!j) return json(res, 400, { error: 'Fichier trop gros ou JSON invalide (max 500 Ko)' });
      if (!okKey(j.key)) return json(res, 401, { error: 'Mot de passe incorrect' });
      const name = String(j.name || '').replace(/[^A-Za-z0-9_.~=%+\-]/g, '_').slice(0, 160);
      if (!name || name.includes('..') || typeof j.content !== 'string') return json(res, 400, { error: 'Nom ou contenu invalide' });
      try { fs.writeFileSync(path.join(UPLOAD_DIR, name), j.content, 'utf8'); } catch (e) { return json(res, 500, { error: 'Ecriture impossible' }); }
      json(res, 200, { name, type: TYPES.includes(j.type) ? j.type : guessType(name), size: j.content.length });
    }, 700000);
  }
  if (U.pathname === '/config' && req.method === 'POST') {
    return readBody(req, j => {
      if (!j) return json(res, 400, { error: 'JSON invalide' });
      if (!okKey(j.key)) return json(res, 401, { error: 'Mot de passe incorrect' });
      const files = [];
      for (const f of (Array.isArray(j.files) ? j.files : [])) {
        if (!f || !NAME_OK.test(String(f.name)) || String(f.name).includes('..')) return json(res, 400, { error: 'Nom de fichier refuse : ' + (f && f.name) });
        files.push({ name: String(f.name), type: TYPES.includes(f.type) ? f.type : guessType(f.name), on: f.on === true, source: f.source === 'upload' ? 'upload' : 'github' });
      }
      state = { on: j.on === true, rev: (state.rev || 1) + 1, files };
      try { fs.writeFileSync(STATE_FILE, JSON.stringify(state)); } catch (e) {}
      json(res, 200, state);
    });
  }
  if (U.pathname.startsWith('/f/') && req.method === 'GET') {
    const name = decodeURIComponent(U.pathname.slice(3));
    const f = state.files.find(x => x.name === name && x.on);
    if (!state.on || !f) { res.writeHead(404, CORS); return res.end(); }
    const done = (code, body) => {
      if (code !== 200) { res.writeHead(code === 404 ? 404 : 502, CORS); return res.end(); }
      res.writeHead(200, { ...CORS, 'Content-Type': MIME[f.type], 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=60' });
      res.end(body);
    };
    if (f.source === 'upload') { try { return done(200, fs.readFileSync(path.join(UPLOAD_DIR, path.basename(name)))); } catch (e) { return done(404); } }
    return gh(encodeURIComponent(name), true, (code, body) => {
      if (code !== 200) { res.writeHead(502, CORS); return res.end(); }
      res.writeHead(200, { ...CORS, 'Content-Type': MIME[f.type], 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=60' });
      res.end(body);
    });
  }
  if (req.method !== 'GET') return send(res, 405, 'Methode refusee');
  const target = U.searchParams.get('url');
  if (!target) return send(res, 200, 'BLAST FLIX proxy OK');
  let t;
  try { t = new URL(target); } catch (e) { return send(res, 400, 'URL invalide'); }
  if (t.protocol !== 'https:' || !ALLOW.includes(t.hostname)) return send(res, 403, 'Domaine non autorise');

  const up = https.get(t, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36', 'Accept': req.headers.accept || '*/*' },
    timeout: 12000
  }, r => {
    const h = { ...CORS };
    if (r.headers['content-type']) h['Content-Type'] = r.headers['content-type'];
    if (r.headers['content-length']) h['Content-Length'] = r.headers['content-length'];
    if (r.statusCode === 200) h['Cache-Control'] = 'public, max-age=86400';
    res.writeHead(r.statusCode, h);
    r.pipe(res);
  });
  up.on('timeout', () => up.destroy(new Error('timeout')));
  up.on('error', () => { if (!res.headersSent) send(res, 502, 'Erreur amont'); else res.end(); });
}).listen(PORT, () => console.log('Proxy pret sur le port ' + PORT));
