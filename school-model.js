import {validateSlots} from './schedule-model.js';
export const LEGACY='legacy';
// Missing accountStatus is the backward-compatible active state. Unknown values fail closed.
export const accountState=p=>!p?'unknown':!Object.hasOwn(p,'accountStatus')?'active':['active','inactive','archived'].includes(p.accountStatus)?p.accountStatus:'unknown';
export const accountActive=p=>accountState(p)==='active'&&['pending','teacher','admin','officer'].includes(p.role);
export const canChangeAccount=(p,id,actor,next)=>!!p&&id!==actor&&['pending','teacher','officer'].includes(p.role)&&['active','inactive','archived'].includes(accountState(p))&&['active','inactive','archived'].includes(next)&&accountState(p)!==next&&(next!=='inactive'||accountState(p)==='active');
export const accountLabel=p=>accountState(p)==='active'?(p.role==='pending'?'Pending approval':p.role==='admin'?'Administrator':p.role==='officer'?'SSLG assessor':'Active'):accountState(p)==='inactive'?'Deactivated':accountState(p)==='archived'?'Archived':'Locked (invalid status)';
export const validYear=y=>typeof y==='string'&&/^20\d{2}-20\d{2}$/.test(y)&&Number(y.slice(5))===Number(y.slice(0,4))+1;
export const requestKey=(year,uid)=>year===LEGACY?uid:year+'_'+uid;
export const recordYear=r=>r.year||LEGACY;
export const sectionKey=s=>s.sectionId||s.section;
export const normalize=s=>String(s??'').trim().toLowerCase().replace(/\s+/g,' ');
export const displaySection=s=>s.grade?'Grade '+s.grade+' – '+s.name:s.name;
export function validateSection(name,grade,existing,id=''){
  name=String(name).trim();grade=String(grade).trim();
  if(!name||name.length>80||!['7','8','9','10','11','12'].includes(grade))throw Error('Enter a section name (up to 80 characters) and a grade from 7 through 12.');
  if(existing.some(s=>s.id!==id&&normalize(s.name)===normalize(name)&&String(s.grade)===grade))throw Error('That grade and section already exist. Restore it if archived.');
  return {name,grade};
}
export function parseDelimited(text){
  text=String(text).replace(/^\uFEFF/,'');
  if(text.length>1000000)throw Error('Import is too large.');
  const sep=text.split(/\r?\n/,1)[0].includes('\t')?'\t':',';
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else if(quoted||!cell)quoted=!quoted;else throw Error('Malformed quoted value.')}
    else if(!quoted&&c===sep){row.push(cell.trim());cell=''}
    else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell=''}
    else cell+=c;
  }
  if(quoted)throw Error('Unclosed quote in import.');
  row.push(cell.trim());if(row.some(Boolean))rows.push(row);
  return rows;
}
export function parseTime(value){
  const s=String(value).trim();
  if(typeof value==='number'&&value>=0&&value<1)return Math.round(value*1440);
  const m=s.match(/^(\d{1,2}):(\d{2})(?::00)?\s*(am|pm)?$/i);
  if(!m)throw Error('Use HH:MM or HH:MM AM/PM.');
  let h=+m[1],min=+m[2];if(min>59||h>23||(m[3]&&(h<1||h>12)))throw Error('Invalid time.');
  if(m[3])h=h%12+(m[3].toLowerCase()==='pm'?12:0);
  return h*60+min;
}
const dayNames=['monday','tuesday','wednesday','thursday','friday'];
export function parseScheduleRows(rows,teachers,sectionRecords){
  if(rows.length<2||rows.length>2001)throw Error('Import must contain 1–2,000 period rows.');
  const header=rows[0].map(normalize);
  const col=(...names)=>header.findIndex(h=>names.includes(h));
  const cols=[col('teacher','teacher email','email','uid','teacher uid'),col('section','section id'),col('day'),col('start'),col('end')];
  if(cols.some(i=>i<0))throw Error('Required headers: Teacher, Section, Day, Start, End.');
  const groups=new Map(),errors=[];
  rows.slice(1).forEach((r,i)=>{
    try{
      const [teacher,section,day,start,end]=cols.map(c=>r[c]);
      if([teacher,section,day,start,end].some(x=>x===undefined||String(x).trim()===''))throw Error('Missing cell.');
      const ts=teachers.filter(t=>t.id===String(teacher).trim()||normalize(t.email)===normalize(teacher));
      if(ts.length!==1)throw Error('Teacher UID/email not registered or ambiguous.');
      if(!accountActive(ts[0]))throw Error('Teacher account is deactivated, archived or invalid. Restore access before importing.');
      const ss=sectionRecords.filter(s=>!s.archived&&(s.id===String(section).trim()||normalize(displaySection(s))===normalize(section)||normalize(s.name)===normalize(section)));
      if(ss.length!==1)throw Error('Section is unknown, archived or ambiguous. Use grade and name.');
      const d=normalize(day),w=/^[1-5]$/.test(d)?+d:dayNames.findIndex(n=>n===d||n.slice(0,3)===d)+1;
      const slot={section:ss[0].id,day:w,start:parseTime(start),end:parseTime(end)};
      validateSlots([slot],[ss[0].id]);
      if(!groups.has(ts[0].id))groups.set(ts[0].id,[]);
      groups.get(ts[0].id).push(slot);
    }catch(e){errors.push('Row '+(i+2)+': '+e.message)}
  });
  const out=[];
  for(const [teacher,slots] of groups){try{out.push({teacher,slots:validateSlots(slots,sectionRecords.filter(s=>!s.archived).map(s=>s.id))})}catch(e){errors.push('Teacher '+teacher+': '+e.message)}}
  if(out.length>200)errors.push('Maximum 200 teachers per import.');
  return {groups:out,errors};
}
