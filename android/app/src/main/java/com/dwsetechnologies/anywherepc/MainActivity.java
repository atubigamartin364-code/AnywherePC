package com.dwsetechnologies.anywherepc;

import android.content.Intent;
import android.os.Bundle;\nimport android.os.Build;
import android.util.Log;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "AnywherePCMain";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScreenCapturePlugin.class);
        registerPlugin(DeviceMonitoringPlugin.class);
        registerPlugin(DeviceLocationPlugin.class);
        registerPlugin(DeviceAdminPlugin.class);
        registerPlugin(StudyAlarmPlugin.class);
        registerPlugin(UsageHistoryPlugin.class);
        super.onCreate(savedInstanceState);\n\n        // Request the visible monitoring notification permission during first launch.\n        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {\n            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 7301);\n        }

        // Resume only a monitoring session the device owner previously enabled.
        // This avoids requiring Termux or a manual reconnect after reopening the app.
        try {
            if (DeviceCredentialStore.isMonitoringEnabled(this)
                    && DeviceCredentialStore.load(this) != null) {
                ContextCompat.startForegroundService(
                    this, new Intent(this, DeviceMonitoringService.class));
            }
        } catch (Exception error) {
            Log.e(TAG, "Could not resume saved device monitoring.", error);
        }
    }
}
