import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server.js';
import { createUser } from '../lib/api.js';
import { createFlow } from '../lib/flow.js';
import { isPublicIp } from '../lib/postback.js';

const PASS = 'parol12345';
async function setup(t) {
  const app = createServer({ dataDir: mkdtempSync(join(tmpdir(), 'cpa-')), orderLimit: 1000 });
  await new Promise((r) => app.server.listen(0, r));
  t.after(() => { app.server.closeAllConnections(); app.server.close(); });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const mk = async (role, login, extra = {}) => {
    const { id, code } = createUser(app.db, { role, login, name: login, password: PASS, ...extra });
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password: PASS }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const call = async (path, body) => {
      const x = await fetch(base + '/api' + path, { method: body ? 'POST' : 'GET', headers: { cookie, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
      return { status: x.status, data: await x.json() };
    };
    return { id, code, call };
  };
  const admin = await mk('admin', 'boss');
  const offer = (await admin.call('/admin/offers', { name: 'Joynamoz', price: 300000, payout: 60000, operator_fee: 10000, courier_fee: 25000, stock_add: 10, active: true })).data.id;
  let n = 0;
  const order = (extra = {}) => fetch(base + '/order', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ offer, name: 'Mijoz', phone: '90123' + String(4000 + n++), ...extra }) });
  return { ...app, base, mk, admin, offer, order };
}
const yes = { result: 'confirmed', name: 'Mijoz', address: 'Chilonzor 5-uy', region: 'Andijon', qty: 2 };

test("to'liq yo'l: havola, lid, operator, kuryer, to'lov", async (t) => {
  const s = await setup(t);
  const p = await s.mk('partner', 'hamkor'), op = await s.mk('operator', 'oper'), k = await s.mk('courier', 'kuryer', { region: 'Andijon' });
  assert.deepEqual([s.offer, p.code, op.code, k.code], [101, 10001, 2001, 5001]);
  const stream = (await p.call('/partner/streams', { offer_id: s.offer, name: 'Reels' })).data.id;
  const link = `/o/${s.offer}?a=${p.code}&s=${stream}`;
  for (let i = 0; i < 2; i++) assert.equal((await fetch(s.base + link)).status, 200);
  await op.call('/operator/shift', { online: true });
  assert.equal((await s.order({ a: p.code, s: stream })).status, 303);
  const { task } = (await op.call('/operator')).data;
  assert.equal(task.offer_id, 101);
  assert.equal((await op.call('/operator/leads/' + task.id, yes)).status, 200);
  assert.equal(s.db.get('SELECT stock FROM offers').stock, 8);
  assert.equal((await p.call('/partner')).data.hold, 60000);
  const act = (b) => k.call('/courier/orders/' + task.id, b);
  assert.equal((await act({ result: 'delivered' })).status, 409, "yo'lga chiqmasdan yetkazib bo'lmaydi");
  await act({ result: 'shipping' });
  assert.equal((await act({ result: 'delivered' })).status, 200);
  assert.equal((await act({ result: 'delivered' })).status, 409, "ikki marta to'lanmaydi");
  const bal = async (u) => (await u.call('/me')).data.balance;
  assert.deepEqual([await bal(p), await bal(op), await bal(k)], [60000, 10000, 25000]);
  assert.equal((await k.call('/courier')).data.cash, 600000);
  const st = (await p.call('/partner/streams')).data[0];
  assert.deepEqual([st.clicks, st.leads, st.delivered, st.earned], [1, 1, 1, 60000]);
  assert.match((await p.call('/partner/leads')).data.rows[0].phone, /•/);
  // naqd pul va yechish
  assert.equal((await s.admin.call(`/admin/users/${k.id}/cash`, { amount: 700000 })).status, 400);
  assert.equal((await s.admin.call(`/admin/users/${k.id}/cash`, { amount: 600000 })).status, 200);
  assert.equal((await p.call('/wallet/payout', { amount: 60001, requisites: '8600 1234' })).status, 400);
  assert.equal((await p.call('/wallet/payout', { amount: 60000, requisites: '8600 1234' })).status, 200);
  assert.equal(await bal(p), 0);
  await s.admin.call('/admin/payouts/1', { status: 'rejected' });
  assert.equal((await s.admin.call('/admin/payouts/1', { status: 'rejected' })).status, 409);
  assert.equal(await bal(p), 60000);
  await s.admin.call('/admin/leads/' + task.id, { action: 'undo_delivery', comment: 'xato' });
  assert.deepEqual([await bal(p), await bal(op), await bal(k)], [0, 0, 0]);
  await act({ result: 'returned', comment: 'olmadi' });
  assert.equal(s.db.get('SELECT stock FROM offers').stock, 10);
});

