'use client';

import type {DojoLog} from './backup';
import type {Kata} from './data';
import {kataLessonHistory} from './lesson-history';
import {candidatesInGradeSlot,type GradeSlot} from './lesson-slots';

export function LessonHistoryHints({kata,slot,logs,selectedIds,onReplace}:{
  kata:Kata;
  slot:GradeSlot|null;
  logs:DojoLog[];
  selectedIds:string[];
  onReplace:(id:string)=>void;
}){
  const history=kataLessonHistory(kata,logs);
  const recent=history.status==='known'&&history.latestTenUses!==null;
  const notice=recent&&((history.latestTenUses??0)>=3
    ||(history.detailedSessionsSinceLastUse!==null&&history.detailedSessionsSinceLastUse<=1));
  const suggestions=slot?candidatesInGradeSlot(slot)
    .filter(candidate=>candidate.id!==kata.id&&!selectedIds.includes(candidate.id))
    .map(candidate=>({candidate,history:kataLessonHistory(candidate,logs)}))
    .sort((a,b)=>Number(a.history.status!=='known')-Number(b.history.status!=='known')
      ||(a.history.latestTenUses??Infinity)-(b.history.latestTenUses??Infinity)
      ||(a.history.lifetimeUses??Infinity)-(b.history.lifetimeUses??Infinity)
      ||a.candidate.id.localeCompare(b.candidate.id)).slice(0,2):[];
  const outsideSlot=slot&&!candidatesInGradeSlot(slot).some(candidate=>candidate.id===kata.id);
  return <div className="phase5a-history-hint" data-kata-history={history.status}>
    <span className="phase5a-slot-label">{slot?`배정 범위: ${slot.label}`:'수동 구성'}</span>
    {outsideSlot&&<span className="phase5a-manual-badge">범위 외 수동 선택</span>}
    {history.status==='known'?<span>최근 10회 {history.latestTenUses}회 · 누적 {history.lifetimeUses}회
      {history.lastUsedSession!==null?` · 마지막 ${history.lastUsedSession}차(${history.lastUsedDate})`:' · 실시 이력 없음'}
      {history.eligibleOpportunities!==null?` · 학습 기회 ${history.eligibleOpportunities}회`:''}
    </span>:<span>{history.status==='insufficient'?'기록 부족':'과거 기록 확인 불가'}</span>}
    {notice&&<span className="phase5a-repeat-warning">반복 주의 — 필요하면 다른 카타로 교체할 수 있습니다.</span>}
    {suggestions.length>0&&<div className="phase5a-history-alternatives">
      <span>동일 범위 대체 추천</span>
      {suggestions.map(({candidate})=><button type="button" key={candidate.id}
        onClick={()=>onReplace(candidate.id)}>{candidate.name}</button>)}
    </div>}
  </div>;
}
