import test from 'node:test';
import assert from 'node:assert/strict';
import {dateMs,dateKey,weekStart,ruleDate,dutyId,lockId,calculate,countsFor,assessmentMetrics,weeklyRank,eligibleSlots,validatePolicy,planClassroomWeek,complianceRows} from '../tikas-model.js';
const criterion=(name,weight,na=false)=>({name,weight,na,descriptions:['a','b','c','d','e']});
const rubric={step:1,interval:10,criteria:[criterion('Floor',60),criterion('Board',40,true)]};
const policy={classroom:rubric,nook:rubric,discipline:rubric,weights:{cleanliness:25,attendance:25,discipline:20,uniform:10,id:10,punctuality:10}};
const day=dateMs('2026-12-28'),date={toMillis:()=>day};
const rec=(target,ratings,kind='classroom',counts={present:30,uniform:2,id:1,uniformExempt:0,idExempt:1})=>({target,kind,ratings,counts,date,policy:'p'});
test('Manila date, week, deterministic section and teacher day keys',()=>{
 assert.equal(dateKey(Date.parse('2026-12-27T16:00:00Z')),'2026-12-28');assert.equal(weekStart(day+4*86400000),day);assert.equal(ruleDate(day),'2026-12-28');assert.equal(dutyId('y',day,'classroom','a'),'y_2026-12-28_classroom_a');assert.equal(lockId('y',day,'t'),'y_2026-12-28_t');
});
test('half points, ten point intervals, weights, N/A renormalization and no default',()=>{
 assert.equal(calculate(rubric,[2,2]).percent,60);assert.equal(calculate(rubric,[9,9]).percent,95);assert.equal(calculate(rubric,[10,8]).percent,96);assert.equal(calculate(rubric,[9,0]).percent,95);assert.equal(calculate({...rubric,interval:5},[2,2]).percent,80);
 for(const invalid of [[null,8],[0,0],[1,8],[9.5,8],[11,8],[8]])assert.throws(()=>calculate(rubric,invalid));
 assert.throws(()=>calculate({...rubric,step:2},[9,8]));assert.throws(()=>validatePolicy({...policy,weights:{...policy.weights,cleanliness:0}}));
});
test('aggregate learner counts and exemptions with correct denominators',()=>{
 const m=assessmentMetrics(rec('a',[9,9]),policy);assert.equal(m.cleanliness,95);assert.equal(m.uniform,100*28/30);assert.equal(m.id,100*28/29);
 assert.deepEqual(assessmentMetrics(rec('a',[],'attendance',{enrolled:40,present:36,late:3}),policy),{attendance:90,punctuality:100*33/36});
 assert.throws(()=>countsFor('classroom',{present:10,uniform:6,id:0,uniformExempt:5,idExempt:0}));
 assert.throws(()=>countsFor('attendance',{enrolled:10,present:11,late:0}));
});
test('higher weighted criterion breaks equal primary scores; missing is not zero; joint ties',()=>{
 const equalRub={...rubric,criteria:[criterion('Floor',60),criterion('Board',40)]};
 const p={...policy,classroom:equalRub};const args={targets:[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}],days:[day],policies:new Map([['p',p]]),weights:p.weights,award:'classroom'};
 const out=weeklyRank({...args,records:[rec('a',[10,5]),rec('b',[8,8])]});assert.equal(out[0].id,'a');assert.equal(out[0].percent,90);assert.equal(out[1].percent,90);assert.equal(out[2].rank,null);
 const tied=weeklyRank({...args,records:[rec('a',[8,8]),rec('b',[8,8])]});assert.deepEqual(tied.map(x=>x.rank),[1,1,null]);
 const missing=weeklyRank({...args,days:[day,day+86400000],records:[rec('a',[10,10])]});assert.ok(missing.every(x=>x.rank==null));assert.equal(missing.find(x=>x.id==='a').percent,100);assert.equal(missing.find(x=>x.id==='b').percent,null);
});
test('model award requires all weighted components and attendance award uses actual counts',()=>{
 const common={targets:[{id:'a',name:'A'}],days:[day],policies:new Map([['p',policy]]),weights:policy.weights};
 const records=[rec('a',[10,10]),rec('a',[10,10],'discipline',{}),rec('a',[],'attendance',{enrolled:40,present:36,late:3})];
 assert.equal(weeklyRank({...common,award:'attendance',records})[0].percent,90);
 assert.equal(weeklyRank({...common,award:'model',records:records.slice(0,2)})[0].rank,null);
 assert.equal(weeklyRank({...common,award:'model',records})[0].rank,1);
});
test('eligible teachers must teach the section on that weekday, active, not adviser',()=>{
 const slots=['a','b','c','d'].map(teacher=>({id:teacher,teacher,year:'y',day:1,sectionId:'x',counted:true,start:450,end:510}));
 const teachers=[{id:'a',role:'teacher',advisories:{y:'x'}},{id:'b',role:'teacher',accountStatus:'inactive'},{id:'c',role:'officer'},{id:'d',role:'teacher',advisories:{y:''}}];
 assert.deepEqual(eligibleSlots(slots,teachers,'y',1,'x',day).map(x=>x.id),['d']);
});

