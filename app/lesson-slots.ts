import {RECOMMENDATION_KATAS, type Grade, type Kata, type NumericGrade} from './data';
import type {DojoLog} from './backup';
import {kataLessonHistory} from './lesson-history';
import {
  activeSpecialOptionCount,
  SPECIAL_KATA_POOLS,
  UNGRADED_BEGINNER_SAFE_NAMES,
  type SpecialKataOptions,
} from './recommendation';

export type GradeSlot = {
  label:string;
  grades:NumericGrade[];
  kind:'grade'|'beginner-safe'|'special';
  specialOption?:keyof SpecialKataOptions;
};
export type AllocatedLessonKata={kata:Kata;slot:GradeSlot};
export type LessonPlanV2Result={
  status:'ok'|'empty'|'conflict'|'shortage';
  entries:AllocatedLessonKata[];
  slots:GradeSlot[];
  generalCapacity:number;
  message:string;
};

// Contract-approved fixed pedagogical slots: the actual kata changes with
// history, while these allocations must not.
const WEEKDAY_CONTRACT_CASES:Record<string,string[]>={
  '8,2':['8','7','3','2','1'],
  '7,1':['9~8','7','6','2','1'],
  '6,3':['8~7','6','5','3','2'],
  '8,5,2':['8','7','5','2','1'],
  '7,3,1':['7','6','3','2','1'],
  '6,5,4':['7','6','5','4','3'],
};
const SATURDAY_CONTRACT_CASES:Record<string,string[]>={
  '6,3':['8~7','6','5','4','3','2','1'],
};
const BEGINNER_FIVE=['9','8','9~8','초심 안전','초심 안전'];
const BEGINNER_SEVEN=[...BEGINNER_FIVE,'9~8','초심 안전'];
const BEGINNER_SAFE=new Set<string>(UNGRADED_BEGINNER_SAFE_NAMES);
const EXCLUDED=new Set(['좌기 호흡법','엇서한손잡기 구석던지기',
  '맞서한손잡기에서 바로 넣는 2교']);
const NUMBER_LABEL=/^[1-9]$/;

function gradeSlot(label:string):GradeSlot{
  if(label==='초심 안전')return {label,kind:'beginner-safe',grades:[]};
  const grades=label.split('~').map(Number).filter((n):n is NumericGrade=>n>=1&&n<=9);
  if(!grades.length||(!NUMBER_LABEL.test(label)&&grades.length!==2))
    throw new Error(`미지원 급수 슬롯: ${label}`);
  return {label,kind:'grade',grades};
}

const keyOf=(grades:Grade[])=>grades.filter((g):g is NumericGrade=>g!=='ungraded')
  .sort((a,b)=>b-a).join(',');

/** A small bipartite matching gate prevents overlapping slots consuming the
 * same scarce canonical kata, without allowing historical scores to move a slot. */
function hasDistinctCandidates(slots:GradeSlot[],alreadyUsed:ReadonlySet<string>=new Set()):boolean{
  const assignment=new Map<string,number>();
  const fill=(slotIndex:number,visited:Set<string>):boolean=>{
    for(const kata of candidatesInGradeSlot(slots[slotIndex])){
      if(alreadyUsed.has(kata.id)||visited.has(kata.id))continue;
      visited.add(kata.id);
      const assigned=assignment.get(kata.id);
      if(assigned===undefined||fill(assigned,visited)){
        assignment.set(kata.id,slotIndex);
        return true;
      }
    }
    return false;
  };
  return slots.every((_,index)=>fill(index,new Set()));
}

function nearbySlots(grade:Grade):string[]{
  if(grade==='ungraded')return ['9~8','8','초심 안전'];
  const review=grade===9?'9~8':grade===8?'9~8':grade===7?'9~8':grade===6?'8~7':String(grade+1);
  const preview=grade>1?String(grade-1):'2';
  return grade===1?['2','3','1']:[review,preview,grade===9?'초심 안전':String(Math.min(9,grade+2))];
}

