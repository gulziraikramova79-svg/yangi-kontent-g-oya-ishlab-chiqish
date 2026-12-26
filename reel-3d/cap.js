const {chromium}=require('playwright'),fs=require('fs');const [src,dst,...ts]=process.argv.slice(2);(async()=>{const b=await chromium.launch();fs.mkdirSync(dst,{recursive:true});
const L=fs.readdirSync(src).filter(f=>f.endsWith('.jpg')).filter(f=>!ts.length||ts.includes(String(+f.slice(0,5))));let n=0;
await Promise.all([0,1,2,3].map(async()=>{const p=await b.newPage({viewport:{width:1080,height:1920}});p.on('pageerror',e=>console.log(''+e));await p.goto('file://'+process.cwd()+'/cap.html');await p.evaluate(()=>document.fonts.ready);
while(n<L.length){const f=L[n++];await p.evaluate(([t,s])=>go(t,s),[+f.slice(0,5)/24,src+'/'+f]);await p.screenshot({path:dst+'/'+f,type:'jpeg',quality:94})}}));await b.close()})()
