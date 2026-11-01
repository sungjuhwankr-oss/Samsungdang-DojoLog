import assert from 'node:assert/strict';
import test from 'node:test';
import {KATAS, type Kata} from '../app/data';
import type {DojoLog} from '../app/backup';
import {kataLessonHistory,qualifyingDetailedLessons} from '../app/lesson-history';

const candidate=KATAS.find(k=>k.name==='정면타 1교')!;
const other=KATAS.find(k=>k.name==='정면타 3교')!;
const lesson=(session:number,katas:Kata[],options:Partial<DojoLog>={}):DojoLog=>({
  id:`log-${session}`,date:`2026-10-${String(Math.min(session,28)).padStart(2,'0')}`,
  session,status:'완료',recordType:'detailed',participants:[7],katas,note:'',createdAt:'2026-10-01T00:00:00.000Z',...options,
});

test('counts distinct qualifying detailed sessions, excluding cancellation, session-only and empty journal',()=>{
  const logs=[lesson(1,[candidate,candidate]),lesson(2,[other],{recordType:'sessionOnly'}),lesson(3,[candidate],{status:'취소',session:undefined}),lesson(4,[])];
  assert.deepEqual(qualifyingDetailedLessons(logs).map(log=>log.session),[1]);
  const result=kataLessonHistory(candidate,logs);
  assert.equal(result.status,'known');
  assert.equal(result.lifetimeUses,1);
  assert.equal(result.latestTenUses,1);
  assert.equal(result.lastUsedSession,1);
  assert.equal(result.detailedSessionsSinceLastUse,0);
  assert.equal(result.eligibleOpportunities,1);
});

test('latest ten is ten completed detailed journals, not ten uses or all sessions',()=>{
  const logs=Array.from({length:12},(_,index)=>lesson(index+1,index<3?[candidate]:[other]));
  const original=JSON.stringify(logs);
  const result=kataLessonHistory(candidate,logs);
  assert.equal(result.lifetimeUses,3);
  assert.equal(result.latestTenUses,1);
  assert.equal(result.lastUsedSession,3);
  assert.equal(result.detailedSessionsSinceLastUse,9);
  assert.equal(JSON.stringify(logs),original);
});

test('editing or deleting a journal recomputes counts without extra sessions',()=>{
  const logs=[lesson(1,[candidate]),lesson(2,[candidate])];
  assert.equal(kataLessonHistory(candidate,logs).lifetimeUses,2);
  const edited=[logs[0],{...logs[1],katas:[other]}];
  assert.equal(kataLessonHistory(candidate,edited).lifetimeUses,1);
  assert.equal(kataLessonHistory(candidate,edited.slice(1)).lifetimeUses,0);
});

test('unknown canonical IDs matching a name are not guessed into a zero count',()=>{
  const missing={...candidate,id:'unknown-legacy-kata-id'};
  const result=kataLessonHistory(candidate,[lesson(1,[missing])]);
  assert.equal(result.status,'ambiguous');
  assert.equal(result.latestTenUses,null);
  assert.equal(result.lifetimeUses,null);
});

test('empty history and unavailable opportunity denominator show unknown rather than fabricated precision',()=>{
  assert.equal(kataLessonHistory(candidate,[]).status,'insufficient');
  assert.equal(kataLessonHistory(candidate,[]).latestTenUses,null);
  assert.equal(kataLessonHistory(candidate,[lesson(1,[other],{participants:[]})]).eligibleOpportunities,null);
  const special=KATAS.find(k=>k.name==='장 뺏기 사방던지기')!;
  assert.equal(kataLessonHistory(special,[lesson(1,[special])]).eligibleOpportunities,null);
});

test('canonical identity remains authoritative if old saved display text changed',()=>{
  const previous={...candidate,name:'예전 표기'};
  const result=kataLessonHistory(candidate,[lesson(1,[previous])]);
  assert.equal(result.status,'known');
  assert.equal(result.lifetimeUses,1);
});

test('manual out-of-grade teaching does not invent a historical eligible denominator',()=>{
  const override=lesson(1,[candidate],{participants:[9]});
  const history=kataLessonHistory(candidate,[override]);
  assert.equal(history.status,'known');
  assert.equal(history.lifetimeUses,1);
  assert.equal(history.eligibleOpportunities,null);
});
