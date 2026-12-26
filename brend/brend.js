let sd=4;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647;
// Joynamoz: popuk, choklangan chet va to'lqin chiziq asl mahsulotdagidek
function gilam(rang,w,h,ichi,wave=.8){
 let f='',z='';for(let x=4;x<w;x+=5)f+=`<path d="M${x} 0q${(rnd()*12-6).toFixed(1)} -25 ${(rnd()*18-9).toFixed(1)} -${(40+rnd()*24).toFixed(1)}"/>`;
 for(let x=8;x<w;x+=16)z+=`<path d="M${x} 0v22"/>`;
 const y=h*wave;
 return `<div class="mato" style="background:${rang}"><i></i><svg style="top:0;height:${h}px" viewBox="0 0 ${w} ${h}"><path d="M0 ${y}C${w*.25} ${y-60} ${w*.45} ${y-40} ${w*.62} ${y+40}S${w*.9} ${y+150} ${w} ${y+130}" fill="none" stroke="#f5efe4" stroke-width="26"/></svg></div>
 <svg style="top:0;height:30px" viewBox="0 0 ${w} 30"><g stroke="#fffaf0" stroke-width="4" fill="none">${f}</g><g stroke="#f5efe4" stroke-width="6">${z}</g></svg>${ichi}`}
const logo=(c,w)=>`<svg width="${w}" viewBox="0 0 100 160" fill="none" stroke="${c}" stroke-width="5"><path d="M12 4H88L96 12V130L88 138H12L4 130V12Z"/><path d="M17 124V62Q17 48 32 42Q46 36 50 21Q54 36 68 42Q83 48 83 62V124Z"/><path d="M35 138V155M50 138V155M65 138V155"/><text x="50" y="100" text-anchor="middle" font-family="Al" font-size="50" font-weight="500" fill="${c}" stroke="none">I</text></svg>`;
const ISM=[["Anvar","أنور","eng nurli","#5a0f1e"],["Rustam","رستم","«Shohnoma»dagi pahlavon","#1f3a5c"],["Tursun","تورسون","«umri uzoq bo‘lsin» degan tilak","#8d1522"]];
