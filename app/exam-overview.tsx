"use client";
/* eslint-disable @next/next/no-img-element -- Preserve the PDF-rendered chart layout without image optimization. */

import {useRef,useState,type PointerEvent} from "react";

const IMAGE = "/samsungdang-exam-chart-202609-pdf.png";

export function ExamOverview({active,onChange}:{active:boolean;onChange:(active:boolean)=>void}) {
  const [zoom,setZoom] = useState(1);
  const [fullscreen,setFullscreen] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number,{x:number;y:number}>());
  const gesture = useRef<{distance:number;zoom:number}|null>(null);
  const zoomRef = useRef(1);
  const close = () => { pointers.current.clear();gesture.current=null;zoomRef.current=1;setZoom(1);setFullscreen(false); };
  const distance = (points:{x:number;y:number}[]) => Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y);
  const onPointerDown = (event:PointerEvent<HTMLDivElement>) => {
    if(event.pointerType!=="touch") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(pointers.current.size===2) gesture.current={distance:distance([...pointers.current.values()]),zoom:zoomRef.current};
  };
  const onPointerMove = (event:PointerEvent<HTMLDivElement>) => {
    const previous=pointers.current.get(event.pointerId);
    if(!previous||event.pointerType!=="touch") return;
    pointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});
    const scroll=scrollerRef.current;
    if(!scroll) return;
    if(pointers.current.size===1){ scroll.scrollLeft-=event.clientX-previous.x;scroll.scrollTop-=event.clientY-previous.y;return; }
    if(pointers.current.size!==2||!gesture.current||gesture.current.distance===0) return;
    const next=Math.max(1,Math.min(4,gesture.current.zoom*distance([...pointers.current.values()])/gesture.current.distance));
    const factor=next/zoomRef.current;
    const points=[...pointers.current.values()];
    const midpointX=(points[0].x+points[1].x)/2-scroll.getBoundingClientRect().left;
    const midpointY=(points[0].y+points[1].y)/2-scroll.getBoundingClientRect().top;
    scroll.scrollLeft=(scroll.scrollLeft+midpointX)*factor-midpointX;
    scroll.scrollTop=(scroll.scrollTop+midpointY)*factor-midpointY;
    zoomRef.current=next;
    setZoom(next);
  };
  const onPointerUp = (event:PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    gesture.current=null;
  };
  return <>
    <div className="exam-view-switch" role="group" aria-label="심사표 보기 방식">
      <button type="button" className={active?"active":""} aria-pressed={active} onClick={()=>onChange(true)}>전체 심사표</button>
      <button type="button" className={!active?"active":""} aria-pressed={!active} onClick={()=>onChange(false)}>급수별 상세</button>
    </div>
    {active&&<section className="panel exam-overview-panel">
      <div className="exam-overview-toolbar"><p>PDF 원본의 기술명·체크박스·배치를 유지한 고해상도 심사표입니다. 화면 가득 보기에서 두 손가락으로 확대할 수 있습니다.</p><button type="button" onClick={()=>setFullscreen(true)}>화면 가득 보기</button></div>
      <div className="exam-overview-viewport"><img src={IMAGE} alt="아이키도 삼성당 승급심사표 2026년 9월 기준: 9급부터 1급까지 체술, 검, 장 심사 내용과 하단 안내문" className="exam-chart-toned" draggable={false}/></div>
    </section>}
    {fullscreen&&<div className="exam-fullscreen" role="dialog" aria-modal="true" aria-label="삼성당 전체 승급심사표">
      <div className="exam-fullscreen-controls">
        <strong>삼성당 전체 승급심사표</strong>
        <span aria-live="off">{Math.round(zoom*100)}% · 두 손가락으로 확대·축소</span>
        <button type="button" onClick={close}>닫기</button>
      </div>
      <div ref={scrollerRef} className="exam-fullscreen-scroller" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        <img src={IMAGE} alt="아이키도 삼성당 전체 승급심사표" className="exam-chart-toned" style={{width:`${zoom*100}%`}} draggable={false}/>
      </div>
    </div>}
  </>;
}
