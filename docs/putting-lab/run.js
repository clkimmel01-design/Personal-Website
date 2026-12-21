const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path');
const SITE=path.join(__dirname,'../..');
(async()=>{
 const srv=http.createServer((q,s)=>{const u=q.url.split('?')[0];const f=u.startsWith('/sim/')?path.join(process.cwd(),u.slice(5)):path.join(SITE,u);
  if(u==='/t.html'){s.setHeader('content-type','text/html');return s.end('<script src=/js/vendor/js-aruco2-cv.js></script><script src=/js/vendor/js-aruco2-aruco.js></script><script src=/js/putting-engine.js></script>')}
  fs.readFile(f,(e,d)=>{if(e){s.statusCode=404;return s.end()}s.end(d)})}).listen(0);
 const base='http://localhost:'+srv.address().port,b=await chromium.launch(),all=[];
 for(const dir of process.argv.slice(2)){
  const p=await b.newPage();p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>console.log(m.text()));await p.goto(base+'/t.html');
  const r=await p.evaluate(async([dir,FPS30])=>{
   const m=await(await fetch('/sim/'+dir+'/meta.json')).json(),T=new PuttingEngine.Tracker(),c=document.createElement('canvas'),x=c.getContext('2d',{willReadFrequently:true});let img;
   const grab=(X,Y,w,h,s)=>{const cw=Math.max(1,Math.round(w*s)),ch=Math.max(1,Math.round(h*s));c.width=cw;c.height=ch;x.drawImage(img,X,Y,w,h,0,0,cw,ch);return x.getImageData(0,0,cw,ch)};
   let step=0,res=[],info={},ms=[],seen=0,tot=0;
   for(let i=0;i<m.stamps.length;i+=(FPS30&&step===2?2:1)){
    img=await createImageBitmap(await(await fetch('/sim/'+dir+'/'+String(i).padStart(5,'0')+'.jpg')).blob());const t=m.stamps[i],a=performance.now();
    if(step===0){const r=T.findSheet(grab,m.W,m.H);info.sheet=Math.max(info.sheet||0,r.found);if(r.done){step=1;info.cam=r.camera;info.fit=r.fitMm}}
    else if(step===1){if(i<m.square)continue;const r=T.squareFace(grab,m.W,m.H,t);if(r.done){step=2;info.steady=r.steadiness}}
    else{const r=T.watch(grab,m.W,m.H,t);ms.push(performance.now()-a);tot++;if(r.putter)seen++;if(r.result)res.push({i:m.stamps.findIndex(q=>q>=T.launchT),...r.result})}
    if(i<m.stamps.length-2)img.close()}
   {const r=T.state==='launched'&&T.watch(grab,m.W,m.H,m.stamps[m.stamps.length-1]+.75);if(r&&r.result)res.push({i:m.stamps.length-1,...r.result})}ms.sort((a,b)=>a-b);info.ms=ms[ms.length>>1];info.seen=seen+'/'+tot;info.step=step;info.state=T.state;return{info,res,truth:m.truth}},[dir,!!process.env.FPS30]);
  console.log('==',dir,JSON.stringify(r.info));
  const err={};r.truth.forEach((t,k)=>{const end=r.truth[k+1]?r.truth[k+1].first:1e9;const g=r.res.find(q=>q.i>=t.first&&q.i<end);if(!g||g.error){console.log(' putt',k,g?g.error:'MISSED');return} if(Math.abs(g.start-t.start)>.4)console.log(' outlier',k,JSON.stringify(g),JSON.stringify(t));
   for(const f of['face','path','start','rotation','putterSpeed','ballSpeed','backLength','tempo','strike'])(err[f]=err[f]||[]).push(g[f]-t[f])});
  for(const f in err){const e=err[f],m=e.reduce((a,b)=>a+b)/e.length,rms=Math.sqrt(e.reduce((a,b)=>a+b*b,0)/e.length);console.log('  ',f.padEnd(12),'bias',m.toFixed(3),'rms',rms.toFixed(3),'max',Math.max(...e.map(Math.abs)).toFixed(3),'n',e.length)}
  await p.close()}
 await b.close();srv.close()})();
