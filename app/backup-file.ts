import { MAX_BACKUP_BYTES } from "./backup";

export type NativeBackupResult = {
  operation: "save" | "open" | "auto-select" | "auto-save";
  status: "success" | "cancel" | "error" | "skipped";
  filename?: string;
  content?: string;
  message?: string;
};

type NativeBackupBridge = {
  saveJson: (filename: string, content: string) => void;
  openJson: () => void;
  autoBackupStatus?: () => string;
  selectAutoBackupFolder?: () => void;
  autoBackupJson?: (content: string) => void;
};
type BackupWindow = Window & {
  SamsungdangBackupBridge?: NativeBackupBridge;
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<{ createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }> }>;
};

function nativeResult(operation: NativeBackupResult["operation"], invoke: () => void): Promise<NativeBackupResult> {
  return new Promise((resolve, reject) => {
    const handler = (event: Event) => {
      const result = (event as CustomEvent<NativeBackupResult>).detail;
      if (result?.operation !== operation) return;
      window.removeEventListener("samsungdang-backup-result", handler);
      resolve(result);
    };
    window.addEventListener("samsungdang-backup-result", handler);
    try {
      invoke();
    } catch (error) {
      window.removeEventListener("samsungdang-backup-result", handler);
      reject(error);
    }
  });
}

export type AutoBackupStatus = {
  available: boolean;
  folderSelected: boolean;
  lastSuccessAt: string | null;
  lastError: string | null;
};

export function readAutoBackupStatus(): AutoBackupStatus {
  const bridge = (window as BackupWindow).SamsungdangBackupBridge;
  if (!bridge?.autoBackupStatus || !bridge.selectAutoBackupFolder || !bridge.autoBackupJson) {
    return { available: false, folderSelected: false, lastSuccessAt: null, lastError: null };
  }
  try {
    const parsed: unknown = JSON.parse(bridge.autoBackupStatus());
    if (parsed && typeof parsed === "object" && "folderSelected" in parsed && typeof parsed.folderSelected === "boolean") {
      const data = parsed as Record<string, unknown>;
      return {
        available: true,
        folderSelected: data.folderSelected === true,
        lastSuccessAt: typeof data.lastSuccessAt === "string" ? data.lastSuccessAt : null,
        lastError: typeof data.lastError === "string" ? data.lastError : null,
      };
    }
  } catch {
    // Missing/revoked native storage state must not interrupt the journal.
  }
  return { available: true, folderSelected: false, lastSuccessAt: null, lastError: "자동백업 상태를 확인하지 못했습니다." };
}

export async function selectAutoBackupFolder(): Promise<NativeBackupResult> {
  const bridge = (window as BackupWindow).SamsungdangBackupBridge;
  if (!bridge?.selectAutoBackupFolder) throw new Error("Android 앱에서 폴더를 선택하십시오.");
  return nativeResult("auto-select", () => bridge.selectAutoBackupFolder?.());
}

export async function saveAutoBackupJson(content: string): Promise<NativeBackupResult> {
  const bridge = (window as BackupWindow).SamsungdangBackupBridge;
  if (!bridge?.autoBackupJson) throw new Error("Android 자동백업을 이용할 수 없습니다.");
  if (new TextEncoder().encode(content).byteLength > MAX_BACKUP_BYTES) throw new Error("백업 파일이 너무 큽니다.");
  return nativeResult("auto-save", () => bridge.autoBackupJson?.(content));
}

export async function saveBackupFile(filename: string, content: string): Promise<"saved" | "cancelled"> {
  const host = window as BackupWindow;
  if (host.SamsungdangBackupBridge) {
    const result = await nativeResult("save", () => host.SamsungdangBackupBridge?.saveJson(filename, content));
    if (result.status === "cancel") return "cancelled";
    if (result.status !== "success") throw new Error("native save failed");
    return "saved";
  }

  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  if (host.showSaveFilePicker) {
    try {
      const handle = await host.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: "JSON 백업 파일", accept: { "application/json": [".json"] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return "saved";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      throw error;
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    return "saved";
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export async function openBackupFile(input: HTMLInputElement): Promise<{ filename: string; content: string } | null> {
  const host = window as BackupWindow;
  if (host.SamsungdangBackupBridge) {
    const result = await nativeResult("open", () => host.SamsungdangBackupBridge?.openJson());
    if (result.status === "cancel") return null;
    if (result.status !== "success" || typeof result.content !== "string") throw new Error("native open failed");
    if (new TextEncoder().encode(result.content).byteLength > MAX_BACKUP_BYTES) throw new Error("file too large");
    return { filename: result.filename ?? "Android 백업 파일", content: result.content };
  }

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      input.removeEventListener("change", change);
      input.removeEventListener("cancel", cancel);
    };
    const cancel = () => {
      cleanup();
      input.value = "";
      resolve(null);
    };
    const change = async () => {
      cleanup();
      const file = input.files?.[0];
      input.value = "";
      if (!file) return resolve(null);
      if (file.size > MAX_BACKUP_BYTES) return reject(new Error("file too large"));
      try {
        resolve({ filename: file.name, content: await file.text() });
      } catch (error) {
        reject(error);
      }
    };
    input.addEventListener("change", change, { once: true });
    input.addEventListener("cancel", cancel, { once: true });
    input.click();
  });
}
