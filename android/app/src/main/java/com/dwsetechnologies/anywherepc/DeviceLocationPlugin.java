package com.dwsetechnologies.anywherepc;

import android.Manifest;
import android.content.Context;
import android.location.Location;
import android.location.Geocoder;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "DeviceLocation",
    permissions = {
        @Permission(alias = "fine", strings = { Manifest.permission.ACCESS_FINE_LOCATION }),
        @Permission(alias = "coarse", strings = { Manifest.permission.ACCESS_COARSE_LOCATION })
    }
)
public class DeviceLocationPlugin extends Plugin {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private LocationManager locationManager;
    private LocationListener activeListener;

    @PluginMethod
    public void shareCurrentLocation(PluginCall call) {
        if (!hasPermission("fine") && !hasPermission("coarse")) {
            requestPermissionForAliases(new String[]{"fine", "coarse"}, call, "locationPermissionCallback");
            return;
        }
        captureAndUpload(call);
    }

    @PermissionCallback
    private void locationPermissionCallback(PluginCall call) {
        if (!hasPermission("fine") && !hasPermission("coarse")) {
            call.reject("Location permission was not granted.");
            return;
        }
        captureAndUpload(call);
    }

    private void captureAndUpload(PluginCall call) {
        String deviceId = call.getString("deviceId");
        if (deviceId == null || deviceId.isEmpty()) {
            call.reject("Select a registered device first.");
            return;
        }
        try {
            locationManager = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
            String provider = null;
            if (hasPermission("fine") && locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                provider = LocationManager.GPS_PROVIDER;
            } else if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                provider = LocationManager.NETWORK_PROVIDER;
            }
            if (provider == null) {
                call.reject("Enable device location services and try again.");
                return;
            }
            final String selectedProvider = provider;
            activeListener = new LocationListener() {
                @Override public void onLocationChanged(Location location) {
                    if (activeListener != null) locationManager.removeUpdates(activeListener);
                    handler.removeCallbacksAndMessages(call);
                    if (!location.hasAccuracy() || location.getAccuracy() > 5000f) {
                        call.reject("The location fix is too imprecise for reliable device tracking (over 5 km). Allow Precise location and turn on GPS, then try again.");
                        return;
                    }
                    new Thread(() -> uploadLocation(call, deviceId, location), "AnywherePC-Location").start();
                }
                @Override public void onProviderDisabled(String p) {}
                @Override public void onProviderEnabled(String p) {}
                @Override public void onStatusChanged(String p, int status, Bundle extras) {}
            };
            LocationListener listener = activeListener;
            handler.postAtTime(() -> {
                if (activeListener == listener) {
                    try { locationManager.removeUpdates(listener); } catch (Exception ignored) {}
                    activeListener = null;
                    call.reject("Could not obtain a location fix. Check GPS/network and try again.");
                }
            }, call, android.os.SystemClock.uptimeMillis() + 25000L);
            locationManager.requestSingleUpdate(selectedProvider, listener, Looper.getMainLooper());
        } catch (SecurityException e) {
            call.reject("Location permission is required.");
        } catch (Exception e) {
            call.reject("Location request failed: " + e.getMessage());
        }
    }

    private void uploadLocation(PluginCall call, String deviceId, Location location) {
        HttpURLConnection connection = null;
        try {
            JSONObject credentials = DeviceCredentialStore.load(getContext());
            if (credentials == null || !deviceId.equals(credentials.getString("device_id"))) {
                call.reject("This device is not registered for monitoring.");
                return;
            }
            String base = credentials.getString("supabase_url").replaceAll("/+$", "");
            URL endpoint = new URL(base + "/functions/v1/device-location-report");
            connection = (HttpURLConnection) endpoint.openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(20000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("apikey", credentials.getString("anon_key"));
            connection.setRequestProperty("Authorization", "Bearer " + credentials.getString("device_token"));
            JSONObject body = new JSONObject();
            body.put("device_id", deviceId);
            body.put("latitude", location.getLatitude());
            body.put("longitude", location.getLongitude());
            body.put("accuracy_m", location.hasAccuracy() ? location.getAccuracy() : JSONObject.NULL);
            try {
                Geocoder geocoder = new Geocoder(getContext(), java.util.Locale.getDefault());
                java.util.List<android.location.Address> addresses = geocoder.getFromLocation(location.getLatitude(), location.getLongitude(), 1);
                if (addresses != null && !addresses.isEmpty()) {
                    android.location.Address a = addresses.get(0);
                    java.util.LinkedHashSet<String> parts = new java.util.LinkedHashSet<>();
                    String[] candidates = {a.getSubLocality(), a.getLocality(), a.getSubAdminArea(), a.getAdminArea(), a.getCountryName()};
                    for (String part : candidates) if (part != null && !part.trim().isEmpty()) parts.add(part.trim());
                    if (!parts.isEmpty()) body.put("area_name", android.text.TextUtils.join(", ", parts));
                }
            } catch (Exception geocodeError) { android.util.Log.d("AnywherePCLocation", "Area-name lookup unavailable."); }
            byte[] bytes = body.toString().getBytes("UTF-8");
            connection.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream out = connection.getOutputStream()) { out.write(bytes); }
            int code = connection.getResponseCode();
            InputStream stream = code >= 200 && code < 300 ? connection.getInputStream() : connection.getErrorStream();
            StringBuilder response = new StringBuilder();
            if (stream != null) {
                try (java.io.BufferedReader reader = new java.io.BufferedReader(new java.io.InputStreamReader(stream, "UTF-8"))) {
                    String line; while ((line = reader.readLine()) != null) response.append(line);
                }
            }
            if (code < 200 || code >= 300) throw new java.io.IOException("Location upload HTTP " + code + ": " + response);
            JSObject result = new JSObject();
            result.put("latitude", location.getLatitude());
            result.put("longitude", location.getLongitude());
            result.put("accuracy", location.hasAccuracy() ? location.getAccuracy() : -1);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not share location: " + e.getMessage());
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}