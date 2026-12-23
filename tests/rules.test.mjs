import {readFileSync} from 'node:fs';
import {before,after,test} from 'node:test';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,serverTimestamp,Timestamp,collection,getDocs,query,where} from 'firebase/firestore';
let env;
const t=new Date(Date.now()+28800000),day=t.getUTCDay()||7,minute=t.getUTCHours()*60+t.getUTCMinutes();
const teacher='teacher-a',other='teacher-b',admin='admin-a';
const base={teacher,section:'Section A',day,start:Math.max(0,minute-5),end:Math.min(1439,minute+5)};
const key=slot=>`${t.getUTCFullYear()}-${t.getUTCMonth()+1}-${t.getUTCDate()}_${slot}`;
const db=id=>id?env.authenticatedContext(id).firestore():env.unauthenticatedContext().firestore();
const req=(id=teacher)=>({teacher:id,slots:[],status:'pending',submittedAt:serverTimestamp()});
const score=(slot='active',extra={})=>({slot,teacher,section:'Section A',v:[4,4,4,4,4,0,0],counted:true,at:serverTimestamp(),...extra});
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-cleanest-classroom',firestore:{rules:readFileSync('firestore.rules','utf8')}});
 await env.withSecurityRulesDisabled(async context=>{
  const d=context.firestore();
  for(const id of [teacher,other,admin])await setDoc(doc(d,'teachers',id),{name:id,advisory:'',role:id===admin?'admin':'teacher'});
  for(const [id,p] of Object.entries({active:base,other:{...base,teacher:other},future:{...base,activeFrom:Timestamp.fromMillis(Date.now()+86400000)},expired:{...base,activeUntil:Timestamp.fromMillis(Date.now()-86400000)},wrongday:{...base,day:day===1?2:1},legacy:base,wrongtime:{...base,start:minute>60?0:120,end:minute>60?1:130}}))await setDoc(doc(d,'schedule',id),p);
 });
});
after(async()=>{await env?.cleanup()});
test('no unauthenticated access or nonstaff drafts',async()=>{
 await assertFails(getDoc(doc(db(),'teachers',teacher)));
 await assertFails(setDoc(doc(db(),'scheduleRequests',teacher),req()));
 await assertFails(setDoc(doc(db('unknown'),'scheduleRequests','unknown'),req('unknown')));
});
test('teacher may submit and read own pending request, not another account or fake approval',async()=>{
 const a=db(teacher),b=db(other),r=doc(a,'scheduleRequests',teacher);
 await assertSucceeds(setDoc(r,req()));
 await assertSucceeds(getDoc(r));
 await assertFails(getDoc(doc(b,'scheduleRequests',teacher)));
 await assertFails(setDoc(doc(b,'scheduleRequests',teacher),req()));
 await assertFails(setDoc(r,{...req(),status:'approved'}));
 await assertFails(setDoc(r,{...req(),approvedBy:admin}));
 await assertFails(setDoc(r,{...req(),slots:Array(51).fill({})}));
 await assertFails(deleteDoc(r));
 await assertSucceeds(getDoc(doc(db(admin),'scheduleRequests',teacher)));
 await assertSucceeds(updateDoc(doc(db(admin),'scheduleRequests',teacher),{status:'approved'}));
 await assertSucceeds(setDoc(r,req()));
});
test('approved schedules and teacher role are admin controlled',async()=>{
 const a=db(teacher),d=db(admin);
 await assertSucceeds(getDocs(query(collection(a,'schedule'),where('teacher','==',teacher))));
 await assertFails(getDoc(doc(a,'schedule','other')));
 await assertFails(getDocs(collection(a,'schedule')));
 await assertFails(setDoc(doc(a,'schedule','selfmade'),base));
 await assertFails(updateDoc(doc(a,'schedule','active'),{section:'Section B'}));
 await assertFails(deleteDoc(doc(a,'schedule','active')));
 await assertFails(updateDoc(doc(a,'teachers',teacher),{role:'admin'}));
 await assertSucceeds(setDoc(doc(d,'schedule','admin-created'),base));
});
test('invalid scores are rejected including pending draft schedule, future/expired and tampered ratings',async()=>{
 const a=db(teacher);
 for(const slot of ['other','future','expired','wrongday','wrongtime','missing'])await assertFails(setDoc(doc(a,'scores',key(slot)),score(slot)));
 for(const extra of [{counted:false},{section:'Section B'},{teacher:other},{v:[6,4,4,4,4,0,0]},{v:[4,4,4,4,4,0]},{v:[4,4,4,4,0,0,0]},{extra:1},{at:Timestamp.fromMillis(0)}])await assertFails(setDoc(doc(a,'scores',key('active')),score('active',extra)));
 await assertFails(setDoc(doc(a,'scores','wrong-id'),score()));
});
test('valid scheduled score, immutable and not readable by teacher',{skip:day>5||minute>=1439},async()=>{
 const a=db(teacher),r=doc(a,'scores',key('active'));
 await assertSucceeds(setDoc(r,score()));
 await assertFails(setDoc(r,score()));
 await assertFails(getDoc(r));
 await assertSucceeds(getDoc(doc(db(admin),'scores',key('active'))));
 await assertFails(deleteDoc(doc(db(admin),'scores',key('active'))));
 await assertSucceeds(setDoc(doc(a,'scores',key('legacy')),score('legacy')));
});
