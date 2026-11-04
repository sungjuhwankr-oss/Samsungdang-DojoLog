package com.nicron.webview;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;

/** Android SAF tree backups. Never stores credential keys or accesses app-private source data. */
final class AutoBackupStore {
    static final long INTERVAL_MS = 7L * 24 * 60 * 60 * 1000;
    private static final int KEEP_COUNT = 8;
    private static final int MAX_BYTES = 10 * 1024 * 1024;
    private static final String PREFS = "samsungdang-dojolog-auto-backup-v1";
    private static final String FOLDER = "folder-uri";
    private static final String LAST_SUCCESS = "last-success";
    private static final String LAST_ERROR = "last-error";
    private static final String PREFIX = "Samsungdang-DojoLog-Instructor-auto-";

    static final class Result {
        final String status;
        final String message;
        Result(String status, String message) { this.status = status; this.message = message; }
    }

    private AutoBackupStore() { }

    private static SharedPreferences preferences(Activity activity) {
        return activity.getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
    }

    private static Uri grantedFolder(Activity activity) {
        String raw = preferences(activity).getString(FOLDER, null);
        if (raw == null) return null;
        Uri wanted = Uri.parse(raw);
        for (UriPermission permission : activity.getContentResolver().getPersistedUriPermissions()) {
            if (wanted.equals(permission.getUri()) && permission.isReadPermission() && permission.isWritePermission()) {
                return wanted;
            }
        }
        return null;
    }

    private static String timestamp(long at) {
        SimpleDateFormat date = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        date.setTimeZone(TimeZone.getTimeZone("UTC"));
        return date.format(new Date(at));
    }

    static String statusJson(Activity activity) {
        SharedPreferences prefs = preferences(activity);
        JSONObject status = new JSONObject();
        try {
            status.put("folderSelected", grantedFolder(activity) != null);
            long last = prefs.getLong(LAST_SUCCESS, 0L);
            status.put("lastSuccessAt", last > 0 ? timestamp(last) : JSONObject.NULL);
            String failure = prefs.getString(LAST_ERROR, null);
            status.put("lastError", failure == null ? JSONObject.NULL : failure);
        } catch (Exception ignored) {
            return "{\"folderSelected\":false,\"lastSuccessAt\":null,\"lastError\":\"백업 상태를 확인할 수 없습니다.\"}";
        }
        return status.toString();
    }

    static void acceptFolder(Activity activity, Intent data) throws Exception {
        Uri uri = data.getData();
        if (uri == null) throw new IllegalArgumentException("선택된 폴더가 없습니다.");
        int grant = data.getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if ((grant & Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0 || (grant & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) == 0) {
            throw new SecurityException("읽기·쓰기 권한을 모두 부여해야 합니다.");
        }
        activity.getContentResolver().takePersistableUriPermission(uri, grant);
        SharedPreferences prefs = preferences(activity);
        SharedPreferences.Editor changes = prefs.edit().putString(FOLDER, uri.toString()).remove(LAST_ERROR);
        if (!uri.toString().equals(prefs.getString(FOLDER, null))) changes.remove(LAST_SUCCESS);
        changes.apply();
        if (grantedFolder(activity) == null) throw new SecurityException("폴더 접근 권한이 유지되지 않았습니다.");
    }

    private static String filename(long now) {
        SimpleDateFormat date = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US);
        date.setTimeZone(TimeZone.getTimeZone("UTC"));
        return PREFIX + date.format(new Date(now)) + "-" + UUID.randomUUID().toString().substring(0, 8) + ".json";
    }

    private static boolean ownedFilename(String name) {
        return name != null && name.matches("^Samsungdang-DojoLog-Instructor-auto-[0-9]{8}-[0-9]{6}-[0-9a-f]{8}\\.json$");
    }

    private static Uri rootDocumentUri(Uri tree) {
        return DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
    }

    private static String readBack(ContentResolver resolver, Uri uri) throws Exception {
        InputStream stream = resolver.openInputStream(uri);
        if (stream == null) throw new IllegalStateException("백업 파일을 다시 읽을 수 없습니다.");
        try {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int count;
            while ((count = stream.read(buffer)) != -1) {
                if (bytes.size() + count > MAX_BYTES) throw new IllegalArgumentException("백업 파일 크기 초과");
                bytes.write(buffer, 0, count);
            }
            return new String(bytes.toByteArray(), StandardCharsets.UTF_8);
        } finally {
            stream.close();
        }
    }

