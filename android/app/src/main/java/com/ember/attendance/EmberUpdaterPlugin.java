package com.ember.attendance;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native in-app APK downloader & Package Installer launcher for EMBER direct Android releases.
 */
@CapacitorPlugin(name = "EmberUpdater")
public class EmberUpdaterPlugin extends Plugin {

    private static final String ALLOWED_PREFIX = "https://github.com/mdtamim1/EMBER/";
    private static final String UPDATE_DIR = "updates";
    private static final String APK_FILENAME = "EMBER-update.apk";
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void canRequestPackageInstalls(PluginCall call) {
        Context context = getContext();
        boolean canInstall =
            context != null
            && (Build.VERSION.SDK_INT < Build.VERSION_CODES.O
                || context.getPackageManager().canRequestPackageInstalls());

        JSObject res = new JSObject();
        res.put("canInstall", canInstall);
        call.resolve(res);
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        Context context = getContext();
        String apkUrl = call.getString("apkUrl");
        if (context == null || apkUrl == null || !apkUrl.startsWith(ALLOWED_PREFIX)) {
            call.reject("Invalid or untrusted EMBER update URL.");
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            File tempFile = null;
            try {
                File updateDir = new File(context.getCacheDir(), UPDATE_DIR);
                if (!updateDir.exists() && !updateDir.mkdirs()) {
                    throw new IllegalStateException("Unable to create update cache directory.");
                }

                File finalApk = new File(updateDir, APK_FILENAME);
                tempFile = new File(updateDir, APK_FILENAME + ".tmp");

                emitProgress("downloading", 2);
                conn = openHttpsWithRedirects(apkUrl, 5);
                int statusCode = conn.getResponseCode();
                if (statusCode < 200 || statusCode >= 300) {
                    throw new IllegalStateException("Download failed with HTTP " + statusCode);
                }

                long totalBytes = conn.getContentLengthLong();
                long downloaded = 0L;
                int lastPercent = 2;

                try (
                    InputStream in = conn.getInputStream();
                    FileOutputStream out = new FileOutputStream(tempFile, false)
                ) {
                    byte[] buffer = new byte[16 * 1024];
                    int bytesRead;
                    while ((bytesRead = in.read(buffer)) != -1) {
                        out.write(buffer, 0, bytesRead);
                        downloaded += bytesRead;
                        if (totalBytes > 0) {
                            int pct = (int) Math.min(99L, (downloaded * 100L) / totalBytes);
                            if (pct >= lastPercent + 3) {
                                lastPercent = pct;
                                emitProgress("downloading", pct);
                            }
                        }
                    }
                    out.flush();
                }

                if (finalApk.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    finalApk.delete();
                }
                if (!tempFile.renameTo(finalApk)) {
                    throw new IllegalStateException("Unable to finalize downloaded APK.");
                }

                emitProgress("ready", 100);

                if (
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    && !context.getPackageManager().canRequestPackageInstalls()
                ) {
                    openUnknownSourcesPermissionSettings(context);
                    JSObject res = new JSObject();
                    res.put("status", "permission_required");
                    res.put("apkReady", true);
                    call.resolve(res);
                    return;
                }

                launchApkInstallerIntent(context, finalApk);
                JSObject res = new JSObject();
                res.put("status", "installer_opened");
                res.put("apkReady", true);
                call.resolve(res);
            } catch (Exception ex) {
                if (tempFile != null && tempFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tempFile.delete();
                }
                call.reject("Update download failed: " + ex.getMessage());
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void installDownloadedApk(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("App context unavailable.");
            return;
        }

        File apkFile = new File(new File(context.getCacheDir(), UPDATE_DIR), APK_FILENAME);
        if (!apkFile.exists()) {
            call.reject("No downloaded update APK found.");
            return;
        }

        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            && !context.getPackageManager().canRequestPackageInstalls()
        ) {
            openUnknownSourcesPermissionSettings(context);
            JSObject res = new JSObject();
            res.put("status", "permission_required");
            call.resolve(res);
            return;
        }

        try {
            launchApkInstallerIntent(context, apkFile);
            JSObject res = new JSObject();
            res.put("status", "installer_opened");
            call.resolve(res);
        } catch (Exception ex) {
            call.reject("Unable to launch installer: " + ex.getMessage());
        }
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private HttpURLConnection openHttpsWithRedirects(String initialUrl, int maxHops)
        throws Exception {
        String currentUrl = initialUrl;
        for (int i = 0; i <= maxHops; i++) {
            if (!currentUrl.startsWith("https://")) {
                throw new SecurityException("Blocked non-HTTPS update redirect.");
            }
            URI currentUri = URI.create(currentUrl);
            URL url = currentUri.toURL();
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15_000);
            conn.setReadTimeout(45_000);
            conn.setRequestProperty("User-Agent", "EMBERAndroidApp/1.0");
            int code = conn.getResponseCode();
            if (
                code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == HttpURLConnection.HTTP_MOVED_PERM
                || code == HttpURLConnection.HTTP_SEE_OTHER
                || code == 307
                || code == 308
            ) {
                String next = conn.getHeaderField("Location");
                conn.disconnect();
                if (next == null || next.trim().isEmpty()) {
                    throw new IllegalStateException("Empty redirect location.");
                }
                currentUrl = currentUri.resolve(next).toString();
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("Too many redirects downloading update.");
    }

    private void openUnknownSourcesPermissionSettings(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + context.getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        }
    }

    private void launchApkInstallerIntent(Context context, File apkFile) {
        Uri apkUri = FileProvider.getUriForFile(
            context,
            context.getPackageName() + ".fileprovider",
            apkFile
        );
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK
        );
        context.startActivity(intent);
    }

    private void emitProgress(String stage, int progress) {
        JSObject data = new JSObject();
        data.put("stage", stage);
        data.put("progress", progress);
        notifyListeners("updateProgress", data);
    }
}
