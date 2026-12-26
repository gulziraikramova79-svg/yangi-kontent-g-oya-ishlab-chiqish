import re,html,collections,sys
# python3 build.py      -> «Uning ismi» (ayol ismlari)
# python3 build.py ota  -> «Otamning ismi» (erkak ismlari)
OTA=sys.argv[1:]==["ota"]
TITLE="Otamning ismi" if OTA else "Uning ismi"
def q(s): return re.sub(r"([oOgG])'",r"\1‘",s).replace("'","’")
N=[l.strip().split("|") for l in open("names-ota.txt" if OTA else "names.txt",encoding="utf8") if l.strip()]
assert all(len(n)==4 for n in N); assert len({n[0] for n in N})==len(N), [k for k,v in collections.Counter(n[0] for n in N).items() if v>1]
def L(n):
    for d in("Sh","Ch","G'","O'"):
        if n.startswith(d): return d
    return n[0]
FI="node_modules/@fontsource/"
ff=lambda fam,f,w,r="":f"@font-face{{font-family:'{fam}';font-weight:{w};src:url({FI}{f});{r}}}"
css="".join([ff("Al","alegreya/files/alegreya-latin-%d-normal.woff2"%w,w)+ff("As","alegreya-sans/files/alegreya-sans-latin-%d-normal.woff2"%w,w) for w in(400,500,700)])
css+=ff("Am","amiri/files/amiri-arabic-400-normal.woff2",400)+ff("Am","amiri/files/amiri-arabic-700-normal.woff2",700)
css+="""
@page{size:1080px 1350px;margin:0}*{font-variant-numeric:lining-nums!important;box-sizing:border-box;margin:0;padding:0}
body{font-family:As,Am,sans-serif;color:#2a1a1a;font-variant-numeric:lining-nums;-webkit-print-color-adjust:exact}
.p{width:1080px;height:1350px;position:relative;overflow:hidden;break-after:page;background:#f5efe4}
.p:last-child{break-after:auto}
h1,h2{font-family:Al,serif;font-weight:500;line-height:1.05}
.in{padding:96px 90px}.dark{background:#0c0a09;color:#f5efe4}
.ph{position:absolute;inset:0;background-size:cover}
h2{font-size:78px;margin-bottom:40px}.t{font-size:39px;line-height:1.42;max-width:850px}.t+.t{margin-top:28px}
.gold{color:#c2a05a}a{color:inherit;text-decoration:none}
.head{height:196px;color:#f8f3ea;display:flex;align-items:flex-end;justify-content:space-between;padding:0 72px 30px}
.head b{font:500 104px/0.85 Al,serif}.head span{font-size:28px;opacity:.9}
.fr{display:block;width:1080px;height:46px}
.row{display:flex;align-items:center;justify-content:space-between;height:142px;margin:0 72px;border-bottom:1.5px solid #d8c8a8}
.row:last-of-type{border:0}
.row .l{width:680px}.nm{font:500 50px/1 Al,serif}.mn{font-size:34px;line-height:1.1;margin-top:7px;color:#54413c}
.ar{font:400 70px/1.25 Am;direction:rtl;white-space:nowrap}
.ft{position:absolute;left:72px;right:72px;bottom:28px;display:flex;justify-content:space-between;font-size:25px;color:#7a6657}
"""
def logo(c="#c2a05a",w=150):
    return f'<svg width="{w}" viewBox="0 0 100 160" fill="none" stroke="{c}" stroke-width="5"><path d="M12 4H88L96 12V130L88 138H12L4 130V12Z"/><path d="M17 124V62Q17 48 32 42Q46 36 50 21Q54 36 68 42Q83 48 83 62V124Z"/><path d="M35 138V155M50 138V155M65 138V155"/><text x="50" y="100" text-anchor="middle" font-family="Al" font-size="50" font-weight="500" fill="{c}" stroke="none">I</text></svg>'
import random
random.seed(4)
def fringe(c):
    s="".join(f'<path d="M{x} 0Q{x+random.uniform(-5,5):.1f} 20 {x+random.uniform(-7,7):.1f} {random.uniform(30,44):.1f}"/>' for x in range(3,1080,5))
    return f'<svg class="fr" viewBox="0 0 1080 46" style="background:#f5efe4"><rect width="1080" height="7" fill="{c}"/><g stroke="#cdbd9f" stroke-width="2.2" fill="none">{s}</g></svg>'
