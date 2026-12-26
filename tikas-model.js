export const KINDS=['classroom','nook','discipline','attendance'];
export const COMPONENTS=['cleanliness','attendance','discipline','uniform','id','punctuality'];
export const AWARDS={
 classroom:'Most Maintained Classroom',nook:'Most Maintained Nook',model:'Model Class',
 attendance:'Best in Attendance',discipline:'Most Disciplined Class'
};
export const DAY=86400000, OFFSET=28800000;
export const dateKey=ms=>new Date(ms+OFFSET).toISOString().slice(0,10);
export const dateMs=key=>Date.parse(key+'T00:00:00+08:00');
export const dayOf=ms=>new Date(ms+OFFSET).getUTCDay()||7;
export const weekStart=ms=>dateMs(dateKey(ms))-(dayOf(ms)-1)*DAY;
export const ruleDate=ms=>dateKey(ms).split('-').map(Number).join('-');
export const dutyId=(year,ms,kind,target)=>[year,ruleDate(ms),kind,target].join('_');
export const lockId=(year,ms,teacher)=>[year,ruleDate(ms),teacher].join('_');
export const isSchoolDay=ms=>dayOf(ms)<=5;
export const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
export const format=x=>x==null?'—':x.toFixed(2);
export function validateRubric(r){
 if(!r||![1,2].includes(r.step)||![5,10].includes(r.interval)||!Array.isArray(r.criteria)||r.criteria.length<1||r.criteria.length>6)throw Error('Use 1–6 criteria, half or whole points, and a 5 or 10 point interval.');
 if(r.criteria.reduce((n,c)=>n+c.weight,0)!==100)throw Error('Criterion weights must total 100%.');
 for(const c of r.criteria){
  if(typeof c.name!=='string'||!c.name.trim()||c.name.length>100||!Number.isInteger(c.weight)||c.weight<1||c.weight>100||typeof c.na!=='boolean'||!Array.isArray(c.descriptions)||c.descriptions.length!==5||c.descriptions.some(x=>typeof x!=='string'||!x.trim()||x.length>240))throw Error('Every criterion needs a name, weight, and five specific descriptions.');
 }
 return r;
}
export function validatePolicy(p){
 for(const k of ['classroom','nook','discipline'])validateRubric(p[k]);
 if(!p.weights||Object.keys(p.weights).length!==6||COMPONENTS.some(k=>!Number.isInteger(p.weights[k])||p.weights[k]<0||p.weights[k]>100)||COMPONENTS.reduce((s,k)=>s+p.weights[k],0)!==100)throw Error('Model Class weights must total 100%.');
 return p;
}
export const ratingPercent=(units,interval)=>100-(5-units/2)*interval;
export function calculate(r,ratings){
 validateRubric(r);
 if(ratings.length!==r.criteria.length||!ratings.some(x=>x>0))throw Error('Complete the rubric; at least one criterion must apply.');
 let sum=0,weight=0;
 const criteria=r.criteria.map((c,i)=>{
  const n=ratings[i];
  if(!Number.isInteger(n)||n<0||n>10||(n===0?!c.na:n<2||n%r.step!==0))throw Error('Invalid rating.');
  if(!n)return null;
  sum+=ratingPercent(n,r.interval)*c.weight;weight+=c.weight;
  return {name:c.name,weight:c.weight,value:ratingPercent(n,r.interval)};
 });
 const percent=sum/weight;
 return {percent,rating:5-(100-percent)/r.interval,criteria};
}
export function countsFor(kind,c){
 const keys=kind==='classroom'?['present','uniform','id','uniformExempt','idExempt']:kind==='attendance'?['enrolled','present','late']:[];
 if(Object.keys(c).length!==keys.length||keys.some(k=>!Number.isInteger(c[k])||c[k]<0||c[k]>2000))throw Error('Enter valid whole-number counts.');
 if(kind==='classroom'&&(c.uniform+c.uniformExempt>c.present||c.id+c.idExempt>c.present))throw Error('Non-compliant and exempt counts cannot exceed present learners.');
 if(kind==='attendance'&&(c.present>c.enrolled||c.late>c.present))throw Error('Present cannot exceed enrolled; late cannot exceed present.');
 return c;
}
export function assessmentMetrics(a,p){
 const c=countsFor(a.kind,a.counts);
 if(a.kind==='attendance')return {attendance:c.enrolled?100*c.present/c.enrolled:null,punctuality:c.present?100*(c.present-c.late)/c.present:null};
 const r=calculate(p[a.kind],a.ratings);
 if(a.kind==='classroom')return {cleanliness:r.percent,uniform:c.present>c.uniformExempt?100*(c.present-c.uniformExempt-c.uniform)/(c.present-c.uniformExempt):null,id:c.present>c.idExempt?100*(c.present-c.idExempt-c.id)/(c.present-c.idExempt):null};
 return {[a.kind]:r.percent};
}
// Complete coverage is required: no missing day is silently scored zero or ignored.
export function weeklyRank({targets,days,records,policies,weights,award}){
 const components=award==='model'?COMPONENTS.filter(k=>weights[k]>0):[award==='classroom'?'cleanliness':award];
 const keyFor=k=>['cleanliness','uniform','id'].includes(k)?'classroom':['attendance','punctuality'].includes(k)?'attendance':k;
 const rows=targets.map(target=>{
  const daily=[],groups=new Map();let complete=days.length>0,versionSet=new Set(),criterionSignatures=new Set(),hasNA=false;
  for(const day of days){
   const ms=typeof day==='number'?day:dateMs(day);
   const found=Object.fromEntries([...new Set(components.map(keyFor))].map(k=>[k,records.find(r=>r.target===target.id&&r.kind===k&&r.date.toMillis()===ms)]));
   let total=0;
   for(const k of components){
    const rec=found[keyFor(k)],policy=rec&&policies.get(rec.policy);
    if(!policy){complete=false;continue}
    versionSet.add(rec.policy);
    const m=assessmentMetrics(rec,policy)[k];if(m==null){complete=false;continue}
    const w=award==='model'?weights[k]:100;total+=m*w/100;
    if(award==='model'){if(!groups.has(w))groups.set(w,[]);groups.get(w).push(m)}
   }
   if(award!=='model'&&award!=='attendance'){
    const kind=keyFor(components[0]),rec=found[kind],p=rec&&policies.get(rec.policy);
    if(p){const r=calculate(p[kind],rec.ratings);criterionSignatures.add(JSON.stringify(p[kind]));if(r.criteria.some(c=>!c))hasNA=true;
     for(const c of r.criteria.filter(Boolean)){if(!groups.has(c.weight))groups.set(c.weight,[]);groups.get(c.weight).push(c.value)}
    }
   }
   daily.push(total);
  }
  const comparable=complete&&versionSet.size===1&&criterionSignatures.size<=1&&!hasNA;
  return {id:target.id,name:target.name,complete,percent:complete?mean(daily):null,lowest:complete?Math.min(...daily):null,groups:comparable?[...groups].sort((a,b)=>b[0]-a[0]).map(([w,v])=>[w,mean(v)]):[],policy:versionSet.size===1?[...versionSet][0]:'',comparable};
 });
 const cmp=(a,b)=>{
  if(a.complete!==b.complete)return a.complete?-1:1;
  if(!a.complete)return 0;
  const diff=(x,y)=>Math.abs(x-y)<1e-9?0:y-x;
  let d=diff(a.percent,b.percent);if(d)return d;
  // Only compare criterion groups when every relevant rubric and applicability is comparable.
  if(a.comparable&&b.comparable&&a.policy===b.policy&&a.groups.length===b.groups.length&&a.groups.every((g,i)=>g[0]===b.groups[i][0])){
   for(let i=0;i<a.groups.length;i++){d=diff(a.groups[i][1],b.groups[i][1]);if(d)return d}
   return diff(a.lowest,b.lowest);
  }
  return 0;
 };
 // Avoid non-transitive ties when applicability differs: all equal-primary rows use same comparability.
 const sorted=rows.sort((a,b)=>(b.complete-a.complete)||((b.percent??0)-(a.percent??0)));
 let rank=1;
 for(let i=0;i<sorted.length;){
  if(!sorted[i].complete){for(;i<sorted.length;i++)sorted[i].rank=null;break}
  let j=i+1;while(j<sorted.length&&sorted[j].complete&&Math.abs(sorted[i].percent-sorted[j].percent)<1e-9)j++;
  const group=sorted.slice(i,j);
  const same=group.every(a=>a.comparable&&a.policy===group[0].policy&&a.groups.length===group[0].groups.length&&a.groups.every((g,k)=>g[0]===group[0].groups[k][0]));
  if(same)group.sort(cmp);
  group.forEach((r,k)=>r.rank=k===0?rank:(!same||cmp(group[k-1],r)===0?group[k-1].rank:rank+k));
  sorted.splice(i,group.length,...group);rank+=group.length;i=j;
 }
 return sorted;
}
export function eligibleSlots(slots,teachers,year,day,target,ms){
 return slots.filter(s=>{
  const p=teachers.find(t=>t.id===s.teacher);
  return s.year===year&&s.day===day&&s.sectionId===target&&s.counted===true&&p&&['teacher','admin'].includes(p.role)&&(p.accountStatus??'active')==='active'&&Object.hasOwn(p.advisories||{},year)&&p.advisories[year]!==target&&(!s.activeFrom||s.activeFrom.toMillis()<=ms)&&(!s.activeUntil||s.activeUntil.toMillis()>ms);
 });
}
export const csvSafe=x=>typeof x==='string'&&/^[\s]*[=+@\-]/.test(x)?"'"+x:x;
