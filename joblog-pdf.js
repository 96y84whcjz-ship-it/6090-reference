/* 6090 job log: turns one saved job into an A4 PDF on the phone. Nothing is sent anywhere.
   JobPDF.make({job,photos,notes,biz,codeNames}) -> Promise<File>   photos: [{id,buf}] JPEG, notes: {photo id: comment}, biz: {logo:{buf,w,h},name,tech,abn,phone,email,address}
   JobPDF.logo(file) -> Promise<{buf,w,h}>  trims the empty border and cleans an off-white background
   Needs jspdf.js (MIT) and the Barlow .ttf files (OFL), both loaded on first use and kept offline by the app. */
(()=>{
const BASE=new URL('.',document.currentScript.src).href;
const FONTS=[['Barlow-Regular','Barlow','normal'],['Barlow-SemiBold','Barlow','bold'],['BarlowCondensed-ExtraBold','BarlowC','bold']];
let libP=null;
const b64=buf=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.slice(r.result.indexOf(',')+1));r.onerror=()=>no(r.error);r.readAsDataURL(new Blob([buf]))});
function load(){
 return libP||(libP=Promise.all([
  window.jspdf||new Promise((ok,no)=>{const s=document.createElement('script');s.src=BASE+'jspdf.js';s.onload=ok;s.onerror=()=>no(new Error('PDF maker did not load'));document.head.append(s)}),
  ...FONTS.map(async([f])=>{const r=await fetch(BASE+'fonts/'+f+'.ttf');if(!r.ok)throw new Error('Font did not load');return b64(await r.arrayBuffer())})
 ]).then(a=>a.slice(1)).catch(e=>{libP=null;throw e}));
}
async function image(blob){const u=URL.createObjectURL(blob);try{const im=new Image();im.src=u;await im.decode();return im}finally{URL.revokeObjectURL(u)}}
const jpg=(c,q)=>new Promise((ok,no)=>c.toBlob(b=>b?b.arrayBuffer().then(ok,no):no(new Error('image')),'image/jpeg',q));
function canvas(im,max){
 const k=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');
 c.width=Math.max(1,Math.round(im.naturalWidth*k));c.height=Math.max(1,Math.round(im.naturalHeight*k));
 const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);return [c,x];
}
async function logo(file){
 const [c,x]=canvas(await image(file),1600),w=c.width,h=c.height,D=x.getImageData(0,0,w,h),d=D.data;
 const pale=i=>{const a=Math.min(d[i],d[i+1],d[i+2]);return a>=228&&Math.max(d[i],d[i+1],d[i+2])-a<14};
 const corners=[0,w-1,(h-1)*w,h*w-1].filter(p=>pale(p*4)).length;
 let l=0,t=0,r=w-1,b=h-1;
 if(corners>=3){ // white background: clean faint shading and cut off the empty border
  l=w;t=h;r=b=-1;
  for(let j=0,i=0;j<h;j++)for(let k=0;k<w;k++,i+=4){
   if(pale(i)){d[i]=d[i+1]=d[i+2]=255}
   else{if(k<l)l=k;if(k>r)r=k;if(j<t)t=j;b=j}}
  if(r<0)throw new Error('blank');
  x.putImageData(D,0,0);
 }
 const o=document.createElement('canvas');o.width=r-l+1;o.height=b-t+1;o.getContext('2d').drawImage(c,l,t,o.width,o.height,0,0,o.width,o.height);
 return {buf:await jpg(o,.95),w:o.width,h:o.height};
}
const fileName=(job,biz)=>[biz.name,'job report',job.machine,job.date,job.wo].map(s=>String(s||'').normalize('NFKD').replace(/[^\w\- ]+/g,' ').trim().slice(0,40)).filter(Boolean).join(' ').replace(/\s+/g,' ')+'.pdf';