test("tizim lidlarni teng bo'ladi, operator tanlay olmaydi", async (t) => {
  const s = await setup(t);
  const a = await s.mk('operator', 'op_a'), b = await s.mk('operator', 'op_b');
  for (let i = 0; i < 4; i++) await s.order();
  assert.equal(s.db.get("SELECT count(*) n FROM leads WHERE status='new'").n, 4);
  await a.call('/operator/shift', { online: true }); await b.call('/operator/shift', { online: true });
  const ta = (await a.call('/operator')).data.task, tb = (await b.call('/operator')).data.task;
  assert.deepEqual([ta.id, tb.id], [1, 2]);
  assert.equal((await a.call('/operator/leads/2', { result: 'trash', comment: 'x' })).status, 409, 'begona lid');
  assert.equal((await a.call('/operator/leads/3', { result: 'trash', comment: 'x' })).status, 409, 'navbatdagi lid');
  assert.equal((await a.call('/operator/shift', { online: false })).status, 409, "vazifani tashlab ketib bo'lmaydi");
  assert.equal((await a.call('/admin')).status, 403);
  await a.call('/operator/leads/1', { result: 'no_answer' });
  assert.equal((await a.call('/operator')).data.task.id, 3);
});

test('nazorat: muddat, qayta aloqa, urinishlar chegarasi', async (t) => {
  const s = await setup(t);
  const a = await s.mk('operator', 'op_a'), b = await s.mk('operator', 'op_b');
  let now = Date.now(); const flow = createFlow(s.db, () => now);
  const U = (u) => s.db.get('SELECT * FROM users WHERE id=?', u.id), seen = (...us) => us.forEach((u) => s.db.run('UPDATE users SET seen_at=? WHERE id=?', now, u.id));
  flow.setOnline(U(a), true);
  const { id } = flow.createLead({ offerId: s.offer, name: 'Ali', phone: '901112233', source: 'landing' });
  assert.equal(flow.createLead({ offerId: s.offer, name: 'Ali', phone: '+998 90 111-22-33', source: 'landing' }).duplicate, true);
  now += 16 * 60e3; seen(a); flow.setOnline(U(b), true); flow.tick();
  assert.equal(flow.lead(id).operator_id, b.id);
  assert.deepEqual([U(a).online, U(a).missed], [0, 1]);
  flow.operatorResult(U(b), id, { result: 'callback', at: now + 30 * 60e3 });
  flow.tick(); assert.equal(flow.lead(id).status, 'callback');
  now += 31 * 60e3; seen(a, b); flow.setOnline(U(a), true); flow.setOnline(U(b), true); flow.tick();
  assert.equal(flow.lead(id).operator_id, b.id, "o'sha operatorga qaytadi");
  for (let i = 0; i < 4; i++) {
    const l = flow.lead(id);
    flow.operatorResult({ id: l.operator_id }, id, { result: 'no_answer' });
    now += 61 * 60e3; seen(a, b); flow.tick();
  }
  assert.equal(flow.lead(id).status, 'cancelled');
});

