# Ismli joynamoz: kontent

- `kitob/uning-ismi.pdf`: «Uning ismi» kitobi, 175 ta ayol ismi, ma'nosi va arab yozuvi (lid magnit)
- `kitob/names.txt`: ismlar ro'yxati. Har qator: ism | arab yozuvi | tili (a arabcha, f forscha, t turkiy) | ma'nosi
- `kitob/otamning-ismi.pdf`: «Otamning ismi» kitobi, 168 ta erkak ismi va otaga 7 savol (lid magnit)
- `kitob/names-ota.txt`: erkak ismlari, formati o'sha
- `reels/otam.md`: «OTAM» Reelsi ssenariysi, kadrlar va Direct javoblari
- `brend/karusel-otam/`: «OTAM» karuseli, 7 ta tayyor rasm (1080x1350)
- `brend/reel.html`: «OTAM» Reelsi animatsiyasi, 17 soniya (tayyor mp4 repozitoriyga qo'yilmaydi)
- `reel-3d/`: «OTAM» 3D Reelsi sahnalari (tayyor mp4 va azvuchka bu yerda yo'q)
- `reels/onam.md`: «ONAM» Reelsi ssenariysi, vaqtlari va kadrlar ro'yxati
- `telegram/postlar.md`: kanal uchun postlar va 7 kunlik reja

## Kitobni qayta yig'ish

`names.txt` ni o'zgartiring, keyin (Python 3, Node va Playwright kerak):

```bash
cd kitob && npm ci && python3 build.py && node pdf.js && cp book.pdf uning-ismi.pdf
python3 build.py ota && node pdf.js && cp book.pdf otamning-ismi.pdf
```

## Karusel va Reelsni qayta yig'ish

```bash
cd brend && npm ci && node render.js karusel && OUT=/tmp/otam node render.js reel   # ffmpeg kerak
```

## Holati

- Ikkala kitob tayyor. Ma'no va yozilishlarni tarqatishdan oldin arab va fors tilini biladigan odam tekshirishi kerak. Logotip videodan qayta chizilgan, asl fayli kelsa almashtiriladi.
- Reels montaji boshlanmagan: yangi kadrlar va logotip kutilyapti.
- Azvuchka va videolar bu yerda yo'q, chunki repozitoriy ochiq.
