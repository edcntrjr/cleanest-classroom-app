import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import test from 'node:test';
test('mocked DOM flow: teacher clicks timetable, submits, admin approves next week',async()=>{
 const model=readFileSync('schedule-model.js','utf8').replaceAll('export ','');
 const source=readFileSync('index.html','utf8');
 const app=source.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
 const dom=new JSDOM(source.replace(/<script type="module">[\s\S]*?<\/script>/,''),{runScripts:'outside-only',url:'https://example.test'});
 try{
 const result=await dom.window.eval(model+`
const config={},sections=['Section A','Section B'];
const initializeApp=()=>({}),getAuth=()=>({}),getFirestore=()=>({});
const signIn=()=>Promise.resolve(),reset=signIn,signOut=signIn;
const stamp=ms=>({toMillis:()=>ms,isEqual:o=>o.toMillis()===ms});
const data={teachers:{teacher:{name:'Teacher',role:'teacher',advisory:''},admin:{name:'Admin',role:'admin',advisory:''}},schedule:{old:{teacher:'teacher',section:'Section A',day:1,start:450,end:510}},scheduleRequests:{}};
let listener,auto=0;
const onAuthStateChanged=(a,fn)=>{listener=fn;fn({uid:'teacher'})};
const doc=(d,c,id)=>typeof d==='string'?{c:d,id:'new'+(++auto)}:{c,id},collection=(d,c)=>c,query=(c,w)=>({c,w}),where=(field,op,val)=>({field,val});
const serverTimestamp=()=>stamp(Date.now()),Timestamp={fromMillis:stamp};
const snapshot=ref=>({id:ref.id,ref,exists:()=>!!data[ref.c][ref.id],data:()=>data[ref.c][ref.id]});
const getDoc=async ref=>snapshot(ref);
const getDocs=async q=>{const c=q.c||q;return {docs:Object.entries(data[c]).filter(([id,v])=>!q.w||v[q.w.field]===q.w.val).map(([id])=>snapshot({c,id}))}};
const setDoc=async(ref,v)=>{data[ref.c][ref.id]=v};
const runTransaction=async(d,fn)=>fn({get:getDoc,set:setDoc,delete:ref=>delete data[ref.c][ref.id],update:(ref,v)=>Object.assign(data[ref.c][ref.id],v)});
const confirm=()=>true;
`+app+`
(async()=>{
 const check=(b,m)=>{if(!b)throw Error(m)};
 const pause=()=>new Promise(r=>setTimeout(r,20));
 await pause();document.querySelector('nav button:nth-child(2)').click();await pause();
 check(document.querySelectorAll('#weekGrid button').length===35,'35 default cells');
 check(document.querySelector('#weekGrid button').textContent==='Section A','existing schedule visible');
 document.querySelector('#weekGrid button').click();check(document.querySelector('#weekGrid button').textContent==='+','click clears');
 const picker=document.querySelector('#sectionPick');picker.value='Section B';picker.dispatchEvent(new Event('change'));document.querySelector('#weekGrid button').click();
 check(document.querySelector('#weekGrid button').textContent==='Section B','replace selection');
 document.querySelector('#saveGrid').click();await pause();
 check(data.scheduleRequests.teacher.status==='pending'&&data.scheduleRequests.teacher.slots[0].section==='Section B','pending requested slot');
 check(data.schedule.old.section==='Section A'&&!data.schedule.old.activeUntil,'teacher did not alter live slot');
 await listener({uid:'admin'});await pause();
 [...document.querySelectorAll('nav button')].find(b=>b.textContent==='Schedules').click();await pause();
 check(document.querySelector('[data-approve="teacher"]'),'admin sees request');
 document.querySelector('[data-approve="teacher"]').click();await pause();
 check(data.scheduleRequests.teacher.status==='approved','approve request');
 check(data.schedule.old.activeUntil.toMillis()===nextMonday(),'old slot expires next Monday');
 check(Object.values(data.schedule).some(s=>s.section==='Section B'&&s.activeFrom?.toMillis()===nextMonday()),'new slot begins next Monday');
 return true;
})()`);
 assert.equal(result,true);
 }finally{dom.window.close()}
});
