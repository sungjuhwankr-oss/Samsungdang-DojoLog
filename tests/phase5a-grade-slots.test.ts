import assert from 'node:assert/strict';
import test from 'node:test';
import {type Grade} from '../app/data';
import type {DojoLog} from '../app/backup';
import {allocateLessonSlots,recommendLessonPlanV2} from '../app/lesson-slots';
import {EMPTY_SPECIAL_KATA_OPTIONS, type SpecialKataOptions} from '../app/recommendation';

const options=(partial:Partial<SpecialKataOptions>={}):SpecialKataOptions=>
  ({...EMPTY_SPECIAL_KATA_OPTIONS,...partial});
const labels=(grades:Grade[],count=5,special=options())=>
  allocateLessonSlots(grades,count,special).slots.map(slot=>slot.label);

test('5A-01 pinned two-grade weekday examples are exact fixed grade slots',()=>{
  assert.deepEqual(labels([8,2]),['8','7','3','2','1']);
  assert.deepEqual(labels([7,1]),['9~8','7','6','2','1']);
  assert.deepEqual(labels([6,3]),['8~7','6','5','3','2']);
  assert.deepEqual(labels([2,8]),labels([8,2]));
});

test('5A-01 pinned three-grade weekday and Saturday examples are exact',()=>{
  assert.deepEqual(labels([8,5,2]),['8','7','5','2','1']);
  assert.deepEqual(labels([7,3,1]),['7','6','3','2','1']);
  assert.deepEqual(labels([6,5,4]),['7','6','5','4','3']);
  assert.deepEqual(labels([6,3],7),['8~7','6','5','4','3','2','1']);
});

test('each combined range consumes one slot and every grade has an anchor',()=>{
  const output=allocateLessonSlots([9,7,5,2],5,options());
  assert.equal(output.status,'ok');
  assert.equal(output.slots.length,5);
  for(const grade of [9,7,5,2])assert.ok(output.slots.some(slot=>slot.grades.includes(grade as 9|7|5|2)));
  assert.equal(allocateLessonSlots([7,7,2],5,options()).slots.length,5);
});

test('ungraded and ninth-grade-only use approved beginner-safe pools at 5 and 7',()=>{
  for(const grade of ['ungraded',9] as const)for(const count of [5,7]){
    const result=recommendLessonPlanV2([grade],count,[],options());
    assert.equal(result.status,'ok',result.message);
    assert.equal(result.entries.length,count);
    assert.equal(new Set(result.entries.map(item=>item.kata.id)).size,count);
    assert.ok(result.entries.every(item=>item.slot.kind==='beginner-safe'||item.slot.grades.every(g=>g>=8)));
  }
});

test('special option reservations never increase the total count or create a grade anchor',()=>{
  const result=recommendLessonPlanV2([7,2],5,[],options({swordKnife:true,staff:true}));
  assert.equal(result.status,'ok',result.message);
  assert.equal(result.generalCapacity,3);
  assert.equal(result.entries.length,5);
  assert.deepEqual(result.entries.slice(3).map(item=>item.slot.label),['검/단도','장']);
  const noGrade=recommendLessonPlanV2([],5,[],options({twoPerson:true}));
  assert.equal(noGrade.status,'conflict');
  assert.equal(noGrade.entries.length,0);
});

test('too many stages for general capacity is a visible conflict, never an omitted grade',()=>{
  const result=recommendLessonPlanV2([7,5,2],5,[],options({twoPerson:true,swordKnife:true,staff:true}));
  assert.equal(result.status,'conflict');
  assert.equal(result.generalCapacity,2);
  assert.equal(result.entries.length,0);
  assert.match(result.message,/반영할 수 없습니다/);
  const overflow=recommendLessonPlanV2(['ungraded',9,8,7,6,5],5,[],options());
  assert.equal(overflow.status,'conflict');
});

test('history changes the concrete kata within each fixed grade slot, not the slots',()=>{
  const initial=recommendLessonPlanV2([8,2],5,[],options());
  assert.equal(initial.status,'ok');
  const first=initial.entries[0].kata;
  const logs:DojoLog[]=Array.from({length:5},(_,i)=>({
    id:`s-${i}`,session:1100+i,date:`2026-11-0${i+1}`,status:'완료',
    recordType:'detailed',participants:[8,2],katas:[first],
    note:'',createdAt:'2026-11-01T00:00:00.000Z',
  }));
  const next=recommendLessonPlanV2([8,2],5,logs,options());
  assert.equal(next.status,'ok',next.message);
  assert.deepEqual(next.slots.map(slot=>slot.label),initial.slots.map(slot=>slot.label));
  assert.notEqual(next.entries[0].kata.id,first.id);
  assert.equal(new Set(next.entries.map(entry=>entry.kata.id)).size,5);
});

test('shortage is explicit when manually requesting more distinct beginner kata than the eligible pool',()=>{
  const result=recommendLessonPlanV2([9],10,[],options());
  assert.equal(result.status,'shortage');
  assert.ok(result.entries.length<10);
  assert.match(result.message,/부족/);
});

test('all 5/7 participant-stage and special-option combinations either cover every stage or declare a conflict',()=>{
  const all:Grade[]=['ungraded',9,8,7,6,5,4,3,2,1];
  for(let mask=1;mask<(1<<all.length);mask++){
    const participating=all.filter((_,index)=>Boolean(mask&(1<<index)));
    for(const count of [5,7])for(let bits=0;bits<8;bits++){
      const special=options({twoPerson:Boolean(bits&1),swordKnife:Boolean(bits&2),staff:Boolean(bits&4)});
      const result=recommendLessonPlanV2(participating,count,[],special);
      const expectedConflict=participating.length>result.generalCapacity;
      assert.equal(result.status,expectedConflict?'conflict':'ok',
        `participant=${participating}, total=${count}, specials=${bits}: ${result.message}`);
      if(expectedConflict){assert.equal(result.entries.length,0);continue}
      assert.equal(result.entries.length,count);
      assert.equal(new Set(result.entries.map(entry=>entry.kata.id)).size,count);
      for(const stage of participating){
        assert.ok(result.slots.some(slot=>stage==='ungraded'
          ?slot.grades.includes(9):slot.grades.includes(stage)),
          `missing general anchor: ${participating}, ${stage}`);
      }
      if(participating.length===1&&(participating[0]===9||participating[0]==='ungraded'))
        assert.ok(result.entries.filter(entry=>entry.slot.kind!=='special')
          .every(entry=>entry.slot.kind==='beginner-safe'||entry.slot.grades.every(grade=>grade>=8)));
    }
  }
});
