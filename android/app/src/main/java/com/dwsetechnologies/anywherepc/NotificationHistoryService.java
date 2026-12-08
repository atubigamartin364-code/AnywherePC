package com.dwsetechnologies.anywherepc;

import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Optional notification-history metadata capture.
 * Stores only app package, event kind and timestamp; never notification text,
 * title, sender, actions, images or other notification payload.
 */
public final class NotificationHistoryService extends NotificationListenerService {
    private static final String PREFS = "anywherepc_notification_history";
    private static final String KEY = "events";
    private static final int MAX_EVENTS = 300;

    @Override public void onNotificationPosted(StatusBarNotification sbn) {
        record(sbn, "posted");
    }

    @Override public void onNotificationRemoved(StatusBarNotification sbn) {
        record(sbn, "removed");
    }

    private void record(StatusBarNotification sbn, String kind) {
        if (sbn == null || sbn.getPackageName() == null) return;
        try {
            SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
            JSONArray previous;
            try { previous = new JSONArray(prefs.getString(KEY, "[]")); }
            catch (Exception ignored) { previous = new JSONArray(); }
            JSONObject item = new JSONObject();
            item.put("package_name", sbn.getPackageName());
            item.put("event_type", kind);
            item.put("event_time", System.currentTimeMillis());
            item.put("notification_key_hash", Integer.toHexString(
                String.valueOf(sbn.getKey()).hashCode()));
            JSONArray next = new JSONArray();
            int start = Math.max(0, previous.length() - (MAX_EVENTS - 1));
            for (int i = start; i < previous.length(); i++) next.put(previous.get(i));
            next.put(item);
            prefs.edit().putString(KEY, next.toString()).apply();
        } catch (Exception ignored) {
            // Notification handling must never interfere with the source app.
        }
    }

    static JSONArray readEvents(android.content.Context context) {
        try {
            return new JSONArray(context.getSharedPreferences(PREFS, MODE_PRIVATE)
                .getString(KEY, "[]"));
        } catch (Exception ignored) { return new JSONArray(); }
    }

    static void clearEvents(android.content.Context context) {
        context.getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(KEY).apply();
    }
}
