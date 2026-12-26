import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createTikas,buildExcelWorkbook} from '../tikas.js';
import {dateMs,dutyId,weekStart,ruleDate} from '../tikas-model.js';
test('teacher daily assessment form: explicit ratings, confirmed learner counts, atomic write, submitted status',async()=>{
 const dom=new JSDOM('<main id="v"></main>',{url:'https://example.test'}),{window}=dom;
 const originalNow=Date.now,originalNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 globalThis.document=window.document;globalThis.window=window;globalThis.confirm=()=>true;Object.defineProperty(globalThis,'navigator',{value:window.navigator,configurable:true});
 try{
  const year='2026-2027',ms=dateMs('2026-12-28'),date={toMillis:()=>ms},id=dutyId(year,ms,'classroom','a'),week=year+'_'+ruleDate(ms);
  Date.now=()=>ms+480*60000;
  const rubric={step:1,interval:10,criteria:[{name:'Floor',weight:100,na:false,descriptions:['Litter everywhere','Many pieces','Some pieces','One piece','No litter']}]};
  const data={tikasSettings:{[year]:{enabled:true,policy:'p'}},tikasPolicies:{p:{classroom:rubric}},tikasWeeks:{[week]:{sections:{a:'Grade 8 Onyx'}}},tikasClosures:{},tikasAssessments:{},tikasTeacherDays:{},tikasDuties:{[id]:{year,date,week,kind:'classroom',target:'a',teacher:'t',policy:'p',start:450,end:510}}};
  const snapshot=(c,id)=>({id,exists:()=>!!data[c]?.[id],data:()=>data[c]?.[id]});
  const doc=(db,c,id)=>({c,id}),collection=(db,c)=>c,where=(field,op,value)=>({field,value}),query=(c,w)=>({c,w});
  const getDoc=async r=>snapshot(r.c,r.id),getDocs=async q=>({docs:Object.entries(data[q.c]||{}).filter(([id,v])=>v[q.w.field]===q.w.value).map(([id])=>snapshot(q.c,id))});
  const commits=[];const writeBatch=()=>{const writes=[];return {set:(r,v)=>writes.push([r,v]),commit:async()=>{commits.push(writes);for(const [r,v] of writes)data[r.c][r.id]=v}}};
  const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
  const app=createTikas({db:{},v:document.querySelector('main'),doc,collection,where,query,getDoc,getDocs,writeBatch,serverTimestamp:()=>date,esc,nav:()=>{},context:()=>({year,uid:'t',me:{role:'teacher',name:'Teacher'}}),legacyScore:()=>assert.fail('legacy fallback')});
  await app.today();assert.match(document.querySelector('main').textContent,/Grade 8 Onyx/);document.querySelector('[data-assess]').click();await new Promise(r=>setTimeout(r,5));
  assert.equal(document.querySelectorAll('[data-rate]').length,9);assert.equal(document.querySelectorAll('[aria-pressed=true]').length,0);
  document.querySelector('[data-rate="0:9"]').click();assert.match(document.querySelector('#tkScore').textContent,/95.00%/);
  document.querySelector('[data-count="present"]').value='30';document.querySelector('#tkSubmit').click();await new Promise(r=>setTimeout(r,5));assert.equal(commits.length,0);
  document.querySelector('#tkCountConfirm').checked=true;document.querySelector('#tkSubmit').click();await new Promise(r=>setTimeout(r,5));
  assert.equal(commits.length,1);assert.equal(commits[0].length,2);assert.equal(data.tikasAssessments[id].ratings[0],9);assert.match(document.querySelector('main').textContent,/Submitted/);assert.equal(document.querySelector('[data-assess]'),null);
 }finally{Date.now=originalNow;delete globalThis.document;delete globalThis.window;delete globalThis.confirm;if(originalNavigator)Object.defineProperty(globalThis,'navigator',originalNavigator);dom.window.close()}
});

test('TIKAS action clears previous feedback immediately during an asynchronous refresh',async()=>{
 const dom=new JSDOM('<main id="v"></main>',{url:'https://example.test'}),{window}=dom;
 const originalNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 globalThis.document=window.document;globalThis.window=window;Object.defineProperty(globalThis,'navigator',{value:window.navigator,configurable:true});
 try{
  let resolve,hold=false;
  const year='2026-2027',snapshot={exists:()=>true,id:year,data:()=>({enabled:true})};
  const getDoc=async()=>{if(hold)await new Promise(r=>resolve=r);return snapshot};
  const app=createTikas({db:{},v:document.querySelector('main'),doc:()=>({}),collection:()=>({}),where:()=>({}),query:()=>({}),getDoc,getDocs:async()=>({docs:[]}),esc:String,nav:()=>{},context:()=>({year,uid:'t',me:{role:'teacher',name:'Synthetic'}}),legacyScore:()=>assert.fail('legacy fallback')});
  await app.today();document.querySelector('#tkMsg').textContent='Previous success';
  hold=true;document.querySelector('#tkRefresh').click();
  assert.equal(document.querySelector('#tkMsg').textContent,'');
  assert.equal(document.querySelector('#tkRefresh').disabled,true);
  hold=false;resolve();await new Promise(r=>setTimeout(r,10));
  assert.equal(document.querySelector('#tkRefresh').disabled,false);
 }finally{delete globalThis.document;delete globalThis.window;if(originalNavigator)Object.defineProperty(globalThis,'navigator',originalNavigator);dom.window.close()}
});

test('Excel export loads the bundled ES module and creates actual XLSX worksheets',async()=>{
 const {XLSX,book}=await buildExcelWorkbook([['General',[['Name','Score'],['=untrusted',95]]],['Per assessor',[['Teacher'],['Synthetic']]]]);
 const bytes=XLSX.write(book,{bookType:'xlsx',type:'array'});
 const read=XLSX.read(bytes,{type:'array'});
 assert.deepEqual(read.SheetNames,['General','Per assessor']);
 assert.equal(read.Sheets.General.A2.v,"'=untrusted");
 assert.equal(read.Sheets.General.B2.v,95);
 assert.equal(read.Sheets['Per assessor'].A2.v,'Synthetic');
});
