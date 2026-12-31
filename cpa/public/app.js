'use strict';
// ---------- yordamchilar ----------
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(esc).join('') : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const html = (s, ...v) => new Raw(s.reduce((a, x, i) => a + esc(v[i - 1]) + x));
const $ = (s, el = document) => el.querySelector(s);
const num = (n) => String(n ?? 0).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const som = (n) => num(n) + " so'm";
const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
const TZ = 5 * 3600e3, p2 = (n) => String(n).padStart(2, '0');
const time = (ms) => { if (!ms) return '–'; const d = new Date(ms + TZ); return `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };
const localInput = (ms) => new Date(ms + TZ).toISOString().slice(0, 16);
const fromInput = (v) => Date.parse(v + 'Z') - TZ;
const STATUS = { new: ['Yangi', 'go'], assigned: ['Operatorda', 'go'], no_answer: ["Ko'tarmadi", 'wait'], callback: ["Qayta qo'ng'iroq", 'wait'], confirmed: ['Tasdiqlandi', 'go'],
  shipping: ["Yo'lda", 'go'], delivered: ['Yetkazildi', 'ok'], returned: ['Qaytdi', 'no'], cancelled: ['Bekor', 'no'], trash: ['Spam/dublikat', ''] };
const ACTION = { ...Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, v[0]])), assigned: 'Biriktirildi', requeued: 'Navbatga qaytdi', courier: 'Kuryer biriktirildi', postponed: "Yetkazish ko'chirildi",
  undo_delivery: 'Yetkazish bekor qilindi', offer: 'Offer', user: 'Foydalanuvchi', cash: 'Naqd pul', adjust: 'Balans tuzatildi', payout: "To'lov", settings: 'Sozlama' };
const KIND = { partner: 'Lid uchun', operator: 'Buyurtma uchun', courier: 'Yetkazish uchun', payout: 'Yechish', refund: 'Qaytarildi', adjust: 'Tuzatish' };
const ROLE = { admin: 'Bosh admin', partner: 'Admin (hamkor)', operator: 'Operator', courier: 'Kuryer' };
const PAY = { pending: ['Kutilmoqda', 'wait'], paid: ["To'landi", 'ok'], rejected: ['Rad etildi', 'no'] };
const USER = { active: ['Faol', 'ok'], pending: ['Tasdiq kutmoqda', 'wait'], blocked: ['Bloklangan', 'no'] };
const tag = ([t, c]) => html`<span class="tag ${c}">${t}</span>`;
const table = (heads, rows, empty = "Hozircha ma'lumot yo'q") => rows.length ? html`<div class="tw"><table><thead><tr>${heads.map((h) => h[0] === '>' ? html`<th class="r">${h.slice(1)}</th>` : html`<th>${h}</th>`)}</tr></thead><tbody>${rows}</tbody></table></div>` : html`<p class="empty">${empty}</p>`;
const opts = (list, sel) => list.map(([v, t]) => html`<option value="${v}" ${String(v) === String(sel ?? '') ? new Raw('selected') : ''}>${t}</option>`);
const head = (t, extra = '') => html`<div class="head"><h1>${t}</h1>${extra}</div>`;
const kpi = (t, v) => html`<div><span>${t}</span><b>${v}</b></div>`;

let me = null, timer = null, seq = 0, cache = {};
function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'on' + (err ? ' err' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => t.className = '', err ? 6000 : 3000); }
async function api(path, body) {
  let r;
  try { r = await fetch('/api' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); }
  catch { throw new Error("Internet aloqasi yo'q"); }
  const d = await r.json();
  if (r.status === 401 && me) { me = null; start(); }
  if (!r.ok) throw new Error(d.error);
  return d;
}
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message, true); } };
function dialog(title, content) { $('#dlg').innerHTML = html`<div class="head"><h2 style="margin:0">${title}</h2><button class="alt sm" data-close>Yopish</button></div>${content}`; if (!$('#dlg').open) $('#dlg').showModal(); }

function bars(title, data, key, color) {
  const max = Math.max(1, ...data.map((d) => d[key])), dm = (d) => d.day.slice(8) + '.' + d.day.slice(5, 7);
  return html`<div class="card"><h2>${title}</h2><div class="bars" role="img" aria-label="${title}, eng ko'pi ${max}">${data.map((d) => html`<i tabindex="0" style="--h:${d[key] / max * 86}%;--c:var(${color})" data-tip="${dm(d)}: ${d[key]}"></i>`)}</div>
    <div class="axis"><span>${dm(data[0])}</span><span>eng ko'pi: ${Math.max(...data.map((d) => d[key]))}</span><span>${dm(data[13])}</span></div>
    <details><summary>Jadval</summary>${table(['Kun', '>Soni'], data.map((d) => html`<tr><td>${dm(d)}</td><td class="r">${d[key]}</td></tr>`))}</details></div>`;
}
const total = (c, ...k) => (k.length ? k : Object.keys(c)).reduce((s, x) => s + (c[x] ?? 0), 0);
const approved = (c) => total(c, 'confirmed', 'shipping', 'delivered', 'returned');
const funnel = (c) => table(['Holat', '>Soni', '>Ulushi'], Object.keys(STATUS).filter((k) => c[k]).map((k) => html`<tr><td>${tag(STATUS[k])}</td><td class="r">${num(c[k])}</td><td class="r">${pct(c[k], total(c))}</td></tr>`));
const pager = (r, route, q) => r.total > r.size ? html`<div class="row" style="margin-top:12px">${r.page > 1 ? html`<button class="alt sm" data-go="${link(route, { ...q, page: r.page - 1 })}">Oldingi</button>` : ''}<span class="mute">${r.page} / ${Math.ceil(r.total / r.size)} sahifa, jami ${num(r.total)}</span>${r.page * r.size < r.total ? html`<button class="alt sm" data-go="${link(route, { ...q, page: r.page + 1 })}">Keyingi</button>` : ''}</div>` : '';
const link = (route, q) => '#' + route + '?' + new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null));

// ---------- sahifalar ----------
const pages = {
  admin: {
    boshqaruv: ['Boshqaruv paneli', async () => {
      const d = await api('/admin'), c = d.counts, t = d.today;
      const al = [];
      if (d.queue.n && !d.operators.some((o) => o.online)) al.push(['#operatorlar', `Navbatda ${d.queue.n} ta lid bor, lekin smenada operator yo'q`]);
      if (d.no_courier) al.push(['#lidlar?status=confirmed', `${d.no_courier} ta buyurtmaga kuryer topilmadi`]);
      if (d.pending_partners) al.push(['#hamkorlar', `${d.pending_partners} ta admin arizasi tasdiq kutmoqda`]);
      if (d.pending_payouts) al.push(['#tolovlar', `${d.pending_payouts} ta to'lov so'rovi kutmoqda`]);
      d.low_stock.forEach((o) => al.push(['#offerlar', `${o.name}: omborda ${o.stock} dona qoldi`]));
      return html`${head('Boshqaruv paneli')}
        ${al.length ? html`<div class="alerts">${al.map(([h, x]) => html`<a href="${h}">${x}</a>`)}</div>` : ''}
        <div class="kpis">${kpi('Bugungi lidlar', num(t.leads))}${kpi('Bugun tasdiqlandi', num(t.confirmed))}${kpi('Bugun yetkazildi', num(t.delivered))}${kpi('Bugungi tushum', som(t.revenue))}${kpi("To'lovlardan keyin", som(t.revenue - t.fees))}</div>
        <div class="card"><h2>Operatorlar nazorati</h2><p class="mute">Navbatda ${d.queue.n} ta yangi lid${d.queue.oldest ? `, eng eskisi ${Math.round((d.now - d.queue.oldest) / 60e3)} daqiqadan beri kutmoqda` : ''}. Qayta qo'ng'iroq vaqti kelgan: ${d.due}.</p>
        ${table(['ID', 'Operator', 'Smena', 'Hozirgi vazifa', '>Bugun ishlagan', '>Tasdiqlagan', '>Konversiya', ">O'tkazib yuborgan"], d.operators.map((o) => html`<tr><td class="id">${o.code}</td><td>${o.name}</td><td>${tag(o.online ? ['Smenada', 'ok'] : ['Tanaffus', ''])}</td>
          <td>${o.task ? `Lid #${o.task}, ${Math.round((d.now - o.assigned_at) / 60e3)} daq` : '–'}</td><td class="r">${o.calls}</td><td class="r">${o.confirmed}</td><td class="r">${pct(o.confirmed, o.calls)}</td><td class="r">${o.missed}</td></tr>`), "Operator qo'shilmagan")}</div>
        <div class="cols">${bars('Kunlik lidlar, 14 kun', d.daily, 'leads', '--s1')}${bars('Kunlik yetkazilgan, 14 kun', d.daily, 'delivered', '--s2')}</div>
        <div class="cols"><div class="card"><h2>Barcha lidlar holati</h2>${funnel(c)}</div>
        <div class="card"><h2>Eng faol adminlar, 30 kun</h2>${table(['ID', 'Admin', '>Lid', '>Tasdiq', '>Yetkazildi', '>Spam'], d.partners.map((p) => html`<tr><td class="id">${p.code}</td><td>${p.name}</td><td class="r">${p.leads}</td><td class="r">${pct(p.approved, p.leads)}</td><td class="r">${p.delivered}</td><td class="r">${p.trash}</td></tr>`))}</div></div>`;
    }, 20],
    lidlar: ['Lidlar', async (q) => {
      const [r, offers] = await Promise.all([api('/admin/leads?' + new URLSearchParams(q)), api('/admin/offers')]);
      return html`${head('Lidlar')}<div class="card"><form class="filters" data-filter="lidlar">
        <label>Qidirish<input name="search" value="${q.search}" placeholder="Raqam, ism yoki telefon"></label>
        <label>Holat<select name="status">${opts([['', 'Barchasi'], ...Object.entries(STATUS).map(([k, v]) => [k, v[0]])], q.status)}</select></label>
        <label>Offer<select name="offer">${opts([['', 'Barchasi'], ...offers.map((o) => [o.id, `${o.id} ${o.name}`])], q.offer)}</select></label>
        <label>Xodim yoki admin ID<input name="code" inputmode="numeric" value="${q.code}"></label><button>Ko'rsatish</button></form></div>
        <div class="card">${table(['Lid', 'Vaqt', 'Offer', 'Mijoz', 'Telefon', 'Holat', 'Admin', 'Operator', 'Kuryer', '>Summa'], r.rows.map((l) => html`<tr data-lead="${l.id}" tabindex="0"><td class="id">${l.id}</td><td>${time(l.created_at)}</td><td><b>${l.offer_id}</b> ${l.offer}</td><td>${l.name}</td><td>${l.phone}</td><td>${tag(STATUS[l.status])}</td><td>${l.partner_code ?? '–'}</td><td>${l.operator_code ?? '–'}</td><td>${l.courier_code ?? '–'}</td><td class="r">${som(l.price * l.qty)}</td></tr>`), "Bu filtr bo'yicha lid topilmadi")}${pager(r, 'lidlar', q)}</div>`;
    }],
    offerlar: ['Offerlar', async () => {
      const list = cache.offers = await api('/admin/offers');
      return html`${head('Offerlar', html`<button data-offer="">Offer qo'shish</button>`)}<div class="card">${table(['ID', 'Nomi', 'Holat', '>Narx', '>Admin haqi', '>Operator', '>Kuryer', '>Ombor', '>Lidlar', ''], list.map((o) => html`<tr><td class="id">${o.id}</td><td>${o.name}</td><td>${tag(o.active ? ['Faol', 'ok'] : ['Yopiq', ''])}</td><td class="r">${som(o.price)}</td><td class="r">${num(o.payout)}</td><td class="r">${num(o.operator_fee)}</td><td class="r">${num(o.courier_fee)}</td><td class="r">${num(o.stock)}</td><td class="r">${num(o.leads)}</td><td class="r"><button class="alt sm" data-offer="${o.id}">Tahrirlash</button></td></tr>`), "Birinchi offerni qo'shing, unga raqamli ID avtomatik beriladi")}</div>`;
    }],
    hamkorlar: ['Adminlar (hamkorlar)', () => usersPage('partner', 'Adminlar (hamkorlar)', "Admin qo'shish")],
    operatorlar: ['Operatorlar', () => usersPage('operator', 'Operatorlar', "Operator qo'shish")],
    kuryerlar: ['Kuryerlar', () => usersPage('courier', 'Kuryerlar', "Kuryer qo'shish")],
    boshadminlar: ['Bosh adminlar', () => usersPage('admin', 'Bosh adminlar', "Bosh admin qo'shish")],
    tolovlar: ["To'lovlar", async () => {
      const list = await api('/admin/payouts');
      return html`${head("To'lov so'rovlari")}<div class="card">${table(['Vaqt', 'ID', 'Kim', 'Rol', '>Summa', 'Rekvizit', 'Holat', ''], list.map((p) => html`<tr><td>${time(p.created_at)}</td><td class="id">${p.code}</td><td>${p.name}</td><td>${ROLE[p.role]}</td><td class="r">${som(p.amount)}</td><td>${p.requisites}</td><td>${tag(PAY[p.status])}</td>
        <td>${p.status === 'pending' ? html`<button class="sm" data-post="/admin/payouts/${p.id}" data-body='{"status":"paid"}' data-ask="Pul o'tkazildimi? So'rov to'langan deb yopiladi.">To'landi</button> <button class="bad sm" data-post="/admin/payouts/${p.id}" data-body='{"status":"rejected"}' data-ask="So'rov rad etilsinmi? Pul balansga qaytadi.">Rad etish</button>` : ''}</td></tr>`), "To'lov so'rovlari yo'q")}</div>`;
    }],
    jurnal: ['Amallar jurnali', async () => html`${head('Amallar jurnali')}<div class="card">${table(['Vaqt', 'Kim', 'Amal', 'Lid', 'Izoh'], (await api('/admin/audit')).map((e) => html`<tr><td>${time(e.created_at)}</td><td>${e.code ? `${e.code} ${e.name}` : 'Tizim'}</td><td>${ACTION[e.action] ?? e.action}</td><td>${e.lead_id ?? ''}</td><td class="w">${e.note}</td></tr>`))}</div>`],
    sozlamalar: ['Sozlamalar', async () => {
      const s = await api('/admin/settings'), f = [['site_name', 'Sayt nomi'], ['sla_minutes', 'Operatorga beriladigan vaqt, daqiqa'], ['retry_minutes', "Ko'tarmasa, qayta qo'ng'iroq oralig'i, daqiqa"], ['max_attempts', "Eng ko'p urinish soni"], ['offline_minutes', 'Panel yopilsa, smenadan chiqarish, daqiqa'], ['duplicate_hours', 'Dublikat tekshiruvi, soat'], ['min_payout', "Eng kam yechish summasi, so'm"]];
      return html`${head('Sozlamalar')}<div class="cols"><div class="card"><h2>Tizim qoidalari</h2><form data-form="/admin/settings">${f.map(([k, t]) => html`<label>${t}<input name="${k}" value="${s[k]}" required ${k === 'site_name' ? '' : new Raw('type="number" min="1"')}></label>`)}<button>Saqlash</button></form></div>${passCard()}</div>`;
    }],
  },
  operator: {
    vazifa: ['Vazifa', operatorPage],
    hisob: ['Balans', walletPage],
  },
  courier: {
    buyurtmalar: ['Buyurtmalar', async () => {
      const d = await api('/courier');
      return html`${head('Buyurtmalar')}<div class="kpis">${kpi("Qo'limdagi buyurtma", d.orders.length)}${kpi('Bugun yetkazdim', d.today)}${kpi('Topshiriladigan naqd pul', som(d.cash))}</div>
        <div class="card">${d.orders.length ? d.orders.map((o) => html`<div class="order"><div class="row"><b class="id">#${o.id}</b>${tag(STATUS[o.status])}${o.next_at ? html`<span class="tag wait">${time(o.next_at)} ga ko'chirildi</span>` : ''}</div>
          <h3>${o.offer}, ${o.qty} dona: ${som(o.total)}</h3><div>${o.region}, ${o.address}</div><div>${o.name}, <a href="tel:${o.phone}">${o.phone}</a></div>${o.comment ? html`<div class="mute">Izoh: ${o.comment}</div>` : ''}
          <div class="row">${o.status === 'confirmed' ? html`<button data-post="/courier/orders/${o.id}" data-body='{"result":"shipping"}'>Oldim, yo'lga chiqdim</button>` : html`<button data-post="/courier/orders/${o.id}" data-body='{"result":"delivered"}' data-ask="${som(o.total)} oldingizmi? Buyurtma yetkazilgan deb yopiladi.">Yetkazdim, pulni oldim</button><button class="alt" data-later="${o.id}">Ko'chirish</button><button class="bad" data-return="${o.id}">Qaytdi</button>`}</div></div>`) : html`<p class="empty">Hozircha buyurtma yo'q. Tizim yangi buyurtmani o'zi biriktiradi.</p>`}</div>
        <div class="card"><h2>Oxirgi yopilganlar</h2>${table(['Vaqt', 'Buyurtma', 'Mahsulot', 'Hudud', 'Holat', '>Summa'], d.done.map((o) => html`<tr><td>${time(o.closed_at)}</td><td class="id">${o.id}</td><td>${o.offer}</td><td>${o.region}</td><td>${tag(STATUS[o.status])}</td><td class="r">${som(o.total)}</td></tr>`))}</div>`;
    }, 30],
    hisob: ['Balans', walletPage],
  },
  partner: {
    statistika: ['Statistika', async () => {
      const d = await api('/partner'), c = d.counts, n = total(c);
      return html`${head('Statistika')}<div class="kpis">${kpi('Balans', som(d.balance))}${kpi('Kutilayotgan', som(d.hold))}${kpi('Tashriflar', num(d.clicks))}${kpi('Lidlar', num(n))}${kpi('Tasdiqlangan', pct(approved(c), n))}</div>
        <div class="cols">${bars('Kunlik lidlar, 14 kun', d.daily, 'leads', '--s1')}${bars('Kunlik yetkazilgan, 14 kun', d.daily, 'delivered', '--s2')}</div><div class="card"><h2>Lidlar holati</h2>${funnel(c)}</div>`;
    }, 60],
    offerlar: ['Offerlar', async () => html`${head('Offerlar')}<div class="offers">${(await api('/partner/offers')).map((o) => html`<div class="card">${o.image ? html`<img src="${o.image}" alt="${o.name}">` : html`<div class="noimg">${o.name[0]}</div>`}<h2>${o.name}</h2><dl><dt>Offer ID</dt><dd class="id">${o.id}</dd><dt>Narxi</dt><dd>${som(o.price)}</dd><dt>Sizga</dt><dd><b>${som(o.payout)}</b></dd><dt>Lidlaringiz</dt><dd>${o.leads}</dd></dl>${o.in_stock ? '' : html`<p class="neg">Omborda tugagan</p>`}<p></p><button data-stream="${o.id}">Havola olish</button></div>`)}</div>`],
    havolalar: ['Havolalar (oqimlar)', async () => html`${head('Havolalar (oqimlar)')}<div class="card">${table(['Oqim', 'Nomi', 'Offer', 'Havola', '>Tashrif', '>Lid', '>Tasdiq', '>Yetkazildi', '>Daromad'], (await api('/partner/streams')).map((s) => html`<tr><td class="id">${s.id}</td><td>${s.name}</td><td><b>${s.offer_id}</b> ${s.offer}</td><td><button class="alt sm" data-copy="${streamUrl(s)}">Nusxa olish</button></td><td class="r">${s.clicks}</td><td class="r">${s.leads}</td><td class="r">${pct(s.approved, s.leads)}</td><td class="r">${s.delivered}</td><td class="r">${num(s.earned)}</td></tr>`), "Offerlar bo'limida «Havola olish» tugmasini bosing")}</div>`],
    lidlar: ['Lidlarim', async (q) => {
      const r = await api('/partner/leads?' + new URLSearchParams(q));
      return html`${head('Lidlarim', html`<form class="filters" data-filter="lidlar"><label>Holat<select name="status">${opts([['', 'Barchasi'], ...Object.entries(STATUS).map(([k, v]) => [k, v[0]])], q.status)}</select></label><button>Ko'rsatish</button></form>`)}
        <div class="card">${table(['Lid', 'Vaqt', 'Offer', 'Mijoz', 'Telefon', 'Holat', 'Oqim', 'Sub ID', '>Haq', 'Izoh'], r.rows.map((l) => html`<tr><td class="id">${l.id}</td><td>${time(l.created_at)}</td><td><b>${l.offer_id}</b> ${l.offer}</td><td>${l.name}</td><td>${l.phone}</td><td>${tag(STATUS[l.status])}</td><td>${l.stream_id ?? '–'}</td><td>${l.sub_id}</td><td class="r">${num(l.payout)}</td><td class="w">${l.comment}</td></tr>`))}${pager(r, 'lidlar', q)}</div>`;
    }],
    hisob: ['Balans', walletPage],
    ulanish: ['API va postback', async () => {
      const d = await api('/partner/integration');
      return html`${head('API va postback')}<div class="cols"><div class="card"><h2>O'z saytingizdan lid yuborish</h2><p>API kalitingiz. Uni hech kimga bermang.</p><p class="code">${d.api_key}</p><p class="row"><button class="alt sm" data-copy="${d.api_key}">Nusxa olish</button><button class="bad sm" data-post="/partner/key" data-body="{}" data-ask="Eski kalit ishlamay qoladi. Yangilansinmi?">Kalitni yangilash</button></p>
        <p class="code">curl -X POST ${location.origin}/api/v1/leads \\
  -H "X-Api-Key: KALIT" -H "Content-Type: application/json" \\
  -d '{"offer_id":101,"name":"Ali","phone":"+998901234567","sub_id":"reels1"}'</p></div>
        <div class="card"><h2>Postback</h2><p>Lid holati o'zgarsa, tizim shu manzilga so'rov yuboradi. Makroslar: {lead_id} {status} {offer_id} {stream_id} {sub_id} {payout}</p><form data-form="/partner/postback"><label>Manzil<input name="url" type="url" value="${d.postback_url}" placeholder="https://sayt.uz/pb?id={lead_id}&status={status}"></label><button>Saqlash</button></form>
        ${table(['Lid', 'Holat', 'Urinish', 'Javob'], d.log.map((p) => html`<tr><td>${p.lead_id}</td><td>${{ pending: 'Kutilmoqda', sent: 'Yuborildi', failed: "Yetib bormadi" }[p.state]}</td><td>${p.attempts}</td><td class="w">${p.result}</td></tr>`), "Hali so'rov yuborilmagan")}</div></div>`;
    }],
  },
};
const streamUrl = (s) => `${location.origin}/o/${s.offer_id}?a=${me.user.code}&s=${s.id}`;
const passCard = () => html`<div class="card"><h2>Parolni almashtirish</h2><form data-form="/password"><label>Joriy parol<input type="password" name="old" required autocomplete="current-password"></label><label>Yangi parol<input type="password" name="password" minlength="8" required autocomplete="new-password"></label><button>Almashtirish</button></form></div>`;

async function usersPage(role, title, add) {
  const list = cache.users = await api('/admin/users?role=' + role), c = role === 'courier', o = role === 'operator', money = role !== 'admin';
  return html`${head(title, html`<button data-newuser="${role}">${add}</button>`)}<div class="card">${table(['ID', 'Ism', 'Login', 'Telefon', 'Holat', ...(c ? ['Hudud', ">Naqd pul"] : []), ...(o ? ['Smena', ">O'tkazib yuborgan"] : []), ...(money ? ['>Balans'] : []), ''], list.map((u) => html`<tr><td class="id">${u.code}</td><td>${u.name}</td><td>${u.login}</td><td>${u.phone}</td><td>${tag(USER[u.status])}</td>
    ${c ? html`<td>${u.region || 'Barchasi'}</td><td class="r">${som(u.cash)}</td>` : ''}${o ? html`<td>${u.online ? 'Smenada' : 'Tanaffus'}</td><td class="r">${u.missed}</td>` : ''}${money ? html`<td class="r">${som(u.balance)}</td>` : ''}
    <td class="r">${u.status === 'pending' ? html`<button class="sm" data-post="/admin/users/${u.id}" data-body='{"status":"active"}'>Tasdiqlash</button> ` : ''}${c && u.cash ? html`<button class="sm" data-cash="${u.id}">Pul qabul qilish</button> ` : ''}<button class="alt sm" data-user="${u.id}">Boshqarish</button></td></tr>`), "Hali hech kim qo'shilmagan")}</div>`;
}
async function walletPage() {
  const d = await api('/wallet');
  return html`${head('Balans')}<div class="kpis">${kpi('Mavjud', som(d.balance))}${kpi('Eng kam yechish', som(d.min))}</div><div class="cols"><div class="card"><h2>Pul yechish</h2><form data-form="/wallet/payout"><label>Summa, so'm<input name="amount" type="number" min="${d.min}" max="${Math.max(d.balance, d.min)}" required></label><label>Karta raqami va egasi<input name="requisites" minlength="8" maxlength="120" required></label><button ${d.balance < d.min ? new Raw('disabled') : ''}>So'rov yuborish</button></form></div>
    <div class="card"><h2>So'rovlar</h2>${table(['Vaqt', '>Summa', 'Holat'], d.payouts.map((p) => html`<tr><td>${time(p.created_at)}</td><td class="r">${som(p.amount)}</td><td>${tag(PAY[p.status])}</td></tr>`), "So'rov yubormagansiz")}</div></div>
    <div class="card"><h2>Hisob harakati</h2>${table(['Vaqt', 'Turi', 'Lid', '>Summa', 'Izoh'], d.ledger.map((l) => html`<tr><td>${time(l.created_at)}</td><td>${KIND[l.kind]}</td><td>${l.lead_id ?? ''}</td><td class="r ${l.amount < 0 ? 'neg' : ''}">${num(l.amount)}</td><td class="w">${l.note}</td></tr>`))}</div>${passCard()}`;
}

// ---------- operator ----------
async function operatorPage() {
  const d = await api('/operator'); cache.op = d; cache.skew = d.now - Date.now();
  const t = d.task, y = d.today;
  return html`${head('Vazifa', html`<div class="row">${tag(d.online ? ['Smenadasiz', 'ok'] : ['Tanaffusdasiz', 'wait'])}<button class="${d.online ? 'alt' : ''}" data-post="/operator/shift" data-body='{"online":${!d.online}}' ${t ? new Raw('disabled title="Avval vazifani yakunlang"') : ''}>${d.online ? "Smenani to'xtatish" : 'Smenani boshlash'}</button></div>`)}
    ${t ? html`<div class="task"><div class="card"><div class="row"><b class="id">Lid #${t.id}</b><span class="mute">Offer ${t.offer_id}, ${t.attempts + 1}-qo'ng'iroq</span><span class="timer" data-until="${t.assigned_at + d.sla_minutes * 60e3}"></span></div>
      <p><a class="phone" href="tel:${t.phone}">${t.phone}</a></p>
      <form data-op="${t.id}"><div class="two"><label>Mijoz ismi<input name="name" value="${t.name}"></label><label>Soni<input name="qty" type="number" min="1" max="50" value="${t.qty}"></label></div>
      <div class="two"><label>Hudud<select name="region">${opts([['', 'Tanlang'], ...me.regions.map((r) => [r, r])], t.region)}</select></label><label>Tuman, ko'cha, uy<input name="address" value="${t.address}"></label></div>
      <label>Izoh yoki sabab<textarea name="comment">${t.comment}</textarea></label>
      <button value="confirmed">Buyurtmani tasdiqlash</button>
      <div class="two"><label>Qayta qo'ng'iroq vaqti<input name="at" type="datetime-local" value="${localInput(d.now + 3600e3)}"></label><button class="alt" value="callback" style="align-self:end">Qayta qo'ng'iroq belgilash</button></div>
      <div class="row"><button class="alt" value="no_answer">Ko'tarmadi</button><button class="bad" value="cancelled">Rad etdi</button><button class="bad" value="trash">Noto'g'ri raqam yoki spam</button></div></form></div>
      <div class="card"><h2>${t.offer}</h2><dl><dt>Narxi</dt><dd><b>${som(t.price)}</b></dd><dt>Omborda</dt><dd>${t.stock} dona</dd><dt>Lid kelgan</dt><dd>${time(t.created_at)}</dd></dl>${t.script ? html`<h3 style="margin-top:16px">Suhbat matni</h3><p class="pre">${t.script}</p>` : ''}${t.description ? html`<h3 style="margin-top:16px">Mahsulot haqida</h3><p class="pre">${t.description}</p>` : ''}
      <h3 style="margin-top:16px">Tarix</h3>${d.history.map((e) => html`<div class="mute">${time(e.created_at)} ${ACTION[e.action] ?? e.action}${e.note ? ': ' + e.note : ''}</div>`)}</div></div>`
    : html`<div class="card"><h2>${d.online ? 'Yangi vazifa kutilmoqda' : 'Smena boshlanmagan'}</h2><p class="mute">${d.online ? "Lid kelishi bilan tizim uni shu yerda o'zi ochadi. Sahifani yopmang." : 'Smenani boshlasangiz, tizim sizga lidlarni navbat bilan biriktiradi.'}</p></div>`}
    <div class="kpis">${kpi('Bugun tasdiqladim', y.confirmed ?? 0)}${kpi("Qayta qo'ng'iroq", y.callback ?? 0)}${kpi("Ko'tarmadi", y.no_answer ?? 0)}${kpi('Rad va spam', (y.cancelled ?? 0) + (y.trash ?? 0))}${kpi("O'tkazib yuborilgan", d.missed)}</div>
    <div class="card"><h2>Oxirgi natijalarim</h2>${table(['Vaqt', 'Lid', 'Mijoz', 'Natija', 'Hozirgi holat'], d.recent.map((r) => html`<tr><td>${time(r.created_at)}</td><td class="id">${r.lead_id}</td><td>${r.name}</td><td>${ACTION[r.action]}</td><td>${tag(STATUS[r.status])}</td></tr>`))}</div>`;
}
async function pollOperator() {
  const d = await api('/operator'), o = cache.op;
  if (d.online !== o.online || d.task?.id !== o.task?.id || d.task?.assigned_at !== o.task?.assigned_at) {
    if (d.task && d.task.id !== o.task?.id) toast(`Yangi vazifa: lid #${d.task.id}`);
    if (!d.task && o.task) toast('Vazifa muddati tugadi va boshqa operatorga berildi', true);
    render();
  }
}
setInterval(() => { const t = $('[data-until]'); if (!t) return; const s = Math.max(0, Math.round((+t.dataset.until - Date.now() - (cache.skew ?? 0)) / 1000)); t.textContent = `Qolgan vaqt ${p2(Math.floor(s / 60))}:${p2(s % 60)}`; t.classList.toggle('neg', s < 180); }, 500);

// ---------- oynalar ----------
async function leadDialog(id) {
  const { lead: l, events, couriers } = await api('/admin/leads/' + id), who = (c, n) => c ? `${c} ${n}` : '–', closed = ['delivered', 'returned', 'cancelled', 'trash'].includes(l.status), move = ['confirmed', 'shipping'].includes(l.status);
  dialog(`Lid #${l.id}`, html`<dl><dt>Holat</dt><dd>${tag(STATUS[l.status])}</dd><dt>Offer</dt><dd>${l.offer_id} ${l.offer}</dd><dt>Mijoz</dt><dd>${l.name}, <a href="tel:${l.phone}">${l.phone}</a></dd><dt>Manzil</dt><dd>${[l.region, l.address].filter(Boolean).join(', ') || '–'}</dd><dt>Summa</dt><dd>${l.qty} dona, ${som(l.price * l.qty)}</dd><dt>Admin</dt><dd>${who(l.partner_code, l.partner)}${l.stream_id ? `, oqim ${l.stream_id}` : ''}</dd><dt>Operator</dt><dd>${who(l.operator_code, l.operator)}</dd><dt>Kuryer</dt><dd>${who(l.courier_code, l.courier)}</dd>${l.next_at ? html`<dt>Keyingi aloqa</dt><dd>${time(l.next_at)}</dd>` : ''}<dt>Izoh</dt><dd>${l.comment || '–'}</dd></dl>
    <h3 style="margin:18px 0 6px">Tarix</h3>${events.map((e) => html`<div>${time(e.created_at)} <b>${ACTION[e.action] ?? e.action}</b> <span class="mute">${e.code ? `${e.code} ${e.name}` : 'Tizim'}${e.note ? '. ' + e.note : ''}</span></div>`)}
    ${move ? html`<form data-form="/admin/leads/${l.id}" style="margin-top:18px"><input type="hidden" name="action" value="courier"><label>Kuryer<select name="courier_id" required>${opts([['', 'Tanlang'], ...couriers.map((c) => [c.id, `${c.code} ${c.name}, ${c.region || 'barcha hududlar'}`])], l.courier_id)}</select></label><button class="alt">Kuryerni almashtirish</button></form>` : ''}
    <form data-form="/admin/leads/${l.id}" style="margin-top:18px"><label>Izoh yoki sabab<input name="comment" maxlength="500"></label><div class="row">${!['new', 'delivered'].includes(l.status) ? html`<button class="alt" name="action" value="requeue">Navbatga qaytarish</button>` : ''}${closed ? '' : html`<button class="bad" name="action" value="cancel">Bekor qilish</button>`}${l.status === 'delivered' ? html`<button class="bad" name="action" value="undo_delivery">Yetkazishni bekor qilish</button>` : ''}</div></form>`);
}
function offerDialog(id) {
  const o = cache.offers.find((x) => x.id === +id) ?? { active: 1 }, n = (k, t, r = true) => html`<label>${t}<input name="${k}" type="number" min="0" value="${o[k]}" ${r ? new Raw('required') : ''}></label>`;
  dialog(id ? `Offer ${id}` : 'Yangi offer', html`<form data-form="/admin/offers${id ? '/' + id : ''}"><label>Nomi<input name="name" required maxlength="120" value="${o.name}"></label><div class="two">${n('price', "Narxi, so'm")}${n('old_price', 'Eski narx (ixtiyoriy)', false)}</div><div class="two">${n('payout', 'Admin (hamkor) haqi')}${n('operator_fee', 'Operator haqi')}${n('courier_fee', 'Kuryer haqi')}</div>
    <label>Omborga qo'shish${id ? ` (hozir ${o.stock} dona, kamaytirish uchun manfiy son)` : ', dona'}<input name="stock_add" type="number" value="0"></label><label>Rasm${o.image ? " (tanlasangiz, eskisi o'rniga qo'yiladi)" : ''}<input name="image" type="file" accept="image/png,image/jpeg,image/webp"></label>
    <label>Tavsif (mijoz sahifasida ko'rinadi)<textarea name="description">${o.description}</textarea></label><label>Operator uchun suhbat matni<textarea name="script">${o.script}</textarea></label><label class="chk"><input type="checkbox" name="active" ${o.active ? new Raw('checked') : ''}>Faol</label><button>Saqlash</button></form>`);
}
const regionSelect = (v) => html`<label>Hudud<select name="region">${opts([['', 'Barcha hududlar'], ...me.regions.map((r) => [r, r])], v)}</select></label>`;
function newUserDialog(role) {
  dialog(`Yangi: ${ROLE[role]}`, html`<form data-form="/admin/users" data-code><input type="hidden" name="role" value="${role}"><label>Ism<input name="name" required minlength="2"></label><label>Telefon<input name="phone" type="tel" placeholder="+998"></label>${role === 'courier' ? regionSelect('') : ''}<div class="two"><label>Login<input name="login" required minlength="3" autocomplete="off"></label><label>Parol<input name="password" required minlength="8" autocomplete="off"></label></div><p class="mute" style="margin:0">Raqamli ID saqlanganda avtomatik beriladi.</p><button>Qo'shish</button></form>`);
}
function userDialog(id) {
  const u = cache.users.find((x) => x.id === +id);
  dialog(`${u.name}, ID ${u.code}`, html`<form data-form="/admin/users/${u.id}"><label>Ism<input name="name" required value="${u.name}"></label><label>Telefon<input name="phone" type="tel" value="${u.phone}"></label>${u.role === 'courier' ? regionSelect(u.region) : ''}<label>Yangi parol (almashtirish kerak bo'lsa)<input name="password" minlength="8" autocomplete="off"></label><label>Holat<select name="status">${opts([...(u.status === 'pending' ? [['pending', 'Tasdiq kutmoqda']] : []), ['active', 'Faol'], ['blocked', 'Bloklangan']], u.status)}</select></label><button>Saqlash</button></form>
    ${u.role !== 'admin' ? html`<form data-form="/admin/users/${u.id}/adjust" style="margin-top:22px"><h3>Balansni tuzatish: hozir ${som(u.balance)}</h3><div class="two"><label>Summa (jarima uchun manfiy)<input name="amount" type="number" required></label><label>Sabab<input name="note" required minlength="3"></label></div><button class="alt">Qo'llash</button></form>` : ''}`);
}

// ---------- hodisalar ----------
document.addEventListener('click', guard(async (e) => {
  const b = e.target.closest('button,[data-lead]'); if (!b) return; const d = b.dataset;
  if ('close' in d) return $('#dlg').close();
  if (d.go) return location.hash = d.go;
  if (d.lead) return leadDialog(d.lead);
  if ('offer' in d) return offerDialog(d.offer);
  if (d.newuser) return newUserDialog(d.newuser);
  if (d.user) return userDialog(d.user);
  if (d.cash) { const u = cache.users.find((x) => x.id === +d.cash); return dialog(`${u.name} dan naqd pul`, html`<p>Kuryerda: <b>${som(u.cash)}</b></p><form data-form="/admin/users/${u.id}/cash"><label>Qabul qilingan summa<input name="amount" type="number" min="1" max="${u.cash}" value="${u.cash}" required></label><button>Qabul qildim</button></form>`); }
  if (d.return) return dialog('Buyurtma qaytdi', html`<form data-form="/courier/orders/${d.return}"><input type="hidden" name="result" value="returned"><label>Sababi<textarea name="comment" required></textarea></label><button class="bad">Qaytgan deb yopish</button></form>`);
  if (d.later) return dialog("Yetkazishni ko'chirish", html`<form data-form="/courier/orders/${d.later}"><input type="hidden" name="result" value="postponed"><label>Yangi vaqt<input name="at" type="datetime-local" required value="${localInput(Date.now() + 864e5)}"></label><label>Izoh<input name="comment"></label><button>Saqlash</button></form>`);
  if (d.stream) return dialog(`Offer ${d.stream} uchun havola`, html`<form data-form="/partner/streams" data-goto="#havolalar"><input type="hidden" name="offer_id" value="${d.stream}"><label>Oqim nomi<input name="name" required maxlength="60" placeholder="Masalan: Instagram reels"></label><button>Havola yaratish</button></form>`);
  if (d.copy) { await navigator.clipboard.writeText(d.copy).catch(() => prompt('Nusxa oling:', d.copy)); return toast('Nusxa olindi'); }
  if ('logout' in d) { await api('/logout', {}); me = null; location.hash = ''; return start(); }
  if (d.post) {
    if (d.ask && !confirm(d.ask)) return;
    b.disabled = true;
    try { await api(d.post, JSON.parse(d.body)); } catch (err) { toast(err.message, true); }
    return render();
  }
}));
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset?.lead) guard(leadDialog)(e.target.dataset.lead); });
document.addEventListener('submit', guard(async (e) => {
  e.preventDefault();
  const f = e.target, b = Object.fromEntries(new FormData(f, e.submitter)), d = f.dataset, btn = e.submitter;
  if (d.filter) { const h = link(d.filter, b); if (location.hash === h) return render(); return location.hash = h; }
  if (b.at) b.at = fromInput(b.at);
  if (f.elements.active) b.active = f.elements.active.checked;
  if (b.image instanceof File) b.image = b.image.size ? await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error("Rasm o'qilmadi")); r.readAsDataURL(b.image); }) : '';
  if (btn) btn.disabled = true;
  try {
    if (d.auth) {
      const r = await api(d.auth, b);
      if (d.auth === '/login') return start();
      f.outerHTML = html`<div class="card"><h2>Ariza yuborildi</h2><p>Sizning ID raqamingiz: <b>${r.code}</b>. Admin tasdiqlagach kira olasiz.</p><a href="#">Kirish sahifasi</a></div>`; return;
    }
    if (d.op) { await api('/operator/leads/' + d.op, { ...b, result: btn?.value || 'confirmed' }); toast('Natija saqlandi'); return render(); }
    const r = await api(d.form, b);
    $('#dlg').close(); toast(d.code != null ? `Qo'shildi. ID: ${r.code}` : 'Saqlandi');
    if (d.goto && location.hash !== d.goto) location.hash = d.goto; else render();
  } finally { if (btn) btn.disabled = false; }
}));

