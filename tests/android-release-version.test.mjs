import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { patchBinaryManifestVersion, readBinaryManifestVersion } from "../android/patch-binary-manifest-version.mjs";

function syntheticV099Manifest() {
  const strings = ["manifest", "versionCode", "versionName", "0.9.9"];
  const offsets = [];
  const encoded = [];
  let length = 0;
  for (const string of strings) {
    const bytes = Buffer.from(string, "utf16le");
    const record = Buffer.alloc(2 + bytes.length + 2);
    record.writeUInt16LE(string.length, 0);
    bytes.copy(record, 2);
    offsets.push(length);
    encoded.push(record);
    length += record.length;
  }
  const poolHeaderSize = 28;
  const stringsStart = poolHeaderSize + offsets.length * 4;
  const pool = Buffer.alloc(stringsStart + length);
  pool.writeUInt16LE(0x0001, 0);
  pool.writeUInt16LE(poolHeaderSize, 2);
  pool.writeUInt32LE(pool.length, 4);
  pool.writeUInt32LE(strings.length, 8);
  pool.writeUInt32LE(stringsStart, 20);
  for (let i = 0; i < offsets.length; i += 1) pool.writeUInt32LE(offsets[i], poolHeaderSize + i * 4);
  Buffer.concat(encoded).copy(pool, stringsStart);

  const element = Buffer.alloc(16 + 20 + 2 * 20);
  element.writeUInt16LE(0x0102, 0);
  element.writeUInt16LE(16, 2);
  element.writeUInt32LE(element.length, 4);
  element.writeUInt32LE(0xffffffff, 16); // No XML namespace for manifest.
  element.writeUInt32LE(0, 20); // <manifest>
  element.writeUInt16LE(20, 24); // Attribute start relative to attrExt.
  element.writeUInt16LE(20, 26);
  element.writeUInt16LE(2, 28);
  const writeAttribute = (offset, nameIndex, rawValue, type, value) => {
    element.writeUInt32LE(0xffffffff, offset);
    element.writeUInt32LE(nameIndex, offset + 4);
    element.writeUInt32LE(rawValue, offset + 8);
    element.writeUInt16LE(8, offset + 12);
    element[offset + 15] = type;
    element.writeUInt32LE(value, offset + 16);
  };
  writeAttribute(36, 1, 0xffffffff, 0x10, 910);
  writeAttribute(56, 2, 3, 0x03, 3);

  const xml = Buffer.alloc(8);
  xml.writeUInt16LE(0x0003, 0);
  xml.writeUInt16LE(8, 2);
  xml.writeUInt32LE(xml.length + pool.length + element.length, 4);
  return Buffer.concat([xml, pool, element]);
}

test("stable UI and source Android version agree", async () => {
  const version = await readFile(new URL("../app/version.ts", import.meta.url), "utf8");
  const manifest = await readFile(new URL("../android/AndroidManifest.xml", import.meta.url), "utf8");
  const serviceWorker = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.match(version, /APP_VERSION = "1\.1\.1"/);
  assert.match(version, /APP_CHANNEL = "stable"/);
  assert.match(manifest, /android:versionCode="1101"/);
  assert.match(manifest, /android:versionName="1\.1\.1"/);
  assert.match(serviceWorker, /CACHE=`\$\{CACHE_PREFIX\}v111`/);
});

test("binary Android manifest promotion changes only version fields", () => {
  const original = syntheticV099Manifest();
  const originalCopy = Buffer.from(original);
  assert.deepEqual(readBinaryManifestVersion(original), { versionCode: 910, versionName: "0.9.9" });
  const updated = patchBinaryManifestVersion(original, 910, "0.9.9", 1000, "1.0.0");
  assert.deepEqual(readBinaryManifestVersion(updated), { versionCode: 1000, versionName: "1.0.0" });
  assert.ok(original.equals(originalCopy));
  assert.equal(updated.length, original.length);
  assert.throws(() => patchBinaryManifestVersion(original, 911, "0.9.9", 1000, "1.0.0"), /drift/);
  assert.throws(() => patchBinaryManifestVersion(original, 910, "0.9.9", 910, "1.0.0"), /increase/);
  assert.throws(() => patchBinaryManifestVersion(original, 910, "0.9.9", 1000, "1.0.0-beta"), /equal-byte-length/);
  assert.throws(() => readBinaryManifestVersion(Buffer.alloc(32)), /Not a complete/);
});
