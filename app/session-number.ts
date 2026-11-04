import type { DojoLog } from "./backup";

const FIRST_SESSION = 1011;
const INITIAL_CURSOR = FIRST_SESSION - 1;

export function validSessionNumber(value: number): boolean {
  return Number.isSafeInteger(value) && value >= FIRST_SESSION;
}

export function sessionCursor(logs: DojoLog[], savedCursor: number): number {
  const highest = Math.max(INITIAL_CURSOR, ...logs.filter(log => log.status === "완료").map(log => log.session ?? INITIAL_CURSOR));
  return Math.max(Number.isSafeInteger(savedCursor) && savedCursor >= INITIAL_CURSOR ? savedCursor : INITIAL_CURSOR, highest);
}

export function correctedSessionCursor(logs: DojoLog[], cursor: number, originalId: string, nextSession: number): number {
  if (!validSessionNumber(nextSession)) throw new Error("수업 회차가 올바르지 않습니다.");
  const original = logs.find(log => log.id === originalId && log.status === "완료");
  if (!original) throw new Error("수정할 완료 수업일지가 없습니다.");
  if (logs.some(log => log.id !== originalId && log.status === "완료" && log.session === nextSession)) {
    throw new Error(`${nextSession}차 수업일지가 이미 있습니다.`);
  }
  const remaining = logs.filter(log => log.id !== originalId);
  // Deletion alone keeps the high-water mark. An explicit edit of the highest
  // remaining completed journal may correct that mark, even after a later
  // experimental journal was deleted and left the cursor above all records.
  const highestRecorded = Math.max(original.session ?? INITIAL_CURSOR,
    ...remaining.filter(log => log.status === "완료").map(log => log.session ?? INITIAL_CURSOR));
  const correctingTip = original.session === highestRecorded && nextSession <= original.session!;
  const base = correctingTip ? INITIAL_CURSOR : cursor;
  return Math.max(base, nextSession, ...remaining.filter(log => log.status === "완료").map(log => log.session ?? INITIAL_CURSOR));
}

export function reorderedSessionNumbers(logs: DojoLog[], orderedIds: string[]): Map<string, number> {
  const sessions = logs.filter(log => log.status === "완료").map(log => log.session);
  if (sessions.some(session => session === undefined || !validSessionNumber(session))) throw new Error("기존 수업 회차가 올바르지 않습니다.");
  const allIds = logs.filter(log => log.status === "완료").map(log => log.id);
  if (orderedIds.length !== allIds.length || new Set(orderedIds).size !== allIds.length || orderedIds.some(id => !allIds.includes(id))) {
    throw new Error("수업 순서 목록이 변경되었습니다.");
  }
  const sorted = (sessions as number[]).sort((a, b) => a - b);
  return new Map(orderedIds.map((id, index) => [id, sorted[index]]));
}
