package com.dwsetechnologies.anywherepc;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScreenCapturePlugin.class);
        registerPlugin(DeviceMonitoringPlugin.class);
        registerPlugin(DeviceLocationPlugin.class);
        registerPlugin(DeviceAdminPlugin.class);
        registerPlugin(StudyAlarmPlugin.class);
        registerPlugin(UsageHistoryPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
