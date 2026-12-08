package com.dwsetechnologies.anywherepc;

import android.app.*;
import android.content.*;
import android.net.*;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.media.RingtoneManager;
import android.media.AudioAttributes;
import android.os.*;
import android.system.OsConstants;
import android.util.Log;
import java.io.*;
import java.net.*;
import org.json.JSONObject;

/** User-started, visible device telemetry service. Screen capture remains separate. */
public class DeviceMonitoringService extends Service {
    private static final String TAG = "AnywherePCMonitor";
    private static final String CHANNEL = "anywherepc_monitoring";
    private static final String ALERT_CHANNEL = "anywherepc_alerts";
    private static final String RING_CHANNEL = "anywherepc_ring_alerts_v2";
    private static final int NOTIFICATION_ID = 2101;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private volatile boolean running = false;
    private volatile boolean sending = false;
    private volatile boolean pollingCommands = false;
    private static volatile String state = "stopped";
    private Runnable ticker;
    private Runnable commandTicker;
    private ConnectivityManager.NetworkCallback networkCallback;

    public static String getState() { return state; }

    @Override public void onCreate() {
        super.onCreate();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL, "AnywherePC device monitoring", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Visible status for user-started device monitoring.");
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
            NotificationChannel alerts = new NotificationChannel(ALERT_CHANNEL, "AnywherePC security alerts", NotificationManager.IMPORTANCE_HIGH);
            alerts.setDescription("Important owner-approved device security and action alerts.");
            alerts.enableVibration(true);
            getSystemService(NotificationManager.class).createNotificationChannel(alerts);
            NotificationChannel ring = new NotificationChannel(
                RING_CHANNEL, "AnywherePC find-my-device alerts", NotificationManager.IMPORTANCE_HIGH);
            ring.setDescription("Audible and vibrating alerts when you request your own phone to ring.");
            ring.enableVibration(true);
            ring.setVibrationPattern(new long[]{0, 500, 250, 500, 250, 700});
            ring.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            getSystemService(NotificationManager.class).createNotificationChannel(ring);
        }
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && "STOP".equals(intent.getAction())) {
            DeviceCredentialStore.setMonitoringEnabled(this, false);
            stopMonitoring();
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            if (intent != null && intent.hasExtra("device_id")) {
                DeviceCredentialStore.save(this,
                    intent.getStringExtra("device_id"),
                    intent.getStringExtra("device_token"),
                    intent.getStringExtra("supabase_url"),
                    intent.getStringExtra("anon_key"));
            }
            JSONObject credentials = DeviceCredentialStore.load(this);
            if (credentials == null) throw new IllegalStateException("Device credentials are not configured.");
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIFICATION_ID, notification(),
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NOTIFICATION_ID, notification());
            }
            if (!running) {
                running = true;
                state = "running";
                watchConnectivity();
                ticker = new Runnable() {
                    @Override public void run() {
                        if (!running) return;
                        sendHeartbeat();
                        handler.postDelayed(this, 60_000L);
                    }
                };
                handler.post(ticker);
                commandTicker = new Runnable() {
                    @Override public void run() {
                        if (!running) return;
                        if (!pollingCommands) {
                            pollingCommands = true;
                            new Thread(() -> {
                                try {
                                    // Load the latest encrypted token for every poll. The dashboard
                                    // can rotate a device token while this foreground service remains
                                    // alive; capturing the startup JSON here would leave command
                                    // polling on a revoked token even though heartbeats use the new one.
                                    JSONObject latestCredentials = DeviceCredentialStore.load(DeviceMonitoringService.this);
                                    if (latestCredentials != null) pollCommands(latestCredentials);
                                    else Log.w(TAG, "Command poll skipped: encrypted device credentials are unavailable.");
                                } catch (Exception pollError) {
                                    Log.w(TAG, "Command poll failed; it will retry on the next interval.", pollError);
                                } finally { pollingCommands = false; }
                            }, "AnywherePC-CommandPoll").start();
                        }
                        // Command checks run once per minute to reduce background wakeups and radio use.
                        handler.postDelayed(this, 60_000L);
                    }
                };
                handler.post(commandTicker);
            }
        } catch (Exception e) {
            state = "error: " + e.getMessage();
            Log.e(TAG, "Unable to start monitoring", e);
            stopSelf();
        }
        return START_STICKY;
    }


    /** Wake the heartbeat promptly when connectivity returns instead of waiting for the next minute tick. */
    private void watchConnectivity() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || networkCallback != null) return;
        ConnectivityManager manager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (manager == null) return;
        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override public void onAvailable(Network network) {
                handler.post(() -> {
                    if (!running) return;
                    state = "running";
                    sendHeartbeat();
                });
            }
            @Override public void onLost(Network network) {
                handler.post(() -> {
                    if (running) state = "waiting_for_network";
                });
            }
        };
        try {
            manager.registerDefaultNetworkCallback(networkCallback);
        } catch (RuntimeException error) {
            Log.w(TAG, "Network callback unavailable; periodic heartbeat retry remains active.", error);
            networkCallback = null;
        }
    }

    private void unregisterConnectivity() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || networkCallback == null) return;
        try {
            ConnectivityManager manager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            if (manager != null) manager.unregisterNetworkCallback(networkCallback);
        } catch (RuntimeException error) {
            Log.w(TAG, "Could not unregister network callback.", error);
        } finally {
            networkCallback = null;
        }
    }

    private Notification notification() {
        Intent open = new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int immutable = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        PendingIntent content = PendingIntent.getActivity(this, 2102, open,
            PendingIntent.FLAG_UPDATE_CURRENT | immutable);
        Intent stop = new Intent(this, DeviceMonitoringService.class).setAction("STOP");
        PendingIntent stopAction = PendingIntent.getService(this, 2103, stop,
            PendingIntent.FLAG_UPDATE_CURRENT | immutable);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        return builder.setSmallIcon(R.drawable.anywherepc_status_icon)
            .setContentTitle("AnywherePC monitoring is active")
            .setContentText("Background monitoring active. Termux is not required.")
            .setContentIntent(content).setOngoing(true)
            .addAction(android.R.drawable.ic_media_pause, "Stop monitoring", stopAction)
            .build();
    }

    private void sendHeartbeat() {
        if (sending) return;
        sending = true;
        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                JSONObject credentials = DeviceCredentialStore.load(this);
                if (credentials == null) throw new IllegalStateException("Encrypted credentials missing.");
                String base = credentials.getString("supabase_url").replaceAll("/+$", "");
                JSONObject payload = collectTelemetry();
                payload.put("device_id", credentials.getString("device_id"));
                URL endpoint = new URL(base + "/functions/v1/device-heartbeat");
                connection = (HttpURLConnection) endpoint.openConnection();
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(20000);
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setRequestProperty("apikey", credentials.getString("anon_key"));
                connection.setRequestProperty("Authorization", "Bearer " + credentials.getString("device_token"));
                byte[] body = payload.toString().getBytes("UTF-8");
                connection.setFixedLengthStreamingMode(body.length);
                try (OutputStream out = connection.getOutputStream()) { out.write(body); }
                int code = connection.getResponseCode();
                InputStream stream = code >= 200 && code < 300 ? connection.getInputStream() : connection.getErrorStream();
                String response = readAll(stream);
                if (code < 200 || code >= 300) throw new IOException("Heartbeat HTTP " + code + ": " + response);
                state = "running";
            } catch (Exception e) {
                state = "retrying";
                Log.w(TAG, "Heartbeat failed; will retry on next interval.", e);
            } finally {
                if (connection != null) connection.disconnect();
                sending = false;
            }
        }, "AnywherePC-Heartbeat").start();
    }


    /** Fetches owner-authorized commands using the per-device token. */
    private void pollCommands(JSONObject credentials) {
        HttpURLConnection connection = null;
        try {
            String base = credentials.getString("supabase_url").replaceAll("/+$", "");
            URL endpoint = new URL(base + "/functions/v1/device-command-poll");
            connection = (HttpURLConnection) endpoint.openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(15000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("apikey", credentials.getString("anon_key"));
            connection.setRequestProperty("x-device-token", credentials.getString("device_token"));
            JSONObject request = new JSONObject();
            request.put("device_id", credentials.getString("device_id"));
            byte[] body = request.toString().getBytes("UTF-8");
            connection.setFixedLengthStreamingMode(body.length);
            try (OutputStream out = connection.getOutputStream()) { out.write(body); }
            int code = connection.getResponseCode();
            InputStream stream = code >= 200 && code < 300 ? connection.getInputStream() : connection.getErrorStream();
            String response = readAll(stream);
            if (code < 200 || code >= 300) throw new IOException("Command poll HTTP " + code + ": " + response);
            JSONObject result = new JSONObject(response);
            org.json.JSONArray commands = result.optJSONArray("commands");
            if (commands == null) return;
            for (int i = 0; i < commands.length(); i++) {
                JSONObject command = commands.optJSONObject(i);
                if (command == null) continue;
                String id = command.optString("id", "");
                String type = command.optString("command_type", "");
                String status = "completed";
                boolean deferAck = false;
                try {
                    if ("ring".equals(type)) {
                        showRingAlertNotification();
                        ToneGenerator tone = new ToneGenerator(AudioManager.STREAM_ALARM, 90);
                        tone.startTone(ToneGenerator.TONE_PROP_BEEP2, 5000);
                        handler.postDelayed(tone::release, 5500);
                    } else if ("lock_screen".equals(type)) {
                        android.app.admin.DevicePolicyManager dpm =
                            (android.app.admin.DevicePolicyManager)getSystemService(DEVICE_POLICY_SERVICE);
                        android.content.ComponentName admin =
                            new android.content.ComponentName(this, AnywherePCAdminReceiver.class);
                        if (dpm == null || !dpm.isAdminActive(admin)) status = "failed";
                        else dpm.lockNow();
                    } else if ("wipe_request".equals(type)) {
                        showWipeRequestNotification(id);
                        deferAck = true;
                        // A human must confirm on the target device; never wipe in background.
                    } else if (!"refresh_status".equals(type)) {
                        status = "failed";
                    }
                } catch (Exception commandError) {
                    status = "failed";
                    Log.w(TAG, "Command execution failed: " + type, commandError);
                }
                if (deferAck) completeCommand(credentials, id, "awaiting_confirmation");
                else completeCommand(credentials, id, status);
            }
        } catch (Exception e) {
            Log.w(TAG, "Command polling unavailable; telemetry continues.", e);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }


    private void showRingAlertNotification() {
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, RING_CHANNEL) : new Notification.Builder(this);
        Notification notification = builder
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("AnywherePC: find your phone")
            .setContentText("Your account requested this phone to ring.")
            .setCategory(Notification.CATEGORY_ALARM)
            .setPriority(Notification.PRIORITY_MAX)
            .setVibrate(new long[]{0, 500, 250, 500, 250, 700})
            .setAutoCancel(true)
            .build();
        getSystemService(NotificationManager.class).notify(2106, notification);
        handler.postDelayed(() ->
            getSystemService(NotificationManager.class).cancel(2106), 15000L);
    }

    private void showWipeRequestNotification(String commandId) {
        Intent confirm = new Intent(this, DeviceAdminActionActivity.class)
            .putExtra("command_id", commandId)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int immutable = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        PendingIntent action = PendingIntent.getActivity(this, 2105, confirm,
            PendingIntent.FLAG_UPDATE_CURRENT | immutable);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, ALERT_CHANNEL) : new Notification.Builder(this);
        Notification notification = builder
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle("AnywherePC: erase request needs your approval")
            .setContentText("Nothing will be erased unless you confirm on this device.")
            .setContentIntent(action).setAutoCancel(true)
            .addAction(android.R.drawable.ic_lock_lock, "Review request", action)
            .build();
        getSystemService(NotificationManager.class).notify(2104, notification);
    }

    private void completeCommand(JSONObject credentials, String commandId, String status) {
        if (commandId == null || commandId.isEmpty()) return;
        HttpURLConnection connection = null;
        try {
            String base = credentials.getString("supabase_url").replaceAll("/+$", "");
            connection = (HttpURLConnection) new URL(base + "/functions/v1/device-command-poll").openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("apikey", credentials.getString("anon_key"));
            connection.setRequestProperty("x-device-token", credentials.getString("device_token"));
            JSONObject body = new JSONObject();
            body.put("device_id", credentials.getString("device_id"));
            body.put("action", "complete");
            body.put("command_id", commandId);
            body.put("status", status);
            byte[] bytes = body.toString().getBytes("UTF-8");
            connection.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream out = connection.getOutputStream()) { out.write(bytes); }
            int code = connection.getResponseCode();
            if (code < 200 || code >= 300) Log.w(TAG, "Command completion HTTP " + code);
        } catch (Exception e) {
            Log.w(TAG, "Could not acknowledge command.", e);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private JSONObject collectTelemetry() throws Exception {
        JSONObject data = new JSONObject();
        Intent battery = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (battery != null) {
            int level = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
            int scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
            data.put("battery_level", level >= 0 && scale > 0 ? Math.round(level * 100f / scale) : JSONObject.NULL);
            int statusValue = battery.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
            data.put("charging_status", statusValue == BatteryManager.BATTERY_STATUS_CHARGING ||
                statusValue == BatteryManager.BATTERY_STATUS_FULL ? "charging" : "not_charging");
            int temp = battery.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, -1);
            data.put("battery_temperature", temp >= 0 ? temp / 10.0 : JSONObject.NULL);
            int health = battery.getIntExtra(BatteryManager.EXTRA_HEALTH, -1);
            data.put("battery_health", health == BatteryManager.BATTERY_HEALTH_GOOD ? "good" :
                health == BatteryManager.BATTERY_HEALTH_OVERHEAT ? "overheat" : "not_reported");
        }
        ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
        ((ActivityManager) getSystemService(ACTIVITY_SERVICE)).getMemoryInfo(memory);
        long totalRam = memory.totalMem / 1048576L;
        long availableRam = memory.availMem / 1048576L;
        data.put("total_ram_mb", totalRam);
        data.put("available_ram_mb", availableRam);
        data.put("used_ram_mb", Math.max(0, totalRam - availableRam));
        StatFs disk = new StatFs(Environment.getDataDirectory().getAbsolutePath());
        long total = disk.getTotalBytes() / 1048576L;
        long free = disk.getAvailableBytes() / 1048576L;
        data.put("storage_total_mb", total);
        data.put("storage_free_mb", free);
        data.put("storage_used_mb", Math.max(0, total - free));
        data.put("cpu_model", Build.HARDWARE);
        data.put("cpu_usage_percent", readCpuUsagePercent());
        data.put("app_cpu_usage_percent", readAppCpuUsagePercent());
        data.put("agent_version", "2.2");
        data.put("device_type", "Android");
        data.put("operating_system", "Android " + Build.VERSION.RELEASE);
        data.put("uptime_seconds", SystemClock.elapsedRealtime() / 1000L);
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        Network network = cm == null ? null : cm.getActiveNetwork();
        NetworkCapabilities caps = network == null ? null : cm.getNetworkCapabilities(network);
        boolean connected = caps != null;
        data.put("network_connected", connected);
        data.put("network_type", caps == null ? "disconnected" :
            caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN) ? "vpn" :
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ? "wifi" :
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ? "cellular" :
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) ? "ethernet" : "other");
        data.put("local_ip", getLocalIpAddress(cm, network));
        data.put("metrics_updated_at", new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US)
            .format(new java.util.Date()));
        return data;
    }


    /** Reads CPU usage from two kernel counter snapshots for every heartbeat. */
    private Integer readCpuUsagePercent() {
        long[] first = readCpuCounters();
        if (first == null) return null;
        try { Thread.sleep(300L); }
        catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); return null; }
        long[] second = readCpuCounters();
        if (second == null || second[0] <= first[0]) return null;
        long totalDelta = second[0] - first[0];
        long idleDelta = second[1] - first[1];
        return Math.max(0, Math.min(100, Math.round(100f * (totalDelta - idleDelta) / totalDelta)));
    }


    /** Measures only this AnywherePC process; never labels it as whole-device CPU. */
    private Integer readAppCpuUsagePercent() {
        // Android 15 vendor builds can disable one or more CPU clocks. Try
        // process-wide time first, then two independent current-thread clocks.
        long processStart = android.os.Process.getElapsedCpuTime();
        long procTicksStart = readProcSelfCpuTicks();
        long debugThreadStart = android.os.Debug.threadCpuTimeNanos();
        long wallStart = SystemClock.elapsedRealtime();
        try { Thread.sleep(750L); }
        catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return null;
        }

        long wallDelta = SystemClock.elapsedRealtime() - wallStart;
        long processDelta = android.os.Process.getElapsedCpuTime() - processStart;
        long procTicksEnd = readProcSelfCpuTicks();
        long debugThreadEnd = android.os.Debug.threadCpuTimeNanos();
        long debugThreadDelta = debugThreadEnd >= 0L && debugThreadStart >= 0L
            ? debugThreadEnd - debugThreadStart : -1L;
        int cores = Math.max(1, Runtime.getRuntime().availableProcessors());
        if (wallDelta <= 0L) return null;

        // Some Android vendor builds restrict process CPU clocks. /proc/self/stat
        // provides this app process's own user+kernel CPU ticks when permitted.
        long cpuDeltaMs = -1L;
        if (processStart >= 0L && processDelta >= 0L) {
            cpuDeltaMs = processDelta;
        } else if (procTicksStart >= 0L && procTicksEnd >= procTicksStart) {
            long ticksPerSecond = getClockTicksPerSecond();
            if (ticksPerSecond > 0L) {
                cpuDeltaMs = Math.round((procTicksEnd - procTicksStart) * 1000.0 / ticksPerSecond);
            }
        }
        if (cpuDeltaMs < 0L && debugThreadDelta >= 0L) {
            cpuDeltaMs = debugThreadDelta / 1_000_000L;
        }
        if (cpuDeltaMs < 0L) {
            Log.w(TAG, "Android did not expose a usable CPU clock for this process.");
            return null;
        }

        return Math.max(0, Math.min(100,
            Math.round(100f * cpuDeltaMs / (wallDelta * cores))));
    }

    /** Reads this app process's own CPU ticks; never reads other applications. */
    private long readProcSelfCpuTicks() {
        try (BufferedReader reader = new BufferedReader(new FileReader("/proc/self/stat"))) {
            String stat = reader.readLine();
            if (stat == null) return -1L;
            int close = stat.lastIndexOf(')');
            if (close < 0 || close + 2 >= stat.length()) return -1L;
            String[] fields = stat.substring(close + 2).trim().split("\\s+");
            // After the process name: state=field 3, utime=14, stime=15.
            if (fields.length <= 12) return -1L;
            long userTicks = Long.parseLong(fields[11]);
            long systemTicks = Long.parseLong(fields[12]);
            if (userTicks < 0L || systemTicks < 0L || Long.MAX_VALUE - userTicks < systemTicks) return -1L;
            return userTicks + systemTicks;
        } catch (Exception error) {
            Log.w(TAG, "Could not read this app's own CPU counters.", error);
            return -1L;
        }
    }

    private long getClockTicksPerSecond() {
        try {
            return android.system.Os.sysconf(android.system.OsConstants._SC_CLK_TCK);
        } catch (Exception error) {
            Log.w(TAG, "Could not read kernel clock tick frequency.", error);
            return -1L;
        }
    }

    private long[] readCpuCounters() {
        try (BufferedReader reader = new BufferedReader(new FileReader("/proc/stat"))) {
            String line = reader.readLine();
            if (line == null || !line.startsWith("cpu ")) return null;
            String[] fields = line.trim().split("\\s+");
            // Require the aggregate "cpu" row and the four mandatory counters.
            // Parse every kernel counter defensively; malformed/overflowing data
            // must result in an unavailable metric, never a fabricated value.
            if (fields.length < 5 || !"cpu".equals(fields[0])) return null;
            long total = 0L;
            int lastCounter = Math.min(fields.length, 9); // exclude guest/guest_nice (already included)
            for (int i = 1; i < lastCounter; i++) {
                long counter = Long.parseLong(fields[i]);
                if (counter < 0L || Long.MAX_VALUE - total < counter) return null;
                total += counter;
            }
            long idle = Long.parseLong(fields[4]);
            if (fields.length > 5) idle += Long.parseLong(fields[5]);
            if (idle < 0L || idle > total) return null;
            return new long[]{total, idle};
        } catch (Exception error) {
            Log.w(TAG, "Could not read aggregate CPU counters.", error);
            return null;
        }
    }

    /** Returns a private LAN address only; public IP addresses are never uploaded. */
    private String getLocalIpAddress(ConnectivityManager manager, Network activeNetwork) {
        if (manager != null && activeNetwork != null) {
            try {
                LinkProperties properties = manager.getLinkProperties(activeNetwork);
                if (properties != null) {
                    for (LinkAddress address : properties.getLinkAddresses()) {
                        InetAddress ip = address.getAddress();
                        if (ip instanceof Inet4Address && !ip.isLoopbackAddress() && !ip.isLinkLocalAddress())
                            return ip.getHostAddress();
                    }
                    for (LinkAddress address : properties.getLinkAddresses()) {
                        InetAddress ip = address.getAddress();
                        if (ip instanceof Inet6Address && !ip.isLoopbackAddress() && !ip.isLinkLocalAddress())
                            return ip.getHostAddress();
                    }
                }
            } catch (SecurityException error) {
                Log.w(TAG, "LinkProperties access was denied; checking active interfaces.", error);
            }
        }
        try {
            java.util.Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface networkInterface = interfaces.nextElement();
                if (!networkInterface.isUp() || networkInterface.isLoopback()) continue;
                java.util.Enumeration<InetAddress> addresses = networkInterface.getInetAddresses();
                while (addresses.hasMoreElements()) {
                    InetAddress ip = addresses.nextElement();
                    if (ip instanceof Inet4Address && !ip.isLoopbackAddress() && !ip.isLinkLocalAddress())
                        return ip.getHostAddress();
                }
            }
        } catch (Exception error) {
            Log.w(TAG, "Could not enumerate local network addresses.", error);
        }
        return null;
    }

    private static String readAll(InputStream in) throws IOException {
        if (in == null) return "";
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(in, "UTF-8"))) {
            StringBuilder out = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) out.append(line);
            return out.toString();
        }
    }

    private void stopMonitoring() {
        running = false;
        if (ticker != null) handler.removeCallbacks(ticker);
        if (commandTicker != null) handler.removeCallbacks(commandTicker);
        state = "stopped";
        unregisterConnectivity();
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
    }

    @Override public void onDestroy() {
        stopMonitoring();
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
