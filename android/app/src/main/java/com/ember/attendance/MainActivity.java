package com.ember.attendance;

import android.Manifest;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.CookieManager;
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

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        configureWebViewForCamera();
        requestInitialPermissions();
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

                super.onPermissionRequest(request);
            }
        });
    }

    private void requestInitialPermissions() {
        List<String> missingPermissions = new ArrayList<>();

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            missingPermissions.add(Manifest.permission.CAMERA);
        }

        if (
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                != PackageManager.PERMISSION_GRANTED
        ) {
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

        if (!missingPermissions.isEmpty()) {
            ActivityCompat.requestPermissions(
                this,
                missingPermissions.toArray(new String[0]),
                REQUEST_EMBER_PERMISSIONS
            );
        }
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
}
