import {readFileSync} from 'node:fs';
import test from 'node:test';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,deleteDoc,updateDoc,writeBatch,serverTimestamp,Timestamp,collection,getDocs,query,where} from 'firebase/firestore';
import {dateMs,dutyId,lockId,ruleDate,weekStart} from '../tikas-model.js';
const y='2026-2027',ms=dateMs('2026-12-28'),date=Timestamp.fromMillis(ms),week=y+'_'+ruleDate(ms);
const c={name:'Floor',weight:100,na:false,descriptions:['dirty','mostly dirty','partly clean','clean','all clean']},r={step:1,interval:10,criteria:[c]};
const six={...r,criteria:Array.from({length:6},(_,i)=>({...c,name:'Criterion '+i,weight:i===0?20:16,na:i===5}))};
const p={year:y,classroom:six,nook:six,discipline:six,weights:{cleanliness:25,attendance:25,discipline:20,uniform:10,id:10,punctuality:10},createdBy:'admin',createdAt:serverTimestamp()};
const d=(target,teacher='teacher',kind='classroom')=>({year:y,date,week,kind,target,teacher,slot:kind==='classroom'?'slot'+target:'',start:450,end:510,policy:'policy'});
const score=(d,extra={})=>({year:y,date:d.date,week,kind:d.kind,target:d.target,teacher:d.teacher,policy:'policy',ratings:d.kind==='attendance'?[]:[9,9,9,9,9,9],counts:d.kind==='classroom'?{present:30,uniform:0,id:0,uniformExempt:0,idExempt:0}:d.kind==='attendance'?{enrolled:30,present:29,late:1}:{},at:serverTimestamp(),...extra});
test('TIKAS production rules: authorization, half points, atomic locks, immutable data, closure and restricted officers',async()=>{
 const source=readFileSync('firestore.rules','utf8');
 // Identical production score validator and collections; substitute the simulated school-hour clock only.
 const rules=source.replace('return validTikasScoreAt(id,s,request.time);','return validTikasScoreAt(id,s,timestamp.date(2026,12,28));');
 const env=await initializeTestEnvironment({projectId:'demo-tikas',firestore:{rules}});
 try{
 const db=id=>env.authenticatedContext(id).firestore(),a=db('admin'),t=db('teacher'),o=db('officer'),other=db('other');
 const ref=(db,c,id)=>doc(db,c,id);
 await env.withSecurityRulesDisabled(async ctx=>{
  const z=ctx.firestore();
  for(const [id,role] of [['admin','admin'],['teacher','teacher'],['other','teacher'],['officer','officer']])await setDoc(ref(z,'teachers',id),{name:id,role,advisories:{[y]:id==='other'?'c':''}});
  await setDoc(ref(z,'schoolSettings','main'),{activeYear:y});
  for(const target of ['a','b','c'])await setDoc(ref(z,'schedule','slot'+target),{year:y,sectionId:target,section:target,teacher:target==='c'?'other':'teacher',counted:true,day:1,start:450,end:510});
  await setDoc(ref(z,'tikasAreas','n'),{name:'Nook',group:'Nooks',responsible:'other',active:true,nookAward:true});
 });
 await assertFails(setDoc(ref(t,'tikasPolicies','policy'),p));
 await assertFails(setDoc(ref(a,'tikasPolicies','bad'),{...p,classroom:{...r,criteria:[{...c,weight:90}]}}));
 await assertSucceeds(setDoc(ref(a,'tikasPolicies','policy'),p));

 await assertFails(updateDoc(ref(a,'tikasPolicies','policy'),{classroom:r}));
 await assertSucceeds(setDoc(ref(a,'tikasSettings',y),{enabled:true,policy:'policy'}));
 await assertSucceeds(setDoc(ref(a,'tikasWeeks',week),{year:y,start:date,policy:'policy',sections:{a:'A',b:'B',c:'C'},areas:{n:'Nook'},nookTargets:['n'],createdAt:serverTimestamp(),createdBy:'admin'}));
 const da=d('a'),dbb=d('b'),dc=d('c','other'),nook=d('n','officer','nook'),att=d('a','officer','attendance');
 const put=(actor,x)=>setDoc(ref(actor,'tikasDuties',dutyId(y,ms,x.kind,x.target)),x);
 await assertFails(put(t,da));await assertSucceeds(put(a,da));await assertSucceeds(put(a,dbb));await assertFails(put(a,dc));await assertSucceeds(put(a,nook));await assertSucceeds(put(a,att));
 await assertFails(getDoc(ref(other,'tikasDuties',dutyId(y,ms,'classroom','a'))));
 await assertSucceeds(getDocs(query(collection(t,'tikasDuties'),where('teacher','==','teacher'))));
 await assertFails(getDocs(collection(o,'schedule')));await assertFails(getDocs(collection(o,'teachers')));
 const submit=(actor,x,extra={},lock=true)=>{const id=dutyId(y,ms,x.kind,x.target),b=writeBatch(actor);b.set(ref(actor,'tikasAssessments',id),score(x,extra));if(lock&&x.kind==='classroom')b.set(ref(actor,'tikasTeacherDays',lockId(y,ms,x.teacher)),{assessment:id,teacher:x.teacher});return b.commit()};
 await assertFails(submit(other,da));await assertFails(submit(t,da,{},false));await assertFails(submit(t,da,{ratings:[11,9,9,9,9,9]}));await assertFails(submit(t,da,{ratings:[0,9,9,9,9,9]}));await assertFails(submit(t,da,{counts:{present:1,uniform:2,id:0,uniformExempt:0,idExempt:0}}));
 await assertSucceeds(setDoc(ref(a,'tikasClosures',y+'_'+ruleDate(ms)),{year:y,date,closed:true,reason:'Suspension'}));await assertFails(submit(t,da));await assertSucceeds(updateDoc(ref(a,'tikasClosures',y+'_'+ruleDate(ms)),{closed:false}));
 await assertSucceeds(submit(t,da,{ratings:[9,9,9,9,9,0]}));await assertFails(submit(t,dbb));await assertFails(submit(t,da));await assertFails(put(a,da));await assertFails(deleteDoc(ref(a,'tikasAssessments',dutyId(y,ms,'classroom','a'))));
 await assertSucceeds(submit(o,nook));await assertSucceeds(submit(o,att));
 await assertFails(getDoc(ref(o,'tikasAssessments',dutyId(y,ms,'classroom','a'))));
 await assertFails(setDoc(ref(t,'scores','fake'),{slot:'slota',teacher:'teacher'}));
 await assertFails(setDoc(ref(a,'tikasRecognition',week),{year:y,week,policy:'policy',awards:{classroom:[],nook:[],attendance:[],model:[],discipline:[]},publishedAt:serverTimestamp(),publishedBy:'admin'}));
 }finally{await env.cleanup()}
});

