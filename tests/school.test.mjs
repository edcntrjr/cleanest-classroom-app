import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validYear,requestKey,recordYear,validateSection,parseDelimited,parseTime,parseScheduleRows} from '../school-model.js';
const teachers=[{id:'uid1',email:'test@example.com'}], sections=[{id:'onyx',name:'Onyx',grade:'8',archived:false},{id:'old',name:'Old',grade:'8',archived:true}];
test('school year keys separate legacy and annual requests',()=>{
 assert.equal(validYear('2026-2027'),true);assert.equal(validYear('2026-2028'),false);
 assert.equal(requestKey('legacy','abc'),'abc');assert.notEqual(requestKey('2026-2027','abc'),requestKey('2027-2028','abc'));assert.equal(recordYear({}),'legacy');
});
test('section validation allows same name in different grades but rejects duplicates and archived duplicates',()=>{
 assert.deepEqual(validateSection(' Onyx ','9',sections),{name:'Onyx',grade:'9'});
 assert.throws(()=>validateSection('onyx','8',sections));assert.throws(()=>validateSection('Old','8',sections));assert.throws(()=>validateSection('Name','1',sections));
 assert.deepEqual(validateSection('New','8',sections,'onyx'),{name:'New',grade:'8'});
});
test('CSV quoted fields, tabs and Excel time representations',()=>{
 assert.deepEqual(parseDelimited('Teacher,Section\r\n"Last, First",Onyx'),[['Teacher','Section'],['Last, First','Onyx']]);
 assert.deepEqual(parseDelimited('Grade\tSection\n8\tOnyx'),[['Grade','Section'],['8','Onyx']]);
 assert.equal(parseTime('1:30 PM'),810);assert.equal(parseTime(0.5),720);assert.throws(()=>parseTime('25:00'));assert.throws(()=>parseDelimited('"unclosed'));
});
test('bulk schedule grouping, rejects unknown teacher/section, archived, overlaps and missing column',()=>{
 const rows=parseDelimited('Teacher,Section,Day,Start,End\ntest@example.com,Grade 8 – Onyx,Monday,07:30,08:30\nuid1,onyx,Tue,8:30 AM,9:30 AM');
 const v=parseScheduleRows(rows,teachers,sections);assert.equal(v.errors.length,0);assert.equal(v.groups[0].slots.length,2);assert.equal(v.groups[0].slots[0].section,'onyx');
 const invalid=parseScheduleRows([...rows,['fake','onyx','Wed','07:30','08:30'],['uid1','old','Thu','07:30','08:30'],['uid1','onyx','Mon','08:00','09:00']],teachers,sections);
 assert.equal(invalid.errors.length,3);assert.throws(()=>parseScheduleRows([['Teacher'],['uid1']],teachers,sections));
});
test('Excel XLSX library reads real workbook times without network',async()=>{
 const XLSX=await import('../vendor/xlsx.js');
 const book=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet([['Teacher','Section','Day','Start','End'],['uid1','onyx','Mon',0.3125,0.3541666666667]]);
 XLSX.utils.book_append_sheet(book,sheet,'Schedule');const bytes=XLSX.write(book,{type:'array',bookType:'xlsx'});
 const parsed=XLSX.read(bytes,{type:'array'});const rows=XLSX.utils.sheet_to_json(parsed.Sheets.Schedule,{header:1,raw:true});const v=parseScheduleRows(rows,teachers,sections);assert.deepEqual(v.errors,[]);assert.equal(v.groups[0].slots[0].start,450);assert.equal(v.groups[0].slots[0].end,510);
});
