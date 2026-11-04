package com.nicron.webview;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/** Minimal Storage Access Framework extension for the Nitron WebView runtime. */
public final class SaveActivity extends MainActivity {
    private static final int CREATE_BACKUP = 9901;
    private static final int OPEN_BACKUP = 9902;
    private static final int CREATE_PNG = 9903;
    private static final int CHOOSE_AUTO_BACKUP_FOLDER = 9904;
    private static final int MAX_BACKUP_BYTES = 10 * 1024 * 1024;
    private static final int MAX_SHARE_IMAGE_BYTES = 4 * 1024 * 1024;
    private static final long ANDROID_BACK_TIMEOUT_MS = 1500L;
    private WebView appWebView;
    private boolean androidBackPending;
    private long androidBackGeneration;
    private String pendingFilename;
    private String pendingContent;
    private byte[] pendingPng;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            Field field = MainActivity.class.getDeclaredField("webView");
            field.setAccessible(true);
            appWebView = (WebView) field.get(this);
            appWebView.addJavascriptInterface(this, "SamsungdangBackupBridge");
            appWebView.addJavascriptInterface(
                    new CredentialIssuerBridge(this, appWebView),
                    "SamsungdangCredentialBridge");
            // Injected interfaces become visible to JavaScript on the next page load.
            appWebView.reload();
        } catch (Exception error) {
            throw new IllegalStateException("Unable to attach backup bridge", error);
        }
    }

    @Override
    public void onBackPressed() {
        if (isFinishing() || isDestroyed()) return;
        final WebView target = appWebView;
        if (target == null || !isTrustedAppPage()) {
            super.onBackPressed();
            return;
        }
        // One native Back press must not race a second WebView history traversal.
        if (androidBackPending) return;
        androidBackPending = true;
        final long requestGeneration = ++androidBackGeneration;
        // A missing WebView callback must not permanently disable future Back presses.
        // Never navigate on timeout: a late JavaScript handler may already have returned to management.
        if (!target.postDelayed(new Runnable() {
            @Override public void run() {
                if (androidBackPending && androidBackGeneration == requestGeneration) {
                    androidBackPending = false;
                }
            }
        }, ANDROID_BACK_TIMEOUT_MS)) {
            androidBackPending = false;
            super.onBackPressed();
            return;
        }
        try {
            target.evaluateJavascript(
                    "(function(){try{var request={handled:false};"
                            + "window.dispatchEvent(new CustomEvent('samsungdang-android-back',{detail:request}));"
                            + "return request.handled===true;}catch(error){return false;}})()",
                    new ValueCallback<String>() {
                        @Override public void onReceiveValue(String handled) {
                            if (!androidBackPending || androidBackGeneration != requestGeneration) return;
                            androidBackPending = false;
                            if (appWebView != target || isFinishing() || isDestroyed()) return;
                            // No management subview claimed this press: preserve Nitron's Back policy.
                            if (!"true".equals(handled)) SaveActivity.super.onBackPressed();
                        }
                    });
        } catch (RuntimeException error) {
            if (!androidBackPending || androidBackGeneration != requestGeneration) return;
            androidBackPending = false;
            if (!isFinishing() && !isDestroyed()) super.onBackPressed();
        }
    }

    private boolean isTrustedAppPage() {
        String url = appWebView == null ? null : appWebView.getUrl();
        return url != null && url.startsWith("https://appassets.androidplatform.net/");
    }

    @JavascriptInterface
    public void saveJson(final String filename, final String content) {
        if (filename == null || content == null) return;
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try {
                    if (!isTrustedAppPage()) {
                        emit("save", "error", null, null);
                        return;
                    }
                    pendingFilename = filename.endsWith(".json") ? filename : filename + ".json";
                    pendingContent = content;
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("application/json");
                    intent.putExtra(Intent.EXTRA_TITLE, pendingFilename);
                    startActivityForResult(intent, CREATE_BACKUP);
                } catch (Exception error) {
                    emit("save", "error", null, null);
                }
            }
        });
    }

    @JavascriptInterface
    public void openJson() {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try {
                    if (!isTrustedAppPage()) {
                        emit("open", "error", null, null);
                        return;
                    }
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("application/json");
                    startActivityForResult(intent, OPEN_BACKUP);
                } catch (Exception error) {
                    emit("open", "error", null, null);
                }
            }
        });
    }

    @JavascriptInterface
    public String autoBackupStatus() {
        final String denied = "{\"folderSelected\":false,\"lastSuccessAt\":null,\"lastError\":null}";
        final AtomicReference<String> result = new AtomicReference<>(denied);
        final CountDownLatch completed = new CountDownLatch(1);
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try {
                    if (isTrustedAppPage()) result.set(AutoBackupStore.statusJson(SaveActivity.this));
                } finally {
                    completed.countDown();
                }
            }
        });
        try {
            return completed.await(2, TimeUnit.SECONDS) ? result.get() : denied;
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            return denied;
        }
    }

    @JavascriptInterface
    public void selectAutoBackupFolder() {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try {
                    if (!isTrustedAppPage()) { emit("auto-select", "error", null, null); return; }
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                    startActivityForResult(intent, CHOOSE_AUTO_BACKUP_FOLDER);
                } catch (Exception error) {
                    emit("auto-select", "error", null, null);
                }
            }
        });
    }

    @JavascriptInterface
    public void autoBackupJson(final String content) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (!isTrustedAppPage()) { emit("auto-save", "error", null, null); return; }
                AutoBackupStore.Result result = AutoBackupStore.writeIfDue(SaveActivity.this, content);
                emit("auto-save", result.status, null, null);
            }
        });
    }

    @JavascriptInterface
    public void openExternalUrl(final String url) {
        if (url == null) return;
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (!isTrustedAppPage()) return;
                try {
                    Uri uri = Uri.parse(url);
                    String scheme = uri.getScheme();
                    String host = uri.getHost();
                    if (!"https".equalsIgnoreCase(scheme) || !isYouTubeHost(host)) return;
                    Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                    intent.addCategory(Intent.CATEGORY_BROWSABLE);
                    startActivity(intent);
                } catch (Exception ignored) {
                }
            }
        });
    }

    @JavascriptInterface
    public void shareSession(final String text, final String pngBase64, final String filename) {
        if (text == null || pngBase64 == null || filename == null) return;
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try {
                    if (!isTrustedAppPage()) {
                        emitShare("error");
                        return;
                    }
                    byte[] png = Base64.decode(pngBase64, Base64.DEFAULT);
                    if (png.length == 0 || png.length > MAX_SHARE_IMAGE_BYTES) throw new IllegalArgumentException("Share image too large");
                    String safeName = filename.replaceAll("[^A-Za-z0-9._-]", "_");
                    if (!safeName.endsWith(".png")) safeName += ".png";
                    File directory = new File(getCacheDir(), SamsungdangShareProvider.CACHE_DIRECTORY);
                    if (!directory.exists() && !directory.mkdirs()) throw new IllegalStateException("Cannot create share cache");
                    File[] previous = directory.listFiles();
                    if (previous != null) for (File file : previous) file.delete();
                    File image = new File(directory, safeName);
                    FileOutputStream stream = new FileOutputStream(image);
                    try {
                        stream.write(png);
                        stream.flush();
                    } finally {
                        stream.close();
                    }
                    Uri uri = SamsungdangShareProvider.uriFor(safeName);
                    Intent intent = new Intent(Intent.ACTION_SEND);
                    intent.setType("image/png");
                    intent.putExtra(Intent.EXTRA_TEXT, text);
                    intent.putExtra(Intent.EXTRA_STREAM, uri);
                    intent.setClipData(ClipData.newRawUri("수련기록 QR", uri));
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(intent, "수련기록 공유"));
                    emitShare("success");
                } catch (Exception error) {
                    emitShare("error");
                }
            }
        });
    }

    @JavascriptInterface
    public void savePng(final String pngBase64, final String filename) {
        if (pngBase64 == null || filename == null) return;
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try {
                    if (!isTrustedAppPage()) {
                        emitImageSave("error");
                        return;
                    }
                    byte[] png = Base64.decode(pngBase64, Base64.DEFAULT);
                    if (png.length == 0 || png.length > MAX_SHARE_IMAGE_BYTES) {
                        throw new IllegalArgumentException("PNG image too large");
                    }
                    String safeName = filename.replaceAll("[^A-Za-z0-9._-]", "_");
                    pendingFilename = safeName.endsWith(".png") ? safeName : safeName + ".png";
                    pendingPng = png;
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("image/png");
                    intent.putExtra(Intent.EXTRA_TITLE, pendingFilename);
                    startActivityForResult(intent, CREATE_PNG);
                } catch (Exception error) {
                    pendingFilename = null;
                    pendingPng = null;
                    emitImageSave("error");
                }
            }
        });
    }

    private boolean isYouTubeHost(String host) {
        if (host == null) return false;
        String normalized = host.toLowerCase();
        return normalized.equals("youtu.be") || normalized.equals("youtube.com")
                || normalized.endsWith(".youtube.com");
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != CREATE_BACKUP && requestCode != OPEN_BACKUP && requestCode != CREATE_PNG
                && requestCode != CHOOSE_AUTO_BACKUP_FOLDER) return;
        if (requestCode == CHOOSE_AUTO_BACKUP_FOLDER) {
            if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) {
                emit("auto-select", "cancel", null, null);
                return;
            }
            try {
                AutoBackupStore.acceptFolder(this, data);
                emit("auto-select", "success", null, null);
            } catch (Exception error) {
                emit("auto-select", "error", null, null);
            }
            return;
        }
        if (requestCode == CREATE_PNG) {
            if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) {
                pendingFilename = null;
                pendingPng = null;
                emitImageSave("cancel");
                return;
            }
            try {
                writeBytes(data.getData(), pendingPng == null ? new byte[0] : pendingPng);
                emitImageSave("success");
            } catch (Exception error) {
                emitImageSave("error");
            } finally {
                pendingFilename = null;
                pendingPng = null;
            }
            return;
        }
        String operation = requestCode == CREATE_BACKUP ? "save" : "open";
        if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) {
            emit(operation, "cancel", null, null);
            return;
        }
        Uri uri = data.getData();
        try {
            if (requestCode == CREATE_BACKUP) {
                writeUtf8(uri, pendingContent == null ? "" : pendingContent);
                emit("save", "success", pendingFilename, null);
            } else {
                emit("open", "success", displayName(uri), readUtf8(uri));
            }
        } catch (Exception error) {
            emit(operation, "error", null, null);
        } finally {
            pendingFilename = null;
            pendingContent = null;
        }
    }

    private void writeUtf8(Uri uri, String content) throws Exception {
        writeBytes(uri, content.getBytes(StandardCharsets.UTF_8));
    }

    private void writeBytes(Uri uri, byte[] content) throws Exception {
        ContentResolver resolver = getContentResolver();
        OutputStream stream = resolver.openOutputStream(uri);
        if (stream == null) throw new IllegalStateException("No output stream");
        try {
            stream.write(content);
            stream.flush();
        } finally {
            stream.close();
        }
    }

    private String readUtf8(Uri uri) throws Exception {
        InputStream stream = getContentResolver().openInputStream(uri);
        if (stream == null) throw new IllegalStateException("No input stream");
        try {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int total = 0;
            int count;
            while ((count = stream.read(buffer)) != -1) {
                total += count;
                if (total > MAX_BACKUP_BYTES) throw new IllegalArgumentException("Backup too large");
                output.write(buffer, 0, count);
            }
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        } finally {
            stream.close();
        }
    }

    private String displayName(Uri uri) {
        Cursor cursor = null;
        try {
            cursor = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (cursor != null && cursor.moveToFirst()) return cursor.getString(0);
        } catch (Exception ignored) {
        } finally {
            if (cursor != null) cursor.close();
        }
        return "Android 백업 파일";
    }

    private void emit(String operation, String status, String filename, String content) {
        if (appWebView == null) return;
        String script = "window.dispatchEvent(new CustomEvent('samsungdang-backup-result',{detail:{operation:"
                + JSONObject.quote(operation) + ",status:" + JSONObject.quote(status)
                + (filename == null ? "" : ",filename:" + JSONObject.quote(filename))
                + (content == null ? "" : ",content:" + JSONObject.quote(content))
                + "}}))";
        appWebView.evaluateJavascript(script, null);
    }

    private void emitShare(String status) {
        if (appWebView == null) return;
        String script = "window.dispatchEvent(new CustomEvent('samsungdang-share-result',{detail:{status:"
                + JSONObject.quote(status) + "}}))";
        appWebView.evaluateJavascript(script, null);
    }

    private void emitImageSave(String status) {
        if (appWebView == null) return;
        String script = "window.dispatchEvent(new CustomEvent('samsungdang-image-save-result',{detail:{status:"
                + JSONObject.quote(status) + "}}))";
        appWebView.evaluateJavascript(script, null);
    }
}