COL=["#5a0f1e","#1f3a5c","#8d1522","#4b4c55"]
P=[]
if not OTA: P.append(f'''<section class="p dark"><div class="ph" style="background-image:url(f21.0.jpg);background-position:50% 0;background-size:1080px auto;top:-60px;height:1920px;bottom:auto"></div>
<div class="ph" style="background:linear-gradient(180deg,rgba(12,10,9,.94) 0%,rgba(12,10,9,.93) 40%,rgba(12,10,9,0) 60%,rgba(12,10,9,.0) 100%)"></div>
<div class="in" style="position:relative">{logo(w=104)}<h1 style="font-size:124px;margin-top:40px">Uning ismi</h1><p class="t" style="font-size:44px;margin-top:22px">{len(N)} ta ayol ismi, ma’nosi<br>va arab yozuvidagi ko‘rinishi</p></div></section>''')
if not OTA: P.append(f'''<section class="p"><div class="in"><h2>Biz uni «oyi» deymiz</h2>
<p class="t">Nevaralari «buvi» deydi. Qo‘shnilar «falonchining onasi» deydi. Yillar o‘tib, u o‘z ismini juda kam eshitadi.</p>
<p class="t">Bu kitob o‘sha ismlar haqida. Har birining ma’nosi bor, uni kimdir mehr bilan tanlagan.</p>
<p class="t">Onangiz, opangiz, singlingiz yoki rafiqangizning ismini toping. Ma’nosini bugun o‘ziga ayting.</p></div>
<div style="position:absolute;left:0;right:0;bottom:0;height:520px;background:url(f16.6.jpg) 50% 78%/1080px auto"></div></section>''')
if OTA:
    P.append(f'''<section class="p dark"><div style="position:absolute;left:0;top:-170px;width:1080px;height:1920px;background:url(f8.5.jpg) 0 0/1080px auto"></div>
<div class="ph" style="background:linear-gradient(180deg,#0c0a09 0%,#0c0a09 44%,rgba(12,10,9,0) 62%)"></div>
<div class="in" style="position:relative">{logo(w=104)}<h1 style="font-size:124px;margin-top:40px">Otamning ismi</h1><p class="t" style="font-size:44px;margin-top:22px">{len(N)} ta erkak ismi, ma’nosi<br>va arab yozuvidagi ko‘rinishi</p></div></section>''')
    P.append('''<section class="p"><div class="in"><h2>Bu ismni umr bo‘yi yozamiz</h2>
<p class="t">Maktab daftarida, diplomda, pasportda. Har bir anketada otamizning ismi uchun alohida katak bor.</p>
<p class="t">Lekin bu ism nimani anglatadi? Uni kim qo‘ygan? Ko‘pchiligimiz so‘ramaganmiz.</p>
<p class="t">Otangizning ismini toping. Keyin kitob oxiridagi 7 savolni o‘ziga bering.</p></div>
<div style="position:absolute;left:0;right:0;bottom:0;height:520px;background:url(f16.6.jpg) 50% 62%/1080px auto"></div></section>''')
idx=len(P);P.append("")
def cl(i):return COL[i%4]
per=7;chunks=[N[i:i+per] for i in range(0,len(N),per)];where={}
OR={"a":"arabcha","f":"forscha","t":"turkiy"}
for i,ch in enumerate(chunks):
    ls=[]
    for n in ch:
        if L(n[0]) not in ls: ls.append(L(n[0]))
        where.setdefault(L(n[0]),len(P)+1)
    pg=len(P)+1
    rows="".join(f'<div class="row"><div class="l"><div class="nm">{q(n[0])}</div><div class="mn">{q(n[3])}</div></div><div class="ar" style="color:{cl(i)}">{n[1]}</div></div>' for n in ch)
    P.append(f'<section class="p" id="p{pg}"><div class="head" style="background:{cl(i)}"><b>{q(", ".join(ls))}</b><span>{TITLE}</span></div>{fringe(cl(i))}{rows}<div class="ft"><span>ismli_joynamoz.uz</span><span>{pg}</span></div></section>')
