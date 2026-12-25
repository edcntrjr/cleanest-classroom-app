export const MAX_CRITERIA=12,MAX_POINTS=10,MAX_WEIGHT=100;
const names=['Front and board','Back','Sides','Floor and chairs','Trash bins','CR (comfort room)','Adjacent area'];
export function defaultRubric(){
 return {title:'Classroom cleanliness',criteria:names.map((name,i)=>({name,max:5,weight:1,na:i>=5})),labels:['Very dirty','Dirty','Fair','Clean','Spotless','Level 6','Level 7','Level 8','Level 9','Level 10']};
}
export function validateRubric(input){
 if(!input||typeof input.title!=='string')throw Error('Enter a rubric title.');
 const title=input.title.trim();
 if(!title||title.length>100)throw Error('Rubric title must contain 1–100 characters.');
 if(!Array.isArray(input.criteria)||input.criteria.length<1||input.criteria.length>MAX_CRITERIA)throw Error('Use 1–12 criteria.');
 const seen=new Set();
 const criteria=input.criteria.map((c,i)=>{
   const name=String(c.name??'').trim();
   if(!name||name.length>100)throw Error('Criterion '+(i+1)+' needs a name of 1–100 characters.');
   if(seen.has(name.toLowerCase()))throw Error('Criterion names must be unique.');
   seen.add(name.toLowerCase());
   if(!Number.isInteger(c.max)||c.max<1||c.max>MAX_POINTS)throw Error('Maximum points must be a whole number from 1 to 10.');
   if(!Number.isInteger(c.weight)||c.weight<1||c.weight>MAX_WEIGHT)throw Error('Weights must be whole numbers from 1 to 100.');
   if(typeof c.na!=='boolean')throw Error('Invalid N/A setting.');
   return {name,max:c.max,weight:c.weight,na:c.na};
 });
 if(!Array.isArray(input.labels)||input.labels.length!==MAX_POINTS)throw Error('Ten rating descriptions are required.');
 const labels=input.labels.map(l=>String(l??'').trim());
 if(labels.some(l=>l.length>50))throw Error('Rating descriptions can have up to 50 characters.');
 return {title,criteria,labels};
}
export function rubricIdAt(settings,ms=Date.now()){
 if(!settings)return '';
 return settings.nextId&&settings.switchAt?.toMillis()<=ms?settings.nextId:settings.currentId||'';
}
export function validateRatings(rubric,values){
 if(!Array.isArray(values)||values.length!==rubric.criteria.length)throw Error('Rate every criterion.');
 if(!values.some(n=>n>0))throw Error('At least one criterion must be rated.');
 rubric.criteria.forEach((c,i)=>{
   const n=values[i];
   if(!Number.isInteger(n)||n<0||n>c.max||(n===0&&!c.na))throw Error('Invalid rating for '+c.name+'.');
 });
 return values;
}
export function scorePercent(rubric,values){
 validateRatings(rubric,values);
 const first=rubric.criteria[0];
 if(rubric.criteria.every(c=>c.max===first.max&&c.weight===first.weight)){
   const valid=values.filter(n=>n>0);
   return valid.reduce((a,b)=>a+b,0)/valid.length*(100/first.max);
 }
 let total=0,weight=0;
 values.forEach((n,i)=>{if(n){const c=rubric.criteria[i];total+=n/c.max*c.weight;weight+=c.weight}});
 return Math.round(total/weight*1e12)/1e10;
}
export function scoreRubric(record,versions){
 if(!record.rubricId)return defaultRubric();
 const rubric=versions.get(record.rubricId);
 if(!rubric)throw Error('A historical rubric version is missing. Results cannot be calculated safely.');
 return validateRubric(rubric);
}
