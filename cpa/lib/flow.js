// Lid hayoti: navbat -> operator -> kuryer -> yetkazildi -> hisob-kitob.
import { bad, phone, str, int, REGIONS } from './util.js';
import { fillMacros, send } from './postback.js';

const MIN = 60e3;
const POSTBACK_ON = new Set(['confirmed', 'delivered', 'returned', 'cancelled', 'trash']);

export function createFlow(db, clock = Date.now) {
  const lead = (id) => db.get('SELECT * FROM leads WHERE id=?', id) ?? bad('Lid topilmadi', 404);
  const log = (leadId, userId, action, note = '') =>
    db.run('INSERT INTO events(lead_id,user_id,action,note,created_at) VALUES(?,?,?,?,?)', leadId, userId, action, note, clock());

  function postback(id) {
    const l = lead(id);
    if (!l.partner_id || !POSTBACK_ON.has(l.status)) return;
    const tpl = db.get('SELECT postback_url u FROM users WHERE id=?', l.partner_id).u;
    if (!tpl) return;
    const url = fillMacros(tpl, { lead_id: l.id, status: l.status, offer_id: l.offer_id, stream_id: l.stream_id, sub_id: l.sub_id, payout: l.payout });
    db.run('INSERT INTO postbacks(lead_id,url,next_at) VALUES(?,?,?)', id, url, clock());
  }

  function createLead({ offerId, partnerId = null, streamId = null, name, phone: ph, source, subId = '' }) {
    const o = db.get('SELECT * FROM offers WHERE id=? AND active=1', offerId) ?? bad('Offer topilmadi yoki yopilgan', 404);
    name = str(name, 'Ism', { min: 2, max: 80 }); ph = phone(ph); subId = str(subId, 'sub_id', { max: 100 });
    return db.tx(() => {
      const now = clock();
      const dup = db.get("SELECT id FROM leads WHERE phone=? AND offer_id=? AND status<>'trash' AND created_at>?",
        ph, o.id, now - db.settings().duplicate_hours * 60 * MIN);
      const id = Number(db.run(`INSERT INTO leads(offer_id,partner_id,stream_id,source,sub_id,name,phone,status,price,payout,operator_fee,courier_fee,comment,created_at,closed_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, o.id, partnerId, streamId, source, subId, name, ph, dup ? 'trash' : 'new',
      o.price, o.payout, o.operator_fee, o.courier_fee, dup ? `Dublikat: lid #${dup.id}` : '', now, dup ? now : null).lastInsertRowid);
      log(id, null, dup ? 'trash' : 'new', dup ? `Dublikat: lid #${dup.id}` : '');
      if (dup) postback(id); else distribute();
      return { id, duplicate: !!dup };
    });
  }

  /** Bo'sh operatorlarga navbatdagi lidlarni biriktiradi. Operator lid tanlamaydi. */
  function distribute() {
    db.tx(() => {
      const now = clock();
      const free = db.all(`SELECT id FROM users u WHERE role='operator' AND status='active' AND online=1
        AND NOT EXISTS(SELECT 1 FROM leads WHERE operator_id=u.id AND status='assigned') ORDER BY last_assigned_at, id`).map((u) => u.id);
      if (!free.length) return;
      const online = new Set(db.all("SELECT id FROM users WHERE role='operator' AND status='active' AND online=1").map((u) => u.id));
      // Avval va'da qilingan qo'ng'iroqlar, keyin yangi lidlar, oxirida ko'tarmaganlar
      const queue = db.all(`SELECT * FROM leads WHERE status='new' OR (status IN ('callback','no_answer') AND next_at<=?)
        ORDER BY CASE status WHEN 'callback' THEN 0 WHEN 'new' THEN 1 ELSE 2 END, ifnull(next_at,created_at), id LIMIT 200`, now);
      for (const l of queue) {
        if (!free.length) break;
        let i = 0;
        if (l.status === 'callback') {
          // Mijoz bilan gaplashgan operator afzal; band bo'lsa 10 daqiqa kutamiz
          const own = free.indexOf(l.last_operator_id);
          if (own >= 0) i = own;
          else if (online.has(l.last_operator_id) && now - l.next_at < 10 * MIN) continue;
        }
        const [op] = free.splice(i, 1);
        db.run("UPDATE leads SET status='assigned',operator_id=?,assigned_at=?,next_at=NULL WHERE id=?", op, now, l.id);
        db.run('UPDATE users SET last_assigned_at=? WHERE id=?', now, op);
        log(l.id, op, 'assigned', 'Tizim avtomatik biriktirdi');
      }
    });
  }

  function requeue(l, note) {
    db.run("UPDATE leads SET status='new',operator_id=NULL,last_operator_id=?,assigned_at=NULL,next_at=NULL WHERE id=?", l.operator_id, l.id);
    log(l.id, null, 'requeued', note);
  }

  function setOnline(op, on) {
    db.tx(() => {
      if (!on && db.get("SELECT 1 FROM leads WHERE operator_id=? AND status='assigned'", op.id))
        bad('Avval joriy vazifani yakunlang, keyin smenani toʻxtating', 409);
      db.run('UPDATE users SET online=?,seen_at=? WHERE id=?', on ? 1 : 0, clock(), op.id);
      if (on) distribute();
    });
  }

  function operatorResult(op, id, b) {
    db.tx(() => {
      const l = lead(id), now = clock(), s = db.settings();
      if (l.operator_id !== op.id || l.status !== 'assigned') bad('Bu vazifa sizda emas yoki muddati tugagan', 409);
      const comment = str(b.comment, 'Izoh', { max: 500 });
      const save = (status, next = null, closed = null) => db.run(
        'UPDATE leads SET status=?,next_at=?,closed_at=?,comment=?,attempts=attempts+1,last_operator_id=?,operator_id=? WHERE id=?',
        status, next, closed, comment || l.comment, op.id, closed || status === 'confirmed' ? op.id : null, id);
      switch (b.result) {
        case 'confirmed': {
          const name = str(b.name, 'Ism', { min: 2, max: 80 }), address = str(b.address, 'Manzil', { min: 5, max: 300 });
          const qty = int(b.qty, 'Soni', { min: 1, max: 50 });
          if (!REGIONS.includes(b.region)) bad('Hududni tanlang');
          if (!db.run('UPDATE offers SET stock=stock-? WHERE id=? AND stock>=?', qty, l.offer_id, qty).changes)
            bad("Omborda mahsulot yetarli emas. Mijozga qayta qo'ng'iroq belgilang", 409);
          save('confirmed');
          db.run('UPDATE leads SET name=?,address=?,region=?,qty=?,confirmed_at=? WHERE id=?', name, address, b.region, qty, now, id);
          log(id, op.id, 'confirmed', `${qty} dona, ${b.region}`);
          assignCouriers();
          break;
        }
        case 'callback': {
          const at = int(b.at, 'Vaqt', { max: 1e14 });
          if (at < now - MIN || at > now + 14 * 24 * 60 * MIN) bad('Qayta aloqa vaqti hozirdan 14 kungacha boʻlsin');
          save('callback', at); log(id, op.id, 'callback', comment);
          break;
        }
        case 'no_answer':
          if (l.attempts + 1 >= s.max_attempts) {
            save('cancelled', null, now); log(id, op.id, 'cancelled', `${s.max_attempts} marta ko'tarmadi`);
          } else { save('no_answer', now + s.retry_minutes * MIN); log(id, op.id, 'no_answer', comment); }
          break;
        case 'cancelled': case 'trash':
          if (!comment) bad('Sababini yozing');
          save(b.result, null, now); log(id, op.id, b.result, comment);
          break;
        default: bad("Natija noto'g'ri");
      }
      postback(id);
      distribute();
    });
  }

  /** Tasdiqlangan buyurtmani hududdagi eng kam yuklangan kuryerga beradi. */
  function assignCouriers() {
    for (const l of db.all("SELECT id,region FROM leads WHERE status='confirmed' AND courier_id IS NULL ORDER BY confirmed_at")) {
      const c = db.get(`SELECT id FROM users u WHERE role='courier' AND status='active' AND region IN (?,'')
        ORDER BY region='', (SELECT count(*) FROM leads WHERE courier_id=u.id AND status IN ('confirmed','shipping')), last_assigned_at, id LIMIT 1`, l.region);
      if (c) setCourier(l.id, c.id, null);
    }
  }
  function setCourier(id, courierId, by) {
    db.run('UPDATE leads SET courier_id=? WHERE id=?', courierId, id);
    db.run('UPDATE users SET last_assigned_at=? WHERE id=?', clock(), courierId);
    const c = db.get('SELECT code,name FROM users WHERE id=?', courierId);
    log(id, by, 'courier', `Kuryer: ${c.name} (ID ${c.code})`);
  }

  const pay = (userId, leadId, kind, amount, note = '') => userId && amount &&
    db.run('INSERT INTO ledger(user_id,lead_id,kind,amount,note,created_at) VALUES(?,?,?,?,?,?)', userId, leadId, kind, amount, note, clock());
  const settle = (l, sign, note) => {
    pay(l.partner_id, l.id, 'partner', sign * l.payout, note);
    pay(l.operator_id, l.id, 'operator', sign * l.operator_fee, note);
    pay(l.courier_id, l.id, 'courier', sign * l.courier_fee, note);
  };
  const restock = (l) => db.run('UPDATE offers SET stock=stock+? WHERE id=?', l.qty, l.offer_id);

  function courierResult(c, id, b) {
    db.tx(() => {
      const l = lead(id), now = clock(), note = str(b.comment, 'Izoh', { max: 500 });
      if (l.courier_id !== c.id) bad('Bu buyurtma sizga biriktirilmagan', 403);
      const need = b.result === 'shipping' ? 'confirmed' : 'shipping';
      if (l.status !== need) bad("Buyurtma holati o'zgargan. Sahifani yangilang", 409);
      switch (b.result) {
        case 'shipping': db.run("UPDATE leads SET status='shipping' WHERE id=?", id); break;
        case 'delivered':
          db.run("UPDATE leads SET status='delivered',closed_at=?,next_at=NULL WHERE id=?", now, id); settle(l, 1); break;
        case 'returned':
          if (!note) bad('Qaytish sababini yozing');
          db.run("UPDATE leads SET status='returned',closed_at=?,next_at=NULL,comment=? WHERE id=?", now, note, id); restock(l); break;
        case 'postponed': {
          const at = int(b.at, 'Vaqt', { max: 1e14 });
          if (at < now - MIN || at > now + 14 * 24 * 60 * MIN) bad('Yangi vaqt hozirdan 14 kungacha boʻlsin');
          db.run('UPDATE leads SET next_at=? WHERE id=?', at, id); break;
        }
        default: bad("Natija noto'g'ri");
      }
      log(id, c.id, b.result, note);
      if (b.result !== 'shipping' && b.result !== 'postponed') postback(id);
    });
  }

  /** Bosh admin aralashuvi: navbatga qaytarish, bekor qilish, kuryer almashtirish, xato "yetkazildi"ni qaytarish. */
  function adminAction(admin, id, b) {
    db.tx(() => {
      const l = lead(id), note = str(b.comment, 'Izoh', { max: 500 });
      const inCourier = ['confirmed', 'shipping'].includes(l.status);
      switch (b.action) {
        case 'requeue':
          if (['delivered', 'new'].includes(l.status)) bad("Bu holatdagi lidni navbatga qaytarib bo'lmaydi", 409);
          if (inCourier) restock(l);
          db.run(`UPDATE leads SET status='new',operator_id=NULL,last_operator_id=ifnull(operator_id,last_operator_id),courier_id=NULL,assigned_at=NULL,
            next_at=NULL,attempts=0,confirmed_at=NULL,closed_at=NULL WHERE id=?`, id);
          log(id, admin.id, 'requeued', note || 'Admin navbatga qaytardi');
          break;
        case 'cancel':
          if (['delivered', 'returned', 'cancelled', 'trash'].includes(l.status)) bad('Lid allaqachon yopilgan', 409);
          if (!note) bad('Sababini yozing');
          if (inCourier) restock(l);
          db.run("UPDATE leads SET status='cancelled',closed_at=?,next_at=NULL,comment=? WHERE id=?", clock(), note, id);
          log(id, admin.id, 'cancelled', note); postback(id);
          break;
        case 'courier': {
          if (!inCourier) bad("Kuryer faqat tasdiqlangan yoki yo'ldagi buyurtmaga biriktiriladi", 409);
          const c = db.get("SELECT id FROM users WHERE id=? AND role='courier' AND status='active'", int(b.courier_id, 'Kuryer')) ?? bad('Kuryer topilmadi');
          db.run("UPDATE leads SET status='confirmed',next_at=NULL WHERE id=?", id);
          setCourier(id, c.id, admin.id);
          break;
        }
        case 'undo_delivery':
          if (l.status !== 'delivered') bad('Buyurtma yetkazilgan holatda emas', 409);
          if (!note) bad('Sababini yozing');
          settle(l, -1, 'Yetkazish bekor qilindi');
          db.run("UPDATE leads SET status='shipping',closed_at=NULL WHERE id=?", id);
          log(id, admin.id, 'undo_delivery', note);
          break;
        default: bad("Amal noto'g'ri");
      }
      distribute();
    });
  }

  /** Bloklangan xodimning ochiq ishlarini boshqalarga o'tkazadi. */
  function releaseUser(u) {
    for (const l of db.all("SELECT * FROM leads WHERE operator_id=? AND status='assigned'", u.id)) requeue(l, 'Operator bloklandi');
    db.run("UPDATE leads SET courier_id=NULL WHERE courier_id=? AND status='confirmed'", u.id);
    assignCouriers(); distribute();
  }

  /** Nazorat: muddati o'tgan vazifalar va paneli yopiq operatorlar. */
  function tick() {
    db.tx(() => {
      const now = clock(), s = db.settings();
      for (const l of db.all(`SELECT l.*, u.seen_at<? gone FROM leads l JOIN users u ON u.id=l.operator_id
        WHERE l.status='assigned' AND (l.assigned_at<? OR u.seen_at<?)`, now - s.offline_minutes * MIN, now - s.sla_minutes * MIN, now - s.offline_minutes * MIN)) {
        requeue(l, l.gone ? 'Operator paneldan chiqib ketdi' : `Operator ${s.sla_minutes} daqiqada natija bermadi`);
        db.run('UPDATE users SET online=0,missed=missed+1 WHERE id=?', l.operator_id);
      }
      db.run("UPDATE users SET online=0 WHERE role='operator' AND online=1 AND seen_at<?", now - s.offline_minutes * MIN);
      db.run('DELETE FROM sessions WHERE expires_at<?', now);
      assignCouriers(); distribute();
    });
  }

  let sending = false;
  async function sendPostbacks() {
    if (sending) return;
    sending = true;
    try {
      const rows = db.all("SELECT * FROM postbacks WHERE state='pending' AND next_at<=? ORDER BY id LIMIT 20", clock());
      await Promise.all(rows.map(async (p) => {
        const r = await send(p.url), n = p.attempts + 1;
        db.run('UPDATE postbacks SET attempts=?,state=?,next_at=?,result=? WHERE id=?', n,
          r.ok ? 'sent' : n >= 5 ? 'failed' : 'pending', clock() + 2 ** n * MIN, r.result, p.id);
      }));
    } finally { sending = false; }
  }

  return { createLead, distribute, setOnline, operatorResult, assignCouriers, courierResult, adminAction, releaseUser, tick, sendPostbacks, lead };
}
