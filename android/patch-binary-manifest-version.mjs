#!/usr/bin/env node

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const XML_CHUNK = 0x0003;
const STRING_POOL_CHUNK = 0x0001;
const START_ELEMENT_CHUNK = 0x0102;
const STRING_TYPE = 0x03;
const INT_DEC_TYPE = 0x10;
const NO_STRING = 0xffffffff;

function requireRange(bytes, offset, length) {
  if (!Number.isInteger(offset) || !Number.isInteger(length) || offset < 0 || length < 0 || offset + length > bytes.length) {
    throw new Error("Malformed binary AndroidManifest.xml: out-of-range field");
  }
}

function u16(bytes, offset) {
  requireRange(bytes, offset, 2);
  return bytes.readUInt16LE(offset);
}

function u32(bytes, offset) {
  requireRange(bytes, offset, 4);
  return bytes.readUInt32LE(offset);
}

function length8(bytes, offset) {
  const first = bytes[offset];
  requireRange(bytes, offset, 1);
  if ((first & 0x80) === 0) return [first, offset + 1];
  requireRange(bytes, offset + 1, 1);
  return [((first & 0x7f) << 8) | bytes[offset + 1], offset + 2];
}

function length16(bytes, offset) {
  const first = u16(bytes, offset);
  if ((first & 0x8000) === 0) return [first, offset + 2];
  return [((first & 0x7fff) << 16) | u16(bytes, offset + 2), offset + 4];
}

function parseStringPool(bytes, start, headerSize, chunkSize) {
  if (headerSize < 28) throw new Error("Malformed binary string pool header");
  const count = u32(bytes, start + 8);
  const flags = u32(bytes, start + 16);
  const stringsStart = u32(bytes, start + 20);
  if (count > 65536 || stringsStart >= chunkSize) throw new Error("Unexpected binary string pool size");
  const utf8 = (flags & 0x100) !== 0;
  const entries = [];
  for (let i = 0; i < count; i += 1) {
    const stringOffset = u32(bytes, start + headerSize + 4 * i);
    let cursor = start + stringsStart + stringOffset;
    if (cursor >= start + chunkSize) throw new Error("Invalid binary string offset");
    let byteLength;
    if (utf8) {
      [, cursor] = length8(bytes, cursor);
      [byteLength, cursor] = length8(bytes, cursor);
    } else {
      let utf16Length;
      [utf16Length, cursor] = length16(bytes, cursor);
      byteLength = utf16Length * 2;
    }
    requireRange(bytes, cursor, byteLength + (utf8 ? 1 : 2));
    if (cursor + byteLength + (utf8 ? 1 : 2) > start + chunkSize) throw new Error("Invalid string pool length");
    if ((utf8 ? bytes[cursor + byteLength] !== 0 : u16(bytes, cursor + byteLength) !== 0)) throw new Error("Invalid string terminator");
    const text = bytes.toString(utf8 ? "utf8" : "utf16le", cursor, cursor + byteLength);
    entries.push({ text, offset: cursor, length: byteLength, encoding: utf8 ? "utf8" : "utf16le" });
  }
  return entries;
}

