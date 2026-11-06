import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const root = new URL('../', import.meta.url);

test('examiner overview uses the verified high-resolution PDF render', async () => {
  const image = await readFile(new URL('public/samsungdang-exam-chart-202609-pdf.png', root));
  assert.equal(createHash('sha256').update(image).digest('hex'), '320285405e6bd61a058bdf501baf160c883ca3ab224d04442fcb0d195ba76a7d');
  assert.equal(image.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(image.readUInt32BE(16), 2149);
  assert.equal(image.readUInt32BE(20), 3037);
  const overview = await readFile(new URL('app/exam-overview.tsx', root), 'utf8');
  assert.match(overview, /samsungdang-exam-chart-202609-pdf\.png/);
});

test('full chart and existing grade detail are separate selectable views', async () => {
  const page = await readFile(new URL('app/page.tsx', root), 'utf8');
  const overview = await readFile(new URL('app/exam-overview.tsx', root), 'utf8');
  const css = await readFile(new URL('app/extra.css', root), 'utf8');
  assert.match(page, /<ExamOverview active=\{showFullExam\} onChange=\{setShowFullExam\}/);
  assert.match(overview, /전체 심사표/);
  assert.match(overview, /급수별 상세/);
  assert.match(overview, /화면 가득 보기/);
  assert.match(overview, /aria-modal="true"/);
  assert.match(overview, /onPointerDown=\{onPointerDown\}/);
  assert.match(overview, /onPointerMove=\{onPointerMove\}/);
  assert.doesNotMatch(overview, /adjustZoom/);
  assert.match(css, /\.exam-overview-active \.exam-tabs ~ \.panel/);
  assert.match(css, /touch-action: none/);
  assert.match(css, /orientation: landscape/);
  assert.match(css, /white-space: nowrap; text-align: center/);
});

test('unfolded new-lesson hero aligns date with reset without changing the edit workspace', async () => {
  const page = await readFile(new URL('app/page.tsx', root), 'utf8');
  const css = await readFile(new URL('app/extra.css', root), 'utf8');
  assert.match(page, /editingId\?"panel hero-panel":"panel hero-panel new-lesson-hero"/);
  assert.match(css, /\.hero-panel\.new-lesson-hero\s*>\s*\.date-field\s*\{/);
  assert.match(css, /grid-row: 3/);
  assert.match(css, /position: static/);
  assert.doesNotMatch(css, /\.hero-panel\.new-lesson-hero\s*>\s*\.date-field\s*\{[^}]*position:\s*absolute/);
});
