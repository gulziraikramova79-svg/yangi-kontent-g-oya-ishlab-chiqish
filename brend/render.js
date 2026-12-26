// node render.js karusel | stills 0.5 3 ... | reel   (OUT=papka)
const {chromium}=require('playwright'),fs=require('fs'),{execSync}=require('child_process');
const [mode,...a]=process.argv.slice(2),OUT=process.env.OUT||'.';
(async()=>{const b=await chromium.launch();
const open=async(f,h)=>{const p=await b.newPage({viewport:{width:1080,height:h}});p.on('pageerror',e=>console.log(String(e)));await p.goto('file://'+__dirname+'/'+f);await p.evaluate(()=>Promise.all([document.fonts.ready,...[...document.images].map(i=>i.decode())]));return p};
if(mode=='karusel'){const p=await open('karusel.html',1350);let i=0;for(const k of await p.$$('.k'))await k.screenshot({path:`karusel-otam/${++i}.png`})}
if(mode=='stills'){const p=await open('reel.html',1920);for(const t of a){await p.evaluate(t=>seek(+t),t);await p.screenshot({path:`${OUT}/s${String(t).padStart(5,'0')}.jpg`,type:'jpeg'})}}
if(mode=='reel'){const F=OUT+'/fr';fs.mkdirSync(F,{recursive:true});const N=17*120;let n=0;
 await Promise.all([0,1,2,3].map(async()=>{const p=await open('reel.html',1920);while(n<N){const i=n++;await p.evaluate(t=>seek(t),i/120);await p.screenshot({path:`${F}/${String(i).padStart(5,'0')}.jpg`,type:'jpeg',quality:93})}}));
 execSync(`ffmpeg -y -loglevel error -framerate 120 -i ${F}/%05d.jpg -vf "tmix=frames=4,fps=30,format=yuv420p" -c:v libx264 -crf 17 -preset slow -movflags +faststart ${OUT}/otam-reel.mp4`)}
await b.close()})()
