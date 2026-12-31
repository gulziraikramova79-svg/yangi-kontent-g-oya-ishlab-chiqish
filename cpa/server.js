import http from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './lib/db.js';
import { createFlow } from './lib/flow.js';
import { createApi, createUser } from './lib/api.js';
import { landing, thanks, notFound } from './lib/landing.js';
import { HttpError, bad, sha, token, limiter, dayOf } from './lib/util.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const STATIC = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/landing.css': ['landing.css', 'text/css'] };
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" };
const IMG = [['png', '89504e47'], ['jpg', 'ffd8ff'], ['webp', '52494646']];

export function createServer({ dataDir = join(ROOT, 'data'), dbFile = join(dataDir, 'cpa.db'), trustProxy = false, orderLimit = 20 } = {}) {
  const db = openDb(dbFile), flow = createFlow(db), uploads = join(dataDir, 'uploads');
  const saveImage = (dataUrl) => {
    const buf = Buffer.from(String(dataUrl).split(',')[1] ?? '', 'base64');
    const type = IMG.find(([, sig]) => buf.subarray(0, sig.length / 2).toString('hex') === sig)?.[0] ?? bad('Rasm PNG, JPG yoki WEBP boʻlsin');
    if (buf.length > 3e6) bad('Rasm 3 MB dan oshmasin');
    mkdirSync(uploads, { recursive: true });
    const name = `${token(12)}.${type}`;
    writeFileSync(join(uploads, name), buf);
    return '/uploads/' + name;
  };
  const api = createApi({ db, flow, saveImage }), orders = limiter(orderLimit, 3600e3);
  const cookieOf = (req) => /(?:^|;\s*)sid=([0-9a-f]{64})/.exec(req.headers.cookie ?? '')?.[1];
  const ipOf = (req) => (trustProxy && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress;

  async function body(req, limit = 5e6) {
    const parts = []; let n = 0;
    for await (const p of req) { if ((n += p.length) > limit) bad("Ma'lumot hajmi katta", 413); parts.push(p); }
    return Buffer.concat(parts).toString();
  }
  /** Havoladagi hamkor (a) va oqim (s) ni tekshiradi. */
  function attribution(offerId, a, s) {
    const code = Number(a);
    const p = Number.isSafeInteger(code) && code > 0 && db.get("SELECT id FROM users WHERE code=? AND role='partner' AND status='active'", code);
    if (!p) return {};
    const sid = Number(s);
    const st = Number.isSafeInteger(sid) && sid > 0 && db.get('SELECT id FROM streams WHERE id=? AND partner_id=? AND offer_id=?', sid, p.id, offerId);
    return { partnerId: p.id, streamId: st ? st.id : null };
  }
  const offerOf = (id) => /^\d{1,9}$/.test(id) ? db.get('SELECT * FROM offers WHERE id=? AND active=1', Number(id)) : null;

  const server = http.createServer(async (req, res) => {
    const out = (status, type, data, extra = {}) => { res.writeHead(status, { ...HEAD, 'Content-Type': type + (type.startsWith('image') ? '' : '; charset=utf-8'), 'Cache-Control': 'no-store', ...extra }); res.end(data); };
    let isApi = false;
    try {
      const url = new URL(req.url, 'http://x'), path = url.pathname, q = Object.fromEntries(url.searchParams);
      isApi = path.startsWith('/api/');
      if (isApi) {
        let b = {};
        if (req.method === 'POST') {
          // JSON talabi begona saytdan yuborilgan formalarni (CSRF) to'xtatadi
          if (!req.headers['content-type']?.startsWith('application/json')) bad('JSON kutilgan', 415);
          try { b = JSON.parse(await body(req)); } catch (e) { if (e instanceof HttpError) throw e; bad("JSON noto'g'ri"); }
          if (!b || typeof b !== 'object' || Array.isArray(b)) bad("JSON noto'g'ri");
        }
        const extra = {};
        const secure = trustProxy && req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
        const data = api({ method: req.method, path, q, b, ip: ipOf(req), token: cookieOf(req), header: (h) => req.headers[h],
          cookie: (v, age) => { extra['Set-Cookie'] = `sid=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure}`; } });
        return out(200, 'application/json', JSON.stringify(data), extra);
      }
      if (req.method === 'POST' && path === '/order') {
        const f = Object.fromEntries(new URLSearchParams(await body(req, 1e4))), o = offerOf(f.offer);
        if (!o) return out(404, 'text/html', notFound());
        try {
          if (!orders.hit(ipOf(req))) bad("Juda ko'p buyurtma yuborildi. Keyinroq urinib ko'ring", 429);
          const r = flow.createLead({ offerId: o.id, ...attribution(o.id, f.a, f.s), name: f.name, phone: f.phone, subId: f.sub_id?.slice(0, 100), source: 'landing' });
          return out(303, 'text/html', '', { Location: '/thanks?n=' + r.id });
        } catch (e) { if (!(e instanceof HttpError)) throw e; return out(e.status, 'text/html', landing(o, f, e.message)); }
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') bad('Topilmadi', 404);
      if (path === '/healthz') return out(200, 'text/plain', 'ok');
      if (path === '/thanks') return out(200, 'text/html', thanks(q.n));
      const m = /^\/o\/(\d+)$/.exec(path);
      if (m) {
        const o = offerOf(m[1]);
        if (!o) return out(404, 'text/html', notFound());
        const at = attribution(o.id, q.a, q.s), now = Date.now();
        if (req.method === 'GET') db.run('INSERT OR IGNORE INTO clicks(offer_id,partner_id,stream_id,visitor,day,created_at) VALUES(?,?,?,?,?,?)',
          o.id, at.partnerId ?? null, at.streamId ?? null, sha(ipOf(req) + '|' + (req.headers['user-agent'] ?? '')).slice(0, 24), dayOf(now), now);
        return out(200, 'text/html', landing(o, q));
      }
      const up = /^\/uploads\/([0-9a-f]{24}\.(png|jpg|webp))$/.exec(path);
      if (up && existsSync(join(uploads, up[1])))
        return out(200, 'image/' + (up[2] === 'jpg' ? 'jpeg' : up[2]), readFileSync(join(uploads, up[1])), { 'Cache-Control': 'public, max-age=31536000, immutable' });
      if (Object.hasOwn(STATIC, path)) return out(200, STATIC[path][1], readFileSync(join(ROOT, 'public', STATIC[path][0])));
      out(404, 'text/html', notFound());
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      const msg = status === 500 ? "Serverda xatolik. Qayta urinib ko'ring" : e.message;
      if (!res.headersSent) out(status, isApi ? 'application/json' : 'text/plain', isApi ? JSON.stringify({ error: msg }) : msg); else res.end();
    }
  });
  const timer = setInterval(() => { try { flow.tick(); flow.sendPostbacks().catch(console.error); } catch (e) { console.error(e); } }, 10e3);
  timer.unref();
  server.on('close', () => { clearInterval(timer); db.close(); });
  return { server, db, flow };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { server, db } = createServer({ dataDir: process.env.DATA_DIR || undefined, trustProxy: process.env.TRUST_PROXY === '1' });
  if (!db.get("SELECT 1 FROM users WHERE role='admin'")) {
    const password = process.env.ADMIN_PASSWORD || token(8);
    createUser(db, { role: 'admin', name: 'Bosh admin', login: 'admin', password });
    console.log(`Bosh admin yaratildi. Login: admin${process.env.ADMIN_PASSWORD ? '' : `  Parol: ${password}  (kirgach almashtiring)`}`);
  }
  const port = Number(process.env.PORT || 3000);
  server.listen(port, () => console.log(`CPA tarmoq: http://localhost:${port}`));
  const stop = () => { server.close(() => process.exit(0)); server.closeAllConnections(); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