P[idx]='<section class="p"><div class="in"><h2>Harfni tanlang</h2><p class="t">Harfni bossangiz, o‘sha sahifa ochiladi.</p><div style="display:grid;grid-template-columns:repeat(5,1fr);gap:20px;margin-top:56px">'+"".join(f'<a href="#p{p}" style="background:{cl(p-idx-2)};color:#f8f3ea;height:136px;display:flex;align-items:center;justify-content:space-between;padding:0 24px"><span style="font:500 62px Al">{q(k)}</span><span style="font-size:29px">{p}</span></a>' for k,p in where.items())+'</div></div></section>'
if OTA:
    P.append('''<section class="p"><div class="in"><h2>Ismni topolmadingizmi?</h2>
<p class="t">«Bek», «jon», «boy», «xon» ko‘pincha asosiy ismga qo‘shiladi. Avazbek uchun Avazni, Karimjon uchun Karimni qidiring.</p>
<p class="t">Oxiri «iddin» bo‘lsa, ismda «din» so‘zi bor. Oxiri «ulla» bo‘lsa, «Alloh» so‘zi bor.</p>
<p class="t">Bitta ism ba’zan bir necha xil yoziladi. Fors va turkiy ismlarda گ (g), چ (ch), پ (p) kabi qo‘shimcha harflar uchraydi.</p>
<p class="t">Ism baribir topilmasa, kanaldagi postga izoh qilib yozing. Qo‘shamiz.</p></div></section>''')
    QS=["Ismingizni kim qo‘ygan?","Nega aynan shu ismni tanlashgan?","Bolaligingizda sizni qanday chaqirishgan?","Otangizning qaysi gapini ko‘p eslaysiz?","Mening ismimni kim tanlagan?","Birinchi maoshingizga nima olgansiz?","Hozir nimani orzu qilasiz?"]
    P.append('''<section class="p"><div class="in" style="padding-bottom:0"><h2 style="margin-bottom:22px">Otangizga 7 savol</h2><p class="t">Bugun bittasini bering. Javobini telefoningizga yozib oling.</p><div style="margin-top:34px">'''+"".join(f'<div style="display:flex;align-items:center;gap:34px;height:122px;border-top:1.5px solid #d8c8a8"><span style="font:500 62px Al;color:#1f3a5c;width:44px">{i}</span><span style="font:500 42px/1.1 Al">{x}</span></div>' for i,x in enumerate(QS,1))+'''</div></div><div class="ft"><span>ismli_joynamoz.uz</span><span>Skrinshot qilib oling</span></div></section>''')
else: P.append('''<section class="p"><div class="in"><h2>Yozuv haqida</h2>
<p class="t">Ismlarning hammasi arabcha emas. Ko‘plari fors tilidan, ba’zilari turkiy tildan kelgan. Ular ham arab yozuvida yoziladi, faqat گ (g), چ (ch), پ (p) kabi qo‘shimcha harflar bilan.</p>
<p class="t">Bitta ism ba’zan bir necha xil yoziladi. Buyurtmadan oldin yozilishini siz bilan kelishamiz.</p>
<p class="t">Xohlasangiz, ismni lotin harfida ham yozamiz.</p></div>
<div style="position:absolute;left:0;right:0;bottom:0;height:560px;background:url(f8.5.jpg) 50% 72%/1080px auto"></div></section>''')
sw=[("Shohona bordo","#5a0f1e"),("Tungi ko‘k","#1f3a5c"),("Anor qizil","#8d1522"),("Kulrang","#4b4c55"),("Oltin","#c2a05a"),("Paxta oq","#f5efe4")]
if not OTA: P.append(f'''<section class="p"><div class="in"><h2>Brend ko‘rinishi</h2><div style="display:flex;gap:30px;height:380px"><div style="flex:1;background:#0c0a09;display:grid;place-items:center">{logo(w=160)}</div><div style="flex:1;background:#5a0f1e;display:grid;place-items:center">{logo("#f5efe4",160)}</div></div>
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:24px 30px;margin-top:44px">'''+"".join(f'<div><div style="height:120px;background:{c};border:1.5px solid #d8c8a8"></div><div style="font-size:31px;margin-top:10px">{n}</div><div style="font-size:26px;color:#7a6657">{c.upper()}</div></div>' for n,c in sw)+'''</div>
<div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:36px"><div><div style="font:500 66px/1.1 Al">Uning ismi</div><div style="font-size:29px;color:#54413c">Sarlavha: Alegreya. Matn: Alegreya Sans.</div></div><div style="text-align:right"><div class="ar" style="font-size:68px;color:#5a0f1e">مناجاة</div><div style="font-size:29px;color:#54413c">Arab yozuvi: Amiri</div></div></div></div></section>''')
P.append(f'''<section class="p dark"><div style="position:absolute;left:0;right:0;top:0;height:600px;background:url(f25.6.jpg) 50% 78%/1080px auto"></div>
<div style="position:absolute;top:600px;left:0;right:0;padding:64px 90px"><h2 style="margin-bottom:26px">{'Otangiz ismini' if OTA else 'Uning ismini'} joynamozga yozamiz</h2><p class="t">Qo‘lda yoziladi, qutiga solinadi, O‘zbekiston bo‘ylab yetkaziladi.</p>
<div style="display:flex;gap:90px;margin:38px 0 42px"><div><div style="font-size:32px">Bir dona</div><div class="gold" style="font:500 62px Al">189 000 so‘m</div></div><div><div style="font-size:32px">Juftlik</div><div class="gold" style="font:500 62px Al">289 000 so‘m</div></div></div>
<a href="https://t.me/joynamozadmin" style="display:block;background:#c2a05a;color:#0c0a09;font-size:42px;font-weight:700;padding:26px 36px;text-align:center">Telegramda buyurtma: @joynamozadmin</a></div></section>''')
open("book.html","w",encoding="utf8").write(f'<!DOCTYPE html><html lang="uz"><meta charset="utf-8"><title>{TITLE}</title><style>{css}</style><body>{"".join(P)}</body></html>')
print(len(N),"names",len(P),"pages")
