package com.dwsetechnologies.anywherepc;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

/** Restarts only monitoring that the device owner previously enabled in the app. */
public final class BootReceiver extends BroadcastReceiver {
    private static final String TAG = "AnywherePCBoot";

    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
                && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) return;
        StudyAlarmPlugin.restore(context);
        if (!DeviceCredentialStore.isMonitoringEnabled(context)) return;

        Intent service = new Intent(context, DeviceMonitoringService.class);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(service);
            } else {
                context.startService(service);
            }
        } catch (RuntimeException error) {
            Log.e(TAG, "Could not restore previously enabled monitoring.", error);
        }
    }
}
