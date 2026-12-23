export const DAYS=['Mon','Tue','Wed','Thu','Fri'];
export const DEFAULT_ROWS=[[450,510],[510,570],[570,630],[630,690],[780,840],[840,900],[900,960]];
export const MAX_SLOTS=50;
export const timeLabel=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
export const slotKey=s=>[s.day,s.start,s.end].join('-');
export function validateSlots(slots,sections){
  if(!Array.isArray(slots)||slots.length>MAX_SLOTS)throw Error('Maximum 50 periods.');
  const clean=slots.map(s=>{
    if(!s||typeof s!=='object'||!sections.includes(s.section)||!Number.isInteger(s.day)||s.day<1||s.day>5||
       !Number.isInteger(s.start)||!Number.isInteger(s.end)||s.start<0||s.end>1430||s.end<=s.start)
      throw Error('Invalid section, day or time. End by 23:50.');
    return {day:s.day,start:s.start,end:s.end,section:s.section};
  }).sort((a,b)=>a.day-b.day||a.start-b.start||a.end-b.end);
  for(let i=1;i<clean.length;i++)if(clean[i].day===clean[i-1].day&&clean[i].start<clean[i-1].end)throw Error('Overlapping class periods.');
  return clean;
}
export const activeAt=(s,ms)=>(!s.activeFrom||s.activeFrom.toMillis()<=ms)&&(!s.activeUntil||ms<s.activeUntil.toMillis());
export const mondayStart=(ms=Date.now())=>{
  const d=new Date(ms+28800000);
  return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()-(d.getUTCDay()||7)+1)-28800000;
};
export const nextMonday=(ms=Date.now())=>mondayStart(ms)+7*86400000;
export function gridRows(slots,extra=[],defaults=DEFAULT_ROWS){
  return [...new Map([...defaults,...slots.map(s=>[s.start,s.end]),...extra].map(r=>[r.join('-'),r])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
}
export function toggleSlot(slots,day,start,end,section){
  const key=slotKey({day,start,end}),old=slots.find(s=>slotKey(s)===key);
  return [...slots.filter(s=>slotKey(s)!==key),...(old?.section===section?[]:[{day,start,end,section}])];
}
