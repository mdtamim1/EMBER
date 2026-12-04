package com.ember.attendance;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationManager;
import android.os.Build;
import android.os.SystemClock;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Native app-private offline queue & monotonic/GPS clock attestation bridge.
 * Shared across https://localhost (0-MB cold boot) and https://ember-cyan-one.vercel.app.
 */
@CapacitorPlugin(name = "EmberOffline")
public class EmberOfflinePlugin extends Plugin {

    private static final String CONTEXT_FILE = "ember_offline_context.json";
    private static final String QUEUE_FILE = "ember_offline_queue.json";
    private static final int MAX_QUEUE_ITEMS = 25;
    private static final long MAX_GPS_FIX_AGE_MS = 180_000L;
    private static final Object FILE_LOCK = new Object();

    @PluginMethod
    public void saveOfflineContext(PluginCall call) {
        Context context = getContext();
        String contextJson = call.getString("contextJson");
        Long serverNowMs = call.hasOption("serverNowMs") ? call.getLong("serverNowMs") : null;
        if (context == null || contextJson == null || contextJson.trim().isEmpty()) {
            call.reject("Missing offline context payload.");
            return;
        }

        long elapsedNow = SystemClock.elapsedRealtime();
        synchronized (FILE_LOCK) {
            try {
                JSONObject wrapper = new JSONObject();
                wrapper.put("contextJson", contextJson);
                wrapper.put("anchorElapsedMs", elapsedNow);
                if (serverNowMs != null) {
                    wrapper.put("anchorServerMs", serverNowMs.longValue());
                }
                writeTextFile(new File(context.getFilesDir(), CONTEXT_FILE), wrapper.toString());

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("anchorElapsedMs", elapsedNow);
                call.resolve(res);
            } catch (Exception ex) {
                call.reject("Unable to persist offline context: " + ex.getMessage());
            }
        }
    }

    @PluginMethod
    public void getOfflineContext(PluginCall call) {
        Context context = getContext();
        long currentElapsed = SystemClock.elapsedRealtime();
        if (context == null) {
            JSObject empty = new JSObject();
            empty.put("exists", false);
            empty.put("currentElapsedMs", currentElapsed);
            call.resolve(empty);
            return;
        }

        synchronized (FILE_LOCK) {
            try {
                File file = new File(context.getFilesDir(), CONTEXT_FILE);
                if (!file.exists()) {
                    JSObject empty = new JSObject();
                    empty.put("exists", false);
                    empty.put("currentElapsedMs", currentElapsed);
                    call.resolve(empty);
                    return;
                }
                JSONObject wrapper = new JSONObject(readTextFile(file));
                JSObject res = new JSObject();
                res.put("exists", true);
                res.put("contextJson", wrapper.optString("contextJson", "{}"));
                if (wrapper.has("anchorElapsedMs")) {
                    res.put("anchorElapsedMs", wrapper.getLong("anchorElapsedMs"));
                }
                if (wrapper.has("anchorServerMs")) {
                    res.put("anchorServerMs", wrapper.getLong("anchorServerMs"));
                }
                res.put("currentElapsedMs", currentElapsed);
                call.resolve(res);
            } catch (Exception ex) {
                JSObject empty = new JSObject();
                empty.put("exists", false);
                empty.put("currentElapsedMs", currentElapsed);
                call.resolve(empty);
            }
        }
    }