/**
 * Allocate grade ranges without looking at previous lesson usage.
 * The selected kata is deliberately a separate second operation.
 */
export function allocateLessonSlots(grades:Grade[],count:number,options:SpecialKataOptions):
  Pick<LessonPlanV2Result,'status'|'slots'|'generalCapacity'|'message'>{
  const generalCapacity=Math.max(0,count-activeSpecialOptionCount(options));
  const unique=[...new Set(grades)].sort((a,b)=>a==='ungraded'?-1:b==='ungraded'?1:b-a);
  if(!unique.length){
    return {status:activeSpecialOptionCount(options)?'conflict':'empty',slots:[],generalCapacity,
      message:activeSpecialOptionCount(options)
        ?'참가 급수를 선택하거나 일반 카타를 직접 구성하십시오. 유단자 조건만으로 1급을 자동 지정하지 않습니다.'
        :'참가 급수를 먼저 선택하십시오.'};
  }
  if(unique.length>generalCapacity){
    return {status:'conflict',slots:[],generalCapacity,
      message:`일반 카타 ${generalCapacity}자리로 참가 단계 ${unique.length}개를 모두 반영할 수 없습니다. 조건·개수를 조정하거나 수동 구성하십시오.`};
  }
  const key=keyOf(unique);
  const specialCount=activeSpecialOptionCount(options);
  const fixed=!unique.includes('ungraded')&&specialCount===0
    ?(count===5?WEEKDAY_CONTRACT_CASES[key]:count===7?SATURDAY_CONTRACT_CASES[key]:undefined)
    :undefined;
  const beginnerOnly=unique.length===1&&(unique[0]==='ungraded'||unique[0]===9);
  const labels:string[]=fixed?[...fixed]:beginnerOnly&&(count===5||count===7)&&specialCount===0
    ?[...(count===7?BEGINNER_SEVEN:BEGINNER_FIVE)]
    :[];
  if(!labels.length&&beginnerOnly){
    // Count changes and special reservations must not turn an ungraded or
    // ninth-grade-only lesson into unsupported advanced study.
    const safeLabels=[...BEGINNER_SEVEN];
    let offset=0,misses=0;
    while(labels.length<generalCapacity&&misses<safeLabels.length){
      const label=safeLabels[offset%safeLabels.length];
      offset++;
      if(hasDistinctCandidates([...labels,label].map(gradeSlot))){
        labels.push(label);
        misses=0;
      }else misses++;
    }
  }
  if(!beginnerOnly&&!labels.length){
    // Reserve an anchor for every participating stage, including an explicit
    // ungraded stage. Do not make a special option into a numeric anchor.
    for(const grade of unique)labels.push(grade==='ungraded'?'9~8':String(grade));
    const rounds=unique.map(nearbySlots),seen=new Set(labels);
    for(let round=0;labels.length<generalCapacity&&round<4;round++){
      for(let stage=0;stage<unique.length&&labels.length<generalCapacity;stage++){
        const label=rounds[stage][round];
        if(label&&!seen.has(label)){labels.push(label);seen.add(label)}
      }
    }
    // Repeated grade labels are permitted as separate slots, provided their
    // chosen canonical kata IDs are distinct.
    let offset=0,misses=0;
    const fallback=[...new Set([...rounds.flat(),'9~8','8~7','초심 안전'])];
    while(labels.length<generalCapacity&&misses<fallback.length){
      const candidate=fallback[offset%fallback.length]??'초심 안전';
      offset++;
      if(hasDistinctCandidates([...labels,candidate].map(gradeSlot))){
        labels.push(candidate);
        misses=0;
      }else misses++;
    }
  }
  const slots=labels.slice(0,generalCapacity).map(gradeSlot);
  if(slots.length<generalCapacity||!hasDistinctCandidates(slots))
    return {status:'shortage',slots,generalCapacity,
      message:'참가 단계에 적합한 서로 다른 카타가 부족합니다. 범위 또는 개수를 조정하거나 수동 구성하십시오.'};
  return {status:'ok',slots,generalCapacity,message:''};
}

