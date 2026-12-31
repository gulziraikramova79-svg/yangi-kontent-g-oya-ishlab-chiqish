# Ismli joynamoz: kontent

CPA tarmoq tizimi alohida: [`cpa/`](cpa/README.md).

- `kitob/uning-ismi.pdf`: «Uning ismi» kitobi, 175 ta ayol ismi, ma'nosi va arab yozuvi (lid magnit)
- `kitob/names.txt`: ismlar ro'yxati. Har qator: ism | arab yozuvi | tili (a arabcha, f forscha, t turkiy) | ma'nosi
- `reels/onam.md`: «ONAM» Reelsi ssenariysi, vaqtlari va kadrlar ro'yxati
- `telegram/postlar.md`: kanal uchun postlar va 7 kunlik reja

## Kitobni qayta yig'ish

`names.txt` ni o'zgartiring, keyin (Python 3, Node va Playwright kerak):

```bash
cd kitob && npm ci && python3 build.py && node pdf.js && cp book.pdf uning-ismi.pdf
```

## Holati

- Kitob tayyor. Ma'no va yozilishlarni tarqatishdan oldin arab va fors tilini biladigan odam tekshirishi kerak. Logotip videodan qayta chizilgan, asl fayli kelsa almashtiriladi.
- Reels montaji boshlanmagan: yangi kadrlar va logotip kutilyapti.
- Azvuchka va videolar bu yerda yo'q, chunki repozitoriy ochiq.