    @PluginMethod
    public void clearOfflineContext(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            synchronized (FILE_LOCK) {
                File file = new File(context.getFilesDir(), CONTEXT_FILE);
                if (file.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    file.delete();
                }
            }
        }
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }

    @PluginMethod
    public void enqueueCheckIn(PluginCall call) {
        Context context = getContext();
        String payloadJson = call.getString("payloadJson");
        if (context == null || payloadJson == null || payloadJson.trim().isEmpty()) {
            call.reject("Missing check-in payload.");
            return;
        }

        long captureElapsedMs = SystemClock.elapsedRealtime();
        long captureWallMs = System.currentTimeMillis();
        Long gpsFixTimeMs = readFreshNativeGpsTime(context);

        synchronized (FILE_LOCK) {
            try {
                JSONObject item = new JSONObject(payloadJson);
                String queueId = item.optString("queueId", "");
                if (queueId.isEmpty()) {
                    call.reject("queueId is required.");
                    return;
                }

                // Stamp tamper-resistant native timestamps inside Java
                item.put("captureElapsedMs", captureElapsedMs);
                item.put("captureWallClockMs", captureWallMs);
                if (gpsFixTimeMs != null) {
                    item.put("gpsFixTimeMs", gpsFixTimeMs.longValue());
                }

                File ctxFile = new File(context.getFilesDir(), CONTEXT_FILE);
                if (ctxFile.exists()) {
                    try {
                        JSONObject wrapper = new JSONObject(readTextFile(ctxFile));
                        if (wrapper.has("anchorElapsedMs")) {
                            item.put("anchorElapsedMs", wrapper.getLong("anchorElapsedMs"));
                        }
                        if (wrapper.has("anchorServerMs")) {
                            item.put("anchorServerMs", wrapper.getLong("anchorServerMs"));
                        }
                        String ctxRaw = wrapper.optString("contextJson", "");
                        if (!ctxRaw.isEmpty()) {
                            JSONObject ctxObj = new JSONObject(ctxRaw);
                            String anchorToken = ctxObj.optString("anchorToken", "");
                            if (!anchorToken.isEmpty()) {
                                item.put("anchorToken", anchorToken);
                            }
                        }
                    } catch (Throwable ignored) {
                        // Anchor is optional; monotonic_sync & gps_time remain active
                    }
                }

                File qFile = new File(context.getFilesDir(), QUEUE_FILE);
                JSONArray queue = qFile.exists() ? new JSONArray(readTextFile(qFile)) : new JSONArray();
                JSONArray next = new JSONArray();
                for (int i = 0; i < queue.length(); i++) {
                    JSONObject existing = queue.optJSONObject(i);
                    if (existing != null && !queueId.equals(existing.optString("queueId"))) {
                        next.put(existing);
                    }
                }
                next.put(item);

                while (next.length() > MAX_QUEUE_ITEMS) {
                    JSONArray trimmed = new JSONArray();
                    for (int i = 1; i < next.length(); i++) {
                        trimmed.put(next.get(i));
                    }
                    next = trimmed;
                }

                writeTextFile(qFile, next.toString());

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("queueId", queueId);
                res.put("queueCount", next.length());
                res.put("captureElapsedMs", captureElapsedMs);
                if (gpsFixTimeMs != null) {
                    res.put("gpsFixTimeMs", gpsFixTimeMs.longValue());
                }
                call.resolve(res);
            } catch (Exception ex) {
                call.reject("Failed to queue offline check-in: " + ex.getMessage());
            }
        }
    }

    @PluginMethod
    public void getPendingQueue(PluginCall call) {
        Context context = getContext();
        long syncElapsedMs = SystemClock.elapsedRealtime();
        if (context == null) {
            JSObject res = new JSObject();
            res.put("itemsJson", "[]");
            res.put("syncElapsedMs", syncElapsedMs);
            call.resolve(res);
            return;
        }

        synchronized (FILE_LOCK) {
            try {
                File qFile = new File(context.getFilesDir(), QUEUE_FILE);
                String raw = qFile.exists() ? readTextFile(qFile) : "[]";
                JSObject res = new JSObject();
                res.put("itemsJson", raw.trim().isEmpty() ? "[]" : raw);
                res.put("syncElapsedMs", syncElapsedMs);
                call.resolve(res);
            } catch (Exception ex) {
                JSObject res = new JSObject();
                res.put("itemsJson", "[]");
                res.put("syncElapsedMs", syncElapsedMs);
                call.resolve(res);
            }
        }
    }

    @PluginMethod
    public void removeQueueItem(PluginCall call) {
        Context context = getContext();
        String queueId = call.getString("queueId");
        if (context == null || queueId == null || queueId.isEmpty()) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("remaining", 0);
            call.resolve(res);
            return;
        }

        synchronized (FILE_LOCK) {
            try {
                File qFile = new File(context.getFilesDir(), QUEUE_FILE);
                if (!qFile.exists()) {
                    JSObject res = new JSObject();
                    res.put("ok", true);
                    res.put("remaining", 0);
                    call.resolve(res);
                    return;
                }
                JSONArray queue = new JSONArray(readTextFile(qFile));
                JSONArray next = new JSONArray();
                for (int i = 0; i < queue.length(); i++) {
                    JSONObject existing = queue.optJSONObject(i);
                    if (existing != null && !queueId.equals(existing.optString("queueId"))) {
                        next.put(existing);
                    }
                }
                writeTextFile(qFile, next.toString());

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("remaining", next.length());
                call.resolve(res);
            } catch (Exception ex) {
                call.reject("Failed to remove queued check-in: " + ex.getMessage());
            }
        }
    }

    @SuppressLint("MissingPermission")
    private Long readFreshNativeGpsTime(Context context) {
        boolean hasPerm =
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        if (!hasPerm) {
            return null;
        }

        LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) {
            return null;
        }

        List<String> providers = new ArrayList<>();
        providers.add(LocationManager.GPS_PROVIDER);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            providers.add(LocationManager.FUSED_PROVIDER);
        }
        providers.add(LocationManager.NETWORK_PROVIDER);
        providers.add(LocationManager.PASSIVE_PROVIDER);

        for (String provider : providers) {
            try {
                Location loc = lm.getLastKnownLocation(provider);
                if (loc == null) continue;
                boolean isMock =
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? loc.isMock() : isLegacyMock(loc);
                if (isMock) continue;
                long elapsedNanos = loc.getElapsedRealtimeNanos();
                if (elapsedNanos > 0L) {
                    long ageMs = (SystemClock.elapsedRealtimeNanos() - elapsedNanos) / 1_000_000L;
                    if (ageMs >= -5_000L && ageMs <= MAX_GPS_FIX_AGE_MS && loc.getTime() > 0L) {
                        return loc.getTime();
                    }
                }
            } catch (Throwable ignored) {
                // Continue checking fallback providers
            }
        }
        return null;
    }

    @SuppressWarnings("deprecation")
    private boolean isLegacyMock(Location loc) {
        return loc.isFromMockProvider();
    }

    private String readTextFile(File file) throws Exception {
        try (FileInputStream fis = new FileInputStream(file)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int len;
            while ((len = fis.read(buf)) != -1) {
                out.write(buf, 0, len);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private void writeTextFile(File file, String content) throws Exception {
        try (FileOutputStream fos = new FileOutputStream(file, false)) {
            fos.write(content.getBytes(StandardCharsets.UTF_8));
            fos.flush();
        }
    }
}