const GENERAL_POOL=RECOMMENDATION_KATAS.filter(k=>
  (k.area==='일반 체술'||k.area==='호흡력')&&k.hombu&&!EXCLUDED.has(k.name));
const SPECIAL_NAMES=new Set<string>(Object.values(SPECIAL_KATA_POOLS).flat());

export function candidatesInGradeSlot(slot:GradeSlot):Kata[]{
  if(slot.kind==='beginner-safe')
    return GENERAL_POOL.filter(k=>BEGINNER_SAFE.has(k.name));
  if(slot.kind==='special'){
    const option=slot.specialOption;
    if(option)return RECOMMENDATION_KATAS.filter(k=>
      (SPECIAL_KATA_POOLS[option] as readonly string[]).includes(k.name));
    return RECOMMENDATION_KATAS.filter(k=>SPECIAL_NAMES.has(k.name));
  }
  return GENERAL_POOL.filter(k=>slot.grades.includes(k.grade as NumericGrade));
}

function selectCandidate(slot:GradeSlot,logs:readonly DojoLog[],chosen:readonly Kata[],avoidNames:Set<string>,remaining:GradeSlot[]){
  const selected=new Set(chosen.map(k=>k.id)),recentNames=new Set(avoidNames);
  const ranked=candidatesInGradeSlot(slot).filter(k=>!selected.has(k.id)).map(k=>{
    const history=kataLessonHistory(k,logs);
    const opportunities=history.eligibleOpportunities;
    const normalized=history.lifetimeUses!==null&&opportunities&&opportunities>0
      ?history.lifetimeUses/opportunities:null;
    const techniqueRepeats=chosen.filter(previous=>previous.technique===k.technique).length;
    const attackRepeats=chosen.filter(previous=>previous.attack===k.attack).length;
    // Foundation and exam relevance matter: a frequent core technique is
    // not automatically considered pedagogically undesirable.
    const score=100+(k.exam?14:0)+(k.grade!==undefined?5:0)
      -(history.status==='known'
        ?(history.latestTenUses??0)*12+Math.min(history.lifetimeUses??0,20)*0.45+(normalized??0)*4
        :3)
      -techniqueRepeats*9-attackRepeats*7-(recentNames.has(k.name)?40:0);
    return {k,score};
  }).sort((a,b)=>b.score-a.score||a.k.id.localeCompare(b.k.id));
  return ranked.find(({k})=>hasDistinctCandidates(remaining,new Set([...selected,k.id])))?.k;
}

/**
 * Instructor-only balanced planner. No storage writes, no Member dependencies.
 * A conflict returns no silently truncated automatic lesson.
 */
export function recommendLessonPlanV2(
  grades:Grade[],count:number,logs:readonly DojoLog[],options:SpecialKataOptions,
  avoidNames=new Set<string>(),
):LessonPlanV2Result{
  const allocation=allocateLessonSlots(grades,count,options);
  if(allocation.status!=='ok')return {...allocation,entries:[]};
  const entries:AllocatedLessonKata[]=[];
  const optionKeys=(['twoPerson','swordKnife','staff'] as const).filter(key=>options[key]);
  const specialSlots=optionKeys.map((option):GradeSlot=>({
      label:{twoPerson:'★유단자 2인 이상',swordKnife:'검/단도',staff:'장'}[option],
      kind:'special',grades:[],specialOption:option,
    }));
  const allSlots=[...allocation.slots,...specialSlots];
  for(let index=0;index<allSlots.length;index++){
    const slot=allSlots[index];
    const kata=selectCandidate(slot,logs,entries.map(entry=>entry.kata),avoidNames,allSlots.slice(index+1));
    if(!kata)return {...allocation,status:'shortage',entries,
      message:`‘${slot.label}’ 범위에서 중복되지 않는 카타가 부족합니다. 지도자가 구성안을 보완하십시오.`};
    entries.push({kata,slot});
  }
  return {...allocation,status:'ok',entries,message:'참가 급수별 학습 범위와 실제 수업이력을 반영했습니다.'};
}