async function make({job,photos=[],notes={},biz={},codeNames={}}){
 const fonts=await load(),{day,STATUS}=window.JobLog;
 const P=new window.jspdf.jsPDF({unit:'mm',format:'a4',compress:true});
 FONTS.forEach(([f,n,s],i)=>{P.addFileToVFS(f+'.ttf',fonts[i]);P.addFont(f+'.ttf',n,s)});
 const L=15,W=180,R=L+W,BOT=278,INK=[20,20,20],MUT=[96,96,96],LINE=[205,205,205];let y=14;
 const font=(n,s,z,c=INK)=>{P.setFont(n,s);P.setFontSize(z);P.setTextColor(...c)};
 // Swap look-alikes the font lacks, and drop anything else it cannot draw (emoji) instead of printing boxes
 P.setFont('Barlow','normal');const has=ch=>P.getFont().metadata.characterToGlyph(ch.codePointAt(0))>0;
 const ALT={'Ω':'ohm','Ω':'ohm','℃':'°C','→':'to','≥':'>=','≤':'<=','−':'-','‑':'-','\u00a0':' ','\t':' '};
 const S=v=>[...String(v??'').normalize('NFC').replace(/\r\n?/g,'\n')].map(c=>c==='\n'||has(c)&&c.trim()?c:ALT[c]??(c.trim()?'':' ')).join('').trim();
 const wrap=(t,w)=>P.splitTextToSize(t,w);
 const page=()=>{P.addPage();y=16};
 const room=h=>{if(y+h>BOT){page();return true}return false};

 // ---- letterhead ----
 const g=biz.logo;let lh=0;
 if(g){const k=Math.min(88/g.w,28/g.h);lh=g.h*k;P.addImage(new Uint8Array(g.buf),'JPEG',L,y,g.w*k,lh,'logo')}
 else if(S(biz.name)){font('BarlowC','bold',26);const n=wrap(S(biz.name),100).slice(0,2);n.forEach((s,i)=>P.text(s,L,y+8+i*9.5));lh=n.length*9.5}
 const info=[biz.abn&&'ABN '+S(biz.abn).replace(/^abn\s*/i,''),S(biz.phone),S(biz.email),...S(biz.address).split('\n')].filter(Boolean);
 let ry=y+3.5;
 if(g&&S(biz.name)){font('Barlow','bold',11);wrap(S(biz.name),78).forEach(s=>{P.text(s,R,ry,{align:'right'});ry+=4.9})}
 font('Barlow','normal',9.5,MUT);info.forEach(t=>wrap(t,78).forEach(s=>{P.text(s,R,ry,{align:'right'});ry+=4.5}));
 y=Math.max(y+lh,ry-4.5)+6;

 // ---- title bar ----
 P.setFillColor(...INK);P.rect(L,y,W,11,'F');font('BarlowC','bold',19,[255,255,255]);P.text('JOB REPORT',L+4,y+7.8);
 font('Barlow','bold',11,[255,255,255]);P.text(day(job.date),R-4,y+7.1,{align:'right'});y+=11;

 // ---- job details ----
 const cells=[['Customer / site',job.customer],['Machine',job.machine],['Machine hours',job.hours],['Job card no.',job.wo],['System',job.system],['Status',STATUS[job.status]],['Completed by',biz.tech]].map(([a,b])=>[a,S(b)]).filter(c=>c[1]);
 const cw=W/3;
 for(let i=0;i<cells.length;i+=3){
  const row=cells.slice(i,i+3);font('Barlow','bold',11);const t=row.map(c=>wrap(c[1],cw-6)),h=9+Math.max(...t.map(a=>a.length))*4.8;
  P.setDrawColor(...LINE);P.setLineWidth(.25);P.rect(L,y,W,h);
  row.forEach((c,k)=>{const x=L+k*cw;if(k)P.line(x,y,x,y+h);font('Barlow','normal',8.5,MUT);P.text(c[0],x+3,y+5);font('Barlow','bold',11);t[k].forEach((s,n)=>P.text(s,x+3,y+10+n*4.8))});
  y+=h;
 }
 y+=9;

 // ---- sections ----
 const head=(t,min=12)=>{room(8+min);font('BarlowC','bold',15);P.text(t,L,y+3);P.setDrawColor(...INK);P.setLineWidth(.5);P.line(L,y+5,R,y+5);y+=11};
 const para=t=>{font('Barlow','normal',10.5);wrap(t,W).forEach(s=>{if(room(5))font('Barlow','normal',10.5);P.text(s,L,y);y+=5});};
 const sect=(t,v)=>{v=S(v);if(!v)return;head(t);para(v);y+=6};
 const cs=(job.codes||[]).map(c=>S('Fault code '+c+(codeNames[c]?': '+codeNames[c]:'')));
 sect('Fault',[S(job.fault),...cs].filter(Boolean).join('\n'));
 sect('What failed',job.cause);sect('Repair carried out',job.fix);sect('Tests and readings',job.checks);

 if(job.parts?.length){
  head('Parts used',18);const X=[L+2,L+16,L+66];
  const th=()=>{P.setFillColor(238,238,238);P.rect(L,y-5,W,7,'F');font('Barlow','bold',9);['Qty','Part number','Description'].forEach((t,i)=>P.text(t,X[i],y-.4));y+=2};
  th();
  job.parts.forEach(p=>{
   font('Barlow','bold',10);const a=wrap(S(p.part||p.ref)||'-',47);font('Barlow','normal',10);const b=S(p.desc)?wrap(S(p.desc),111):[];
   const e=S([p.sap&&'Mat '+p.sap,p.cat&&'Cat '+p.cat,p.hds&&'HDS '+p.hds].filter(Boolean).join('  ·  '));font('Barlow','normal',8.5);const ex=e?wrap(e,111):[];
   const h=Math.max(a.length*4.6,b.length*4.6+ex.length*4)+3;
   if(room(h)){y+=5;th()}
   font('Barlow','bold',10);P.text(String(p.qty),X[0],y+4.6);a.forEach((s,i)=>P.text(s,X[1],y+4.6+i*4.6));
   font('Barlow','normal',10);b.forEach((s,i)=>P.text(s,X[2],y+4.6+i*4.6));
   font('Barlow','normal',8.5,MUT);ex.forEach((s,i)=>P.text(s,X[2],y+4.6+b.length*4.6+i*4));
   y+=h;P.setDrawColor(...LINE);P.setLineWidth(.2);P.line(L,y,R,y)});
  y+=9;
 }

 // ---- photos: one to a page, as large as fits, with its comment underneath ----
 const pics=[];let missed=0;
 for(const p of photos){try{const im=await image(new Blob([p.buf],{type:'image/jpeg'}));pics.push({b:new Uint8Array(p.buf),w:im.naturalWidth,h:im.naturalHeight,t:S(notes[p.id])})}catch(e){missed++}}
 pics.forEach((p,i)=>{
  page();head(pics.length>1?`Photo ${i+1} of ${pics.length}`:'Photo');y-=3;
  font('Barlow','normal',11.5);const t=p.t?wrap(p.t,W):[],th=t.length?t.length*5.5+5:0;
  const k=Math.min(W/p.w,Math.max(130,BOT-y-th)/p.h),w=p.w*k,h=p.h*k; // a very long comment runs on to the next page
  P.addImage(p.b,'JPEG',L+(W-w)/2,y,w,h);y+=h+8;
  t.forEach(s=>{if(room(1))font('Barlow','normal',11.5);P.text(s,L,y);y+=5.5});
 });

 // ---- footer ----
 const n=P.getNumberOfPages(),who=[S(biz.name),S(job.machine),day(job.date),job.wo&&'Job card '+S(job.wo)].filter(Boolean).join('  ·  ');
 for(let i=1;i<=n;i++){P.setPage(i);P.setDrawColor(...LINE);P.setLineWidth(.25);P.line(L,284,R,284);font('Barlow','normal',8.5,MUT);P.text(wrap(who,150)[0]||'',L,288.5);P.text(`Page ${i} of ${n}`,R,288.5,{align:'right'})}
 P.setProperties({title:'Job report '+[S(job.machine),day(job.date)].join(' '),author:S(biz.name),creator:''});
 const f=new File([P.output('arraybuffer')],fileName(job,biz),{type:'application/pdf'});f.missed=missed;return f;
}
window.JobPDF={make,logo,load};
})();
