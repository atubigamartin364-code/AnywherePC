package com.dwsetechnologies.anywherepc;

import android.content.Intent;
import android.provider.Settings;
import android.text.TextUtils;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;

@CapacitorPlugin(name = "NotificationHistory")
public final class NotificationHistoryPlugin extends Plugin {
    private boolean isEnabled() {
        String listeners = Settings.Secure.getString(
            getContext().getContentResolver(), "enabled_notification_listeners");
        return !TextUtils.isEmpty(listeners) &&
            listeners.contains(getContext().getPackageName());
    }

    @PluginMethod public void permissionStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", isEnabled());
        result.put("capturesContent", false);
        call.resolve(result);
    }

    @PluginMethod public void requestAccess(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject result = new JSObject();
            result.put("opened", true);
            result.put("userMustEnable", true);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not open Android Notification Access settings.", error);
        }
    }

    @PluginMethod public void getEvents(PluginCall call) {
        if (!isEnabled()) {
            call.reject("Enable AnywherePC in Android Notification Access settings first.");
            return;
        }
        JSONArray events = NotificationHistoryService.readEvents(getContext());
        JSObject result = new JSObject();
        JSArray rows = new JSArray();
        for (int i = 0; i < events.length(); i++) {
            try {
                org.json.JSONObject item = events.getJSONObject(i);
                JSObject row = new JSObject();
                row.put("package_name", item.optString("package_name", ""));
                row.put("event_type", item.optString("event_type", ""));
                row.put("event_time", item.optLong("event_time", 0));
                row.put("notification_key_hash", item.optString("notification_key_hash", ""));
                rows.put(row);
            } catch (Exception ignored) { }
        }
        result.put("events", rows);
        result.put("capturesContent", false);
        call.resolve(result);
    }

    @PluginMethod public void clearEvents(PluginCall call) {
        NotificationHistoryService.clearEvents(getContext());
        JSObject result = new JSObject();
        result.put("cleared", true);
        call.resolve(result);
    }
}
