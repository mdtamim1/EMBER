package com.ember.attendance;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private static final int REQUEST_EMBER_PERMISSIONS = 1001;
    private static final int REQUEST_EMBER_WEB_PERMISSIONS = 1002;
    private static final String PREFS_NAME = "ember_app_prefs";
    private static final String KEY_INITIAL_PERMS_ASKED = "initial_permissions_asked_v1";
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;
    private PermissionRequest pendingWebPermissionRequest;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(EmberLocationSecurityPlugin.class);
        registerPlugin(EmberOfflinePlugin.class);
        registerPlugin(EmberUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        configureWebViewForCamera();
        requestInitialPermissions();
        registerNetworkRestoreMonitor();
    }

    @Override
    public void onDestroy() {
        if (pendingWebPermissionRequest != null) {
            try {
                pendingWebPermissionRequest.deny();
            } catch (Throwable ignored) {
                // Ignore if already settled
            }
            pendingWebPermissionRequest = null;
        }
        unregisterNetworkRestoreMonitor();
        super.onDestroy();
    }

    @Override
    public void onPause() {
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    public void onStop() {
        CookieManager.getInstance().flush();
        super.onStop();
    }

    private void configureWebViewForCamera() {
        if (this.bridge == null || this.bridge.getWebView() == null) {
            return;
        }

        WebView webView = this.bridge.getWebView();
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        // Native app shell feel: no edge glow bounce, no browser scrollbars, no pinch zoom, no text-copy popups
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setHapticFeedbackEnabled(true);
        webView.setOnLongClickListener(v -> {
            WebView.HitTestResult hit = webView.getHitTestResult();
            return hit == null || hit.getType() != WebView.HitTestResult.EDIT_TEXT_TYPE;
        });

        WebSettings settings = webView.getSettings();
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setDomStorageEnabled(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setSaveFormData(false);

        webView.setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                if (request == null || !isTrustedOrigin(request.getOrigin())) {
                    if (request != null) {
                        request.deny();
                    }
                    return;
                }

                List<String> requestedResources = Arrays.asList(request.getResources());
                boolean needsVideo = requestedResources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
                boolean needsAudio = requestedResources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE);

                boolean hasCamera = !needsVideo
                    || ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                        == PackageManager.PERMISSION_GRANTED;
                boolean hasAudio = !needsAudio
                    || ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                        == PackageManager.PERMISSION_GRANTED;

                if (hasCamera && hasAudio) {
                    runOnUiThread(() -> request.grant(request.getResources()));
                    return;
                }

                List<String> missingRuntime = new ArrayList<>();
                if (!hasCamera) {
                    missingRuntime.add(Manifest.permission.CAMERA);
                }
                if (!hasAudio) {
                    missingRuntime.add(Manifest.permission.RECORD_AUDIO);
                }
                if (!missingRuntime.isEmpty()) {
                    runOnUiThread(() -> {
                        if (pendingWebPermissionRequest != null && pendingWebPermissionRequest != request) {
                            try {
                                pendingWebPermissionRequest.deny();
                            } catch (Throwable ignored) {
                                // Ignore stale request
                            }
                        }
                        pendingWebPermissionRequest = request;
                        ActivityCompat.requestPermissions(
                            MainActivity.this,
                            missingRuntime.toArray(new String[0]),
                            REQUEST_EMBER_WEB_PERMISSIONS
                        );
                    });
                    return;
                }

                super.onPermissionRequest(request);
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(
                String origin,
                GeolocationPermissions.Callback callback
            ) {
                Uri originUri = origin != null ? Uri.parse(origin) : null;
                boolean hasLocation =
                    ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.ACCESS_FINE_LOCATION)
                        == PackageManager.PERMISSION_GRANTED
                    || ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.ACCESS_COARSE_LOCATION)
                        == PackageManager.PERMISSION_GRANTED;

                if (originUri != null && isTrustedOrigin(originUri) && hasLocation) {
                    callback.invoke(origin, true, true);
                    return;
                }

                super.onGeolocationPermissionsShowPrompt(origin, callback);
            }
        });
    }

    private void requestInitialPermissions() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (prefs.getBoolean(KEY_INITIAL_PERMS_ASKED, false)) {
            return;
        }

        List<String> missingPermissions = new ArrayList<>();

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            missingPermissions.add(Manifest.permission.CAMERA);
        }

        boolean hasAnyLocation =
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;

        if (!hasAnyLocation) {
            missingPermissions.add(Manifest.permission.ACCESS_FINE_LOCATION);
            missingPermissions.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }

        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
        ) {
            missingPermissions.add(Manifest.permission.POST_NOTIFICATIONS);
        }

        prefs.edit().putBoolean(KEY_INITIAL_PERMS_ASKED, true).apply();

        if (!missingPermissions.isEmpty()) {
            ActivityCompat.requestPermissions(
                this,
                missingPermissions.toArray(new String[0]),
                REQUEST_EMBER_PERMISSIONS
            );
        }
    }

    @Override
    public void onRequestPermissionsResult(
        int requestCode,
        String[] permissions,
        int[] grantResults
    ) {
        if (requestCode == REQUEST_EMBER_WEB_PERMISSIONS && pendingWebPermissionRequest != null) {
            PermissionRequest webRequest = pendingWebPermissionRequest;
            pendingWebPermissionRequest = null;

            List<String> requested = Arrays.asList(webRequest.getResources());
            boolean needsVideo = requested.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
            boolean needsAudio = requested.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE);

            boolean hasCamera = !needsVideo
                || ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                    == PackageManager.PERMISSION_GRANTED;
            boolean hasAudio = !needsAudio
                || ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                    == PackageManager.PERMISSION_GRANTED;

            if (hasCamera && hasAudio) {
                webRequest.grant(webRequest.getResources());
            } else {
                webRequest.deny();
            }
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    private boolean isTrustedOrigin(Uri origin) {
        if (origin == null || origin.getHost() == null) {
            return false;
        }

        String host = origin.getHost().toLowerCase(Locale.ROOT);
        if (
            "ember-cyan-one.vercel.app".equals(host)
            || "ember-tamim-labs.vercel.app".equals(host)
            || "localhost".equals(host)
            || "127.0.0.1".equals(host)
        ) {
            return true;
        }

        if (this.bridge != null && this.bridge.getServerUrl() != null) {
            Uri serverUri = Uri.parse(this.bridge.getServerUrl());
            return serverUri != null
                && serverUri.getHost() != null
                && serverUri.getHost().toLowerCase(Locale.ROOT).equals(host);
        }

        return false;
    }

    @SuppressLint("MissingPermission")
    private void registerNetworkRestoreMonitor() {
        try {
            connectivityManager = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (connectivityManager == null) {
                return;
            }
            networkCallback = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network network) {
                    scheduleOnlineSyncRedirect();
                }

                @Override
                public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) {
                    if (
                        caps != null
                        && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    ) {
                        scheduleOnlineSyncRedirect();
                    }
                }
            };
            connectivityManager.registerDefaultNetworkCallback(networkCallback);
        } catch (Throwable ignored) {
            // Optional auto-reconnect convenience
        }
    }

    private void unregisterNetworkRestoreMonitor() {
        mainHandler.removeCallbacksAndMessages(null);
        if (connectivityManager != null && networkCallback != null) {
            try {
                connectivityManager.unregisterNetworkCallback(networkCallback);
            } catch (Throwable ignored) {
                // Ignore if already unregistered
            }
            networkCallback = null;
        }
    }

    private void scheduleOnlineSyncRedirect() {
        mainHandler.removeCallbacksAndMessages(null);
        mainHandler.postDelayed(() -> {
            if (this.bridge == null || this.bridge.getWebView() == null) {
                return;
            }
            WebView webView = this.bridge.getWebView();
            String currentUrl = webView.getUrl();
            if (currentUrl != null && currentUrl.startsWith("https://localhost")) {
                webView.evaluateJavascript(
                    "if (!window.__emberCaptureBusy) { window.location.replace('https://ember-cyan-one.vercel.app/staff'); }",
                    null
                );
            }
        }, 1200L);
    }
}