test('coverage defaults and frozen weeks; documented missing approvals are admin-only, immutable and cannot fabricate scores',async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-tikas-coverage',firestore:{rules:readFileSync('firestore.rules','utf8')}});
 try{
  const a=env.authenticatedContext('admin').firestore(),t=env.authenticatedContext('teacher').firestore(),anon=env.unauthenticatedContext().firestore();
  const ref=(db,c,id)=>doc(db,c,id);
  const next=weekStart(Date.now())+7*86400000,prior=next-14*86400000,prevId=y+'_'+ruleDate(prior),nextId=y+'_'+ruleDate(next);
  const weekData=start=>({year:y,start:Timestamp.fromMillis(start),policy:'policy',sections:{a:'A',b:'B',c:'C'},areas:{n:'Nook'},nookTargets:['n'],createdAt:serverTimestamp(),createdBy:'admin'});
  await env.withSecurityRulesDisabled(async ctx=>{const z=ctx.firestore();
   for(const [id,role] of [['admin','admin'],['teacher','teacher']])await setDoc(ref(z,'teachers',id),{name:id,role,advisories:{[y]:''}});
   await setDoc(ref(z,'schoolSettings','main'),{activeYear:y});
   await setDoc(ref(z,'tikasPolicies','policy'),p);
   await setDoc(ref(z,'tikasSettings',y),{enabled:true,policy:'policy'});
   await setDoc(ref(z,'tikasWeeks',prevId),{...weekData(prior),minimumCoverage:80});
   await setDoc(ref(z,'tikasAssessments',dutyId(y,prior,'classroom','b')),{target:'b'});
   await setDoc(ref(z,'tikasClosures',y+'_'+ruleDate(prior+86400000)),{year:y,date:Timestamp.fromMillis(prior+86400000),closed:true,reason:'School closure'});
  });
  const setting=minimum=>({minimum,updatedAt:serverTimestamp(),updatedBy:'admin'});
  await assertFails(setDoc(ref(t,'tikasCoverage',y),setting(80)));
  await assertFails(setDoc(ref(a,'tikasCoverage',y),setting(0)));
  await assertFails(setDoc(ref(a,'tikasCoverage',y),setting(81.5)));
  await assertFails(setDoc(ref(a,'tikasWeeks',nextId),{...weekData(next),minimumCoverage:70}));
  await assertSucceeds(setDoc(ref(a,'tikasWeeks',nextId),{...weekData(next),minimumCoverage:80}));
  await assertSucceeds(setDoc(ref(a,'tikasCoverage',y),setting(90)));
  await assertFails(updateDoc(ref(a,'tikasWeeks',prevId),{minimumCoverage:90}));
  await assertFails(updateDoc(ref(a,'tikasWeeks',nextId),{minimumCoverage:90,sections:{a:'Changed'}}));
  await assertFails(updateDoc(ref(t,'tikasWeeks',nextId),{minimumCoverage:90}));
  await assertSucceeds(updateDoc(ref(a,'tikasWeeks',nextId),{minimumCoverage:90}));
  const approval=(ms,target='a',week=prevId)=>({year:y,week,date:Timestamp.fromMillis(ms),kind:'classroom',target,reason:'No eligible replacement was available',approvedAt:serverTimestamp(),approvedBy:'admin'});
  const put=(actor,ms,target='a',week=prevId,extra={})=>setDoc(ref(actor,'tikasMissing',dutyId(y,ms,'classroom',target)),{...approval(ms,target,week),...extra});
  await assertFails(put(t,prior));
  await assertFails(put(a,next,'a',nextId));
  await assertFails(put(a,prior,'b'));
  await assertFails(put(a,prior+86400000));
  await assertFails(put(a,prior,'fake'));
  await assertFails(put(a,prior,'a',prevId,{reason:''}));
  await assertSucceeds(put(a,prior));
  const m=ref(a,'tikasMissing',dutyId(y,prior,'classroom','a'));
  await assertFails(updateDoc(m,{reason:'changed'}));await assertFails(deleteDoc(m));
  await assertFails(getDoc(ref(t,'tikasMissing',m.id)));await assertFails(getDoc(ref(anon,'tikasMissing',m.id)));
  await assertSucceeds(setDoc(ref(a,'tikasRecognition',prevId),{year:y,week:prevId,policy:'policy',awards:{classroom:[],nook:[],model:[],attendance:[],discipline:[]},publishedAt:serverTimestamp(),publishedBy:'admin'}));
  await assertFails(put(a,prior,'c'));
 }finally{await env.cleanup()}
});

