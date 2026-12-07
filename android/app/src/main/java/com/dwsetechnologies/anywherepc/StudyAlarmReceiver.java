package com.dwsetechnologies.anywherepc;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public final class StudyAlarmReceiver extends BroadcastReceiver {
    private static final String CHANNEL = "anywherepc_study";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;

        String title = intent.getStringExtra("title");
        if (title == null) title = "AnywherePC study reminder";

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel(
                CHANNEL, "Study and submission alarms", NotificationManager.IMPORTANCE_HIGH
            ));
        }

        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(context, CHANNEL)
            : new Notification.Builder(context);

        Notification notification = builder
            .setSmallIcon(context.getApplicationInfo().icon)
            .setContentTitle("AnywherePC reminder")
            .setContentText(title)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            .build();

        try {
            String alarmId = intent.getStringExtra("id");
            nm.notify(("anywherepc-" + alarmId).hashCode(), notification);
            if (alarmId == null) return;

            android.content.SharedPreferences prefs = context.getSharedPreferences(
                "anywherepc_study_alarms", Context.MODE_PRIVATE
            );
            String saved = prefs.getString(alarmId, null);
            if (saved == null) return;

            String[] parts = saved.split("\\n", -1);
            if (parts.length < 3) {
                prefs.edit().remove(alarmId).apply();
                return;
            }

            long oldTime = Long.parseLong(parts[1]);
            long interval = "daily".equals(parts[2]) ? 86400000L
                : ("weekly".equals(parts[2]) ? 604800000L : 0L);

            if (interval > 0) {
                long nextTime = oldTime + interval;
                prefs.edit().putString(alarmId, parts[0] + "\\n" + nextTime + "\\n" + parts[2]).apply();
                StudyAlarmPlugin.scheduleAlarm(context, alarmId, parts[0], nextTime);
            } else {
                prefs.edit().remove(alarmId).apply();
            }
        } catch (NumberFormatException ignored) {
            // Invalid saved alarm data is ignored safely.
        } catch (SecurityException ignored) {
            // Notifications may be disabled by the user.
        }
    }
}
