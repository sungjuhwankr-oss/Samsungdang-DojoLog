import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {RECOMMENDATION_KATAS} from '../app/data';
import type {DojoLog} from '../app/backup';
import {LessonHistoryHints} from '../app/lesson-history-hints';
import {allocateLessonSlots} from '../app/lesson-slots';
import {EMPTY_SPECIAL_KATA_OPTIONS} from '../app/recommendation';

const slot=allocateLessonSlots([7],5,EMPTY_SPECIAL_KATA_OPTIONS).slots[0];
const seventh=RECOMMENDATION_KATAS.find(k=>k.grade===7&&k.name==='정면타 1교')!;
const fifth=RECOMMENDATION_KATAS.find(k=>k.grade===5)!;
const logs:DojoLog[]=Array.from({length:3},(_,index)=>({
  id:`log-${index}`,session:1020+index,date:`2026-11-0${index+1}`,
  status:'완료',recordType:'detailed',participants:[7],katas:[seventh],
  note:'',createdAt:'2026-11-01T00:00:00.000Z',
}));
const html=(kata=seventh,source=logs)=>renderToStaticMarkup(createElement(LessonHistoryHints,{
  kata,slot,logs:source,selectedIds:[kata.id],onReplace:()=>{},
}));

test('Phase 5A planning view renders recent ten, lifetime, last date and repeat notice',()=>{
  const markup=html();
  assert.match(markup,/배정 범위: 7/);
  assert.match(markup,/최근 10회 3회/);
  assert.match(markup,/누적 3회/);
  assert.match(markup,/마지막 1022차/);
  assert.match(markup,/반복 주의/);
  assert.match(markup,/동일 범위 대체 추천/);
  assert.match(markup,/<button/);
});

test('missing history is explicitly insufficient, not an invented zero',()=>{
  const markup=html(seventh,[]);
  assert.match(markup,/기록 부족/);
  assert.doesNotMatch(markup,/최근 10회 0회/);
});

test('manual outside-slot replacement stays visible and informational',()=>{
  const markup=html(fifth,[]);
  assert.match(markup,/범위 외 수동 선택/);
  assert.match(markup,/배정 범위: 7/);
});
