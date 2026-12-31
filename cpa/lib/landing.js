const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sum = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";
const page = (title, body) => `<!doctype html><html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><link rel="stylesheet" href="/landing.css"></head><body>${body}</body></html>`;

export const notFound = () => page('Topilmadi', '<main class="done"><h1>Taklif topilmadi</h1><p>Havola eskirgan yoki taklif yopilgan.</p></main>');

export function thanks(lead) {
  return page('Buyurtma qabul qilindi', `<main class="done"><div class="tick">✓</div><h1>Buyurtmangiz qabul qilindi</h1>
  <p>Operatorimiz tez orada siz bilan bog'lanadi. Telefoningizni yoningizda saqlang.</p><p class="num">Buyurtma raqami: ${Number(lead)}</p></main>`);
}

export function landing(o, q, err = '') {
  const off = o.old_price > o.price;
  return page(o.name, `<main><div class="pic">${o.image ? `<img src="${esc(o.image)}" alt="${esc(o.name)}">` : `<span>${esc(o.name[0])}</span>`}</div>
  <section><h1>${esc(o.name)}</h1>
  <p class="price">${off ? `<s>${sum(o.old_price)}</s> ` : ''}<b>${sum(o.price)}</b></p>
  <form method="post" action="/order">
    ${err ? `<p class="err" role="alert">${esc(err)}</p>` : ''}
    <input type="hidden" name="offer" value="${o.id}"><input type="hidden" name="a" value="${esc(q.a)}">
    <input type="hidden" name="s" value="${esc(q.s)}"><input type="hidden" name="sub_id" value="${esc(q.sub_id)}">
    <label>Ismingiz<input name="name" required minlength="2" maxlength="80" autocomplete="name" value="${esc(q.name)}"></label>
    <label>Telefon raqamingiz<input name="phone" type="tel" required autocomplete="tel" placeholder="+998 90 123 45 67" value="${esc(q.phone)}"></label>
    <button>Buyurtma berish</button>
    <p class="hint">To'lov mahsulotni qo'lingizga olganda. O'zbekiston bo'ylab yetkazib beramiz.</p>
  </form>
  <div class="desc">${esc(o.description)}</div></section></main>`);
}
