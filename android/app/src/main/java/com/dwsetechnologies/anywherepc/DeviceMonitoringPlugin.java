package com.dwsetechnologies.anywherepc;

import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;

@CapacitorPlugin(name = "DeviceMonitoring")
public class DeviceMonitoringPlugin extends Plugin {
    @PluginMethod
    public void startMonitoring(PluginCall call) {
        String id = call.getString("deviceId");
        String token = call.getString("deviceToken");
        String url = call.getString("supabaseUrl");
        String key = call.getString("anonKey");
        if (id == null || token == null || url == null || key == null ||
            id.isEmpty() || token.isEmpty() || url.isEmpty() || key.isEmpty()) {
            call.reject("Device ID, device token and Supabase connection are required.");
            return;
        }
        Intent intent = new Intent(getContext(), DeviceMonitoringService.class);
        intent.putExtra("device_id", id);
        intent.putExtra("device_token", token);
        intent.putExtra("supabase_url", url);
        intent.putExtra("anon_key", key);
        try {
            ContextCompat.startForegroundService(getContext(), intent);
            JSObject result = new JSObject();
            result.put("state", "starting");
            result.put("message", "Monitoring service started. Use its notification to stop.");
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not start monitoring: " + e.getMessage());
        }
    }

    /** Resume monitoring only when this installation previously saved credentials and enabled it. */
    @PluginMethod
    public void startSavedMonitoring(PluginCall call) {
        try {
            if (!DeviceCredentialStore.isMonitoringEnabled(getContext())) {
                JSObject result = new JSObject();
                result.put("state", "not_enabled");
                call.resolve(result);
                return;
            }
            if (DeviceCredentialStore.load(getContext()) == null) {
                JSObject result = new JSObject();
                result.put("state", "not_configured");
                call.resolve(result);
                return;
            }
            Intent intent = new Intent(getContext(), DeviceMonitoringService.class);
            ContextCompat.startForegroundService(getContext(), intent);
            JSObject result = new JSObject();
            result.put("state", "starting");
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not resume monitoring: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopMonitoring(PluginCall call) {
        Intent intent = new Intent(getContext(), DeviceMonitoringService.class).setAction("STOP");
        getContext().startService(intent);
        call.resolve();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("state", DeviceMonitoringService.getState());
        call.resolve(result);
    }
}