// ---------- ishga tushirish ----------
const render = guard(async (auto) => {
  if (!me) return;
  const my = ++seq, set = pages[me.user.role], [name, qs] = location.hash.slice(1).split('?');
  const key = Object.hasOwn(set, name) ? name : Object.keys(set)[0], q = Object.fromEntries(new URLSearchParams(qs));
  const [title, fn, every] = set[key];
  clearInterval(timer);
  const view = await fn(q);
  if (my !== seq || !me) return;
  document.title = `${title} | ${me.site_name}`;
  $('#app').innerHTML = html`<div class="shell"><aside><div class="brand">${me.site_name}</div>${Object.entries(set).map(([k, v]) => html`<a href="#${k}" class="${k === key ? 'on' : ''}">${v[0]}</a>`)}<div class="me"><span><b>${me.user.name}</b> ${ROLE[me.user.role]}, ID ${me.user.code}</span><button class="sm" data-logout>Chiqish</button></div></aside><main>${view}</main></div>`;
  if (auto !== true) scrollTo(0, 0);
  if (fn === operatorPage) timer = setInterval(() => pollOperator().catch(() => {}), 10e3);
  else if (every) timer = setInterval(() => { if (!document.hidden && !$('#dlg').open) render(true); }, every * 1000);
});
async function start() {
  clearInterval(timer); seq++;
  if ($('#dlg').open) $('#dlg').close();
  try { me = await api('/me'); return render(); } catch { me = null; }
  const { site_name } = await api('/public').catch(() => ({ site_name: 'CPA Tarmoq' })), reg = location.hash === '#royxat';
  document.title = site_name;
  $('#app').innerHTML = html`<div class="login"><h1>${site_name}</h1>${reg ? html`<form class="card" data-auth="/register"><h2 style="margin:0">Admin (hamkor) bo'lish</h2><label>Ism<input name="name" required minlength="2"></label><label>Telefon<input name="phone" type="tel" required placeholder="+998"></label><label>Login<input name="login" required minlength="3" autocomplete="username"></label><label>Parol<input name="password" type="password" required minlength="8" autocomplete="new-password"></label><button>Ariza yuborish</button><a href="#">Akkauntim bor</a></form>`
    : html`<form class="card" data-auth="/login"><label>Login<input name="login" required autocomplete="username"></label><label>Parol<input name="password" type="password" required autocomplete="current-password"></label><button>Kirish</button><a href="#royxat">Admin (hamkor) sifatida ro'yxatdan o'tish</a></form>`}</div>`;
}
addEventListener('hashchange', () => me ? render() : start());
start();
