import { bad, str, int, phone, maskPhone, hashPass, checkPass, sha, token, limiter, dayStart, dayOf, REGIONS } from './util.js';
import { DEFAULTS } from './db.js';
import { checkUrl } from './postback.js';

const SESSION = 14 * 864e5;
const CODE_BASE = { admin: 1, operator: 2001, courier: 5001, partner: 10001 };
const PUBLIC_USER = 'id,code,role,name,login,phone,status,region,online,missed,created_at';
const DUMMY = hashPass('yoq');

export function createUser(db, b, status = 'active') {
  if (!(b.role in CODE_BASE)) bad("Rol noto'g'ri");
  const name = str(b.name, 'Ism', { min: 2, max: 80 });
  const login = str(b.login, 'Login', { min: 3, max: 40 });
  if (!/^[\w.@-]+$/.test(login)) bad('Login faqat lotin harflari, raqam va . _ - @ belgilaridan iborat boʻlsin');
  const pass = hashPass(password(b.password));
  const region = b.role === 'courier' ? regionOf(b.region) : '';
  const ph = b.phone ? phone(b.phone) : '';
  return db.tx(() => {
    if (db.get('SELECT 1 FROM users WHERE login=?', login)) bad('Bu login band', 409);
    const last = db.get('SELECT max(code) c FROM users WHERE role=?', b.role).c;
    const code = last ? last + 1 : CODE_BASE[b.role];
    const id = db.run('INSERT INTO users(code,role,name,login,phone,pass,status,region,api_key,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      code, b.role, name, login, ph, pass, status, region, b.role === 'partner' ? token(20) : null, Date.now()).lastInsertRowid;
    return { id: Number(id), code };
  });
}
function password(v) { if (typeof v !== 'string' || v.length < 8 || v.length > 200) bad("Parol kamida 8 ta belgi bo'lsin"); return v; }
function regionOf(v) { if (v && !REGIONS.includes(v)) bad("Hudud noto'g'ri"); return v || ''; }

export function createApi({ db, flow, saveImage }) {
  const loginLimit = limiter(10, 15 * 60e3), regLimit = limiter(5, 3600e3);
  const routes = [];
  const on = (method, path, roles, fn) => routes.push({ method, roles, fn, re: new RegExp('^' + path.replace(/:id/g, '(\\d{1,12})') + '$') });
  const audit = (u, action, note) => db.run('INSERT INTO events(user_id,action,note,created_at) VALUES(?,?,?,?)', u.id, action, note, Date.now());
  const balance = (id) => db.get('SELECT ifnull(sum(amount),0) s FROM ledger WHERE user_id=?', id).s;
  const cashDue = (id) => db.get("SELECT ifnull(sum(price*qty),0) s FROM leads WHERE courier_id=? AND status='delivered'", id).s
    - db.get('SELECT ifnull(sum(amount),0) s FROM cash WHERE courier_id=?', id).s;
  const counts = (where, ...a) => Object.fromEntries(db.all(`SELECT status, count(*) n FROM leads WHERE ${where} GROUP BY status`, ...a).map((r) => [r.status, r.n]));
  const daily = (where, ...a) => {
    const from = dayStart(Date.now()) - 13 * 864e5;
    const group = (col, extra) => new Map(db.all(`SELECT (${col}+18000000)/86400000 d, count(*) n FROM leads WHERE ${col}>=? AND ${extra} AND ${where} GROUP BY d`, from, ...a).map((r) => [r.d, r.n]));
    const made = group('created_at', '1'), done = group('closed_at', "status='delivered'");
    return Array.from({ length: 14 }, (_, i) => { const t = from + i * 864e5, d = Math.floor((t + 18e6) / 864e5); return { day: dayOf(t), leads: made.get(d) ?? 0, delivered: done.get(d) ?? 0 }; });
  };
  const paged = (c, sql, count, args) => {
    const page = int(c.q.page || 1, 'Sahifa', { min: 1, max: 1e6 });
    return { page, size: 50, total: db.get(count, ...args).n, rows: db.all(sql + ' LIMIT 50 OFFSET ?', ...args, (page - 1) * 50) };
  };

  // ---------- umumiy ----------
  on('POST', '/api/login', null, (c) => {
    const login = str(c.b.login, 'Login', { max: 40 }), key = c.ip + '|' + login.toLowerCase();
    if (!loginLimit.hit(key)) bad("Urinishlar ko'p. 15 daqiqadan keyin qayta kiring", 429);
    const u = db.get('SELECT * FROM users WHERE login=?', login);
    const ok = checkPass(String(c.b.password ?? '').slice(0, 200), u?.pass ?? DUMMY);
    if (!u || !ok) bad("Login yoki parol noto'g'ri", 401);
    if (u.status === 'pending') bad('Arizangiz hali tasdiqlanmagan', 403);
    if (u.status === 'blocked') bad('Akkaunt bloklangan', 403);
    loginLimit.reset(key);
    const t = token();
    db.run('INSERT INTO sessions VALUES(?,?,?)', sha(t), u.id, Date.now() + SESSION);
    c.cookie(t, SESSION / 1000);
    return { role: u.role };
  });
  on('POST', '/api/register', null, (c) => {
    if (!regLimit.hit(c.ip)) bad("Urinishlar ko'p. Keyinroq qayta yuboring", 429);
    return { code: createUser(db, { ...c.b, role: 'partner' }, 'pending').code };
  });
  on('GET', '/api/public', null, () => ({ site_name: db.settings().site_name }));
  on('POST', '/api/logout', 'any', (c) => { db.run('DELETE FROM sessions WHERE token=?', sha(c.token)); c.cookie('', 0); });
  on('GET', '/api/me', 'any', (c) => ({
    user: db.get(`SELECT ${PUBLIC_USER} FROM users WHERE id=?`, c.u.id), balance: balance(c.u.id), regions: REGIONS, site_name: db.settings().site_name }));
  on('POST', '/api/password', 'any', (c) => {
    if (!checkPass(String(c.b.old ?? '').slice(0, 200), c.u.pass)) bad("Joriy parol noto'g'ri");
    db.run('UPDATE users SET pass=? WHERE id=?', hashPass(password(c.b.password)), c.u.id);
    db.run('DELETE FROM sessions WHERE user_id=? AND token<>?', c.u.id, sha(c.token));
  });
  on('GET', '/api/wallet', 'partner,operator,courier', (c) => ({
    balance: balance(c.u.id), min: db.settings().min_payout,
    ledger: db.all('SELECT id,lead_id,kind,amount,note,created_at FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 100', c.u.id),
    payouts: db.all('SELECT id,amount,requisites,status,created_at FROM payouts WHERE user_id=? ORDER BY id DESC LIMIT 50', c.u.id) }));
  on('POST', '/api/wallet/payout', 'partner,operator,courier', (c) => db.tx(() => {
    const amount = int(c.b.amount, 'Summa', { min: 1 }), req = str(c.b.requisites, 'Karta raqami va egasi', { min: 8, max: 120 });
    if (amount < db.settings().min_payout) bad(`Eng kam summa: ${db.settings().min_payout} so'm`);
    if (amount > balance(c.u.id)) bad('Balansda mablagʻ yetarli emas');
    const now = Date.now(), id = db.run('INSERT INTO payouts(user_id,amount,requisites,created_at) VALUES(?,?,?,?)', c.u.id, amount, req, now).lastInsertRowid;
    db.run("INSERT INTO ledger(user_id,payout_id,kind,amount,created_at) VALUES(?,?,'payout',?,?)", c.u.id, id, -amount, now);
  }));

  // ---------- operator ----------
  on('GET', '/api/operator', 'operator', (c) => {
    db.run('UPDATE users SET seen_at=? WHERE id=?', Date.now(), c.u.id);
    if (c.u.online) flow.distribute();
    const today = dayStart(Date.now());
    const task = db.get(`SELECT l.id,l.name,l.phone,l.qty,l.price,l.region,l.address,l.comment,l.attempts,l.assigned_at,l.created_at,
      o.id offer_id,o.name offer,o.description,o.script,o.image,o.stock FROM leads l JOIN offers o ON o.id=l.offer_id WHERE l.operator_id=? AND l.status='assigned'`, c.u.id);
    return { online: !!c.u.online, missed: c.u.missed, sla_minutes: db.settings().sla_minutes, now: Date.now(), task: task ?? null,
      history: task ? db.all('SELECT action,note,created_at FROM events WHERE lead_id=? ORDER BY id', task.id) : [],
      today: Object.fromEntries(db.all(`SELECT action,count(*) n FROM events WHERE user_id=? AND created_at>=?
        AND action IN ('confirmed','callback','no_answer','cancelled','trash') GROUP BY action`, c.u.id, today).map((r) => [r.action, r.n])),
      recent: db.all(`SELECT e.lead_id,e.action,e.note,e.created_at,l.name,l.status FROM events e JOIN leads l ON l.id=e.lead_id
        WHERE e.user_id=? AND e.action IN ('confirmed','callback','no_answer','cancelled','trash') ORDER BY e.id DESC LIMIT 20`, c.u.id) };
  });
  on('POST', '/api/operator/shift', 'operator', (c) => flow.setOnline(c.u, !!c.b.online));
  on('POST', '/api/operator/leads/:id', 'operator', (c) => flow.operatorResult(c.u, c.id, c.b));

  // ---------- kuryer ----------
  on('GET', '/api/courier', 'courier', (c) => ({
    orders: db.all(`SELECT l.id,l.status,l.name,l.phone,l.region,l.address,l.qty,l.price*l.qty total,l.comment,l.next_at,l.courier_fee,o.name offer,o.id offer_id
      FROM leads l JOIN offers o ON o.id=l.offer_id WHERE l.courier_id=? AND l.status IN ('confirmed','shipping') ORDER BY l.status='confirmed', ifnull(l.next_at,0), l.id`, c.u.id),
    done: db.all(`SELECT l.id,l.status,l.name,l.region,l.price*l.qty total,l.closed_at,o.name offer FROM leads l JOIN offers o ON o.id=l.offer_id
      WHERE l.courier_id=? AND l.status IN ('delivered','returned') ORDER BY l.closed_at DESC LIMIT 30`, c.u.id),
    cash: cashDue(c.u.id), today: db.get("SELECT count(*) n FROM leads WHERE courier_id=? AND status='delivered' AND closed_at>=?", c.u.id, dayStart(Date.now())).n }));
  on('POST', '/api/courier/orders/:id', 'courier', (c) => flow.courierResult(c.u, c.id, c.b));

  // ---------- hamkor ----------
  on('GET', '/api/partner', 'partner', (c) => ({
    counts: counts('partner_id=?', c.u.id), daily: daily('partner_id=?', c.u.id),
    clicks: db.get('SELECT count(*) n FROM clicks WHERE partner_id=?', c.u.id).n, balance: balance(c.u.id),
    hold: db.get("SELECT ifnull(sum(payout),0) s FROM leads WHERE partner_id=? AND status IN ('confirmed','shipping')", c.u.id).s }));
  on('GET', '/api/partner/offers', 'partner', (c) => db.all(`SELECT id,name,description,image,price,payout,stock>0 in_stock,
    (SELECT count(*) FROM leads WHERE offer_id=o.id AND partner_id=?) leads FROM offers o WHERE active=1 ORDER BY id DESC`, c.u.id));
  on('GET', '/api/partner/streams', 'partner', (c) => db.all(`SELECT s.id,s.name,s.offer_id,o.name offer,s.created_at,
    (SELECT count(*) FROM clicks WHERE stream_id=s.id) clicks,(SELECT count(*) FROM leads WHERE stream_id=s.id) leads,
    (SELECT count(*) FROM leads WHERE stream_id=s.id AND status IN ('confirmed','shipping','delivered','returned')) approved,
    (SELECT count(*) FROM leads WHERE stream_id=s.id AND status='delivered') delivered,
    (SELECT ifnull(sum(payout),0) FROM leads WHERE stream_id=s.id AND status='delivered') earned
    FROM streams s JOIN offers o ON o.id=s.offer_id WHERE s.partner_id=? ORDER BY s.id DESC`, c.u.id));
  on('POST', '/api/partner/streams', 'partner', (c) => {
    const o = db.get('SELECT id FROM offers WHERE id=? AND active=1', int(c.b.offer_id, 'Offer')) ?? bad('Offer topilmadi');
    return { id: Number(db.run('INSERT INTO streams(partner_id,offer_id,name,created_at) VALUES(?,?,?,?)', c.u.id, o.id, str(c.b.name, 'Nomi', { min: 1, max: 60 }), Date.now()).lastInsertRowid) };
  });
  on('GET', '/api/partner/leads', 'partner', (c) => {
    const w = 'l.partner_id=?' + (c.q.status ? ' AND l.status=?' : ''), a = c.q.status ? [c.u.id, c.q.status] : [c.u.id];
    const r = paged(c, `SELECT l.id,l.name,l.phone,l.status,l.payout,l.sub_id,l.source,l.stream_id,l.comment,l.created_at,l.offer_id,o.name offer FROM leads l JOIN offers o ON o.id=l.offer_id WHERE ${w} ORDER BY l.id DESC`,
      `SELECT count(*) n FROM leads l WHERE ${w}`, a);
    r.rows = r.rows.map((x) => ({ ...x, phone: maskPhone(x.phone) }));
    return r;
  });
  on('GET', '/api/partner/integration', 'partner', (c) => ({ api_key: c.u.api_key, postback_url: c.u.postback_url,
    log: db.all('SELECT p.id,p.lead_id,p.state,p.attempts,p.result FROM postbacks p JOIN leads l ON l.id=p.lead_id WHERE l.partner_id=? ORDER BY p.id DESC LIMIT 20', c.u.id) }));
  on('POST', '/api/partner/postback', 'partner', (c) => { db.run('UPDATE users SET postback_url=? WHERE id=?', checkUrl(str(c.b.url, 'Postback', { max: 500 })), c.u.id); });
  on('POST', '/api/partner/key', 'partner', (c) => { db.run('UPDATE users SET api_key=? WHERE id=?', token(20), c.u.id); });

  // hamkor saytidan lid qabul qilish (X-Api-Key)
  on('POST', '/api/v1/leads', 'key', (c) => {
    const sid = c.b.stream_id ? int(c.b.stream_id, 'stream_id') : null, offerId = int(c.b.offer_id, 'offer_id');
    if (sid && !db.get('SELECT 1 FROM streams WHERE id=? AND partner_id=? AND offer_id=?', sid, c.u.id, offerId)) bad('Oqim topilmadi');
    return flow.createLead({ offerId, partnerId: c.u.id, streamId: sid, name: c.b.name, phone: c.b.phone, subId: c.b.sub_id, source: 'api' });
  });
  on('GET', '/api/v1/leads/:id', 'key', (c) => db.get('SELECT id,offer_id,stream_id,sub_id,status,payout,created_at FROM leads WHERE id=? AND partner_id=?', c.id, c.u.id) ?? bad('Lid topilmadi', 404));

  // ---------- bosh admin ----------
  on('GET', '/api/admin', 'admin', () => {
    const today = dayStart(Date.now()), now = Date.now();
    return { counts: counts('1'), daily: daily('1'),
      today: { leads: db.get('SELECT count(*) n FROM leads WHERE created_at>=?', today).n,
        confirmed: db.get('SELECT count(*) n FROM leads WHERE confirmed_at>=?', today).n,
        ...db.get("SELECT count(*) delivered, ifnull(sum(price*qty),0) revenue, ifnull(sum(ifnull(iif(partner_id,payout,0),0)+operator_fee+courier_fee),0) fees FROM leads WHERE status='delivered' AND closed_at>=?", today) },
      queue: db.get("SELECT count(*) n, min(created_at) oldest FROM leads WHERE status='new'"),
      due: db.get("SELECT count(*) n FROM leads WHERE status IN ('callback','no_answer') AND next_at<=?", now).n,
      no_courier: db.get("SELECT count(*) n FROM leads WHERE status='confirmed' AND courier_id IS NULL").n,
      pending_partners: db.get("SELECT count(*) n FROM users WHERE status='pending'").n,
      pending_payouts: db.get("SELECT count(*) n FROM payouts WHERE status='pending'").n,
      low_stock: db.all('SELECT id,name,stock FROM offers WHERE active=1 AND stock<10'), now,
      operators: db.all(`SELECT u.id,u.code,u.name,u.online,u.missed,l.id task,l.assigned_at,
        (SELECT count(*) FROM events WHERE user_id=u.id AND created_at>=?1 AND action IN ('confirmed','callback','no_answer','cancelled','trash')) calls,
        (SELECT count(*) FROM events WHERE user_id=u.id AND created_at>=?1 AND action='confirmed') confirmed
        FROM users u LEFT JOIN leads l ON l.operator_id=u.id AND l.status='assigned' WHERE u.role='operator' AND u.status='active' ORDER BY u.online DESC,u.code`, today),
      partners: db.all(`SELECT u.id,u.code,u.name,count(l.id) leads,sum(l.status IN ('confirmed','shipping','delivered','returned')) approved,sum(l.status='delivered') delivered,
        sum(l.status='trash') trash FROM users u JOIN leads l ON l.partner_id=u.id WHERE l.created_at>=? GROUP BY u.id ORDER BY leads DESC LIMIT 10`, today - 29 * 864e5) };
  });
  const LEAD = `SELECT l.*,o.name offer,p.code partner_code,p.name partner,op.code operator_code,op.name operator,k.code courier_code,k.name courier
    FROM leads l JOIN offers o ON o.id=l.offer_id LEFT JOIN users p ON p.id=l.partner_id LEFT JOIN users op ON op.id=ifnull(l.operator_id,l.last_operator_id) LEFT JOIN users k ON k.id=l.courier_id`;
  on('GET', '/api/admin/leads', 'admin', (c) => {
    const w = ['1'], a = [];
    if (c.q.status) { w.push('l.status=?'); a.push(c.q.status); }
    if (c.q.offer) { w.push('l.offer_id=?'); a.push(int(c.q.offer, 'Offer')); }
    if (c.q.code) { const code = int(c.q.code, 'ID'); w.push('? IN (SELECT code FROM users WHERE id IN (l.partner_id,l.operator_id,l.last_operator_id,l.courier_id))'); a.push(code); }
    if (c.q.search) {
      const s = String(c.q.search).slice(0, 80), d = s.replace(/\D/g, '');
      w.push("(l.id=? OR instr(l.name,?)>0 OR (?<>'' AND instr(l.phone,?)>0))"); a.push(/^\d{1,8}$/.test(s) ? Number(s) : -1, s, d, d);
    }
    return paged(c, `${LEAD} WHERE ${w.join(' AND ')} ORDER BY l.id DESC`, `SELECT count(*) n FROM leads l WHERE ${w.join(' AND ')}`, a);
  });
  on('GET', '/api/admin/leads/:id', 'admin', (c) => ({ lead: db.get(LEAD + ' WHERE l.id=?', c.id) ?? bad('Lid topilmadi', 404),
    events: db.all('SELECT e.action,e.note,e.created_at,u.name,u.code FROM events e LEFT JOIN users u ON u.id=e.user_id WHERE e.lead_id=? ORDER BY e.id', c.id),
    couriers: db.all("SELECT id,code,name,region FROM users WHERE role='courier' AND status='active' ORDER BY code") }));
  on('POST', '/api/admin/leads/:id', 'admin', (c) => flow.adminAction(c.u, c.id, c.b));

  on('GET', '/api/admin/offers', 'admin', () => db.all('SELECT o.*,(SELECT count(*) FROM leads WHERE offer_id=o.id) leads FROM offers o ORDER BY id DESC'));
  on('POST', '/api/admin/offers', 'admin', (c) => saveOffer(c));
  on('POST', '/api/admin/offers/:id', 'admin', (c) => saveOffer(c, c.id));
  function saveOffer(c, id) {
    const b = c.b, old = id && (db.get('SELECT * FROM offers WHERE id=?', id) ?? bad('Offer topilmadi', 404));
    const v = [str(b.name, 'Nomi', { min: 2, max: 120 }), str(b.description, 'Tavsif', { max: 5000 }), str(b.script, 'Suhbat matni', { max: 5000 }),
      int(b.price, 'Narx', { min: 1 }), int(b.old_price || 0, 'Eski narx'), int(b.payout, "Hamkor to'lovi"), int(b.operator_fee, 'Operator haqi'), int(b.courier_fee, 'Kuryer haqi'),
      b.active ? 1 : 0];
    if (v[5] + v[6] + v[7] > v[3]) bad("To'lovlar yig'indisi mahsulot narxidan katta");
    const add = int(b.stock_add || 0, "Omborga qo'shish", { min: -1e6, max: 1e6 });
    if ((old?.stock ?? 0) + add < 0) bad('Ombor qoldigʻi manfiy boʻlmaydi');
    const image = b.image ? saveImage(b.image) : old?.image ?? '';
    return db.tx(() => {
      if (id) db.run('UPDATE offers SET name=?,description=?,script=?,price=?,old_price=?,payout=?,operator_fee=?,courier_fee=?,active=?,image=?,stock=stock+? WHERE id=?', ...v, image, add, id);
      else id = Number(db.run(`INSERT INTO offers(id,name,description,script,price,old_price,payout,operator_fee,courier_fee,active,image,stock,created_at)
        VALUES((SELECT ifnull(max(id),100)+1 FROM offers),?,?,?,?,?,?,?,?,?,?,?,?)`, ...v, image, add, Date.now()).lastInsertRowid);
      audit(c.u, 'offer', `#${id} ${v[0]}: narx ${v[3]}, hamkor ${v[5]}, operator ${v[6]}, kuryer ${v[7]}, ombor ${add >= 0 ? '+' : ''}${add}`);
      return { id };
    });
  }

  on('GET', '/api/admin/users', 'admin', (c) => db.all(`SELECT ${PUBLIC_USER} FROM users WHERE role=? ORDER BY status='pending' DESC, code`, String(c.q.role ?? ''))
    .map((u) => ({ ...u, balance: balance(u.id), cash: u.role === 'courier' ? cashDue(u.id) : 0 })));
  on('POST', '/api/admin/users', 'admin', (c) => { const r = createUser(db, c.b); audit(c.u, 'user', `Yangi: ${c.b.role} ID ${r.code}`); if (c.b.role === 'courier') flow.tick(); return r; });
  on('POST', '/api/admin/users/:id', 'admin', (c) => {
    const u = db.get('SELECT * FROM users WHERE id=?', c.id) ?? bad('Foydalanuvchi topilmadi', 404), b = c.b;
    const pass = b.password ? hashPass(password(b.password)) : u.pass;
    const status = b.status ?? u.status;
    if (!['active', 'blocked'].includes(status) && status !== u.status) bad("Holat noto'g'ri");
    if (u.id === c.u.id && status !== 'active') bad("O'zingizni bloklay olmaysiz");
    db.tx(() => {
      db.run('UPDATE users SET name=?,phone=?,region=?,status=?,pass=?,online=? WHERE id=?', str(b.name ?? u.name, 'Ism', { min: 2, max: 80 }),
        (b.phone ?? u.phone) ? phone(b.phone ?? u.phone) : '', u.role === 'courier' ? regionOf(b.region ?? u.region) : '', status, pass, status === 'active' ? u.online : 0, u.id);
      if (status === 'blocked' || (b.password && u.id !== c.u.id)) db.run('DELETE FROM sessions WHERE user_id=?', u.id);
      if (status === 'blocked') flow.releaseUser(u); else flow.assignCouriers();
      audit(c.u, 'user', `ID ${u.code}: ${status}${b.password ? ', parol yangilandi' : ''}`);
    });
  });
  on('POST', '/api/admin/users/:id/cash', 'admin', (c) => db.tx(() => {
    const u = db.get("SELECT * FROM users WHERE id=? AND role='courier'", c.id) ?? bad('Kuryer topilmadi', 404), amount = int(c.b.amount, 'Summa', { min: 1 });
    if (amount > cashDue(u.id)) bad("Summa kuryerdagi puldan ko'p");
    db.run('INSERT INTO cash(courier_id,amount,admin_id,created_at) VALUES(?,?,?,?)', u.id, amount, c.u.id, Date.now());
    audit(c.u, 'cash', `Kuryer ID ${u.code} topshirdi: ${amount}`);
  }));
  on('POST', '/api/admin/users/:id/adjust', 'admin', (c) => db.tx(() => {
    const u = db.get("SELECT * FROM users WHERE id=? AND role<>'admin'", c.id) ?? bad('Foydalanuvchi topilmadi', 404);
    const amount = int(c.b.amount, 'Summa', { min: -1e9, max: 1e9 }), note = str(c.b.note, 'Sabab', { min: 3 });
    if (!amount) bad('Summani kiriting');
    db.run("INSERT INTO ledger(user_id,kind,amount,note,created_at) VALUES(?,'adjust',?,?,?)", u.id, amount, note, Date.now());
    audit(c.u, 'adjust', `ID ${u.code}: ${amount} (${note})`);
  }));

  on('GET', '/api/admin/payouts', 'admin', () => db.all(`SELECT p.*,u.code,u.name,u.role FROM payouts p JOIN users u ON u.id=p.user_id ORDER BY p.status='pending' DESC,p.id DESC LIMIT 200`));
  on('POST', '/api/admin/payouts/:id', 'admin', (c) => db.tx(() => {
    const p = db.get('SELECT * FROM payouts WHERE id=?', c.id) ?? bad('Soʻrov topilmadi', 404), now = Date.now();
    if (p.status !== 'pending') bad('Soʻrov allaqachon yopilgan', 409);
    if (!['paid', 'rejected'].includes(c.b.status)) bad("Holat noto'g'ri");
    db.run('UPDATE payouts SET status=?,closed_at=? WHERE id=?', c.b.status, now, p.id);
    if (c.b.status === 'rejected') db.run("INSERT INTO ledger(user_id,payout_id,kind,amount,note,created_at) VALUES(?,?,'refund',?,'Yechish rad etildi',?)", p.user_id, p.id, p.amount, now);
    audit(c.u, 'payout', `#${p.id} ${p.amount}: ${c.b.status}`);
  }));

  on('GET', '/api/admin/settings', 'admin', () => db.settings());
  on('POST', '/api/admin/settings', 'admin', (c) => db.tx(() => {
    for (const [k, d] of Object.entries(DEFAULTS)) {
      if (!(k in c.b)) continue;
      const v = typeof d === 'number' ? int(c.b[k], k, { min: 1, max: 1e8 }) : str(c.b[k], 'Sayt nomi', { min: 1, max: 60 });
      db.run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, String(v));
    }
    audit(c.u, 'settings', 'Sozlamalar yangilandi');
  }));
  on('GET', '/api/admin/audit', 'admin', () => db.all('SELECT e.id,e.lead_id,e.action,e.note,e.created_at,u.name,u.code FROM events e LEFT JOIN users u ON u.id=e.user_id ORDER BY e.id DESC LIMIT 200'));

  return function handle(c) {
    const r = routes.map((x) => ({ x, m: x.method === c.method && x.re.exec(c.path) })).find((y) => y.m);
    if (!r) bad('Topilmadi', 404);
    c.id = Number(r.m[1]);
    const roles = r.x.roles;
    if (roles === 'key') {
      const k = c.header('x-api-key');
      c.u = k && db.get("SELECT * FROM users WHERE api_key=? AND status='active'", k);
      if (!c.u) bad("API kalit noto'g'ri", 401);
    } else if (roles) {
      c.u = c.token && db.get("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires_at>? AND u.status='active'", sha(c.token), Date.now());
      if (!c.u) bad('Avval tizimga kiring', 401);
      if (roles !== 'any' && !roles.split(',').includes(c.u.role)) bad("Bu bo'limga ruxsat yo'q", 403);
    }
    return r.x.fn(c) ?? { ok: true };
  };
}
