import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { readAutoBackupStatus, saveAutoBackupJson, selectAutoBackupFolder } from "../app/backup-file";

test("Android automatic backup uses selected SAF folder, weekly interval, verified file, and eight-file retention", () => {
  const java = readFileSync(new URL("../android/AutoBackupStore.java", import.meta.url), "utf8");
  const activity = readFileSync(new URL("../android/SaveActivity.java", import.meta.url), "utf8");
  assert.match(activity, /ACTION_OPEN_DOCUMENT_TREE/);
  assert.match(activity, /public String autoBackupStatus\(\)[\s\S]*?runOnUiThread\(new Runnable\(\)/);
  assert.match(activity, /completed\.await\(2, TimeUnit\.SECONDS\)/);
  assert.match(java, /takePersistableUriPermission/);
  assert.match(java, /7L\s*\*\s*24\s*\*\s*60\s*\*\s*60\s*\*\s*1000/);
  assert.match(java, /KEEP_COUNT\s*=\s*8/);
  assert.match(java, /openInputStream|readback|readBack|verify/);
  assert.match(java, /lastSuccessAt/);
});

test("browser fallback disables native automatic backup", () => {
  const current = (globalThis as { window?: unknown }).window;
  try {
    (globalThis as { window?: unknown }).window = {};
    assert.deepEqual(readAutoBackupStatus(), { available: false, folderSelected: false, lastSuccessAt: null, lastError: null });
    assert.rejects(selectAutoBackupFolder(), /Android/);
    assert.rejects(saveAutoBackupJson("{}"), /Android/);
  } finally {
    (globalThis as { window?: unknown }).window = current;
  }
});
