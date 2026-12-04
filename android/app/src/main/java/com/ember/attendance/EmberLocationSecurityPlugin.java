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
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationServices;
import java.util.ArrayList;
import java.util.List;

/**
 * Inspects Android LocationManager and Play Services FusedLocationProvider
 * to detect active Fake GPS / Mock Location providers before attendance submission.
 */
@CapacitorPlugin(name = "EmberLocationSecurity")
public class EmberLocationSecurityPlugin extends Plugin {

    private static final long MAX_LOCATION_AGE_MS = 180_000L;
    private static final long MAX_FUTURE_SKEW_MS = 5_000L;

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void checkMockLocation(PluginCall call) {
        Context context = getContext();
        if (context == null || !hasLocationPermission(context)) {
            JSObject result = new JSObject();
            result.put("checked", false);
            result.put("isMock", false);
            call.resolve(result);
            return;
        }

        String mockProvider = findFreshMockInLocationManager(context);
        if (mockProvider != null) {
            JSObject result = new JSObject();
            result.put("checked", true);
            result.put("isMock", true);
            result.put("provider", mockProvider);
            call.resolve(result);
            return;
        }

        try {
            FusedLocationProviderClient fusedClient = LocationServices.getFusedLocationProviderClient(context);
            fusedClient
                .getLastLocation()
                .addOnCompleteListener(task -> {
                    JSObject result = new JSObject();
                    result.put("checked", true);
                    if (task.isSuccessful()) {
                        Location fusedLocation = task.getResult();
                        if (isFreshLocation(fusedLocation) && isLocationMock(fusedLocation)) {
                            result.put("isMock", true);
                            result.put("provider", "fused_gms");
                            call.resolve(result);
                            return;
                        }
                    }
                    result.put("isMock", false);
                    call.resolve(result);
                });
        } catch (Throwable ignored) {
            JSObject result = new JSObject();
            result.put("checked", true);
            result.put("isMock", false);
            call.resolve(result);
        }
    }

    private boolean hasLocationPermission(Context context) {
        return (
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED
        );
    }

    @SuppressLint("MissingPermission")
    private String findFreshMockInLocationManager(Context context) {
        LocationManager locationManager = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (locationManager == null) {
            return null;
        }

        List<String> providers = new ArrayList<>();
        providers.add(LocationManager.GPS_PROVIDER);
        providers.add(LocationManager.NETWORK_PROVIDER);
        providers.add(LocationManager.PASSIVE_PROVIDER);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            providers.add(LocationManager.FUSED_PROVIDER);
        }

        for (String provider : providers) {
            try {
                Location location = locationManager.getLastKnownLocation(provider);
                if (isFreshLocation(location) && isLocationMock(location)) {
                    return provider;
                }
            } catch (Throwable ignored) {
                // Provider may not exist on this hardware
            }
        }
        return null;
    }

    private boolean isFreshLocation(Location location) {
        if (location == null) {
            return false;
        }
        long elapsedNanos = location.getElapsedRealtimeNanos();
        if (elapsedNanos <= 0L) {
            long wallAgeMs = System.currentTimeMillis() - location.getTime();
            return wallAgeMs >= -MAX_FUTURE_SKEW_MS && wallAgeMs <= MAX_LOCATION_AGE_MS;
        }
        long ageMs = (SystemClock.elapsedRealtimeNanos() - elapsedNanos) / 1_000_000L;
        return ageMs >= -MAX_FUTURE_SKEW_MS && ageMs <= MAX_LOCATION_AGE_MS;
    }

    private boolean isLocationMock(Location location) {
        if (location == null) {
            return false;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return location.isMock();
        }
        return isLegacyMockProvider(location);
    }

    @SuppressWarnings("deprecation")
    private boolean isLegacyMockProvider(Location location) {
        return location.isFromMockProvider();
    }
}
