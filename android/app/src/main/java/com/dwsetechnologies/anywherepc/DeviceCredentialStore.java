package com.dwsetechnologies.anywherepc;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.ByteBuffer;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/** Stores device credentials encrypted with an Android Keystore AES-GCM key. */
final class DeviceCredentialStore {
    private static final String PREFS = "anywherepc_device_credentials";
    private static final String ALIAS = "anywherepc_device_credentials_v1";

    private DeviceCredentialStore() {}

    private static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) {
            return ((KeyStore.SecretKeyEntry) store.getEntry(ALIAS, null)).getSecretKey();
        }
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build());
        return generator.generateKey();
    }

    private static String encrypt(String value) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] encrypted = cipher.doFinal(value.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        ByteBuffer buffer = ByteBuffer.allocate(cipher.getIV().length + encrypted.length);
        buffer.put(cipher.getIV());
        buffer.put(encrypted);
        return Base64.encodeToString(buffer.array(), Base64.NO_WRAP);
    }

    private static String decrypt(String value) throws Exception {
        byte[] bytes = Base64.decode(value, Base64.NO_WRAP);
        ByteBuffer buffer = ByteBuffer.wrap(bytes);
        byte[] iv = new byte[12];
        buffer.get(iv);
        byte[] encrypted = new byte[buffer.remaining()];
        buffer.get(encrypted);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, iv));
        return new String(cipher.doFinal(encrypted), java.nio.charset.StandardCharsets.UTF_8);
    }

    static String getInstallationId(Context context) {
        SharedPreferences prefs = context.getSharedPreferences("anywherepc_installation", Context.MODE_PRIVATE);
        String id = prefs.getString("installation_id", null);
        if (id == null || id.trim().isEmpty()) {
            // Android ID is app-scoped on modern Android and survives ordinary
            // app reinstalls for the same signing key/device/user. Convert it
            // to an opaque UUID; never upload or persist the raw Android ID.
            String androidId = android.provider.Settings.Secure.getString(
                context.getContentResolver(), android.provider.Settings.Secure.ANDROID_ID);
            if (androidId != null && !androidId.trim().isEmpty()
                    && !"9774d56d682e549c".equalsIgnoreCase(androidId)) {
                id = java.util.UUID.nameUUIDFromBytes(
                    ("com.dwsetechnologies.anywherepc:" + androidId)
                        .getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
            } else {
                id = java.util.UUID.randomUUID().toString();
            }
            if (!prefs.edit().putString("installation_id", id).commit()) {
                throw new IllegalStateException("Could not save this installation identity.");
            }
        }
        return id;
    }

    static void save(Context context, String deviceId, String token, String url, String anonKey) throws Exception {
        SharedPreferences.Editor edit = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        edit.putString("device_id", encrypt(deviceId));
        edit.putString("device_token", encrypt(token));
        edit.putString("supabase_url", encrypt(url));
        edit.putString("anon_key", encrypt(anonKey));
        edit.putBoolean("monitoring_enabled", true);
        if (!edit.commit()) throw new IllegalStateException("Could not save encrypted device credentials.");
    }

    static JSONObject load(Context context) throws Exception {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String id = prefs.getString("device_id", null);
        if (id == null) return null;
        JSONObject result = new JSONObject();
        result.put("device_id", decrypt(id));
        result.put("device_token", decrypt(prefs.getString("device_token", "")));
        result.put("supabase_url", decrypt(prefs.getString("supabase_url", "")));
        result.put("anon_key", decrypt(prefs.getString("anon_key", "")));
        return result;
    }

    static boolean isMonitoringEnabled(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getBoolean("monitoring_enabled", false);
    }

    static void setMonitoringEnabled(Context context, boolean enabled) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putBoolean("monitoring_enabled", enabled).apply();
    }

    static void clear(Context context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply();
        try {
            KeyStore store = KeyStore.getInstance("AndroidKeyStore");
            store.load(null);
            store.deleteEntry(ALIAS);
        } catch (Exception ignored) {}
    }
}
