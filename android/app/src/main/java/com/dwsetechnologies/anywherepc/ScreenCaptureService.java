package com.dwsetechnologies.anywherepc;

import android.app.*;
import android.content.*;
import android.os.*;

/** Visible foreground owner-approved screen capture service. */
public class ScreenCaptureService extends Service {
    private static final String CHANNEL = "anywherepc_capture";
    private static volatile String captureState = "idle";
    private static volatile String captureError = "";
    private AndroidWebRtcCapture capture;
    private static volatile ScreenCaptureService instance;

    public static String getCaptureState() { return captureState; }
    public static String getCaptureError() { return captureError; }

    public static void connectToOffer(String offerSdp, AndroidWebRtcCapture.AnswerCallback callback) {
        ScreenCaptureService service = instance;
        if (service == null || service.capture == null) {
            callback.onAnswer(null, "Start and approve Android screen capture first.");
            return;
        }
        service.capture.connectToOffer(offerSdp, callback);
    }

    public static void addRemoteIce(String sdpMid, int sdpMLineIndex, String candidate) {
        ScreenCaptureService service = instance;
        if (service != null && service.capture != null)
            service.capture.addRemoteIce(sdpMid, sdpMLineIndex, candidate);
    }

    @Override public void onCreate() {
        super.onCreate();
        instance = this;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "AnywherePC Screen Capture", NotificationManager.IMPORTANCE_LOW);
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && "STOP".equals(intent.getAction())) {
            stopCapture();
            stopSelf();
            return START_NOT_STICKY;
        }

        Intent openApp = new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int immutableFlag = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0;
        PendingIntent contentIntent = PendingIntent.getActivity(this, 1002, openApp,
            PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag);

        Intent stopIntent = new Intent(this, ScreenCaptureService.class).setAction("STOP");
        PendingIntent stopPendingIntent = PendingIntent.getService(this, 1003, stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        builder.setContentTitle("AnywherePC screen sharing")
            .setContentText("Screen capture is active with your approval")
            .setSmallIcon(android.R.drawable.ic_menu_view)
            .setContentIntent(contentIntent)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setOngoing(true)
            .addAction(android.R.drawable.ic_media_pause, "Stop sharing", stopPendingIntent);
        Notification notification = builder.build();
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(1001, notification, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        } else {
            startForeground(1001, notification);
        }

        if (capture != null) return START_NOT_STICKY;
        if (intent == null) { fail("Missing capture request."); return START_NOT_STICKY; }

        int resultCode = intent.getIntExtra("resultCode", 0);
        Intent permissionData = intent.getParcelableExtra("permissionData");
        if (resultCode != Activity.RESULT_OK || permissionData == null) {
            fail("Screen-capture permission data is missing or invalid.");
            return START_NOT_STICKY;
        }

        try {
            captureError = "";
            captureState = "starting";
            capture = new AndroidWebRtcCapture();
            capture.start(this, resultCode, permissionData, () -> {
                captureState = "stopped-by-system";
                captureError = "Android revoked screen-capture permission or the capture projection ended.";
                stopForegroundCompat();
                stopSelf();
            });
            captureState = "capturing-local";
        } catch (Exception e) {
            fail(e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
        }
        return START_NOT_STICKY;
    }

    private void fail(String message) {
        captureError = message;
        stopCapture(false);
        captureState = "error";
        stopSelf();
    }

    private void stopForegroundCompat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
    }

    private void stopCapture() { stopCapture(true); }

    private void stopCapture(boolean clearError) {
        if (capture != null) { capture.stop(); capture = null; }
        if (clearError) { captureState = "idle"; captureError = ""; }
        stopForegroundCompat();
    }

    @Override public void onDestroy() {
        boolean preserveTerminalState = "error".equals(captureState) || "stopped-by-system".equals(captureState);
        stopCapture(!preserveTerminalState);
        if (instance == this) instance = null;
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
