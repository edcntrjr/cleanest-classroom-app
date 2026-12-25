import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultRubric,validateRubric,validateRatings,scorePercent,rubricIdAt,scoreRubric} from '../rubric-model.js';
test('legacy default exactly matches original equal-weight 5 point scoring with N/A',()=>{
 const r=defaultRubric();assert.equal(scorePercent(r,[4,4,4,4,4,0,0]),80);
 assert.equal(scorePercent(r,[5,4,3,2,1,0,5]),(20/6)*20);
 assert.throws(()=>scorePercent(r,[0,4,4,4,4,0,0]));
});
test('custom maxima and weights normalize and N/A excludes its weight',()=>{
 const r=validateRubric({title:'Test',criteria:[{name:'Floor',max:10,weight:3,na:false},{name:'Board',max:5,weight:1,na:true},{name:'CR',max:3,weight:8,na:true}],labels:defaultRubric().labels});
 assert.equal(scorePercent(r,[8,5,0]),85);
 assert.throws(()=>scorePercent(r,[11,5,0]));assert.throws(()=>scorePercent(r,[0,0,0]));
 const sparse=[];sparse[2]=1;assert.throws(()=>validateRatings(r,sparse));
 assert.throws(()=>validateRatings(r,[1,2]));
});
test('rubric validation caps criteria, maxima, weights and duplicate names',()=>{
 const r=defaultRubric();assert.deepEqual(validateRubric(r),r);
 for(const invalid of [{...r,title:''},{...r,criteria:[]},{...r,criteria:Array(13).fill(r.criteria[0])},{...r,criteria:[{...r.criteria[0],max:11}]},{...r,criteria:[{...r.criteria[0],weight:0}]},{...r,criteria:[r.criteria[0],r.criteria[0]]},{...r,labels:[]}])assert.throws(()=>validateRubric(invalid));
});
test('scheduled version takes effect only at exact boundary; historical versions never reinterpreted',()=>{
 const pointer={currentId:'old',nextId:'new',switchAt:{toMillis:()=>100}};
 assert.equal(rubricIdAt(pointer,99),'old');assert.equal(rubricIdAt(pointer,100),'new');assert.equal(rubricIdAt(null,100),'');
 const old=defaultRubric(),newer={...old,criteria:[{name:'Different',max:10,weight:2,na:false}]},versions=new Map([['old',old],['new',newer]]);
 assert.equal(scorePercent(scoreRubric({rubricId:'old'},versions),[4,4,4,4,4,0,0]),80);
 assert.equal(scorePercent(scoreRubric({rubricId:'new'},versions),[4]),40);
 assert.equal(scorePercent(scoreRubric({},versions),[4,4,4,4,4,0,0]),80);
 assert.throws(()=>scoreRubric({rubricId:'missing'},versions));
});
