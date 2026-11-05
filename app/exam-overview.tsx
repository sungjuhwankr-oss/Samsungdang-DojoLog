"use client";
/* eslint-disable @next/next/no-img-element -- The examiner reference must use the exact supplied image bytes, without optimization. */

import {useState} from "react";

const IMAGE = "/samsungdang-exam-chart-202609.jpg";

export function ExamOverview({active,onChange}:{active:boolean;onChange:(active:boolean)=>void}) {
  const [zoom,setZoom] = useState(1);
  const [fullscreen,setFullscreen] = useState(false);
  const adjustZoom = (delta:number) => setZoom(value=>Math.min(3,Math.max(1,Math.round((value+delta)*4)/4)));
  return <>
    <div className="exam-view-switch" role="group" aria-label="심사표 보기 방식">
      <button type="button" className={active?"active":""} aria-pressed={active} onClick={()=>onChange(true)}>전체 심사표</button>
      <button type="button" className={!active?"active":""} aria-pressed={!active} onClick={()=>onChange(false)}>급수별 상세</button>
    </div>
    {active&&<section className="panel exam-overview-panel">
      <div className="exam-overview-toolbar"><p>원본 심사표의 기술명·체크박스·배치를 그대로 보존했습니다. 확대하여 확인할 수 있습니다.</p><button type="button" onClick={()=>setFullscreen(true)}>화면 가득 보기</button></div>
      <div className="exam-overview-viewport"><img src={IMAGE} alt="아이키도 삼성당 승급심사표 2026년 9월 기준: 9급부터 1급까지 체술, 검, 장 심사 내용과 하단 안내문" className="exam-chart-toned" draggable={false}/></div>
    </section>}
    {fullscreen&&<div className="exam-fullscreen" role="dialog" aria-modal="true" aria-label="삼성당 전체 승급심사표">
      <div className="exam-fullscreen-controls">
        <strong>삼성당 전체 승급심사표</strong>
        <button type="button" onClick={()=>adjustZoom(-.25)} disabled={zoom<=1} aria-label="축소">−</button>
        <span>{Math.round(zoom*100)}%</span>
        <button type="button" onClick={()=>adjustZoom(.25)} disabled={zoom>=3} aria-label="확대">＋</button>
        <button type="button" onClick={()=>{setZoom(1);setFullscreen(false)}}>닫기</button>
      </div>
      <div className="exam-fullscreen-scroller"><img src={IMAGE} alt="아이키도 삼성당 전체 승급심사표" className="exam-chart-toned" style={zoom===1?{width:"auto",maxWidth:"100%",maxHeight:"calc(100dvh - 110px)",objectFit:"contain"}:{width:`${zoom*100}%`}} draggable={false}/></div>
    </div>}
  </>;
}