test('expired duties cannot be erased; replacement atomically retains missed assessor audit',async()=>{
 // Only time comparison is simulated: current Monday 09:00 PHT, so early slot missed and late slot open.
 const monday=weekStart(Date.now())+7*86400000,wi=y+'_'+ruleDate(monday),dt=Timestamp.fromMillis(monday);
 const when=monday+540*60000;
 const rules=readFileSync('firestore.rules','utf8').replace(
  "request.time >= d.date+duration.value(d.end+11,'m')",
  "timestamp.value("+when+") >= d.date+duration.value(d.end+11,'m')");
 // Integer epoch milliseconds are accepted by timestamp.value.
 const env=await initializeTestEnvironment({projectId:'demo-tikas-recovery',firestore:{rules}});
 try{
  const a=env.authenticatedContext('admin').firestore(),t=env.authenticatedContext('teacher').firestore(),id=dutyId(y,monday,'classroom','a');
  const ref=(db,c,id)=>doc(db,c,id);
  const early={...d('a'),date:dt,week:wi};
  const late={...early,teacher:'other',slot:'late',start:540,end:600};
  await env.withSecurityRulesDisabled(async ctx=>{const z=ctx.firestore();
   for(const [id,role] of [['admin','admin'],['teacher','teacher'],['other','teacher']])await setDoc(ref(z,'teachers',id),{name:id,role,advisories:{[y]:''}});
   await setDoc(ref(z,'schoolSettings','main'),{activeYear:y});
   await setDoc(ref(z,'tikasSettings',y),{enabled:true,policy:'policy'});
   await setDoc(ref(z,'tikasWeeks',wi),{year:y,start:dt,policy:'policy',sections:{a:'A'},areas:{},nookTargets:[]});
   await setDoc(ref(z,'tikasDuties',id),early);
   await setDoc(ref(z,'schedule','late'),{year:y,sectionId:'a',section:'a',teacher:'other',counted:true,day:1,start:540,end:600});
  });
  const r=ref(a,'tikasDuties',id),auditId=id+'_teacher',audit={duty:id,year:y,week:wi,date:dt,kind:'classroom',target:'a',teacher:'teacher',replacement:'other',at:serverTimestamp(),by:'admin'};
  await assertFails(deleteDoc(r));await assertFails(setDoc(r,late));await assertFails(setDoc(ref(a,'tikasMissedReplacements',auditId),audit));
  const b=writeBatch(a);b.set(r,late);b.set(ref(a,'tikasMissedReplacements',auditId),audit);await assertSucceeds(b.commit());
  await assertSucceeds(getDoc(ref(a,'tikasMissedReplacements',auditId)));
  await assertFails(getDoc(ref(t,'tikasMissedReplacements',auditId)));await assertFails(deleteDoc(ref(a,'tikasMissedReplacements',auditId)));
 }finally{await env.cleanup()}
});
