import {KINDS,COMPONENTS,AWARDS,DAY,dateKey,dateMs,dayOf,weekStart,ruleDate,dutyId,lockId,isSchoolDay,mean,format,validatePolicy,calculate,countsFor,assessmentMetrics,weeklyRank,eligibleSlots,DEFAULT_COVERAGE,validCoverage,expiredDuty,planClassroomWeek,complianceRows,csvSafe} from './tikas-model.js';
const LABEL={classroom:'Classroom',nook:'Nook / other area',discipline:'Discipline',attendance:'Attendance',cleanliness:'Cleanliness',uniform:'Uniform',id:'ID compliance',punctuality:'Punctuality'};
const clock=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const active=p=>p&&['teacher','admin','officer'].includes(p.role)&&(p.accountStatus??'active')==='active';
const blank=()=>({name:'',weight:100,na:false,descriptions:['','','','','']});
const initial=()=>({classroom:{step:1,interval:10,criteria:[blank()]},nook:{step:1,interval:10,criteria:[blank()]},discipline:{step:1,interval:10,criteria:[blank()]},weights:Object.fromEntries(COMPONENTS.map(k=>[k,0]))});
export async function buildExcelWorkbook(sheets){
 const XLSX=await import('./vendor/xlsx.js');
 const book=XLSX.utils.book_new();
 for(const [name,rr] of sheets)XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rr.map(r=>r.map(csvSafe))),name);
 return {XLSX,book};
}
export function createTikas(api){
 const {db,v,doc,collection,query,where,getDoc,getDocFromServer,getDocs,setDoc,runTransaction,writeBatch,serverTimestamp,Timestamp,esc,nav,context,legacyScore}=api;
 const $=id=>document.getElementById(id), ref=(c,id)=>doc(db,c,id);
 const read=async(c,id)=>{const s=await getDoc(ref(c,id));return s.exists()?{...s.data(),id:s.id}:null};
 const rows=async(c,field,value)=>(await getDocs(field?query(collection(db,c),where(field,'==',value)):collection(db,c))).docs.map(s=>({...s.data(),id:s.id}));
 const settings=async()=>read('tikasSettings',context().year);
 const online=()=>{if(!navigator.onLine)throw Error('Reconnect before saving.');};
 const state=()=>context();
 const options=(a,selected='')=>a.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===selected?'selected':'')+'>'+esc(x.name)+'</option>').join('');
 const show=(h,html)=>{v.innerHTML='<div class="tikas-page"><h2>'+esc(h)+'</h2>'+html+'<p id="tkMsg" role="status" aria-live="polite"></p></div>';nav()};
 const msg=s=>{if($('tkMsg'))$('tkMsg').textContent=s};
 const bind=(id,fn)=>{$(id).onclick=async e=>{const b=e.currentTarget;b.disabled=true;msg('');try{await fn()}catch(err){console.error(err);msg(err.message||'Unable to complete the operation.')}finally{b.disabled=false}}};
 const weekId=(y,ms)=>y+'_'+ruleDate(weekStart(ms));
 const dateInput=(id,ms)=>'<input id="'+id+'" type="date" value="'+dateKey(ms)+'">';
 const asTargets=m=>Object.entries(m||{}).map(([id,name])=>({id,name}));
 const table=(headers,data)=>'<div class="gridwrap"><table class="tikas-table"><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+data.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 async function policyEditor(){
  const {year,uid}=state();
  if(year==='legacy'){show('Project setup','<p class="notice">Create and activate a school year in School setup before enabling daily assessments.</p>');return}
  const s=await settings(),old=s&&await read('tikasPolicies',s.policy),saved=await read('tikasPolicyDrafts',year),source=saved||old,draft=source?Object.fromEntries([...KINDS.filter(k=>k!=='attendance'),'weights'].map(k=>[k,JSON.parse(JSON.stringify(source[k]))])):initial();
  function render(){
   show('Assessment policy','<p>Enter the school-approved criteria and descriptions. Nothing is assumed to be official. Published policies are immutable and new weekly plans use the selected policy; previous plans and scores retain theirs.</p>'+['classroom','nook','discipline'].map(k=>'<section class="panel" data-rubric="'+k+'"><h3>'+LABEL[k]+'</h3><div class="toolbar"><label>Rating step<select data-step><option value="1" '+(draft[k].step===1?'selected':'')+'>0.5</option><option value="2" '+(draft[k].step===2?'selected':'')+'>1</option></select></label><label>Percentage interval<select data-interval><option value="10" '+(draft[k].interval===10?'selected':'')+'>10 points (60–100%)</option><option value="5" '+(draft[k].interval===5?'selected':'')+'>5 points (80–100%)</option></select></label></div>'+draft[k].criteria.map((c,i)=>'<fieldset data-criterion><legend>Criterion '+(i+1)+'</legend><div class="toolbar"><label>Name<input data-name maxlength="100" value="'+esc(c.name)+'"></label><label>Weight (%)<input data-weight type="number" min="1" max="100" value="'+c.weight+'"></label></div><label><input type="checkbox" data-na '+(c.na?'checked':'')+'> Allow N/A</label>'+c.descriptions.map((d,j)=>'<label>Rating '+(j+1)+' – observed condition<input data-description maxlength="240" value="'+esc(d)+'"></label>').join('')+'<button data-remove="'+k+':'+i+'">Remove criterion</button></fieldset>').join('')+'<button data-add="'+k+'">Add criterion</button></section>').join('')+'<section class="panel"><h3>Model Class weights</h3><p>Total must be 100%. Zero disables a component.</p><div class="tikas-fields">'+COMPONENTS.map(k=>'<label>'+LABEL[k]+' (%)<input data-component="'+k+'" type="number" min="0" max="100" value="'+draft.weights[k]+'"></label>').join('')+'</div></section><label><input type="checkbox" id="tkApproved"> I confirm these are school-approved criteria and weights, including attendance, punctuality and compliance measurement.</label><button id="tkDraft" data-online-write>Save draft</button><button id="tkPreview">Validate / preview policy</button><button class="go" data-online-write id="tkPublish">'+(s?.enabled?'Publish policy for new plans':'Publish and activate daily assessment')+'</button>');
   const capture=()=>{
    for(const el of v.querySelectorAll('[data-rubric]')){
     const k=el.dataset.rubric;draft[k]={step:+el.querySelector('[data-step]').value,interval:+el.querySelector('[data-interval]').value,criteria:[...el.querySelectorAll('[data-criterion]')].map(c=>({name:c.querySelector('[data-name]').value.trim(),weight:+c.querySelector('[data-weight]').value,na:c.querySelector('[data-na]').checked,descriptions:[...c.querySelectorAll('[data-description]')].map(x=>x.value.trim())}))};
    }
    for(const el of v.querySelectorAll('[data-component]'))draft.weights[el.dataset.component]=+el.value;
   };
   for(const b of v.querySelectorAll('[data-add],[data-remove]'))b.onclick=()=>{capture();const [k,i]=(b.dataset.add||b.dataset.remove).split(':');if(b.dataset.add){if(draft[k].criteria.length>=6)return msg('Maximum six criteria per rubric.');draft[k].criteria.push(blank())}else{if(draft[k].criteria.length===1)return msg('Keep at least one criterion.');draft[k].criteria.splice(+i,1)}render()};
   bind('tkDraft',async()=>{online();capture();await setDoc(ref('tikasPolicyDrafts',year),{...draft,updatedAt:serverTimestamp(),updatedBy:uid});msg('Draft saved. Not active.')});
   bind('tkPreview',async()=>{capture();validatePolicy(draft);msg('Valid. '+['classroom','nook','discipline'].map(k=>LABEL[k]+': 1 = '+(100-4*draft[k].interval)+'%, 5 = 100%').join(' · ')+'. Half-point descriptions use the two adjacent levels.')});
   bind('tkPublish',async()=>{online();capture();validatePolicy(draft);if(!$('tkApproved').checked)throw Error('Confirm the official criteria first.');if(!confirm('Publish this policy? Daily assessment replaces legacy scoring for this school year immediately. Existing records are retained.'))return;
    const p=doc(collection(db,'tikasPolicies'));const batch=writeBatch(db);batch.set(p,{...draft,year,createdAt:serverTimestamp(),createdBy:uid});batch.set(ref('tikasSettings',year),{enabled:true,policy:p.id});await batch.commit();await policyEditor();msg('Policy published. Prepare a weekly plan and assign assessors.');
   });
  }render();
 }
 async function areaAdmin(){
  const areas=await rows('tikasAreas'),teachers=(await rows('teachers')).filter(active);
  show('Areas to assess','<p>Register nooks, offices and other maintained spaces. The responsible person cannot assess their own area. Only active areas are included in new weekly plans.</p><section class="panel"><label>Area name<input id="tkAreaName" maxlength="100"></label><label>Group / category<input id="tkAreaGroup" maxlength="80" placeholder="Nooks, Offices, etc."></label><label>Responsible person<select id="tkAreaOwner"><option value="">None</option>'+options(teachers.map(t=>({id:t.id,name:t.name||t.id})))+'</select></label><button id="tkAreaSave" class="go" data-online-write>Save area</button></section>'+areas.map(a=>'<section class="panel"><b>'+esc(a.name)+'</b> · '+esc(a.group)+' · '+(a.active?'Active':'Archived')+'<button data-area="'+esc(a.id)+'">Edit</button></section>').join(''));
  let selected=null;
  v.querySelectorAll('[data-area]').forEach(b=>b.onclick=()=>{selected=areas.find(a=>a.id===b.dataset.area);$('tkAreaName').value=selected.name;$('tkAreaGroup').value=selected.group;$('tkAreaOwner').value=selected.responsible;$('tkAreaSave').textContent='Save changes';$('tkAreaActive').hidden=false;$('tkAreaActive').checked=selected.active;$('tkNookAward').checked=selected.nookAward!==false});
  $('tkAreaSave').insertAdjacentHTML('beforebegin','<label><input id="tkAreaActive" type="checkbox" checked> Active for future plans</label><label><input id="tkNookAward" type="checkbox" checked> Eligible for Most Maintained Nook award</label>');
  bind('tkAreaSave',async()=>{online();const name=$('tkAreaName').value.trim(),group=$('tkAreaGroup').value.trim();if(!name||!group)throw Error('Enter name and category.');await setDoc(selected?ref('tikasAreas',selected.id):doc(collection(db,'tikasAreas')),{name,group,responsible:$('tkAreaOwner').value,active:$('tkAreaActive').checked,nookAward:$('tkNookAward').checked});await areaAdmin();msg('Area saved.')});
 }
 async function assignments(selected=weekStart(Date.now())){
  const {year,uid,sections,sectionName}=state(),s=await settings();
  if(!s?.enabled){show('Assessor assignments','<p>Publish the assessment policy first.</p><button id="tkConfig">Assessment policy</button>');bind('tkConfig',policyEditor);return}
  if(!Number.isFinite(selected))throw Error('Choose a valid date.');
  const start=weekStart(selected),id=weekId(year,start);
  const [w,teachers,slots,areas,templates,closures,coverageConfig]=await Promise.all([read('tikasWeeks',id),rows('teachers'),rows('schedule'),rows('tikasAreas'),rows('tikasTemplates','year',year),rows('tikasClosures','year',year),read('tikasCoverage',year)]);
  const minimum=coverageConfig?.minimum??DEFAULT_COVERAGE;
  const [duties,assessments,missing,replacements]=w?await Promise.all([rows('tikasDuties','week',id),rows('tikasAssessments','week',id),rows('tikasMissing','week',id),rows('tikasMissedReplacements','week',id)]):[[],[],[],[]];
  const closed=ms=>closures.some(c=>c.closed&&c.date.toMillis()===ms);
  const targets=k=>w?asTargets(k==='nook'?w.areas:w.sections):k==='nook'?areas.filter(a=>a.active).map(a=>({id:a.id,name:a.name+' ('+a.group+')'})):sections.map(id=>({id,name:sectionName(id)}));
  const activeTeachers=teachers.filter(active);
  const lookup=id=>teachers.find(t=>t.id===id)?.name||id;
  const status=(d,ms,kind,target)=>closed(ms)?'School closed':assessments.some(a=>a.id===dutyId(year,ms,kind,target))?'Submitted':missing.some(a=>a.id===dutyId(year,ms,kind,target))?'Missing · approved':!d?'Unassigned':expiredDuty(d,Date.now())?'Missed':'Assigned';
  const coveragePanel='<section class="panel"><h3>Minimum award coverage</h3><p>New weekly plans use this school-year default. A started week retains its original threshold. Missing days still require documented approval.</p><label>Minimum assessed days (%)<input id="tkCoverage" type="number" min="1" max="100" step="1" value="'+minimum+'"></label><button id="tkSaveCoverage" data-online-write>Save coverage default</button>'+(w?'<p>Selected week: '+(w.minimumCoverage??100)+'% required.</p>'+(Date.now()<start?'<button id="tkAdoptCoverage" data-online-write>Apply default to this future week</button>':''):'')+'</section>';
  show('Weekly assessor assignments','<p>One classroom assessor per section per day, and one classroom duty per teacher per day. Assign only from approved teaching periods; the adviser is excluded. Recurring selections can be applied to future weekly plans.</p><div class="toolbar"><label>Week containing '+dateInput('tkWeek',start)+'</label><button id="tkWeekLoad">Open week</button><button id="tkAreas">Manage areas</button><button id="tkAttendanceImport">Import attendance</button></div>'+coveragePanel+(!w?'<button class="go" data-online-write id="tkCreateWeek">Prepare this week</button><p>Preparing a week saves the policy and target roster for reliable historical tabulation.</p>':'<div class="toolbar"><button id="tkAuto">Auto-populate classroom assessors</button><button id="tkRepeat" data-online-write>Apply recurring assignments</button><button id="tkFuture" data-online-write>Prepare next 4 weeks from recurring assignments</button></div><p class="notice">Assignments remain fixed in prepared weeks. If a timetable changes, review the upcoming duties and reassign where necessary.</p><section class="panel"><h3>School closure / suspension</h3><div class="toolbar"><label>Date'+dateInput('tkClosureDate',start)+'</label><label>Reason<input id="tkClosureReason" maxlength="200"></label><label><input type="checkbox" id="tkClosed" checked> No assessment</label></div><button id="tkClosure" data-online-write>Save calendar status</button></section><section class="panel"><h3>Assign or replace an assessor</h3><div class="toolbar"><label>Day<select id="tkDay">'+[0,1,2,3,4].map(i=>'<option value="'+i+'">'+dateKey(start+i*DAY)+'</option>').join('')+'</select></label><label>Type<select id="tkKind">'+KINDS.map(k=>'<option value="'+k+'">'+LABEL[k]+'</option>').join('')+'</select></label><label>Section / area<select id="tkTarget"></select></label></div><label>Eligible assessor / class period<select id="tkAssessor"></select></label><div class="toolbar" id="tkHours"><label>Start<input id="tkStart" type="time" value="07:00"></label><label>End<input id="tkEnd" type="time" value="16:00"></label></div><label><input id="tkRecurring" type="checkbox" checked> Remember this weekday assignment for subsequent weeks</label><button id="tkAssign" class="go" data-online-write>Save assignment</button><button id="tkRemove" data-online-write>Remove assignment and recurrence</button></section><h3>Daily monitoring</h3>'+table(['Date','Type','Section / area','Assessor','Time','Status'],[0,1,2,3,4].flatMap(i=>KINDS.flatMap(k=>targets(k).map(t=>{const ms=start+i*DAY,d=duties.find(d=>d.id===dutyId(year,ms,k,t.id));return [dateKey(ms),LABEL[k],t.name,d?lookup(d.teacher):'—',d?clock(d.start)+'–'+clock(d.end):'—',status(d,ms,k,t.id)]}))))));
  bind('tkWeekLoad',async()=>assignments(dateMs($('tkWeek').value)));bind('tkAreas',areaAdmin);bind('tkAttendanceImport',attendanceImport);
  bind('tkSaveCoverage',async()=>{online();const n=Number($('tkCoverage').value);if(!$('tkCoverage').value||!validCoverage(n))throw Error('Enter a whole percentage from 1 to 100.');await setDoc(ref('tikasCoverage',year),{minimum:n,updatedAt:serverTimestamp(),updatedBy:uid});await assignments(start);msg('Coverage default saved for future plans.')});
  if($('tkAdoptCoverage'))bind('tkAdoptCoverage',async()=>{online();if(!confirm('Apply the saved default to this not-yet-started week?'))return;await runTransaction(db,async tx=>{const r=ref('tikasWeeks',id),snap=await tx.get(r);if(!snap.exists()||Date.now()>=snap.data().start.toMillis())throw Error('Week has already started.');tx.update(r,{minimumCoverage:minimum})});await assignments(start);msg('Future week coverage updated.')});
  const create=async ms=>{const wi=weekId(year,ms),existing=await read('tikasWeeks',wi);if(existing)return existing;
   const record={year,start:Timestamp.fromMillis(ms),policy:s.policy,minimumCoverage:(await read('tikasCoverage',year))?.minimum??DEFAULT_COVERAGE,sections:Object.fromEntries(sections.map(id=>[id,sectionName(id)])),areas:Object.fromEntries(areas.filter(a=>a.active).map(a=>[a.id,a.name+' ('+a.group+')'])),nookTargets:areas.filter(a=>a.active&&a.nookAward).map(a=>a.id),createdAt:serverTimestamp(),createdBy:uid};
   await setDoc(ref('tikasWeeks',wi),record);return {...record,id:wi};
  };
  if(!w){bind('tkCreateWeek',async()=>{online();await create(start);await assignments(start)});return}
  const targetFor=()=> $('tkTarget').value, kindFor=()=> $('tkKind').value, msFor=()=>start+ +$('tkDay').value*DAY;
  function drawAssessor(){
   const k=kindFor(),target=targetFor(),ms=msFor(),d=duties.find(d=>d.id===dutyId(year,ms,k,target));
   const eligible=k==='classroom'?eligibleSlots(slots,teachers,year,dayOf(ms),target,ms).filter(p=>ms+(p.end+11)*60000>Date.now()&&!duties.some(x=>x.kind==='classroom'&&x.date.toMillis()===ms&&x.target!==target&&x.teacher===p.teacher)&&!assessments.some(x=>x.kind==='classroom'&&x.date.toMillis()===ms&&x.target!==target&&x.teacher===p.teacher)).map(p=>({id:p.id,name:lookup(p.teacher)+' · '+clock(p.start)+'–'+clock(p.end)})):activeTeachers.filter(p=>k==='nook'?areas.find(a=>a.id===target)?.responsible!==p.id:Object.hasOwn(p.advisories||{},year)&&p.advisories[year]!==target).map(p=>({id:p.id,name:p.name||p.id}));
   $('tkAssessor').innerHTML='<option value="">Select assessor</option>'+options(eligible,d?(k==='classroom'?d.slot:d.teacher):'');$('tkHours').hidden=k==='classroom';if(d){$('tkStart').value=clock(d.start);$('tkEnd').value=clock(d.end)}
  }
  function drawTargets(){$('tkTarget').innerHTML=options(targets(kindFor()));drawAssessor()}
  $('tkKind').onchange=drawTargets;$('tkTarget').onchange=drawAssessor;$('tkDay').onchange=drawAssessor;drawTargets();
  const saveDuty=async (week,k,target,ms,teacher,slot,startMin,endMin,onlyEmpty=false,knownDuties=null)=>{
   const did=dutyId(year,ms,k,target),record={year,date:Timestamp.fromMillis(ms),week:week.id,kind:k,target,teacher,slot,start:startMin,end:endMin,policy:week.policy};
   if(ms+(endMin+11)*60000<=Date.now())throw Error('Choose a remaining approved period.');
   if(k==='classroom'){
    const fresh=knownDuties??await rows('tikasDuties','week',week.id);
    if(fresh.some(d=>d.id!==did&&d.kind==='classroom'&&d.teacher===teacher&&d.date.toMillis()===ms))throw Error('Teacher already has a classroom assignment on this day.');
   }
   await runTransaction(db,async tx=>{
    const r=ref('tikasDuties',did),[old,score,closure]=await Promise.all([tx.get(r),tx.get(ref('tikasAssessments',did)),tx.get(ref('tikasClosures',year+'_'+ruleDate(ms)))]);
    if(score.exists()||(onlyEmpty&&old.exists()))throw Error('Duty already assigned or submitted. Refresh the plan.');
    if(closure.exists()&&closure.data().closed)throw Error('School closed.');
    if(old.exists()&&expiredDuty(old.data(),Date.now())){
     const prior=old.data();if(prior.teacher===teacher)throw Error('Choose another eligible assessor for a missed duty.');
     const audit=ref('tikasMissedReplacements',did+'_'+prior.teacher),existing=await tx.get(audit);
     if(existing.exists())throw Error('This missed assessor has already been recorded; choose a different replacement.');
     tx.set(audit,{duty:did,year,week:week.id,date:prior.date,kind:k,target,teacher:prior.teacher,replacement:teacher,at:serverTimestamp(),by:uid});
    }
    tx.set(r,record);
   });return record;
  };
  bind('tkAuto',async()=>{
   const plan=planClassroomWeek({year,start,targets:targets('classroom'),slots,teachers,duties,records:assessments,closures});
   const previous=$('tkAutoPanel');if(previous)previous.remove();
   const panel=document.createElement('section');panel.id='tkAutoPanel';panel.className='panel';
   panel.innerHTML='<h3>Review automatic classroom assignments</h3><p>Only unassigned, remaining classroom periods are proposed. Existing duties and submitted scores stay unchanged. Edit selections before saving; blank rows remain unassigned.</p><p>'+plan.filter(r=>r.slot).length+' proposed · '+plan.filter(r=>!r.slot).length+' gaps</p>'+
    plan.map((r,i)=>'<label>'+dateKey(r.date)+' · '+esc(w.sections[r.target])+'<select data-plan="'+i+'"><option value="">'+(r.options.length?'Leave unassigned':'No eligible assessor')+'</option>'+options(r.options.map(p=>({id:p.id,name:lookup(p.teacher)+' · '+clock(p.start)+'–'+clock(p.end)})),r.slot)+'</select></label>').join('')+
    '<p id="tkAutoCount" role="status"></p><button class="go" id="tkAutoSave" data-online-write>Confirm and save proposed assignments</button><button id="tkAutoCancel">Cancel preview</button>';
   $('tkAuto').closest('.toolbar').after(panel);
   const validate=()=>{const seen=new Set();let count=0;for(const el of panel.querySelectorAll('[data-plan]')){if(!el.value)continue;const r=plan[+el.dataset.plan],p=r.options.find(p=>p.id===el.value),key=r.date+'_'+p?.teacher;if(!p||seen.has(key))throw Error('A teacher may assess only one classroom per day. Review duplicate names.');seen.add(key);count++}return count};
   const paint=()=>{try{const n=validate();$('tkAutoCount').textContent=n+' selected · '+(plan.length-n)+' unassigned gaps';$('tkAutoSave').disabled=n===0}catch(e){$('tkAutoCount').textContent=e.message;$('tkAutoSave').disabled=true}};
   panel.onchange=paint;paint();$('tkAutoCancel').onclick=()=>panel.remove();
   bind('tkAutoSave',async()=>{online();const n=validate();if(!n||!confirm('Save '+n+' new classroom duties? Existing duties will not be replaced.'))return;
    const picked=[...panel.querySelectorAll('[data-plan]')].filter(el=>el.value).map(el=>({r:plan[+el.dataset.plan],slot:el.value}));
    const [freshTeachers,freshSlots,freshDuties,freshRecords,freshClosures]=await Promise.all([rows('teachers'),rows('schedule'),rows('tikasDuties','week',id),rows('tikasAssessments','week',id),rows('tikasClosures','year',year)]);
    let saved=0,failed=[];
    for(const {r,slot} of picked){const p=eligibleSlots(freshSlots,freshTeachers,year,dayOf(r.date),r.target,r.date).find(p=>p.id===slot),did=dutyId(year,r.date,'classroom',r.target);
     if(!p||freshDuties.some(d=>d.id===did||(d.kind==='classroom'&&d.teacher===p.teacher&&d.date.toMillis()===r.date))||freshRecords.some(a=>a.id===did||(a.kind==='classroom'&&a.teacher===p.teacher&&a.date.toMillis()===r.date))||freshClosures.some(c=>c.closed&&c.date.toMillis()===r.date)){failed.push(dateKey(r.date)+' '+w.sections[r.target]);continue}
     try{const rec=await saveDuty(w,'classroom',r.target,r.date,p.teacher,p.id,p.start,p.end,true,freshDuties);freshDuties.push({...rec,id:did});saved++}catch(e){console.warn(e);failed.push(dateKey(r.date)+' '+w.sections[r.target])}
    }
    await assignments(start);msg(saved+' new duties saved.'+(failed.length?' '+failed.length+' not saved (changed/ineligible): '+failed.join('; '):'')+' Review remaining gaps.');
   });
  });
  const recovery=()=>{
   const rowsToReview=[0,1,2,3,4].flatMap(i=>KINDS.flatMap(k=>targets(k).map(t=>({date:start+i*DAY,kind:k,target:t.id,name:t.name,id:dutyId(year,start+i*DAY,k,t.id)})))).filter(r=>r.date+DAY<=Date.now()&&!closed(r.date)&&!assessments.some(a=>a.id===r.id));
   const notApproved=rowsToReview.filter(r=>!missing.some(a=>a.id===r.id));
   const summary=complianceRows({duties,records:assessments,replacements,closures});
   const complianceHeaders=['Assessor','Assigned','Submitted','Missed','Pending','Completion % (submitted/finished)'];
   const compliance=summary.map(r=>[lookup(r.teacher),r.assigned,r.submitted,r.missed,r.pending,format(r.submitted+r.missed?100*r.submitted/(r.submitted+r.missed):null)]);
   v.querySelector('.tikas-page').insertAdjacentHTML('beforeend','<section class="panel"><h3>Missed assessment review</h3><p>After a school day ends, approve a missing assessment only with a documented reason. It stays missing, never becomes a score, and counts against the coverage requirement. Review the reason before saving; approvals are permanent.</p><label>Missing assessment<select id="tkMissingTarget"><option value="">Choose missing record</option>'+options(notApproved.map(r=>({id:r.id,name:dateKey(r.date)+' · '+LABEL[r.kind]+' · '+r.name})))+'</select></label><label>Reason<textarea id="tkMissingReason" maxlength="240" placeholder="Document the reason and why no replacement was available."></textarea></label><button id="tkApproveMissing" class="go" data-online-write>Approve documented absence</button><h4>Approved missing assessments</h4>'+table(['Date','Type','Section / area','Reason','Approved by'],missing.map(m=>[dateKey(m.date.toMillis()),LABEL[m.kind],(m.kind==='nook'?w.areas:w.sections)[m.target],m.reason,lookup(m.approvedBy)]))+'</section><section class="panel"><h3>Assessor compliance (selected week)</h3><p>Approved missing days are still missed duties for the original assessor. A replacement does not erase an expired original assignment. Unassigned gaps are not attributed to a teacher.</p>'+table(complianceHeaders,compliance)+'<p>'+rowsToReview.filter(r=>!duties.some(d=>d.id===r.id)).length+' ended, unassigned assessment gaps.</p>'+table(['Date','Section / area','Original missed assessor','Replacement'],replacements.map(r=>[dateKey(r.date.toMillis()),(r.kind==='nook'?w.areas:w.sections)[r.target],lookup(r.teacher),lookup(r.replacement)]))+'<button id="tkComplianceExport">Export compliance and missed review</button></section>');
   bind('tkApproveMissing',async()=>{online();const r=notApproved.find(r=>r.id===$('tkMissingTarget').value),reason=$('tkMissingReason').value.trim();if(!r||!reason)throw Error('Choose a missing assessment and enter a reason.');if(!confirm('Record this permanent approval? No score will be created.'))return;
    await setDoc(ref('tikasMissing',r.id),{year,week:id,date:Timestamp.fromMillis(r.date),kind:r.kind,target:r.target,reason,approvedAt:serverTimestamp(),approvedBy:uid});await assignments(start);msg('Missing assessment approved; no score created.')});
   bind('tkComplianceExport',async()=>exportExcel('TIKAS-compliance.xlsx',[['Assessor compliance',[complianceHeaders,...compliance]],['Approved missing',[['Date','Type','Target','Reason','Approved by'],...missing.map(m=>[dateKey(m.date.toMillis()),LABEL[m.kind],(m.kind==='nook'?w.areas:w.sections)[m.target],m.reason,lookup(m.approvedBy)])]],['Missed replacements',[['Date','Target','Original assessor','Replacement'],...replacements.map(r=>[dateKey(r.date.toMillis()),r.target,lookup(r.teacher),lookup(r.replacement)])]]]));
  };
  recovery();
  const toMin=t=>{const [h,m]=t.split(':').map(Number);return h*60+m};
  bind('tkAssign',async()=>{online();const k=kindFor(),target=targetFor(),ms=msFor(),choice=$('tkAssessor').value;if(!choice||!target)throw Error('Choose an eligible assessor and target.');const p=k==='classroom'?eligibleSlots(slots,teachers,year,dayOf(ms),target,ms).find(x=>x.id===choice):null;if(k==='classroom'&&!p)throw Error('Select an eligible approved teaching period.');const teacher=p?p.teacher:choice,st=p?p.start:toMin($('tkStart').value),en=p?p.end:toMin($('tkEnd').value);if(!Number.isInteger(st)||!Number.isInteger(en)||st>=en||en>1430)throw Error('Select valid times ending by 23:50.');
   const rec=await saveDuty(w,k,target,ms,teacher,p?p.id:'',st,en);
   if($('tkRecurring').checked)await setDoc(ref('tikasTemplates',[year,dayOf(ms),k,target].join('_')),{year,day:dayOf(ms),kind:k,target,teacher,start:st,end:en});
   await assignments(start);msg('Assignment saved.');
  });
  bind('tkRemove',async()=>{online();const k=kindFor(),target=targetFor(),ms=msFor();if(!confirm('Remove this duty and its recurrence? Submitted assessments cannot be removed.'))return;const b=writeBatch(db);b.delete(ref('tikasDuties',dutyId(year,ms,k,target)));b.delete(ref('tikasTemplates',[year,dayOf(ms),k,target].join('_')));await b.commit();await assignments(start);msg('Assignment removed.')});
  bind('tkClosure',async()=>{online();const ms=dateMs($('tkClosureDate').value),reason=$('tkClosureReason').value.trim();if(!isSchoolDay(ms)||!reason||ms<start||ms>=start+5*DAY)throw Error('Choose a weekday in this plan and enter a reason.');await setDoc(ref('tikasClosures',year+'_'+ruleDate(ms)),{year,date:Timestamp.fromMillis(ms),closed:$('tkClosed').checked,reason});await assignments(start);msg('Calendar updated.')});
  const repeat=async week=>{
   const existing=await rows('tikasDuties','week',week.id),weekMs=week.start.toMillis();let n=0,skipped=0;
   for(const t of templates){
    const ms=weekMs+(t.day-1)*DAY,did=dutyId(year,ms,t.kind,t.target);
    if(existing.some(d=>d.id===did))continue;
    if(ms+DAY<=Date.now()||closed(ms)||!(t.target in (t.kind==='nook'?week.areas:week.sections))){skipped++;continue}
    const p=activeTeachers.find(p=>p.id===t.teacher);
    if(!p||(t.kind==='nook'?areas.find(a=>a.id===t.target)?.responsible===p.id:(!Object.hasOwn(p.advisories||{},year)||p.advisories[year]===t.target))){skipped++;continue}
    const slot=t.kind==='classroom'?eligibleSlots(slots,teachers,year,t.day,t.target,ms).find(p=>p.teacher===t.teacher&&p.start===t.start&&p.end===t.end):null;
    if(t.kind==='classroom'&&(!slot||existing.some(d=>d.kind==='classroom'&&d.teacher===t.teacher&&d.date.toMillis()===ms))){skipped++;continue}
    try{const d=await saveDuty(week,t.kind,t.target,ms,t.teacher,slot?.id||'',t.start,t.end,true,existing);existing.push({...d,id:did});n++}catch(e){console.warn(e);skipped++}
   }return [n,skipped];
  };
  bind('tkRepeat',async()=>{online();const [n,skipped]=await repeat(w);await assignments(start);msg(n+' duties applied; '+skipped+' ineligible or closed. Review unassigned rows.')});
  bind('tkFuture',async()=>{online();if(!confirm('Prepare the next four weeks from recurring assignments? Existing duties are not overwritten.'))return;let n=0,skipped=0;for(let i=1;i<=4;i++){const r=await repeat(await create(start+i*7*DAY));n+=r[0];skipped+=r[1]}await assignments(start);msg(n+' duties prepared; '+skipped+' skipped. Review each week.')});
 }
 async function attendanceImport(){
  const {uid,year}=state(),ms=dateMs(dateKey(Date.now())),id=weekId(year,ms);
  const [w,duties,assessments]=await Promise.all([read('tikasWeeks',id),rows('tikasDuties','week',id),rows('tikasAssessments','week',id)]);
  const nowMin=Math.floor((Date.now()-ms)/60000);
  const ready=duties.filter(d=>d.kind==='attendance'&&d.teacher===uid&&d.date.toMillis()===ms&&nowMin>=d.start&&nowMin<=d.end+10&&!assessments.some(a=>a.id===d.id));
  show('Import attendance counts','<p>For today’s assigned attendance duties only. Enter the section ID, enrolled, present and late counts from the SSLG attendance sheet. No learner names are collected. Use CSV or paste four Excel columns.</p>'+table(['Section ID','Section'],ready.map(d=>[d.target,w.sections[d.target]]))+'<label>Paste counts (header required)<textarea id="tkAttendanceRows" placeholder="Section,Enrolled,Present,Late"></textarea></label><button id="tkAttendancePreview">Preview import</button><div id="tkAttendancePreviewRows"></div><label><input type="checkbox" id="tkAttendanceConfirm"> I verified these aggregate figures against the attendance sheet.</label><button id="tkAttendanceSave" class="go" data-online-write disabled>Submit verified counts</button>');
  let validated=[];
  const parse=()=>{
   const lines=$('tkAttendanceRows').value.trim().split(/\r?\n/).filter(x=>x.trim());const split=l=>l.split(l.includes('\t')?'\t':',').map(x=>x.trim());
   if(split(lines.shift()||'').map(x=>x.toLowerCase()).join(',')!=='section,enrolled,present,late')throw Error('Use the exact four column headers shown.');
   const seen=new Set();const result=lines.map(line=>{
    const [target,enrolled,present,late,...extra]=split(line),d=ready.find(d=>d.target===target);
    if(!d||seen.has(target)||extra.length||[enrolled,present,late].some(x=>!/^\d+$/.test(x||'')))throw Error('Invalid or duplicate section/count, or not assigned to this account: '+target);
    seen.add(target);const counts=countsFor('attendance',{enrolled:+enrolled,present:+present,late:+late});return {d,counts};
   });if(!result.length)throw Error('No rows found.');return result;
  };
  $('tkAttendanceRows').oninput=()=>{validated=[];$('tkAttendanceSave').disabled=true;$('tkAttendancePreviewRows').innerHTML=''};
  bind('tkAttendancePreview',async()=>{validated=parse();$('tkAttendancePreviewRows').innerHTML=table(['Section','Enrolled','Present','Late'],validated.map(({d,counts:c})=>[w.sections[d.target],c.enrolled,c.present,c.late]));$('tkAttendanceSave').disabled=false});
  bind('tkAttendanceSave',async()=>{online();if(!$('tkAttendanceConfirm').checked||!validated.length)throw Error('Preview and verify the counts first.');if(!confirm('Submit all verified attendance counts? They are immutable.'))return;
   // Single atomic batch; Firestore limits rules document accesses, so cap a batch at two.
   // Sequential batches show an explicit partial-success count if a later submission is rejected.
   let completed=0;try{for(const {d,counts} of validated){await setDoc(ref('tikasAssessments',d.id),{year,date:d.date,week:d.week,kind:d.kind,target:d.target,teacher:uid,policy:d.policy,ratings:[],counts,at:serverTimestamp()});completed++}}catch(err){await attendanceImport();msg(completed+' submitted before an error. Refresh and import only remaining duties.');return}
   await attendanceImport();msg(completed+' attendance assessments submitted.');
  });
 }
 async function today(){
  const {uid,year,me}=state(),s=await settings();
  if(!s?.enabled){if(me.role!=='officer')return legacyScore();show('My assessments','<p>The administrator has not activated daily assessment for this school year.</p>');return}
  const ms=dateMs(dateKey(Date.now())),[duties,records,closed]=await Promise.all([rows('tikasDuties','teacher',uid),rows('tikasAssessments','teacher',uid),read('tikasClosures',year+'_'+ruleDate(ms))]);
  const upcoming=duties.filter(d=>d.year===year&&d.date.toMillis()>ms&&d.date.toMillis()<=ms+7*DAY).sort((a,b)=>a.date.toMillis()-b.date.toMillis());
  const current=duties.filter(d=>d.year===year&&d.date.toMillis()===ms),prior=duties.filter(d=>d.year===year&&d.date.toMillis()<ms&&d.date.toMillis()>=ms-7*DAY&&!records.some(a=>a.id===d.id));
  const w=await read('tikasWeeks',weekId(year,ms)),name=d=>w?.[d.kind==='nook'?'areas':'sections']?.[d.target]||d.target;
  const minute=Math.floor((Date.now()-ms)/60000);
  const classroomDone=records.some(a=>a.year===year&&a.kind==='classroom'&&a.date.toMillis()===ms);
  const status=d=>records.some(a=>a.id===d.id)?'Submitted':closed?.closed?'School closed':d.kind==='classroom'&&classroomDone?'Daily classroom limit reached':minute<d.start?'Upcoming':minute>d.end+10?'Missed':'Ready to assess';
  show('My assessments','<div class="tikas-hero"><small>'+dateKey(ms)+' · Philippine time</small><h3>'+esc(me.name||'Assessor')+'</h3><p>'+current.filter(d=>status(d)==='Ready to assess').length+' ready · '+current.filter(d=>status(d)==='Submitted').length+' submitted</p></div>'+(!isSchoolDay(ms)||closed?.closed?'<p class="notice">No school assessment today.</p>':'')+current.map(d=>'<section class="panel"><b>'+esc(name(d))+'</b><p>'+LABEL[d.kind]+' · '+clock(d.start)+'–'+clock(d.end)+' · '+status(d)+'</p>'+(status(d)==='Ready to assess'?'<button class="go" data-assess="'+esc(d.id)+'">Start assessment</button>':'')+'</section>').join('')+(!current.length?'<p>No assigned assessment today. Contact your administrator if a duty is missing.</p>':'')+(prior.length?'<p class="notice">'+prior.length+' previous duty/duties have no submission in the last seven days. Check with your administrator (closures may apply).</p>':'')+(upcoming.length?'<h3>Upcoming duties</h3>'+upcoming.map(d=>'<p>'+dateKey(d.date.toMillis())+' · '+LABEL[d.kind]+' · '+clock(d.start)+'–'+clock(d.end)+'</p>').join(''):'')+'<button id="tkRefresh">Refresh assignments and notifications</button>');
  bind('tkRefresh',today);
  v.querySelectorAll('[data-assess]').forEach(b=>b.onclick=()=>form(current.find(d=>d.id===b.dataset.assess),name(current.find(d=>d.id===b.dataset.assess))).catch(e=>msg(e.message)));
 }
 async function form(d,name){
  const {uid,year}=state(),p=await read('tikasPolicies',d.policy),r=p[d.kind],ratings=r?r.criteria.map(()=>null):[];
  const countFields=d.kind==='classroom'?[['present','Learners present',''],['uniform','Not wearing proper uniform',0],['id','Not wearing ID',0],['uniformExempt','Exempt from uniform requirement',0],['idExempt','Exempt from ID requirement',0]]:d.kind==='attendance'?[['enrolled','Learners enrolled',''],['present','Learners present',''],['late','Learners late',0]]:[];
  show('Quick assessment','<p><b>'+esc(name)+'</b> · '+LABEL[d.kind]+' · '+dateKey(d.date.toMillis())+'</p>'+(r?r.criteria.map((c,i)=>'<section class="criterion-card"><h3>'+esc(c.name)+' · '+c.weight+'%</h3><div class="rating-grid">'+Array.from({length:r.step===1?9:5},(_,j)=>2+j*r.step).map(n=>'<button data-rate="'+i+':'+n+'" aria-pressed="false">'+n/2+'</button>').join('')+(c.na?'<button data-rate="'+i+':0" aria-pressed="false">N/A</button>':'')+'</div><p id="tkDesc'+i+'" class="muted">Choose the observed condition.</p><details><summary>Rating guide</summary><ol>'+c.descriptions.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ol></details></section>').join(''):'')+(countFields.length?'<section class="panel"><h3>Aggregate learner counts</h3><div class="tikas-fields">'+countFields.map(([key,label,value])=>'<label>'+label+'<input data-count="'+key+'" type="number" min="0" max="2000" inputmode="numeric" value="'+value+'"></label>').join('')+'</div><label><input type="checkbox" id="tkCountConfirm"> I checked these counts, including any zeros.</label></section>':'')+'<p id="tkScore" class="notice" aria-live="polite">Complete the assessment.</p><button id="tkSubmit" class="go" data-online-write>Submit assessment</button><button id="tkBack">Back</button>');
  const refresh=()=>{if(r&&ratings.every(x=>x!==null)){try{const s=calculate(r,ratings);$('tkScore').textContent=format(s.rating)+' / 5 · '+format(s.percent)+'%'}catch(e){$('tkScore').textContent=e.message}}};
  v.querySelectorAll('[data-rate]').forEach(b=>b.onclick=()=>{const [i,n]=b.dataset.rate.split(':').map(Number);ratings[i]=n;v.querySelectorAll('[data-rate^="'+i+':"]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));$('tkDesc'+i).textContent=n===0?'Not applicable':n%2===0?r.criteria[i].descriptions[n/2-1]:r.criteria[i].descriptions[Math.floor(n/2)-1]+' / '+r.criteria[i].descriptions[Math.floor(n/2)];refresh()});
  bind('tkBack',today);bind('tkSubmit',async()=>{online();if(r)calculate(r,ratings);const counts={};for(const e of v.querySelectorAll('[data-count]')){if(e.value==='')throw Error('Enter every count.');counts[e.dataset.count]=+e.value}countsFor(d.kind,counts);
   if(countFields.length&&!$('tkCountConfirm').checked)throw Error('Confirm the learner counts.');if(!confirm('Submit this assessment? It cannot be edited afterwards.'))return;
   const record={year,date:d.date,week:d.week,kind:d.kind,target:d.target,teacher:uid,policy:d.policy,ratings,counts,at:serverTimestamp()};
   const b=writeBatch(db);b.set(ref('tikasAssessments',d.id),record);if(d.kind==='classroom')b.set(ref('tikasTeacherDays',lockId(year,d.date.toMillis(),uid)),{assessment:d.id,teacher:uid});await b.commit();await today();msg('Assessment submitted successfully.');
  });
 }
 async function reports(selected=Date.now(),mode='week',teacher='',targetYear=state().year){
  const {years}=state(),year=targetYear;
  const start=mode==='day'?dateMs(dateKey(selected)):mode==='month'?dateMs(dateKey(selected).slice(0,7)+'-01'):weekStart(selected);
  const end=mode==='day'?start+DAY:mode==='week'?start+7*DAY:(()=>{const d=new Date(start+28800000);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)-28800000})();
  const [allRecords,teachers,weeks,pols]=await Promise.all([getDocs(query(collection(db,'tikasAssessments'),where('date','>=',Timestamp.fromMillis(start)),where('date','<',Timestamp.fromMillis(end)))).then(s=>s.docs.map(d=>({...d.data(),id:d.id}))),rows('teachers'),rows('tikasWeeks','year',year),rows('tikasPolicies','year',year)]);
  const policies=new Map(pols.map(p=>[p.id,p])),weekMap=new Map(weeks.map(w=>[w.id,w]));
  const records=allRecords.filter(r=>r.year===year&&r.date.toMillis()>=start&&(mode==='month'?dateKey(r.date.toMillis()).slice(0,7)===dateKey(start).slice(0,7):r.date.toMillis()<end)&&(!teacher||r.teacher===teacher));
  const teacherName=id=>teachers.find(t=>t.id===id)?.name||id;
  const targetName=r=>weekMap.get(r.week)?.[r.kind==='nook'?'areas':'sections']?.[r.target]||r.target;
  const reportRows=records.map(r=>{const p=policies.get(r.policy),m=assessmentMetrics(r,p),rub=p[r.kind],score=rub?calculate(rub,r.ratings):null;return [dateKey(r.date.toMillis()),teacherName(r.teacher),LABEL[r.kind],targetName(r),score?format(score.rating):'—',score?format(score.percent):'—',...COMPONENTS.map(k=>format(m[k])),rub?rub.criteria.map((c,i)=>c.name+' ('+c.weight+'%): '+(r.ratings[i]?r.ratings[i]/2:'N/A')).join('; '):'',Object.entries(r.counts).map(([k,v])=>k+': '+v).join('; ')]});
  const headers=['Date','Assessor','Type','Section / area','Rating /5','Rubric %',...COMPONENTS.map(k=>LABEL[k]+' %'),'Criterion detail','Learner counts'];
  const groups=new Map();for(const r of records){const key=r.teacher;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r)}
  const summary=[...groups].map(([key,rr])=>[teacherName(key),rr.length,...COMPONENTS.map(k=>format(mean(rr.map(r=>assessmentMetrics(r,policies.get(r.policy))[k]).filter(x=>x!=null))))]);
  const summaryHeaders=['Assessor','Submissions',...COMPONENTS.map(k=>LABEL[k]+' % average')];
  const targetGroups=new Map();for(const r of records){const key=(r.kind==='nook'?'area:':'section:')+r.target;if(!targetGroups.has(key))targetGroups.set(key,[]);targetGroups.get(key).push(r)}
  const targetSummary=[...targetGroups.values()].map(rr=>[targetName(rr[0]),rr.length,...[...COMPONENTS,'nook'].map(k=>format(mean(rr.map(r=>assessmentMetrics(r,policies.get(r.policy))[k]).filter(x=>x!=null))))]);
  const targetHeaders=['Section / area','Submissions',...[...COMPONENTS,'nook'].map(k=>LABEL[k]+' % average')];
  show('Tabulations','<div class="toolbar"><label>School year<select id="tkReportYear">'+options(years.map(y=>({id:y.id,name:y.label||y.id})),year)+'</select></label><label>Period<select id="tkMode">'+['day','week','month'].map(k=>'<option '+(k===mode?'selected':'')+'>'+k+'</option>').join('')+'</select></label><label>Date'+dateInput('tkReportDate',selected)+'</label><label>Assessor<select id="tkTeacher"><option value="">All assessors</option>'+options(teachers.map(t=>({id:t.id,name:t.name||t.id})),teacher)+'</select></label></div><button id="tkLoadReport">Apply filter</button><div class="toolbar"><button id="tkExcel">Export Excel</button><button id="tkPrint">Print tabulation</button></div><h3>General section / area summary</h3>'+table(targetHeaders,targetSummary)+'<h3>Per-assessor summary</h3>'+table(summaryHeaders,summary)+'<h3>General assessment records</h3>'+table(headers,reportRows)+'<p>Missing values are shown as —, not zero. Historical rubrics are retained. Weekly award eligibility is checked separately.</p>');
  bind('tkLoadReport',async()=>reports(dateMs($('tkReportDate').value),$('tkMode').value,$('tkTeacher').value,$('tkReportYear').value));
  bind('tkPrint',async()=>window.print());bind('tkExcel',async()=>exportExcel('TIKAS-tabulations.xlsx',[['General',[headers,...reportRows]],['Per assessor',[summaryHeaders,...summary]],['By section or area',[targetHeaders,...targetSummary]]]));
 }
 async function exportExcel(name,sheets){
  const {XLSX,book}=await buildExcelWorkbook(sheets);
  XLSX.writeFile(book,name);
 }
 async function recognition(selected=Date.now(),targetYear=state().year){
  const {uid,me,years}=state(),year=targetYear,start=weekStart(selected),id=weekId(year,start);
  const [w,published]=await Promise.all([read('tikasWeeks',id),read('tikasRecognition',id)]);
  let awards=published?.awards;
  if(!awards&&me.role==='admin'&&w){
   const [records,closures,p,approvedMissing]=await Promise.all([rows('tikasAssessments','week',id),rows('tikasClosures','year',year),read('tikasPolicies',w.policy),rows('tikasMissing','week',id)]);
   const days=[0,1,2,3,4].map(i=>start+i*DAY).filter(ms=>!closures.some(c=>c.closed&&c.date.toMillis()===ms));
   const policies=new Map([[p.id,p]]);awards=Object.fromEntries(Object.keys(AWARDS).map(k=>[k,weeklyRank({targets:asTargets(k==='nook'?w.areas:w.sections).filter(t=>k!=='nook'||w.nookTargets.includes(t.id)),days,records,policies,weights:p.weights,award:k,minimumCoverage:w.minimumCoverage??100,approvedMissing}).map(r=>({id:r.id,name:r.name,rank:r.rank,percent:r.percent,complete:r.complete,assessed:r.assessed,required:r.required,coverage:r.coverage,approvedDays:r.approvedDays,unapprovedDays:r.unapprovedDays}))]));
  }
  show('Weekly recognition','<div class="toolbar"><label>School year<select id="tkAwardYear">'+options(years.map(y=>({id:y.id,name:y.label||y.id})),year)+'</select></label><label>Week containing '+dateInput('tkAwardDate',selected)+'</label><button id="tkAwardLoad">Open week</button></div><p class="notice">'+(published?'Official recognition · published and locked':awards?'Provisional rankings · '+(w.minimumCoverage??100)+'% minimum coverage; every missing day requires approval. Missing scores are never zero. Unresolved ties remain joint.':'No published recognition for this week.')+'</p>'+(awards?Object.keys(AWARDS).map(k=>'<section class="panel"><h3>'+AWARDS[k]+'</h3>'+table(['Rank','Section / area','Percentage','Coverage','Approved missing days','Status'],awards[k].map(r=>[r.rank??'—',r.name,format(r.percent),r.required==null?'—':r.assessed+'/'+r.required+' ('+format(r.coverage)+'%)',r.approvedDays??'—',r.complete?'Eligible':r.unapprovedDays?'Missing approval / invalid metric':'Insufficient coverage']))+'</section>').join(''):'')+(awards?'<div class="toolbar"><button id="tkAwardExport">Export recognition</button><button id="tkAwardPrint">Print results</button></div>':'')+(published?'<section class="panel"><h3>Recognition certificates</h3><label>Award / recipient<select id="tkCertificate">'+Object.keys(AWARDS).flatMap(k=>awards[k].filter(r=>r.rank===1).map(r=>'<option value="'+esc(k+':'+r.id)+'">'+esc(AWARDS[k]+' — '+r.name)+'</option>')).join('')+'</select></label><button id="tkCertPrint">Print certificate</button></section>':'')+(awards&&!published&&me.role==='admin'?'<label><input type="checkbox" id="tkVerifyAwards"> I reviewed completeness, eligibility and any unresolved joint winners.</label><button id="tkFinalize" class="go" data-online-write>Finalize and publish recognition</button>':''));
  bind('tkAwardLoad',async()=>recognition(dateMs($('tkAwardDate').value),$('tkAwardYear').value));
  if(awards){bind('tkAwardExport',async()=>exportExcel('TIKAS-recognition.xlsx',Object.keys(AWARDS).map(k=>[k,[['Award','Rank','Recipient','Percentage','Eligible','Assessed days','Required days','Coverage %','Approved missing days','Unapproved missing days'],...awards[k].map(r=>[AWARDS[k],r.rank,r.name,r.percent,r.complete,r.assessed??null,r.required??null,r.coverage??null,r.approvedDays??null,r.unapprovedDays??null])]])));bind('tkAwardPrint',async()=>window.print())}
  if($('tkFinalize'))bind('tkFinalize',async()=>{online();if(Date.now()<start+5*DAY)throw Error('Recognition can be finalized only after Friday.');if(!$('tkVerifyAwards').checked)throw Error('Confirm the review first.');if(!Object.values(awards).some(rr=>rr.some(r=>r.rank===1)))throw Error('No eligible winners.');if(!confirm('Publish immutable recognition records? Unresolved ties will be joint winners.'))return;await setDoc(ref('tikasRecognition',id),{year,week:id,policy:w.policy,awards,publishedAt:serverTimestamp(),publishedBy:uid});await recognition(selected,year)});
  if($('tkCertPrint'))bind('tkCertPrint',async()=>{const [kind,target]=$('tkCertificate').value.split(':');const r=awards[kind]?.find(r=>r.id===target&&r.rank===1);if(!r)throw Error('No eligible recipient.');const print=document.createElement('section');print.id='tikasCertificate';print.innerHTML='<h2>Lanting Region National High School</h2><p>Project TIKAS · An SSLG Initiative</p><h1>Certificate of Recognition</h1><p>Presented to</p><h2>'+esc(r.name)+'</h2><p>for receiving the award</p><h2>'+esc(AWARDS[kind])+'</h2><p>Week of '+dateKey(start)+' · '+format(r.percent)+'%</p><p class="signature">________________________<br>School authorized signatory</p>';document.body.append(print);try{window.print()}finally{print.remove()}});
 }
 return {today,policyEditor,areaAdmin,assignments,reports,recognition};
}
