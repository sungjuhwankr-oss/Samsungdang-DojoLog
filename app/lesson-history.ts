import {currentKata, type Kata} from './data';
import type {DojoLog} from './backup';
import {learningRole, ungradedLearningStage, SPECIAL_KATA_POOLS} from './recommendation';

/** A pure, read-only view of saved, completed and kata-detailed lessons. */
export type LessonHistorySummary = {
  status:'known'|'insufficient'|'ambiguous';
  latestTenUses:number|null;
  lifetimeUses:number|null;
  lastUsedSession:number|null;
  lastUsedDate:string|null;
  detailedSessionsSinceLastUse:number|null;
  eligibleOpportunities:number|null;
};

const specialKataNames = new Set<string>(Object.values(SPECIAL_KATA_POOLS).flat());

function reliableDetailed(log:DojoLog){
  return log.status==='완료'
    && (log.recordType??'detailed')==='detailed'
    && Number.isSafeInteger(log.session)
    && (log.session??0)>0
    && Array.isArray(log.katas)
    && log.katas.length>0;
}

/** Recompute on every edit/delete; the source logs and saved snapshots are never mutated. */
export function qualifyingDetailedLessons(logs:readonly DojoLog[]):DojoLog[]{
  return logs.filter(reliableDetailed).sort((a,b)=>(b.session??0)-(a.session??0)||b.date.localeCompare(a.date));
}

function knownOpportunity(candidate:Kata,log:DojoLog):boolean|null{
  // Historic records do not preserve selection of special options: do not
  // pretend that we can measure their eligible opportunities.
  if(specialKataNames.has(candidate.name)||candidate.grade===undefined)return null;
  if(!log.participants?.length)return null;
  const withinHistoricGrades=log.participants.some(grade=>grade==='ungraded'
    ? ungradedLearningStage(candidate)!==null
    : learningRole(candidate.grade,grade)!==null);
  // A manually taught kata outside the selected grade band is not a reliably
  // countable *eligible* opportunity under automatic grade-balance rules.
  if(!withinHistoricGrades&&log.katas.some(saved=>saved.id===candidate.id))return null;
  return withinHistoricGrades;
}

/** All counts refer to distinct sessions, never repeated entries in a single log. */
export function kataLessonHistory(candidate:Kata,logs:readonly DojoLog[]):LessonHistorySummary{
  const detailed=qualifyingDetailedLessons(logs);
  const empty:LessonHistorySummary={status:'insufficient',latestTenUses:null,lifetimeUses:null,lastUsedSession:null,lastUsedDate:null,detailedSessionsSinceLastUse:null,eligibleOpportunities:null};
  if(!currentKata(candidate.id))return {...empty,status:'ambiguous'};
  if(!detailed.length)return empty;

  // Prefer canonical ID even when an old saved display name differs. But an
  // unknown ID carrying the same display name may conceal a historical match.
  const ambiguous=detailed.some(log=>log.katas.some(saved=>
    saved.name===candidate.name&&saved.id!==candidate.id&&!currentKata(saved.id)));
  if(ambiguous)return {...empty,status:'ambiguous'};

  const uses=(log:DojoLog)=>log.katas.some(saved=>saved.id===candidate.id);
  const lastIndex=detailed.findIndex(uses);
  const last=lastIndex<0?null:detailed[lastIndex];
  const opportunities=detailed.map(log=>knownOpportunity(candidate,log));
  return {
    status:'known',
    latestTenUses:detailed.slice(0,10).filter(uses).length,
    lifetimeUses:detailed.filter(uses).length,
    lastUsedSession:last?.session??null,
    lastUsedDate:last?.date??null,
    detailedSessionsSinceLastUse:last===null?null:lastIndex,
    eligibleOpportunities:opportunities.every(value=>value!==null)
      ? opportunities.filter(Boolean).length:null,
  };
}
