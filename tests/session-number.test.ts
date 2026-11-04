import assert from "node:assert/strict";
import test from "node:test";
import { correctedSessionCursor, reorderedSessionNumbers, sessionCursor, validSessionNumber } from "../app/session-number";
import type { DojoLog } from "../app/backup";

const item = (id: string, session: number): DojoLog => ({
  id, date: "2026-11-03", session, status: "완료", recordType: "sessionOnly",
  participants: [], katas: [], note: "", createdAt: "2026-11-03T00:00:00.000Z",
});

test("actual session can jump from 1035 to 1040 and next count is 1041", () => {
  const logs = [item("latest", 1035), item("older", 1034)];
  const next = correctedSessionCursor(logs, 1035, "latest", 1040);
  assert.equal(next, 1040);
  assert.equal(sessionCursor([{ ...logs[0], session: 1040 }, logs[1]], next) + 1, 1041);
});

test("validates edits and duplicate session numbers", () => {
  const logs = [item("latest", 1035), item("older", 1034)];
  assert.equal(correctedSessionCursor(logs, 1035, "latest", 1033), 1034);
  assert.throws(() => correctedSessionCursor(logs, 1035, "latest", 1034), /이미 있습니다/);
  assert.equal(validSessionNumber(1010), false);
  assert.equal(validSessionNumber(1040.5), false);
  assert.equal(validSessionNumber(1040), true);
});

test("deleting journal entries does not decrement the saved cursor", () => {
  assert.equal(sessionCursor([item("older", 1034)], 1035), 1035);
  assert.equal(sessionCursor([], 1035), 1035);
});

test("explicit correction of highest remaining journal clears stale deleted-session cursor", () => {
  const logs = [item("latest", 1040), item("older", 1034)];
  assert.equal(sessionCursor(logs, 1041), 1041); // deleting 1041 alone does not roll back
  const corrected = correctedSessionCursor(logs, 1041, "latest", 1035);
  assert.equal(corrected, 1035);
  assert.equal(sessionCursor([{ ...logs[0], session: 1035 }, logs[1]], corrected), 1035);
  // Also repairs an already corrected journal whose stale cursor was persisted.
  assert.equal(correctedSessionCursor([{ ...logs[0], session: 1035 }, logs[1]], 1041, "latest", 1035), 1035);
  assert.equal(correctedSessionCursor(logs, 1041, "older", 1033), 1041);
});

test("manual ordering reassigns existing numbers without eliminating gaps", () => {
  const logs = [item("A", 1034), item("B", 1040), item("C", 1050)];
  const reordered = reorderedSessionNumbers(logs, ["C", "A", "B"]);
  assert.deepEqual([...reordered.entries()], [["C", 1034], ["A", 1040], ["B", 1050]]);
  assert.throws(() => reorderedSessionNumbers(logs, ["A", "A", "B"]), /변경되었습니다/);
});
