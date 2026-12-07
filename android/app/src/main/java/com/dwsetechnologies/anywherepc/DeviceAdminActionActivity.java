package com.dwsetechnologies.anywherepc;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.os.Bundle;
import android.widget.Toast;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

/** A wipe request is never executed in the background: the person holding the device must confirm here. */
public class DeviceAdminActionActivity extends Activity {
    private String commandId = "";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        commandId = getIntent().getStringExtra("command_id");
        if (commandId == null) commandId = "";

        new AlertDialog.Builder(this)
            .setTitle("AnywherePC remote wipe request")
            .setMessage("The account owner requested erasure of this device. This can permanently delete personal data. Only continue if you personally authorize erasing this device.")
            .setCancelable(false)
            .setNegativeButton("Keep my data", (dialog, which) -> {
                new Thread(() -> acknowledge("failed"), "AnywherePC-Wipe-Declined").start();
                Toast.makeText(this, "Wipe request declined. Your data remains on this device.", Toast.LENGTH_LONG).show();
                finish();
            })
            .setPositiveButton("ERASE THIS DEVICE", (dialog, which) -> performConfirmedWipe())
            .show();
    }

    private void performConfirmedWipe() {
        ComponentName receiver = new ComponentName(this, AnywherePCAdminReceiver.class);
        DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
        if (dpm == null || !dpm.isAdminActive(receiver)) {
            new Thread(() -> acknowledge("failed"), "AnywherePC-Wipe-NotEnabled").start();
            new AlertDialog.Builder(this)
                .setTitle("Device administration required")
                .setMessage("Enable AnywherePC device administration in the app first. No data has been erased. The owner must send a new request after setup.")
                .setPositiveButton("OK", (dialog, which) -> finish())
                .show();
            return;
        }

        new Thread(() -> {
            // Keep the server state at awaiting_confirmation until Android accepts the wipe call.
            // If the device reboots before the final acknowledgement, the server will not falsely
            // report that erasure completed.
            boolean staged = acknowledge("awaiting_confirmation");
            runOnUiThread(() -> {
                if (!staged) {
                    new AlertDialog.Builder(this)
                        .setTitle("Could not verify wipe request")
                        .setMessage("The server could not verify this request. No data has been erased.")
                        .setPositiveButton("OK", (dialog, which) -> finish())
                        .show();
                    return;
                }

                try {
                    dpm.wipeData(0);
                    new Thread(() -> acknowledge("completed"), "AnywherePC-Wipe-Accepted").start();
                    Toast.makeText(this, "Android accepted the wipe request.", Toast.LENGTH_LONG).show();
                } catch (SecurityException | IllegalStateException error) {
                    new Thread(() -> acknowledge("failed"), "AnywherePC-Wipe-Failed").start();
                    new AlertDialog.Builder(this)
                        .setTitle("Wipe not permitted")
                        .setMessage("Android denied the wipe. This device may require fully managed device-owner provisioning. No data was erased.")
                        .setPositiveButton("OK", (dialog, which) -> finish())
                        .show();
                }
            });
        }, "AnywherePC-Wipe-Acknowledgement").start();
    }

    private boolean acknowledge(String status) {
        if (commandId.isEmpty()) return false;
        HttpURLConnection connection = null;
        try {
            JSONObject credentials = DeviceCredentialStore.load(this);
            if (credentials == null) return false;
            String base = credentials.getString("supabase_url").replaceAll("/+$", "");
            connection = (HttpURLConnection) new URL(base + "/functions/v1/device-command-poll").openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(15000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("apikey", credentials.getString("anon_key"));
            connection.setRequestProperty("Authorization", "Bearer " + credentials.getString("device_token"));

            JSONObject body = new JSONObject();
            body.put("device_id", credentials.getString("device_id"));
            body.put("action", "complete");
            body.put("command_id", commandId);
            body.put("status", status);
            byte[] bytes = body.toString().getBytes("UTF-8");
            connection.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(bytes);
            }
            return connection.getResponseCode() >= 200 && connection.getResponseCode() < 300;
        } catch (Exception error) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}