test('kuryer hudud va yuklama boʻyicha, bloklangan xodim ishi boshqaga oʻtadi', async (t) => {
  const s = await setup(t);
  const op = await s.mk('operator', 'oper'), all = await s.mk('courier', 'hammasi'), k1 = await s.mk('courier', 'kur1', { region: 'Andijon' }), k2 = await s.mk('courier', 'kur2', { region: 'Andijon' });
  await op.call('/operator/shift', { online: true });
  for (const region of ['Andijon', 'Andijon', 'Buxoro']) {
    await s.order();
    await op.call('/operator/leads/' + (await op.call('/operator')).data.task.id, { ...yes, qty: 1, region });
  }
  const got = () => s.db.all('SELECT courier_id c FROM leads ORDER BY id').map((x) => x.c);
  assert.deepEqual(got(), [k1.id, k2.id, all.id]);
  await s.admin.call('/admin/users/' + k1.id, { status: 'blocked' });
  assert.deepEqual(got(), [k2.id, k2.id, all.id]);
  assert.equal((await k1.call('/me')).status, 401);
  assert.equal((await op.call('/operator/leads/1', yes)).status, 409);
});

test('hamkor API, roʻyxatdan oʻtish va himoya', async (t) => {
  const s = await setup(t);
  const p = await s.mk('partner', 'hamkor'), p2 = await s.mk('partner', 'boshqa');
  const key = (await p.call('/partner/integration')).data.api_key, key2 = (await p2.call('/partner/integration')).data.api_key;
  const v1 = (path, k, body) => fetch(s.base + '/api/v1' + path, { method: body ? 'POST' : 'GET', headers: { 'x-api-key': k, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const { id } = await (await v1('/leads', key, { offer_id: 101, name: 'Vali', phone: '901234567', sub_id: 'x' })).json();
  assert.equal((await v1('/leads/' + id, key)).status, 200);
  assert.equal((await v1('/leads/' + id, key2)).status, 404);
  assert.equal((await v1('/leads', 'xato', {})).status, 401);
  for (const url of ['http://127.0.0.1/x', 'http://localhost/', 'http://169.254.169.254/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'ftp://a.uz', 'http://2130706433/'])
    assert.equal((await p.call('/partner/postback', { url })).status, 400, url);
  assert.equal((await p.call('/partner/postback', { url: 'https://example.com/?id={lead_id}&s={status}' })).status, 200);
  assert.ok(isPublicIp('8.8.8.8') && !isPublicIp('10.1.1.1') && !isPublicIp('fc00::1'));
  const post = (path, body, type = 'application/json') => fetch(s.base + path, { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) });
  assert.equal((await post('/api/register', { name: 'Yangi', login: 'yangi', password: PASS, role: 'admin' })).status, 200);
  assert.deepEqual({ ...s.db.get("SELECT role,status FROM users WHERE login='yangi'") }, { role: 'partner', status: 'pending' });
  assert.equal((await post('/api/login', { login: 'yangi', password: PASS })).status, 403);
  assert.equal((await post('/api/login', { login: 'boss', password: PASS }, 'text/plain')).status, 415);
  for (let i = 0; i < 10; i++) await post('/api/login', { login: 'boss', password: 'xato' });
  assert.equal((await post('/api/login', { login: 'boss', password: PASS })).status, 429);
  await s.admin.call('/admin/offers/101', { name: '<script>x</script>', price: 300000, payout: 1, operator_fee: 1, courier_fee: 1, active: true });
  assert.ok(!(await (await fetch(s.base + '/o/101?a="><script>')).text()).includes('<script>'));
  for (const path of ['/admin', '/admin/leads?search=Vali&status=new&code=10001&offer=101', '/admin/leads/1', '/admin/offers', '/admin/users?role=partner', '/admin/payouts', '/admin/settings', '/admin/audit'])
    assert.equal((await s.admin.call(path)).status, 200, path);
});