function inspect(bytes) {
  if (u16(bytes, 0) !== XML_CHUNK || u16(bytes, 2) !== 8 || u32(bytes, 4) !== bytes.length) {
    throw new Error("Not a complete binary AndroidManifest.xml");
  }
  let pool = null;
  let manifest = null;
  for (let offset = 8; offset < bytes.length;) {
    const type = u16(bytes, offset);
    const headerSize = u16(bytes, offset + 2);
    const chunkSize = u32(bytes, offset + 4);
    if (headerSize < 8 || chunkSize < headerSize || offset + chunkSize > bytes.length) {
      throw new Error("Malformed binary XML chunk");
    }
    if (type === STRING_POOL_CHUNK) {
      if (pool) throw new Error("Duplicate binary XML string pools");
      pool = parseStringPool(bytes, offset, headerSize, chunkSize);
    } else if (type === START_ELEMENT_CHUNK) {
      if (!pool || headerSize < 16) throw new Error("Unexpected binary XML element structure");
      const tagIndex = u32(bytes, offset + 20);
      if (pool[tagIndex]?.text === "manifest") {
        if (manifest) throw new Error("Duplicate manifest elements");
        const attrStart = u16(bytes, offset + 24);
        const attrSize = u16(bytes, offset + 26);
        const attrCount = u16(bytes, offset + 28);
        if (attrSize !== 20 || attrCount > 100) throw new Error("Unexpected binary XML attributes");
        const attrs = new Map();
        for (let i = 0; i < attrCount; i += 1) {
          const address = offset + 16 + attrStart + i * attrSize;
          if (address + attrSize > offset + chunkSize) throw new Error("Attribute crosses XML chunk");
          const name = pool[u32(bytes, address + 4)]?.text;
          if (!name || attrs.has(name)) throw new Error("Invalid or duplicate manifest attribute");
          attrs.set(name, { offset: address, raw: u32(bytes, address + 8), type: bytes[address + 15], value: u32(bytes, address + 16) });
        }
        manifest = attrs;
      }
    }
    offset += chunkSize;
  }
  if (!manifest) throw new Error("Manifest element not found");
  const code = manifest.get("versionCode");
  const name = manifest.get("versionName");
  if (!code || !name || code.type !== INT_DEC_TYPE || name.type !== STRING_TYPE || code.raw !== NO_STRING) {
    throw new Error("Unexpected version attributes in base AndroidManifest.xml");
  }
  if (name.raw !== NO_STRING && name.raw !== name.value) throw new Error("Raw and typed versionName disagree");
  const nameString = pool[name.value];
  if (!nameString) throw new Error("versionName string index missing");
  if (pool.filter(entry => entry.text === nameString.text).length !== 1) throw new Error("Ambiguous versionName string pool entry");
  return { versionCode: code.value, versionName: nameString.text, codeOffset: code.offset + 16, nameString };
}

export function readBinaryManifestVersion(bytes) {
  const { versionCode, versionName } = inspect(bytes);
  return { versionCode, versionName };
}

export function patchBinaryManifestVersion(input, fromCode, fromName, toCode, toName) {
  const original = Buffer.from(input);
  const current = inspect(original);
  if (current.versionCode !== fromCode || current.versionName !== fromName) {
    throw new Error(`Base APK manifest version drift: ${current.versionCode}/${current.versionName}`);
  }
  if (!Number.isSafeInteger(toCode) || toCode <= fromCode || toCode > 0x7fffffff) {
    throw new Error("Target Android versionCode must increase safely");
  }
  const nextBytes = Buffer.from(toName, current.nameString.encoding);
  if (toName === fromName || nextBytes.length !== current.nameString.length) {
    throw new Error("Binary versionName patch requires a different, equal-byte-length value");
  }
  const output = Buffer.from(original);
  output.writeUInt32LE(toCode, current.codeOffset);
  nextBytes.copy(output, current.nameString.offset);
  assert.deepEqual(readBinaryManifestVersion(output), { versionCode: toCode, versionName: toName });
  const allowed = new Set([...Array(4).keys()].map(i => current.codeOffset + i));
  for (let i = 0; i < nextBytes.length; i += 1) allowed.add(current.nameString.offset + i);
  for (let i = 0; i < original.length; i += 1) {
    if (original[i] !== output[i] && !allowed.has(i)) throw new Error("Unexpected manifest binary mutation");
  }
  return output;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [, , action, path, ...values] = process.argv;
    if (action === "--patch" && values.length === 4) {
      const [fromCode, fromName, toCode, toName] = values;
      const output = patchBinaryManifestVersion(readFileSync(path), Number(fromCode), fromName, Number(toCode), toName);
      writeFileSync(path, output);
      process.stdout.write(`PASS: AndroidManifest.xml ${toCode}/${toName} (binary version-only patch)\n`);
    } else if (action === "--check" && values.length === 2) {
      const [code, name] = values;
      assert.deepEqual(readBinaryManifestVersion(readFileSync(path)), { versionCode: Number(code), versionName: name });
      process.stdout.write(`PASS: AndroidManifest.xml ${code}/${name}\n`);
    } else throw new Error("Usage: --patch FILE FROM_CODE FROM_NAME TO_CODE TO_NAME | --check FILE CODE NAME");
  } catch (error) {
    process.stderr.write(`BLOCKED: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
