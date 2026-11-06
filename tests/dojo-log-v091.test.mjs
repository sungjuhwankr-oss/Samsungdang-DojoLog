import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
const plannerDraft = await readFile(new URL("../app/planner-draft.ts", import.meta.url), "utf8");
const scrollControls = await readFile(new URL("../app/scroll-controls.tsx", import.meta.url), "utf8");
const recommendation = await readFile(new URL("../app/recommendation.ts", import.meta.url), "utf8");
const videoLinks = await readFile(new URL("../app/video-links.ts", import.meta.url), "utf8");
const version = await readFile(new URL("../app/version.ts", import.meta.url), "utf8");
const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
const extraCss = await readFile(new URL("../app/extra.css", import.meta.url), "utf8");
const data = await readFile(new URL("../app/data.ts", import.meta.url), "utf8");
const layout = await readFile(new URL("../app/layout.tsx", import.meta.url), "utf8");
const manifest = JSON.parse(await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
const serviceWorker = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
const backup = await readFile(new URL("../app/backup.ts", import.meta.url), "utf8");
const backupFile = await readFile(new URL("../app/backup-file.ts", import.meta.url), "utf8");
const nativeBridge = await readFile(new URL("../android/SaveActivity.java", import.meta.url), "utf8");
const shareProvider = await readFile(new URL("../android/SamsungdangShareProvider.java", import.meta.url), "utf8");
const androidManifest = await readFile(new URL("../android/AndroidManifest.xml", import.meta.url), "utf8");
const sessionShare = await readFile(new URL("../app/session-share.ts", import.meta.url), "utf8");

test("uses the v0.9.1 visible brand consistently", () => {
  assert.match(page, /삼성당 DojoLog — 지도자/);
  assert.match(page, /교안 작성 · 수업일지 기록 · 누적 분석/);
  assert.match(layout, /삼성당 DojoLog — 지도자/);
  assert.equal(manifest.name, "삼성당 DojoLog — 지도자");
  assert.equal(manifest.short_name, "DojoLog 지도자");
});

test("uses local calendar fields and Saturday-only seven kata default", () => {
  assert.match(plannerDraft, /date\.getFullYear\(\)/);
  assert.match(plannerDraft, /date\.getMonth\(\)\+1/);
  assert.match(plannerDraft, /date\.getDate\(\)/);
  assert.match(plannerDraft, /getDay\(\)===6\?7:5/);
  assert.doesNotMatch(page, /toISOString\(\)\.slice\(0,10\)/);
});

test("persists an intentionally empty log state after hydration", () => {
  assert.match(page, /if\(hydrated\)localStorage\.setItem\(KEY,JSON\.stringify\(\{logs,lastSession\}\)\)/);
  assert.doesNotMatch(page, /if\(logs\.length\|\|lastSession!==1010\)localStorage\.setItem/);
});

test("preserves custom kata in the edit select", () => {
  assert.match(page, /optgroup label="현재 직접입력 카타"/);
  assert.match(page, /<KataOptions current=\{kata\} replacement\/>/);
});

test("uses shared, state-preserving omote and ura video actions", async () => {
  const expected = ["1교","2교","3교","4교","5교","입신던지기","사방던지기","손목뒤집기","천지던지기","회전던지기","호흡던지기","입기 호흡법","십자던지기"];
  for (let index = 1; index < expected.length; index += 1) {
    assert.ok(recommendation.indexOf(`"${expected[index - 1]}"`) < recommendation.indexOf(`"${expected[index]}"`));
  }
  assert.match(videoLinks, /link\.label === "오모테"/);
  assert.match(videoLinks, /link\.label === "우라"/);
  assert.match(page, /function VideoButtons/);
  assert.ok((page.match(/<VideoButtons kata=/g) ?? []).length >= 2);
  assert.match(page, /function openVideo\(url:string\)/);
  assert.match(page, /sessionStorage\.setItem\(VIEW_KEY/);
  assert.match(page, /\{tab,query,selectedCategory,examGrade,journalMode,memoQuery,expandedId,scrollY:window\.scrollY,planner:/);
  assert.match(page, /launchVideoUrl\(window as unknown as VideoNavigationHost,url\)/);
  assert.match(page, /lastVideoOpenRef/);
  assert.match(page, /onClick=\{\(\)=>onOpen\(action\.url\)\}/);
  assert.match(await readFile(new URL("../app/journal-view.tsx",import.meta.url),"utf8"), /영상 없음/);
});

test("stores session-only completion explicitly and uses session-ordered detailed recency", () => {
  assert.match(page, /type RecordType="detailed"\|"sessionOnly"/);
  assert.match(recommendation, /\(log\.recordType\?\?"detailed"\)==="detailed"/);
  assert.match(recommendation, /sort\(\(a,b\)=>\(b\.session\?\?0\)-\(a\.session\?\?0\)\)\.slice\(0,10\)/);
  assert.match(page, /save\("완료","sessionOnly"\)/);
  assert.match(page, /수업 내용 미기록/);
  assert.match(page, /수업 내용이 기록되지 않아 카타 분석에서 제외됩니다/);
  assert.match(page, /recordType==="detailed"&&!plan\.length/);
});

test("adds the requested first-grade cross throws and keeps the compact hero prompt", () => {
  for (const name of ["한손양손잡기 십자던지기", "뒤양손잡기 십자던지기", "뒤양어깨잡기 십자던지기"]) {
    assert.match(data, new RegExp(`1:\\{[^\\n]+${name}`));
  }
  assert.match(css, /\.hero-panel h2\s*\{[^}]*font-size:\s*1\.29rem;[^}]*max-width:\s*320px;?/);
  assert.match(css, /\.page-title h2\s*\{[^}]*font-size:\s*1\.7rem;?/);
});

test("anchors delete confirmation to the selected trash button", () => {
  assert.match(page, /className="delete-anchor"/);
  assert.match(page, /className="delete-popover"/);
  assert.match(page, /이 일지를 삭제할까요\?/);
  assert.match(page, /setDeleteId\(deleteId===log\.id\?null:log\.id\)/);
  assert.doesNotMatch(page, /className="delete-confirm"/);
});

test("regenerates balanced alternatives without changing the established score formula", () => {
  assert.match(recommendation, /base:30\+\(k\.exam\?20:0\)\+\(grade===focusGrade\?16:0\)\+\(k\.form!=="입기"\?14:0\)-recentNames\.filter\(name=>name===k\.name\)\.length\*18\+\(recommendationHasVideo\(k\)\?2:0\)/);
  assert.match(recommendation, /Recommendation-only compatibility shim/);
  assert.match(recommendation, /"맞서한손잡기 입신던지기":6/);
  assert.match(recommendation, /"엇서한손잡기 사방던지기":5/);
  assert.match(recommendation, /candidates\.filter\(x=>!avoidNames\.has\(x\.k\.name\)\)/);
  assert.match(recommendation, /candidates\.filter\(x=>avoidNames\.has\(x\.k\.name\)\)/);
  assert.match(page, /suggestionHistory\.flat\(\)/);
  assert.match(page, /slice\(-6\)/);
  assert.match(page, /현재 수정한 구성안을 새로 만들까요\?/);
  assert.match(page, /className="regenerate-button"[^>]*><RefreshCw\/>다시 구성/);
  assert.match(recommendation, /const half=Math\.floor\(count\/2\)/);
  assert.match(recommendation, /recentKatas\.filter\(isPin\)\.length/);
  assert.match(recommendation, /pinTarget=half,otherTarget=half/);
});

test("exports and imports the complete state through shared backup adapters", () => {
  assert.match(page, /serializeBackup\(currentState\(\),APP_VERSION\)/);
  assert.match(page, /saveBackupFile\(backupFilename\(\),backupJson\(\)\)/);
  assert.match(page, /openBackupFile\(input\)/);
  assert.match(page, /parseBackupText\(selected\.content\)/);
  assert.match(page, /restoreBackupAtomically\(localStorage,pendingImport\.parsed\.state\)/);
  assert.match(page, /JSON 파일 저장/);
  assert.match(page, /JSON 백업 불러오기/);
  assert.match(page, /JSON 전체 복사/);
  assert.match(page, /JSON 백업 데이터를 복사했습니다/);
  assert.match(page, /백업 파일을 저장했습니다/);
  assert.match(page, /백업 파일을 저장하지 못했습니다/);
});

test("uses a native SAF bridge first and keeps browser file fallbacks", () => {
  assert.match(backupFile, /SamsungdangBackupBridge/);
  assert.match(backupFile, /showSaveFilePicker/);
  assert.match(backupFile, /URL\.createObjectURL/);
  assert.match(backupFile, /input\.addEventListener\("cancel"/);
  assert.match(nativeBridge, /Intent\.ACTION_CREATE_DOCUMENT/);
  assert.match(nativeBridge, /Intent\.ACTION_OPEN_DOCUMENT/);
  assert.match(nativeBridge, /Intent\.ACTION_VIEW/);
  assert.match(nativeBridge, /public void openExternalUrl/);
  assert.match(nativeBridge, /StandardCharsets\.UTF_8/);
  assert.match(nativeBridge, /@JavascriptInterface/);
  assert.doesNotMatch(nativeBridge, /MANAGE_EXTERNAL_STORAGE|READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE/);
});

test("runs native bridge WebView checks on the Android UI thread", () => {
  const savePath = nativeBridge.slice(nativeBridge.indexOf("public void saveJson"), nativeBridge.indexOf("public void openJson"));
  const openPath = nativeBridge.slice(nativeBridge.indexOf("public void openJson"), nativeBridge.indexOf("protected void onActivityResult"));
  assert.ok(savePath.indexOf("runOnUiThread") < savePath.indexOf("isTrustedAppPage"));
  assert.ok(openPath.indexOf("runOnUiThread") < openPath.indexOf("isTrustedAppPage"));
  assert.match(savePath, /catch \(Exception error\) \{\s*emit\("save", "error"/);
  assert.match(openPath, /catch \(Exception error\) \{\s*emit\("open", "error"/);
  assert.match(nativeBridge, /addJavascriptInterface\(this, "SamsungdangBackupBridge"\);/);
  assert.match(nativeBridge, /addJavascriptInterface\([\s\S]+"SamsungdangCredentialBridge"\);/);
  assert.ok(nativeBridge.indexOf('addJavascriptInterface(this, "SamsungdangBackupBridge")') < nativeBridge.indexOf("appWebView.reload()"));
  assert.ok(nativeBridge.indexOf('"SamsungdangCredentialBridge"') < nativeBridge.indexOf("appWebView.reload()"));
});

test("shares a cache-only QR card through a read-only content URI", () => {
  assert.match(page, /QR 포함 공유/);
  assert.match(page, /createSessionSharePayload/);
  assert.match(page, /createSessionShareCard/);
  assert.match(sessionShare, /samsungdang-dojolog-session/);
  assert.match(nativeBridge, /public void shareSession/);
  assert.match(nativeBridge, /Intent\.ACTION_SEND/);
  assert.match(nativeBridge, /Intent\.EXTRA_TEXT/);
  assert.match(nativeBridge, /Intent\.EXTRA_STREAM/);
  assert.match(nativeBridge, /FLAG_GRANT_READ_URI_PERMISSION/);
  assert.match(nativeBridge, /getCacheDir\(\)/);
  assert.doesNotMatch(nativeBridge, /Uri\.fromFile|file:\/\//);
  assert.match(shareProvider, /extends ContentProvider/);
  assert.match(shareProvider, /MODE_READ_ONLY/);
  assert.match(androidManifest, /SamsungdangShareProvider/);
  assert.match(androidManifest, /android:exported="false"/);
  assert.match(androidManifest, /android:grantUriPermissions="true"/);
  assert.doesNotMatch(androidManifest, /READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE/);
});

test("preserves an unconfirmed class plan across video navigation", () => {
  for (const field of ["date","participants","gradeMode","specialOptions","generatedParticipants","generatedSpecialOptions","count","countAdjusted","plan","planDirty","suggestionHistory","note","editingId"]) {
    assert.match(page, new RegExp(`planner:\\{[^}]*${field}`));
  }
  for (const setter of ["setDate","setParticipants","setGradeMode","setGeneratedParticipants","setCount","setCountAdjusted","setPlan","setPlanDirty","setSuggestionHistory","setNote","setEditingId"]) {
    assert.match(page, new RegExp(`${setter}\\(draft\\.`));
  }
  assert.match(page, /setSelectedCategory\(saved\.selectedCategory\)/);
  assert.match(page, /requestAnimationFrame\(\(\)=>window\.requestAnimationFrame/);
});

test("starts with no participant grade while restoring valid video-return selections", () => {
  assert.match(page, /useState<Grade\[\]>\(\[\]\)/);
  assert.match(page, /setParticipants\(draft.participants\)/);
  assert.match(plannerDraft, /participants:\[\] as Grade\[\]/);
  assert.doesNotMatch(page, /useState<Grade\[\]>\(\[9,7,5,2\]\)/);
  assert.match(page, /Array\.isArray\(draft\.participants\)\)setParticipants\(draft\.participants\)/);
});

test("places the manual dan condition with participant grades and keeps two special-kata options", () => {
  assert.match(page, />★유단자 2인 이상<\/button>/);
  assert.match(page, /검\/단도/);
  assert.match(page, /function GradePicker\([^\n]+twoPerson/);
  assert.match(page, /<GradePicker[^\n]+twoPerson=\{specialOptions\.twoPerson\}/);
  assert.match(page, /className=\{twoPerson\?"grade active":"grade"\}/);
  assert.match(page, /const SPECIAL_OPTION_LABELS=\[\['swordKnife','검\/단도'\],\['staff','장'\]\]/);
  assert.match(page, /disabled=\{!participants\.length&&!specialOptions\.twoPerson\}/);
  assert.doesNotMatch(extraCss, /dan-condition-row/);
  assert.match(page, /특수 카타 조건/);
  assert.match(page, /recommendWithSpecialKatas/);
  assert.match(recommendation, /if\(activeSpecialOptionCount\(options\)===0\)return recommend\(grades,count,logs,avoidNames,mode\)/);
  assert.match(recommendation, /options\.twoPerson&&!grades\.includes\(1\)\?\[\.\.\.grades,1\]:grades/);
  assert.doesNotMatch(recommendation, /Math\.random/);
});

test("resets the journal and reference views to the window top on every activation", () => {
  assert.match(page, /SCROLL_RESET_TABS:Tab\[\]=\["logs","hombu","exam","beginner","manage"\]/);
  assert.match(page, /useEffect\(\(\)=>\{if\(SCROLL_RESET_TABS\.includes\(tab\)\)window\.scrollTo\(0,0\)\},\[tab\]\)/);
  assert.match(page, /SCROLL_RESET_TABS\.includes\(saved\.tab\)\?0:Number\(saved\.scrollY\)\|\|0/);
  assert.doesNotMatch(page, /SCROLL_RESET_TABS:Tab\[\]=\[[^\]]*"today"/);
});

test("appends explicit Hombu special groups and documents their real behavior", () => {
  assert.match(page, /HOMBU_SPECIAL_GROUPS=\[\{label:"검\/단도",names:SPECIAL_KATA_POOLS\.swordKnife\},\{label:"장",names:SPECIAL_KATA_POOLS\.staff\},\{label:"2인 잡기",names:SPECIAL_KATA_POOLS\.twoPerson\}\]/);
  assert.match(page, /curriculumCategories=\[\.\.\.knownCategories,\.\.\.extraCategories,\.\.\.specialCategories\]/);
  assert.match(page, /curriculum\.filter\(k=>hombuGroup\(k\)===category\)/);
  assert.match(page, /저장된 선택이 없는 처음 상태에는 급수가 자동으로 선택되지 않습니다/);
  assert.match(page, /일반 카타에는 1급 참가자가 있는 수업과 같은 수준을 반영/);
  assert.match(page, /단도 뺏기 5개와 검 뺏기 2개를 합친 후보 중 1개/);
  assert.match(page, /장 뺏기 3개 중 1개/);
  assert.match(page, /평일은 총 <strong>5카타<\/strong>, 토요일은 총 <strong>7카타<\/strong>/);
  assert.match(page, /검\/단도 → 장 → 2인 잡기/);
  assert.match(page, /<strong>★유단자 2인 이상<\/strong>/);
});

test("keeps restore writes behind validation and explicit confirmation", () => {
  assert.match(backup, /BACKUP_SCHEMA_VERSION = 2/);
  assert.match(backup, /PREIMPORT_STORAGE_KEY/);
  assert.match(backup, /storage\.setItem\(PREIMPORT_STORAGE_KEY, safeCurrentRaw\)/);
  assert.match(backup, /if \(written !== nextRaw\)/);
  assert.match(page, /pendingImport&&<div className="import-confirm"/);
  assert.match(page, /이 백업으로 복원하면 현재 앱 데이터가 백업 시점의 데이터로 교체됩니다/);
});

test("preserves edited actual-session numbers and independent cursor without changing the storage key", () => {
  assert.match(page, /const KEY=PRIMARY_STORAGE_KEY/);
  assert.match(page, /function reconcileSessions/);
  assert.match(page, /lastSession:sessionCursor\(logs,savedCursor\)/);
  assert.match(page, /return reconcileSessions\(normalized,s\.lastSession\)/);
  assert.match(page, /setLogs\(logs\.filter\(l=>l\.id!==id\)\)/);
  assert.match(page, /회차 순서 편집/);
  assert.match(page, /correctedSessionCursor\(logs,lastSession,original\.id,requested\)/);
  assert.match(page, /reorderedSessionNumbers\(logs,sessionOrder\)/);
});

test("uses shared categories and excludes the fixed corner throw only from recommendation", () => {
  const expected = ["십자던지기", "허리던지기", "합기떨어뜨리기"];
  for (let index = 1; index < expected.length; index += 1) {
    assert.ok(recommendation.indexOf(`"${expected[index - 1]}"`) < recommendation.indexOf(`"${expected[index]}"`));
  }
  assert.match(recommendation, /k\.name==="엇서한손잡기 구석던지기"\)return"호흡던지기"/);
  assert.match(recommendation, /k\.name!=="엇서한손잡기 구석던지기"/);
  assert.match(page, /className="category-jumps"/);
  assert.match(page, /className="curriculum-section"/);
});

test("provides pointer-based drag handles while preserving arrow controls", () => {
  assert.match(page, /onPointerDown=\{onDragStart\}/);
  assert.match(page, /data-kata-index=\{index\}/);
  assert.match(page, /setPlanDirty\(true\)/);
  assert.match(page, /aria-label="위로"/);
  assert.match(page, /aria-label="아래로"/);
  assert.match(page, /data-session-order-index=\{index\}/);
});

test("provides grade modes and the v1.1.0 stable help and change history", () => {
  assert.match(page, /useState<GradeMode>\("balanced"\)/);
  assert.match(page, /최고 급수 기준/);
  assert.match(page, /선택 급수 균형/);
  assert.match(page, /참가 급수별 복습·예습 범위 반영/);
  assert.match(page, /기술 연계와 수업 순서/);
  assert.match(page, /대표 카타 목록 보기/);
  assert.match(page, /DojoLog는 왜 만들었나요\?/);
  assert.match(page, /설계 원칙/);
  for (const step of ["날짜 선택","참가 급수 선택","급수 반영 방식 선택","카타 수 선택","자동 구성","필요하면 구성 수정","수업 후 기록"]) assert.match(page,new RegExp(step));
  assert.match(page, /전체 구성안 다시 만들기/);
  assert.match(page, /수업회차 수정과 삭제/);
  assert.match(page, /수업일지를 삭제해도 확정된 누적 회차는 자동으로 줄어들지 않습니다/);
  assert.match(page, /1035차에서 시험용 1036차를 생성·삭제/);
  assert.match(page, /회차 입력칸 시인성 개선 및 삭제된 시험 회차/);
  assert.doesNotMatch(page, /전체 안 바꾸기/);
  assert.match(version, /APP_VERSION = "1\.1\.3"/);
  assert.match(version, /APP_CHANNEL = "stable"/);
  assert.match(version, /APP_VERSION_LABEL = `v\$\{APP_VERSION\}`/);
  assert.match(version, /APP_BUILD_LABEL = `Build: v\$\{APP_VERSION\}`/);
  assert.match(page, /APP_BUILD_LABEL/);
  assert.ok((page.match(/APP_VERSION_LABEL/g) ?? []).length >= 3);
  for (const release of ["v0.9.0","v0.9.1","v0.9.2","v0.9.3","v0.9.4","v0.9.5","v0.9.6","v0.9.7","v0.9.8","v0.9.9","v1.0.0","v1.1.0","v1.1.1","v1.1.2","v1.1.3"]) assert.match(page,new RegExp(release.replaceAll(".","\\.")));
  assert.match(page, /최근 10회와 누적 수업일지에 기반한 카타 사용 이력/);
  assert.doesNotMatch(page, /JSON 백업 파일 저장 완성/);
});

test("marks the v1.1.0 bundle and invalidates only owned stale service-worker caches", () => {
  assert.match(page, /updateViaCache:"none"/);
  assert.match(page, /registration=>registration\.update\(\)/);
  assert.match(serviceWorker, /CACHE_PREFIX="samsungdang-dojolog-instructor-"/);
  assert.match(serviceWorker, /v113/);
  assert.match(serviceWorker, /self\.skipWaiting\(\)/);
  assert.match(serviceWorker, /self\.clients\.claim\(\)/);
  assert.match(serviceWorker, /k\.startsWith\(CACHE_PREFIX\)&&k!==CACHE/);
  assert.doesNotMatch(serviceWorker, /keys\.filter\(k=>k!==CACHE\)/);
});

test("provides an anchored help table of contents and contextual return button", () => {
  const ids = ["help-background","help-quick-start","help-grade-selection","help-grade-mode","help-review-preview","help-recommendation","help-balance","help-technique-flow","help-representative-kata","help-editing","help-log","help-reference","help-changelog"];
  assert.equal(new Set(ids).size, 13);
  for (const id of ids) {
    assert.match(page, new RegExp(`id:\"${id}\"`));
    assert.match(page, new RegExp(`id=\"${id}\"`));
  }
  assert.match(page, /id="help-toc"/);
  assert.match(page, /new IntersectionObserver/);
  assert.match(page, /scrollIntoView\(\{behavior:"smooth",block:"start"\}\)/);
  assert.match(page, /className="help-toc-fab floating-return-button"/);
  assert.match(page, /목차 ↑/);
  assert.match(extraCss, /scroll-margin-top:\s*86px/);
  assert.match(extraCss, /bottom:\s*calc\(84px \+ env\(safe-area-inset-bottom\)\)/);
});

test("provides common scroll controls and preserves the contextual help return button", () => {
  assert.match(layout, /<ScrollControls \/>/);
  assert.match(scrollControls, /맨 위 ↑/);
  assert.match(scrollControls, /맨 아래 ↓/);
  assert.match(scrollControls, /scrollDocument\(window,target/);
  assert.match(page, /function FloatingReturnButton/);
  assert.match(page, /label="목차 ↑"/);
  assert.match(extraCss, /\.scroll-controls/);
});

test("uses balanced-first semantic radios without changing the grade mode contract", () => {
  assert.match(page, /\[\['balanced','선택 급수 균형'\],\['highest','최고 급수 기준'\]\]/);
  assert.equal((page.match(/type="radio"/g) ?? []).length, 1);
  assert.match(page, /name="grade-mode"/);
  assert.match(page, /checked=\{value===mode\}/);
  assert.match(page, /htmlFor=\{`grade-mode-\$\{mode\}`\}/);
  assert.match(page, /className="help-radio-example"/);
  assert.match(page, /◉<\/i>선택 급수 균형/);
  assert.match(extraCss, /\.grade-mode label\.active/);
  assert.doesNotMatch(extraCss, /\.grade-mode button/);
});

test("removes journal video counts while preserving kata link data consumers", () => {
  const journal = page.slice(page.indexOf('{tab==="logs"'), page.indexOf('{tab==="hombu"'));
  assert.ok(journal.length > 0);
  assert.doesNotMatch(journal, /k\.links\.length/);
  assert.doesNotMatch(journal, /영상 \{k\.links\.length\}/);
  assert.match(page, /function VideoButtons/);
  assert.match(page, /bandText\(log\.date,log\.session,log\.katas\.map\(currentKataPresentation\)\)/);
  assert.match(page, /serializeBackup\(currentState\(\),APP_VERSION\)/);
});

test("adds backward-compatible ungraded participants without changing exam targets", () => {
  assert.match(data, /export type Grade = NumericGrade \| "ungraded"/);
  assert.match(data, /PARTICIPANT_GRADES:Grade\[\]=\["ungraded",\.\.\.GRADES\]/);
  assert.match(data, /grade==="ungraded"\?"무급"/);
  assert.doesNotMatch(data, /(?:Grade|grade)[^\n]*=\s*0/);
  assert.match(page, /PARTICIPANT_GRADES\.map/);
  assert.match(page, /formatGrade\(g\)/);
  assert.match(recommendation, /participant==="ungraded"/);
  assert.match(recommendation, /kataGrade===9\?"initial":null/);
  assert.match(recommendation, /highestNumericGrade\(grades\)/);
  assert.match(page, /선택한 급으로 승급할 때 새로 평가하는 항목입니다/);
  assert.doesNotMatch(page, /선택한 급에서 새로 평가하는 항목입니다/);
  assert.match(page, /9급 심사요항을 최초 학습 범위로 봅니다/);
  assert.match(page, /무급·7급·5급·2급/);
  // R4 adds a presentation-only dan weapons tab; numeric grade default remains 7.
  assert.match(page, /useState<NumericGrade\|"dan-weapons">\(7\)/);
  assert.match(page, /exam-tabs[^\n]+GRADES\.map/);
});
