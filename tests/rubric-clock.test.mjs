// The local Firestore emulator uses wall-clock request.time. The date of testing
// can be a weekend. Add two isolated test-only routes to the exact rules text to
// exercise validAt with deterministic weekday timestamps. Production rules do
// not contain these routes; score writes always use server request.time.
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,deleteDoc,Timestamp,serverTimestamp} from 'firebase/firestore';
import {defaultRubric} from '../rubric-model.js';
test('actual rules functions authorize only correct rubric and rating bounds on both sides of Monday',async()=>{
 const source=readFileSync('firestore.rules','utf8');
 const rules=source.replace('    match /scores/{id} {',`    match /_testBefore/{id} {
      allow create: if staff() && validAt(id,request.resource.data,timestamp.date(2026,12,25));
    }
    match /_testAfter/{id} {
      allow create: if staff() && validAt(id,request.resource.data,timestamp.date(2026,12,28));
    }
    match /scores/{id} {`);
 const env=await initializeTestEnvironment({projectId:'demo-cleanest-classroom-rubric-clock',firestore:{rules}});
 try{
  const custom={title:'Custom',criteria:[{name:'Floor',max:10,weight:3,na:false},{name:'Board',max:3,weight:1,na:true}],labels:defaultRubric().labels};
  await env.withSecurityRulesDisabled(async ctx=>{
   const d=ctx.firestore(),base={teacher:'teacher',section:'Grade 8 – Onyx',sectionId:'onyx',year:'2026-2027',counted:true,start:470,end:490};
   await setDoc(doc(d,'teachers','teacher'),{name:'Teacher',role:'teacher',advisory:''});
   await setDoc(doc(d,'teachers','admin'),{name:'Admin',role:'admin',advisory:''});
   await setDoc(doc(d,'schoolSettings','main'),{activeYear:'2026-2027'});
   await setDoc(doc(d,'rubrics','custom'),custom);
   await setDoc(doc(d,'rubricSettings','2026-2027'),{currentId:'',nextId:'custom',switchAt:Timestamp.fromDate(new Date('2026-12-27T16:00:00Z'))});
   await setDoc(doc(d,'schedule','fri'),{...base,day:5});
   for(const slot of ['mon','mon2','mon3','mon4','mon5','mon6'])await setDoc(doc(d,'schedule',slot),{...base,day:1});
  });
  const d=env.authenticatedContext('teacher').firestore(),base={section:'Grade 8 – Onyx',sectionId:'onyx',year:'2026-2027',teacher:'teacher',counted:true};
  const fri={...base,slot:'fri',at:Timestamp.fromDate(new Date('2026-12-25T00:00:00Z')),v:[4,4,4,4,4,0,0]};
  await assertFails(setDoc(doc(d,'_testBefore','2026-12-25_fri'),{...fri,rubricId:'custom',v:[8,3]}));
  await assertSucceeds(setDoc(doc(d,'_testBefore','2026-12-25_fri'),fri));
  const mon={...base,slot:'mon',at:Timestamp.fromDate(new Date('2026-12-28T00:00:00Z')),rubricId:'custom',v:[8,0]};
  const target=doc(d,'_testAfter','2026-12-28_mon');
  await assertFails(setDoc(target,{...mon,rubricId:'old'}));
  const {rubricId,...legacy}=mon;
  await assertFails(setDoc(target,{...legacy,v:[4,4,4,4,4,0,0]}));
  for(const v of [[11,0],[8,4],[0,0],[0,3],[8],[8,0,4],[8.5,0]])await assertFails(setDoc(target,{...mon,v}));
  await assertSucceeds(setDoc(target,mon));
  await assertFails(setDoc(target,mon)); // immutable single submission
  await assertSucceeds(setDoc(doc(d,'_testAfter','2026-12-28_mon2'),{...mon,slot:'mon2',v:[10,3]}));
  await env.withSecurityRulesDisabled(async ctx=>{
   const adminDb=ctx.firestore();
   await setDoc(doc(adminDb,'rubrics','maxVersion'),{...custom,criteria:Array.from({length:12},(_,i)=>({name:'C'+i,max:10,weight:100,na:i>0}))});
   await setDoc(doc(adminDb,'rubricSettings','2026-2027'),{currentId:'',nextId:'maxVersion',switchAt:Timestamp.fromDate(new Date('2026-12-27T16:00:00Z'))});
  });
  const max={...mon,slot:'mon3',rubricId:'maxVersion',v:Array(12).fill(10)};
  await assertFails(setDoc(doc(d,'_testAfter','2026-12-28_mon3'),{...max,v:Array(12).fill(11)}));
  await assertSucceeds(setDoc(doc(d,'_testAfter','2026-12-28_mon3'),max));
  await assertFails(setDoc(doc(d,'_testAfter','2026-12-28_mon4'),{...max,slot:'mon4',sectionId:'wrong'}));
  await assertFails(setDoc(doc(d,'_testAfter','2026-12-28_mon4'),{...max,slot:'mon4',counted:false}));
  const adminDb=env.authenticatedContext('admin').firestore(),profile=doc(adminDb,'teachers','teacher');
  const state=accountStatus=>({accountStatus,accountStatusAt:serverTimestamp(),accountStatusBy:'admin'});
  // Same authenticated client, exact otherwise valid 12-criterion score.
  const lockedScore={...max,slot:'mon5'};
  await assertSucceeds(updateDoc(profile,state('inactive')));
  await assertFails(setDoc(doc(d,'_testAfter','2026-12-28_mon5'),lockedScore));
  await assertSucceeds(updateDoc(profile,state('archived')));
  await assertFails(setDoc(doc(d,'_testAfter','2026-12-28_mon5'),lockedScore));
  await assertSucceeds(updateDoc(profile,state('active')));
  await assertSucceeds(setDoc(doc(d,'_testAfter','2026-12-28_mon5'),lockedScore));

  await env.withSecurityRulesDisabled(async ctx=>{
   const adminDb=ctx.firestore();
   await deleteDoc(doc(adminDb,'schoolSettings','main'));
   await setDoc(doc(adminDb,'schedule','legacyMon'),{teacher:'teacher',section:'Section A',day:1,start:470,end:490});
  });
  await assertSucceeds(setDoc(doc(d,'_testAfter','2026-12-28_legacyMon'),{slot:'legacyMon',section:'Section A',teacher:'teacher',counted:true,at:mon.at,v:[4,4,4,4,4,0,0]}));

 }finally{await env.cleanup()}
});