test('80% coverage requires documented missing days; only observed complete days are averaged',()=>{
 const days=Array.from({length:5},(_,i)=>day+i*86400000),dates=days.map(ms=>({toMillis:()=>ms}));
 const records=[9,8,10,9].map((n,i)=>({...rec('a',[n,n]),date:dates[i]}));
 const args={targets:[{id:'a',name:'A'}],days,records,policies:new Map([['p',policy]]),weights:policy.weights,award:'classroom',minimumCoverage:80};
 const approval={target:'a',kind:'classroom',date:dates[4]};
 let r=weeklyRank(args)[0];assert.equal(r.rank,null);assert.equal(r.coverage,80);assert.equal(r.percent,95);assert.equal(r.unapprovedDays,1);
 r=weeklyRank({...args,approvedMissing:[approval]})[0];assert.equal(r.rank,1);assert.equal(r.percent,95);assert.equal(r.approvedDays,1);
 assert.equal(weeklyRank({...args,approvedMissing:[approval],minimumCoverage:100})[0].rank,null);
 assert.equal(weeklyRank({...args,days:days.slice(0,4),minimumCoverage:100})[0].rank,1);
 assert.equal(weeklyRank({...args,records:records.slice(0,3),approvedMissing:[approval,{...approval,date:dates[3]}]})[0].rank,null);
 assert.equal(weeklyRank({...args,records:[],approvedMissing:dates.map(date=>({...approval,date})),minimumCoverage:1})[0].rank,null);
});
test('Model Class uses complete weighted days only; approval cannot hide a recorded undefined metric',()=>{
 const d2={toMillis:()=>day+86400000},args={targets:[{id:'a',name:'A'}],days:[day,day+86400000],policies:new Map([['p',policy]]),weights:policy.weights,award:'model',minimumCoverage:50};
 const base=[rec('a',[10,10]),rec('a',[10,10],'discipline',{}),rec('a',[],'attendance',{enrolled:40,present:36,late:3})];
 const next={...rec('a',[2,2]),date:d2};const approvedMissing=['discipline','attendance'].map(kind=>({target:'a',kind,date:d2}));
 let r=weeklyRank({...args,records:[...base,next],approvedMissing})[0];assert.equal(r.rank,1);assert.equal(r.assessed,1);assert.equal(r.percent,weeklyRank({...args,days:[day],records:base})[0].percent);
 const zero={...next,counts:{present:0,uniform:0,id:0,uniformExempt:0,idExempt:0}};
 r=weeklyRank({...args,records:[...base,zero],approvedMissing:[...approvedMissing,{target:'a',kind:'classroom',date:d2}]})[0];assert.equal(r.rank,null);assert.equal(r.unapprovedDays,1);
});
test('auto-planner maximizes daily coverage, balances weekly duties, respects locks, schedules and closures',()=>{
 const year='y',teachers=['t1','t2','t3','bad','adviser'].map(id=>({id,role:'teacher',advisories:{y:id==='adviser'?'a':''},accountStatus:id==='bad'?'inactive':'active'}));
 const targets=['a','b'].map(id=>({id,name:id})),slots=[];
 for(let d=1;d<=5;d++)for(const [teacher,sectionId] of [['t1','a'],['t1','b'],['t2','a'],['t3','a'],['bad','b'],['adviser','a']])
  slots.push({id:teacher+sectionId+d,teacher,sectionId,year,day:d,counted:true,start:450,end:510});
 const records=[{id:'done',kind:'classroom',target:'a',teacher:'t2',date}],duties=[{id:'done',kind:'classroom',target:'a',teacher:'t2',date}];
 const plan=planClassroomWeek({year,start:day,targets,slots,teachers,duties,records,closures:[{closed:true,date:{toMillis:()=>day+86400000}}],now:day-1});
 assert.equal(plan.length,7);assert.ok(plan.every(r=>r.slot));assert.ok(!plan.some(r=>r.date===day&&r.target==='a'));
 for(const r of plan){assert.ok(!r.slot.startsWith('bad'));assert.ok(!r.slot.startsWith('adviser'));const p=slots.find(p=>p.id===r.slot);assert.equal(p.sectionId,r.target)}
 for(const ms of [...new Set(plan.map(r=>r.date))]){const chosen=plan.filter(r=>r.date===ms).map(r=>slots.find(p=>p.id===r.slot).teacher);assert.equal(chosen.length,new Set(chosen).size)}
 const chosenA=plan.filter(r=>r.target==='a').map(r=>slots.find(p=>p.id===r.slot).teacher);assert.ok(new Set(chosenA).size>1);
 const gap=planClassroomWeek({year,start:day,targets,slots:[],teachers,now:day+510*60000});assert.ok(gap.every(r=>!r.slot));
});
test('missed replacement accountability and closed dates',()=>{
 const duties=[{id:'a',teacher:'replacement',date,end:510},{id:'b',teacher:'other',date,end:510},{id:'c',teacher:'pending',date:{toMillis:()=>day+86400000},end:510}];
 const out=complianceRows({duties,records:[{id:'a'}],replacements:[{teacher:'old',date}],now:day+600*60000});
 assert.deepEqual(out.find(x=>x.teacher==='old'),{teacher:'old',assigned:1,submitted:0,missed:1,pending:0});
 assert.equal(out.find(x=>x.teacher==='replacement').submitted,1);assert.equal(out.find(x=>x.teacher==='other').missed,1);assert.equal(out.find(x=>x.teacher==='pending').pending,1);
 assert.equal(complianceRows({duties,records:[],replacements:[{teacher:'old',date}],closures:[{closed:true,date}],now:day+600*60000}).length,1);
});
