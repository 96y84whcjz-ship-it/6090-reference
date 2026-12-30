/* 6090 job log: storage and lookup, shared by every page of the app.
   Everything lives in this phone's IndexedDB. Nothing here sends data anywhere.
   JobLog.find({codes:['1180'],text:'slow swing'}) -> Promise of [{id,date,codes,fault,cause,fix,status,url}], best first
   JobLog.past(element,{codes,text})               -> fills the element with past jobs and a "Log this job" button */
(()=>{
const BASE=new URL('.',document.currentScript.src).href;
const STORES=['jobs','photos','kv'];
let dbp=null;
function open(){
 return dbp||(dbp=new Promise((ok,no)=>{const r=indexedDB.open('joblog6090',1);
  r.onupgradeneeded=()=>STORES.forEach(s=>{if(!r.result.objectStoreNames.contains(s))r.result.createObjectStore(s,{keyPath:s==='kv'?'k':'id'})});
  r.onsuccess=()=>{const d=r.result;d.onclose=()=>{dbp=null};d.onversionchange=()=>{d.close();dbp=null};ok(d)};
  r.onerror=()=>{dbp=null;no(r.error)};}));
}
// Run fn(transaction) and resolve with its request's result once the data is safely written.
async function tx(stores,mode,fn,again=true){
 try{const d=await open();
  return await new Promise((ok,no)=>{const t=d.transaction(stores,mode);const r=fn(t);
   t.oncomplete=()=>ok(r&&'result' in r?r.result:undefined);t.onerror=t.onabort=()=>no(t.error||new Error('Storage failed'))});
 }catch(e){ // iPhones can drop the connection while the app is in the background: reconnect once
  if(again&&(e.name==='InvalidStateError'||e.name==='UnknownError')){dbp=null;return tx(stores,mode,fn,false)}
  throw e}
}
const get=(s,k)=>tx([s],'readonly',t=>t.objectStore(s).get(k));
const all=s=>tx([s],'readonly',t=>t.objectStore(s).getAll());
const keys=s=>tx([s],'readonly',t=>t.objectStore(s).getAllKeys());
const put=(s,v)=>tx([s],'readwrite',t=>t.objectStore(s).put(v));
const del=(s,k)=>tx([s],'readwrite',t=>{t.objectStore(s).delete(k)});

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const flat=s=>String(s).toLowerCase().replace(/[\s\-–.]/g,'');
const STOP=new Set('a an and are at be but by for from has in is it no not of on or the to too when with error fault'.split(' '));
const words=s=>[...new Set(String(s||'').toLowerCase().split(/[^a-z0-9\-.]+/).map(w=>w.replace(/^[-.]+|[-.]+$/g,'')).filter(w=>w.length>1&&!STOP.has(w)).map(w=>w.length>4?w.replace(/s$/,''):w))];
const url=id=>BASE+'joblog.html#job-'+encodeURIComponent(id);
function hay(j){
 const t=[(j.codes||[]).join(' '),j.fault,j.cause,j.fix,j.checks,j.system,j.customer,j.machine,j.wo,...Object.values(j.notes||{}),...(j.parts||[]).flatMap(p=>[p.part,p.ref,p.desc,p.sap,p.cat,p.hds])].join(' ').toLowerCase();
 return t+' '+flat(t);
}
function rank(jobs,{codes=[],text=''}={}){
 const cs=codes.map(c=>String(c).trim()).filter(Boolean),ws=words(text);
 return jobs.map(j=>{let s=0;
   if(cs.some(c=>(j.codes||[]).includes(c)))s+=100;
   if(ws.length){const h=hay(j),f=String(j.fault||'').toLowerCase();const n=ws.filter(w=>h.includes(w)||h.includes(flat(w)));
    if(n.length/ws.length>=.6)s+=10*n.length/ws.length+n.filter(w=>f.includes(w)).length}
   return [s,j]}).filter(x=>x[0]>0).sort((a,b)=>b[0]-a[0]||String(b[1].date).localeCompare(String(a[1].date))).map(x=>x[1]);
}
async function find(q){
 return rank(await all('jobs'),q).map(j=>({id:j.id,date:j.date,codes:j.codes||[],fault:j.fault||'',cause:j.cause||'',fix:j.fix||'',status:j.status||'',url:url(j.id)}));
}
const day=d=>{const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(d||'');return m?new Date(+m[1],m[2]-1,+m[3]).toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric'}):''};
const STATUS={fixed:'Fixed',temp:'Temporary fix',open:'Not fixed yet'};
const newUrl=({codes=[],text=''}={})=>BASE+'joblog.html#new&'+new URLSearchParams({codes:codes.join(','),text}).toString();
async function past(el,q={}){
 if(!document.getElementById('jlcss'))document.head.insertAdjacentHTML('beforeend','<style id="jlcss">.jlp{border:2px solid #f4b400;border-radius:12px;padding:10px 14px;margin:10px 0}.jlp h4{font:800 20px/1.15 "Barlow Condensed",sans-serif;margin:0 0 6px}.jlp a.j{display:block;color:inherit;text-decoration:none;border-top:1px solid color-mix(in srgb,currentColor 18%,transparent);padding:10px 0;min-height:44px}.jlp a.j b{text-decoration:underline;text-underline-offset:3px}.jlp a.j span{display:block;font-size:15px}.jlp a.n{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border-radius:9px;background:#f4b400;color:#16140f;border:2px solid #16140f;font-weight:600;text-decoration:none;margin-top:4px}</style>');
 let L=[],bad=false;try{L=await find(q)}catch(e){bad=true}
 const a=q.codes&&q.codes.length||q.text;
 el.innerHTML=`<div class="jlp"><h4>${bad?'Job log could not be opened':L.length?`You've had this before (${L.length})`:'No past jobs logged for this'}</h4>${L.slice(0,5).map(j=>`<a class="j" href="${esc(j.url)}"><b>${esc(j.fault||'Fault '+j.codes.join(', '))}</b> · ${esc(day(j.date))}${j.status&&j.status!=='fixed'?' · '+esc(STATUS[j.status]||''):''}${j.cause?`<span>Failed: ${esc(j.cause)}</span>`:''}${j.fix?`<span>Fix: ${esc(j.fix)}</span>`:''}</a>`).join('')}${a?`<a class="n" href="${esc(newUrl(q))}">Log this job</a>`:''}</div>`;
 return L.length;
}
window.JobLog={find,past,newUrl,rank,get,all,keys,put,del,tx,esc,flat,day,STATUS};
})();
