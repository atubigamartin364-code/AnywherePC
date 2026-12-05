package com.dwsetechnologies.anywherepc;

import androidx.activity.result.ActivityResult;

import android.app.Activity;
import android.content.*;
import android.media.projection.MediaProjectionManager;
import androidx.core.content.ContextCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;

@CapacitorPlugin(name = "ScreenCapture")
public class ScreenCapturePlugin extends Plugin {

    @PluginMethod
    public void requestPermission(PluginCall call) {
        MediaProjectionManager manager =
            (MediaProjectionManager) getContext()
                .getSystemService(Context.MEDIA_PROJECTION_SERVICE);

        startActivityForResult(
            call,
            manager.createScreenCaptureIntent(),
            "screenCaptureResult"
        );
    }

    @ActivityCallback
    private void screenCaptureResult(PluginCall call, ActivityResult result) {
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject response = new JSObject();
            response.put("granted", false);
            call.resolve(response);
            return;
        }

        Intent service = new Intent(getContext(), ScreenCaptureService.class);
        service.putExtra("resultCode", result.getResultCode());
        service.putExtra("permissionData", result.getData());

        ContextCompat.startForegroundService(getContext(), service);

        JSObject response = new JSObject();
        response.put("granted", true);
        response.put("message", "Android screen capture permission granted.");
        call.resolve(response);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Intent service = new Intent(getContext(), ScreenCaptureService.class);
        service.setAction("STOP");
        getContext().startService(service);
        call.resolve();
    }
}
