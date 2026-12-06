package com.dwsetechnologies.anywherepc;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;

@CapacitorPlugin(name = "ScreenCapture")
public class ScreenCapturePlugin extends Plugin {

    @PluginMethod
    public void requestPermission(PluginCall call) {
        MediaProjectionManager manager = (MediaProjectionManager) getContext()
            .getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        if (manager == null) {
            call.reject("Android screen-capture service is unavailable.");
            return;
        }
        startActivityForResult(call, manager.createScreenCaptureIntent(), "screenCaptureResult");
    }

    @ActivityCallback
    private void screenCaptureResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject response = new JSObject();
            response.put("granted", false);
            response.put("state", "denied");
            call.resolve(response);
            return;
        }

        Intent service = new Intent(getContext(), ScreenCaptureService.class);
        service.putExtra("resultCode", result.getResultCode());
        service.putExtra("permissionData", result.getData());
        try {
            ContextCompat.startForegroundService(getContext(), service);
            JSObject response = new JSObject();
            response.put("granted", true);
            response.put("state", "starting");
            response.put("message", "Permission granted. Capture is starting; use the persistent notification to stop it.");
            call.resolve(response);
        } catch (Exception e) {
            call.reject("Could not start screen capture: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject response = new JSObject();
        response.put("state", ScreenCaptureService.getCaptureState());
        response.put("error", ScreenCaptureService.getCaptureError());
        call.resolve(response);
    }

    @PluginMethod
    public void connectToOffer(PluginCall call) {
        String sdp = call.getString("sdp");
        if (sdp == null || sdp.trim().isEmpty()) {
            call.reject("A remote WebRTC offer SDP is required.");
            return;
        }
        ScreenCaptureService.connectToOffer(sdp, (answer, error) -> {
            if (error != null) { call.reject(error); return; }
            JSObject result = new JSObject();
            result.put("type", "answer");
            result.put("sdp", answer);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void addRemoteIce(PluginCall call) {
        String candidate = call.getString("candidate");
        String mid = call.getString("sdpMid");
        Integer line = call.getInt("sdpMLineIndex", 0);
        if (candidate == null || candidate.isEmpty()) {
            call.reject("ICE candidate is required.");
            return;
        }
        ScreenCaptureService.addRemoteIce(mid, line == null ? 0 : line, candidate);
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Intent service = new Intent(getContext(), ScreenCaptureService.class);
        service.setAction("STOP");
        getContext().startService(service);
        call.resolve();
    }
}
