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
