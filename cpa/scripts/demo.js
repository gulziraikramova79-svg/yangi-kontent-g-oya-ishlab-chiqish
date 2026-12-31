// Namuna ma'lumotlar bilan alohida bazada ishga tushiradi (data-demo/). Haqiqiy bazaga tegmaydi.
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from '../server.js';
import { createUser } from '../lib/api.js';
import { createFlow } from '../lib/flow.js';
import { REGIONS } from '../lib/util.js';

const dataDir = fileURLToPath(new URL('../data-demo', import.meta.url));
rmSync(dataDir, { recursive: true, force: true });
const { server, db } = createServer({ dataDir });
const mk = (role, login, name, region) => createUser(db, { role, login, name, region, password: 'demo12345' }).id;
mk('admin', 'admin', 'Bosh admin');
const partners = [mk('partner', 'hamkor1', 'Namuna hamkor 1'), mk('partner', 'hamkor2', 'Namuna hamkor 2')];
const ops = [mk('operator', 'operator1', 'Namuna operator 1'), mk('operator', 'operator2', 'Namuna operator 2')];
mk('courier', 'kuryer1', 'Namuna kuryer 1', 'Toshkent shahri'); mk('courier', 'kuryer2', 'Namuna kuryer 2');
let now = Date.now() - 12 * 864e5;
const flow = createFlow(db, () => now), U = (id) => db.get('SELECT * FROM users WHERE id=?', id);
[['Ismli joynamoz', 299000, 60000, 300], ['Namuna mahsulot', 189000, 45000, 60]].forEach(([n, p, pay, stock], i) =>
  db.run('INSERT INTO offers(id,name,description,script,price,old_price,payout,operator_fee,courier_fee,stock,created_at) VALUES(?,?,?,?,?,?,?,10000,25000,?,?)', 101 + i, n,
    "Bu namuna tavsif. O'z matningizni kiriting.", "Assalomu alaykum! Siz saytimizda buyurtma qoldirgan edingiz.\nManzilingizni aniqlashtirib olsam bo'ladimi?", p, p + 90000, pay, stock, now));
partners.forEach((p, i) => db.run("INSERT INTO streams(partner_id,offer_id,name,created_at) VALUES(?,?,'Instagram reels',?)", p, 101 + i, now));
let seed = 7; const rnd = (n) => (seed = seed * 48271 % 2147483647) % n;
for (let i = 0; i < 90; i++) {
  now += 3 * 3600e3 + rnd(600) * 1000;
  const k = rnd(3) ? 0 : 1;
  for (const o of ops) { flow.setOnline(U(o), true); }
  flow.createLead({ offerId: 101 + k, partnerId: partners[k], streamId: k + 1, name: 'Mijoz ' + (i + 1), phone: '90' + String(1000000 + i * 7919), source: 'landing' });
  for (const l of db.all("SELECT * FROM leads WHERE status='assigned'")) {
    const r = rnd(10), op = { id: l.operator_id };
    flow.operatorResult(op, l.id, r < 6 ? { result: 'confirmed', name: l.name, qty: 1 + (r === 0), region: REGIONS[r < 3 ? 0 : rnd(14)], address: 'Namuna ko\'cha, ' + (i + 1) }
      : r < 8 ? { result: 'no_answer' } : { result: 'cancelled', comment: 'Fikridan qaytdi' });
  }
  for (const l of db.all("SELECT * FROM leads WHERE status IN ('confirmed','shipping') AND confirmed_at<?", now - 864e5)) {
    if (l.status === 'confirmed') flow.courierResult({ id: l.courier_id }, l.id, { result: 'shipping' });
    else flow.courierResult({ id: l.courier_id }, l.id, rnd(6) ? { result: 'delivered' } : { result: 'returned', comment: 'Mijoz olmadi' });
  }
}
now = Date.now();
db.run("UPDATE users SET online=0 WHERE role='operator'");
for (let i = 0; i < 4; i++) flow.createLead({ offerId: 101, partnerId: partners[0], streamId: 1, name: 'Yangi mijoz ' + (i + 1), phone: '93555000' + i, source: 'landing' });
flow.setOnline(U(ops[0]), true);
const port = Number(process.env.PORT || 3000);
server.listen(port, () => console.log(`Namuna: http://localhost:${port}\nLoginlar: admin, hamkor1, operator1, operator2, kuryer1, kuryer2. Parol: demo12345`));
