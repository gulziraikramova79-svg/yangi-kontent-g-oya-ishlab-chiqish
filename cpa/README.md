# CPA tarmoq

Mijoz mahsulotni olganda to'laydigan (COD) savdo uchun CPA tizim. Node.js 22.13+ kerak, boshqa kutubxona yo'q. Baza: SQLite.

## Ishga tushirish

```bash
cd cpa
npm run demo    # namuna ma'lumotlar bilan, parol hammada demo12345 (faqat sinov uchun)
npm start       # haqiqiy baza; birinchi marta admin paroli ekranga chiqadi
npm test
```

## Rollar va raqamli ID

| Kim | ID | Nima qiladi |
|---|---|---|
| Bosh admin | 1 dan | Hammasini boshqaradi va nazorat qiladi |
| Operator | 2001 dan | Tizim bergan lidga qo'ng'iroq qiladi |
| Kuryer | 5001 dan | Tizim bergan buyurtmani yetkazadi, naqd pulni topshiradi |
| Admin (hamkor) | 10001 dan | Reklama qiladi, havola oladi, haq yechadi |
| Offer | 101 dan | |

Havola: `/o/101?a=10001&s=5` (offer, admin, oqim). Qo'shimcha belgi uchun `&sub_id=...`.

## Lid yo'li

1. Lid havoladan yoki API orqali keladi. 24 soat ichida shu telefon va offer takrorlansa, dublikat bo'ladi.
2. Tizim uni eng uzoq bo'sh turgan operatorga biriktiradi. Bitta operatorda bir vaqtda bitta vazifa; tanlash, navbatni ko'rish yoki vazifani tashlab smenadan chiqish mumkin emas.
3. 15 daqiqada natija bo'lmasa yoki panel 5 daqiqa yopiq tursa, lid navbatga qaytadi, operator smenadan chiqadi va hisobiga "o'tkazib yuborgan" yoziladi.
4. "Ko'tarmadi": 1 soatdan keyin yana beriladi, 5 urinishdan so'ng bekor bo'ladi. "Qayta qo'ng'iroq" imkon bo'lsa o'sha operatorga qaytadi.
5. Tasdiqlansa, ombordan ayriladi va hududdagi eng kam yuklangan kuryerga biriktiriladi.
6. Yetkazilganda hamkor, operator va kuryer haqi balansga tushadi. Qaytsa, haq yozilmaydi va mahsulot omborga qaytadi.

Vaqt va chegaralar "Sozlamalar" bo'limida o'zgaradi. Haqlar offerda belgilanadi va lid kelgan paytdagi qiymatda qoladi; ular buyurtma uchun, dona soniga ko'paytirilmaydi.

## Serverga qo'yish

Doimiy diskli server (VPS) kerak, bazani bitta jarayon ishlatadi.

```bash
docker build -t cpa . && docker run -d --restart=always -p 127.0.0.1:3000:3000 -v cpa-data:/data \
  -e ADMIN_PASSWORD='kuchli-parol' -e TRUST_PROXY=1 cpa
```

Oldiga HTTPS beradigan Caddy yoki Nginx qo'ying. `TRUST_PROXY=1` faqat shunday proksi bo'lsa yoqiladi; proksi `X-Forwarded-For` va `X-Forwarded-Proto` sarlavhalarini yuborishi kerak.

| O'zgaruvchi | Ma'nosi |
|---|---|
| `PORT` | Port, odatda 3000 |
| `DATA_DIR` | Baza va rasmlar papkasi, odatda `data/` |
| `ADMIN_PASSWORD` | Birinchi bosh admin paroli (login: `admin`) |
| `TRUST_PROXY` | `1`: HTTPS proksi ortida |

`DATA_DIR` ni har kuni nusxalang: unda mijozlar ma'lumoti va hisob-kitob turadi. Uni gitga qo'shmang.
