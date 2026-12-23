import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSlots,toggleSlot,gridRows,activeAt,mondayStart,nextMonday} from '../schedule-model.js';
const names=['Section A','Section B'];
const s={day:1,start:450,end:510,section:names[0]};
test('click inserts, changes, removes selected section',()=>{
 let slots=toggleSlot([],1,450,510,names[0]);assert.deepEqual(slots,[s]);
 slots=toggleSlot(slots,1,450,510,names[1]);assert.equal(slots[0].section,names[1]);
 assert.deepEqual(toggleSlot(slots,1,450,510,names[1]),[]);
});
test('reject overlapping, invalid time, invalid day, unknown section, >50',()=>{
 for(const list of [[s,{...s,start:500,end:540}],[{...s,end:440}],[{...s,day:6}],[{...s,section:'fake'}],Array(51).fill(s)])assert.throws(()=>validateSlots(list,names));
 assert.equal(validateSlots([s,{...s,start:510,end:570}],names).length,2);
});
test('same times on different days and custom times valid',()=>{
 assert.equal(validateSlots([s,{...s,day:2}],names).length,2);
 assert.ok(gridRows([{...s,start:470,end:520}]).some(([a,b])=>a===470&&b===520));
});
test('Philippine midnight Monday boundary and exclusive expiration',()=>{
 const sunday=Date.parse('2026-12-27T15:59:59Z'),boundary=Date.parse('2026-12-27T16:00:00Z');
 assert.equal(nextMonday(sunday),boundary);
 assert.equal(mondayStart(boundary),boundary);
 const ts=ms=>({toMillis:()=>ms});
 assert.ok(activeAt({},sunday));assert.ok(activeAt({activeUntil:ts(boundary)},sunday));
 assert.ok(!activeAt({activeUntil:ts(boundary)},boundary));
 assert.ok(!activeAt({activeFrom:ts(boundary)},sunday));assert.ok(activeAt({activeFrom:ts(boundary)},boundary));
});