    private static void prune(Activity activity, Uri tree) throws Exception {
        ContentResolver resolver = activity.getContentResolver();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        List<String> names = new ArrayList<>();
        java.util.Map<String, String> ids = new java.util.HashMap<>();
        Cursor cursor = resolver.query(children,
                new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                        DocumentsContract.Document.COLUMN_MIME_TYPE}, null, null, null);
        if (cursor == null) throw new IllegalStateException("자동백업 목록을 조회할 수 없습니다.");
        try {
            while (cursor.moveToNext()) {
                String id = cursor.getString(0);
                String name = cursor.getString(1);
                String type = cursor.getString(2);
                if (ownedFilename(name) && "application/json".equals(type)) {
                    names.add(name);
                    ids.put(name, id);
                }
            }
        } finally {
            cursor.close();
        }
        Collections.sort(names, Collections.reverseOrder());
        for (int index = KEEP_COUNT; index < names.size(); index++) {
            Uri child = DocumentsContract.buildDocumentUriUsingTree(tree, ids.get(names.get(index)));
            if (!DocumentsContract.deleteDocument(resolver, child)) throw new IllegalStateException("오래된 자동백업 정리에 실패했습니다.");
        }
    }

    static Result writeIfDue(Activity activity, String content) {
        SharedPreferences prefs = preferences(activity);
        Uri folder = grantedFolder(activity);
        if (folder == null) {
            String message = "자동백업 폴더를 선택하거나 접근 권한을 다시 부여하십시오.";
            prefs.edit().putString(LAST_ERROR, message).apply();
            return new Result("error", message);
        }
        long now = System.currentTimeMillis();
        long last = prefs.getLong(LAST_SUCCESS, 0L);
        if (last > 0 && now - last < INTERVAL_MS) return new Result("skipped", null);
        Uri created = null;
        try {
            if (content == null) throw new IllegalArgumentException("백업할 데이터가 없습니다.");
            byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
            if (bytes.length == 0 || bytes.length > MAX_BYTES) throw new IllegalArgumentException("백업 데이터 크기가 올바르지 않습니다.");
            JSONObject envelope = new JSONObject(content);
            if (!"samsungdang-dojolog-instructor-backup".equals(envelope.optString("format"))
                    || envelope.optInt("schemaVersion") != 2 || envelope.optJSONObject("data") == null
                    || envelope.optJSONObject("data").optJSONArray("logs") == null) {
                throw new IllegalArgumentException("백업 데이터 형식이 올바르지 않습니다.");
            }
            ContentResolver resolver = activity.getContentResolver();
            created = DocumentsContract.createDocument(resolver, rootDocumentUri(folder), "application/json", filename(now));
            if (created == null) throw new IllegalStateException("자동백업 파일을 만들 수 없습니다.");
            OutputStream stream = resolver.openOutputStream(created, "wt");
            if (stream == null) throw new IllegalStateException("자동백업 파일에 쓸 수 없습니다.");
            try { stream.write(bytes); stream.flush(); } finally { stream.close(); }
            if (!content.equals(readBack(resolver, created))) throw new IllegalStateException("자동백업 읽기 검증에 실패했습니다.");
            prefs.edit().putLong(LAST_SUCCESS, now).remove(LAST_ERROR).apply();
            try {
                prune(activity, folder);
                return new Result("success", null);
            } catch (Exception error) {
                String warning = "자동백업 저장은 성공했으나 이전 파일 일부를 정리하지 못했습니다.";
                prefs.edit().putString(LAST_ERROR, warning).apply();
                return new Result("success", warning);
            }
        } catch (Exception error) {
            if (created != null) {
                try { DocumentsContract.deleteDocument(activity.getContentResolver(), created); } catch (Exception ignored) { }
            }
            String message = error instanceof SecurityException
                    ? "자동백업 폴더 권한이 만료되었습니다. 폴더를 다시 선택하십시오."
                    : "자동백업 저장 또는 검증에 실패했습니다.";
            prefs.edit().putString(LAST_ERROR, message).apply();
            return new Result("error", message);
        }
    }
}
