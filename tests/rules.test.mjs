import {readFileSync} from 'node:fs';
import assert from "node:assert/strict";
import {before,after,test} from 'node:test';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,serverTimestamp,Timestamp,collection,getDocs,query,where,writeBatch} from 'firebase/firestore';
import {defaultRubric} from '../rubric-model.js';
import {nextMonday} from '../schedule-model.js';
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
test('self-registration requires verified email, exact pending role and own UID',async()=>{
 const email='newteacher@example.com',profile={name:'New teacher',email,role:'pending',advisory:'',requestedAdvisory:'',createdAt:serverTimestamp()};
 const verified=env.authenticatedContext('newteacher',{email,email_verified:true}).firestore();
 const unverified=env.authenticatedContext('unverified',{email,email_verified:false}).firestore();
 await assertFails(setDoc(doc(unverified,'teachers','unverified'),profile));
 await assertFails(setDoc(doc(verified,'teachers','othernew'),profile));
 await assertFails(setDoc(doc(verified,'teachers','newteacher'),{...profile,role:'admin'}));
 await assertFails(setDoc(doc(verified,'teachers','newteacher'),{...profile,email:'fake@example.com'}));
 await assertSucceeds(setDoc(doc(verified,'teachers','newteacher'),profile));
 await assertFails(updateDoc(doc(verified,'teachers','newteacher'),{role:'teacher'}));
 await assertSucceeds(setDoc(doc(verified,'scheduleRequests','newteacher'),req('newteacher')));
 await assertFails(getDoc(doc(verified,'schedule','active')));
 await assertFails(setDoc(doc(verified,'scores',key('active')),score('active',{teacher:'newteacher'})));
 await assertSucceeds(updateDoc(doc(db(admin),'teachers','newteacher'),{role:'teacher'}));
});
test('only admin creates and edits sections, creates school years and activates one',async()=>{
 const a=db(teacher),d=db(admin),section={name:'Onyx',grade:'8',archived:false};
 await assertFails(setDoc(doc(a,'sections','onyx'),section));
 await assertSucceeds(setDoc(doc(d,'sections','onyx'),section));
 await assertSucceeds(getDoc(doc(a,'sections','onyx')));
 await assertFails(updateDoc(doc(a,'sections','onyx'),{name:'Other'}));
 await assertSucceeds(updateDoc(doc(d,'sections','onyx'),{name:'Onyx Updated'}));
 await assertSucceeds(updateDoc(doc(d,'sections','onyx'),{archived:true}));
 await assertFails(deleteDoc(doc(d,'sections','onyx')));
 const y='2026-2027',record={label:y,createdAt:serverTimestamp()};
 await assertFails(setDoc(doc(a,'schoolYears',y),record));
 await assertSucceeds(setDoc(doc(d,'schoolYears',y),record));
 await assertFails(setDoc(doc(a,'schoolSettings','main'),{activeYear:y}));
 await assertFails(setDoc(doc(d,'schoolSettings','main'),{activeYear:'2027-2028'}));
 await assertSucceeds(setDoc(doc(d,'schoolSettings','main'),{activeYear:y}));
 await assertSucceeds(getDoc(doc(a,'schoolSettings','main')));
 await assertFails(setDoc(doc(a,'schoolSettings','periods'),{rows:[{start:450,end:510}]}));
 await assertSucceeds(setDoc(doc(d,'schoolSettings','periods'),{rows:[{start:450,end:510}]}));
 await assertSucceeds(getDoc(doc(a,'schoolSettings','periods')));
});
test('active year request is owner bound; inactive, legacy and forged yearly requests denied',async()=>{
 const a=db(teacher),r=doc(a,'scheduleRequests','2026-2027_'+teacher),annual={...req(),year:'2026-2027'};
 await assertSucceeds(setDoc(r,annual));
 await assertSucceeds(getDoc(r));
 await assertFails(setDoc(doc(a,'scheduleRequests',teacher),req()));
 await assertFails(setDoc(doc(a,'scheduleRequests','2027-2028_'+teacher),{...annual,year:'2027-2028'}));
 await assertFails(setDoc(doc(a,'scheduleRequests','2026-2027_'+other),annual));
 await assertFails(setDoc(r,{...annual,status:'approved'}));
 await assertFails(getDoc(doc(db(other),'scheduleRequests','2026-2027_'+teacher)));
 await assertSucceeds(getDoc(doc(db(admin),'scheduleRequests','2026-2027_'+teacher)));
});
test('yearly scoring requires active year, matching section ID and immutable advisory snapshot',{skip:day>5||minute>=1439},async()=>{
 await env.withSecurityRulesDisabled(async context=>{
  const d=context.firestore();
  const annual={...base,year:'2026-2027',section:'Grade 8 – Onyx',sectionId:'onyx',counted:false};
  await setDoc(doc(d,'schedule','annual'),annual);
  await setDoc(doc(d,'schedule','past'),{...annual,year:'2025-2026'});
  await setDoc(doc(d,'schedule','futureyear'),{...annual,year:'2027-2028'});
 });
 const a=db(teacher),full={section:'Grade 8 – Onyx',sectionId:'onyx',year:'2026-2027',counted:false};
 await assertFails(setDoc(doc(a,'scores',key('annual')),score('annual',{...full,sectionId:'fake'})));
 await assertFails(setDoc(doc(a,'scores',key('annual')),score('annual',{...full,counted:true})));
 await assertFails(setDoc(doc(a,'scores',key('past')),score('past',{...full,year:'2025-2026'})));
 await assertFails(setDoc(doc(a,'scores',key('futureyear')),score('futureyear',{...full,year:'2027-2028'})));
 await assertFails(setDoc(doc(a,'scores',key('admin-created')),score('admin-created')));
 await assertSucceeds(setDoc(doc(a,'scores',key('annual')),score('annual',full)));
 await assertFails(updateDoc(doc(a,'scores',key('annual')),{counted:true}));
});
test('rubric drafts and published definitions are admin-only, immutable and validate bounds',async()=>{
 const a=db(teacher),d=db(admin),r=defaultRubric(),version={...r,createdAt:serverTimestamp(),createdBy:admin},draft={...r,updatedAt:serverTimestamp(),updatedBy:admin};
 await assertFails(setDoc(doc(a,'rubricDrafts','2026-2027'),draft));
 await assertFails(setDoc(doc(a,'rubrics','custom'),version));
 await assertSucceeds(setDoc(doc(d,'rubricDrafts','2026-2027'),draft));
 await assertFails(getDoc(doc(a,'rubricDrafts','2026-2027')));
 await assertFails(setDoc(doc(d,'rubrics','bad'),{...version,criteria:[{name:'Bad',max:11,weight:1,na:false}]}));
 await assertFails(setDoc(doc(d,'rubrics','bad'),{...version,criteria:[]}));
 await assertFails(setDoc(doc(d,'rubrics','bad'),{...version,criteria:Array(13).fill(r.criteria[0])}));
 await assertSucceeds(setDoc(doc(d,'rubrics','custom'),version));
 await assertSucceeds(setDoc(doc(d,'rubrics','maxCriteria'),{...version,criteria:Array.from({length:12},(_,i)=>({...r.criteria[0],name:'Criterion '+i}))}));
 await assertSucceeds(getDoc(doc(a,'rubrics','custom')));
 await assertFails(updateDoc(doc(d,'rubrics','custom'),{title:'Rewrite history'}));
 await assertFails(deleteDoc(doc(d,'rubrics','custom')));
});
test('rubric publication enforces future Monday, immutable active identity and annual carry',async()=>{
 const a=db(teacher),d=db(admin),y='2026-2027',pointer=doc(d,'rubricSettings',y),boundary=Timestamp.fromMillis(nextMonday()),payload={currentId:'',nextId:'custom',switchAt:boundary};
 await assertFails(setDoc(doc(a,'rubricSettings',y),payload));
 await assertFails(setDoc(pointer,{...payload,switchAt:Timestamp.fromMillis(Date.now()-1000)}));
 await assertFails(setDoc(pointer,{...payload,switchAt:Timestamp.fromMillis(nextMonday()+3600000)}));
 await assertFails(setDoc(pointer,{...payload,currentId:'custom'}));
 await assertFails(setDoc(pointer,{...payload,nextId:'missing'}));
 // Real UI creates the version and pointer in one atomic transaction.
 const batch=writeBatch(d);
 batch.set(doc(d,'rubrics','newVersion'),{...defaultRubric(),createdAt:serverTimestamp(),createdBy:admin});
 batch.set(pointer,{...payload,nextId:'newVersion'});
 batch.set(doc(d,'rubricDrafts',y),{...defaultRubric(),updatedAt:serverTimestamp(),updatedBy:admin});
 await assertSucceeds(batch.commit());
 await assertSucceeds(getDoc(doc(a,'rubricSettings',y)));
 await assertFails(deleteDoc(pointer));
 await assertSucceeds(setDoc(doc(d,'schoolYears','2027-2028'),{label:'2027-2028',createdAt:serverTimestamp()}));
 const rollover=writeBatch(d);
 rollover.set(doc(d,'schoolSettings','main'),{activeYear:'2027-2028'});
 rollover.set(doc(d,'rubricSettings','2027-2028'),{...payload,nextId:'newVersion'});
 await assertSucceeds(rollover.commit());
 await assertFails(setDoc(pointer,payload)); // inactive year's rubric is frozen
});
test('account lifecycle: secure admin-only transition, protected administrator, retained profiles, same-session revocation and restore',async()=>{
 const a=db(teacher),d=db(admin),b=db(other),p=doc(d,'teachers',teacher),own=doc(a,'teachers',teacher);
 const change=status=>({accountStatus:status,accountStatusAt:serverTimestamp(),accountStatusBy:admin});
 // Production rollout capability works only for admins and never writes data.
 await assertSucceeds(getDoc(doc(d,'accountManagement','v33')));
 await assertFails(getDoc(doc(a,'accountManagement','v33')));
 await assertFails(setDoc(doc(d,'accountManagement','v33'),{ready:true}));
 // Current account still works before changing it.
 const y='2027-2028',request=doc(a,'scheduleRequests',y+'_'+teacher);
 await assertSucceeds(setDoc(request,{...req(),year:y}));
 await assertSucceeds(getDoc(doc(a,'schedule','active')));
 await assertFails(updateDoc(own,change('inactive')));
 await assertFails(updateDoc(doc(b,'teachers',teacher),change('archived')));
 await assertFails(updateDoc(p,{accountStatus:'inactive'})); // no audit
 await assertFails(updateDoc(p,{...change('inactive'),name:'Changed in same lifecycle write'}));
 await assertFails(updateDoc(p,{...change('inactive'),accountStatusBy:teacher}));
 await assertFails(updateDoc(p,{...change('inactive'),accountStatusAt:Timestamp.fromMillis(0)}));
 await assertFails(updateDoc(p,change('unknown')));
 await assertFails(updateDoc(doc(d,'teachers',admin),change('archived')));
 await assertFails(updateDoc(doc(d,'teachers',admin),{role:'teacher'}));
 await assertFails(deleteDoc(p));await assertFails(deleteDoc(doc(d,'teachers',admin)));
 await assertSucceeds(updateDoc(p,change('inactive')));
 const blocked=await assertSucceeds(getDoc(own));assert.equal(blocked.data().accountStatus,'inactive');
 await assertFails(getDoc(request));await assertFails(setDoc(request,{...req(),year:y}));
 await assertFails(getDoc(doc(a,'schedule','active')));
 await assertFails(getDoc(doc(a,'schoolSettings','main')));
 await assertFails(getDoc(doc(a,'sections','onyx')));
 await assertFails(getDoc(doc(a,'schoolYears',y)));
 await assertFails(getDoc(doc(a,'rubrics','custom')));
 await assertFails(setDoc(doc(a,'scores',key('active')),score()));
 await assertFails(updateDoc(own,change('active')));
 await assertFails(setDoc(p,{name:'Recreated',role:'teacher',advisory:''})); // cannot erase status
 await assertSucceeds(updateDoc(p,{name:'Teacher updated while locked'}));
 await assertSucceeds(getDoc(doc(d,'schedule','active')));
 await assertFails(setDoc(doc(d,'schedule','new-locked'),base));
 await assertFails(updateDoc(doc(d,'schedule','active'),{start:10}));
 await assertSucceeds(updateDoc(doc(d,'schedule','active'),{activeUntil:Timestamp.fromMillis(nextMonday())}));
 await assertSucceeds(updateDoc(p,change('archived')));
 await assertFails(updateDoc(p,change('inactive')));
 await assertFails(getDoc(request));
 await assertSucceeds(updateDoc(p,change('active')));
 await assertSucceeds(getDoc(request));
 await assertSucceeds(setDoc(request,{...req(),year:y}));
 await assertSucceeds(getDoc(doc(a,'schedule','active')));
});
test('archived pending teachers stay pending on restoration; registration cannot forge lifecycle',async()=>{
 const d=db(admin),email='pending@example.com',a=env.authenticatedContext('pending-v33',{email,email_verified:true}).firestore(),ref=doc(d,'teachers','pending-v33');
 const data={name:'Pending',role:'pending',email,advisory:'',requestedAdvisory:'',createdAt:serverTimestamp()};
 const status=accountStatus=>({accountStatus,accountStatusAt:serverTimestamp(),accountStatusBy:admin});
 await assertFails(setDoc(doc(a,'teachers','pending-v33'),{...data,accountStatus:'active'}));
 await assertSucceeds(setDoc(doc(a,'teachers','pending-v33'),data));
 await assertSucceeds(updateDoc(ref,status('archived')));
 await assertFails(updateDoc(ref,{role:'teacher'}));
 await assertFails(setDoc(doc(a,'scheduleRequests','2027-2028_pending-v33'),{...req('pending-v33'),year:'2027-2028'}));
 await assertSucceeds(updateDoc(ref,status('active')));
 const restored=await getDoc(ref);assert.equal(restored.data().role,'pending');assert.equal(restored.data().accountStatus,'active');
 await assertSucceeds(updateDoc(ref,{role:'teacher'}));
 await assertFails(setDoc(doc(d,'teachers','forged-status'),{name:'Forged',role:'teacher',accountStatus:'inactive'}));
});
