package com.dwsetechnologies.anywherepc;

import android.util.Log;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.util.concurrent.Executor;

@CapacitorPlugin(name = "AppLock")
public class AppLockPlugin extends Plugin {
    private static final String TAG = "AnywherePCAppLock";

    // BIOMETRIC_WEAK allows Android-approved fingerprint and face modalities.
    // DEVICE_CREDENTIAL adds the phone PIN, pattern, or password fallback.
    private int allowedAuthenticators() {
        return BiometricManager.Authenticators.BIOMETRIC_WEAK
                | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        try {
            int result = BiometricManager.from(getContext()).canAuthenticate(allowedAuthenticators());
            JSObject response = new JSObject();
            response.put("available", result == BiometricManager.BIOMETRIC_SUCCESS);
            response.put("biometricAvailable", result == BiometricManager.BIOMETRIC_SUCCESS);
            if (result != BiometricManager.BIOMETRIC_SUCCESS) {
                String message;
                switch (result) {
                    case BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED:
                        message = "No fingerprint, supported face biometric, or secure screen lock is enrolled. Set one up in Android Settings.";
                        break;
                    case BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE:
                        message = "This phone does not report compatible biometric hardware. A secure screen lock may still be available.";
                        break;
                    case BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE:
                        message = "Android biometric hardware is temporarily unavailable. Please try again.";
                        break;
                    default:
                        message = "Android does not currently report an available biometric or device credential.";
                }
                response.put("message", message);
            } else {
                response.put("message", "Android authentication is available. The system will offer enrolled biometrics and the secure screen-lock fallback.");
            }
            call.resolve(response);
        } catch (Exception error) {
            Log.e(TAG, "Biometric availability check failed", error);
            call.reject("Could not check Android authentication availability. Please try again.", error);
        }
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        try {
            if (!(getActivity() instanceof FragmentActivity)) {
                call.reject("The Android authentication screen is not available right now. Close and reopen AnywherePC, then try again.");
                return;
            }

            int authenticators = allowedAuthenticators();
            int availability = BiometricManager.from(getContext()).canAuthenticate(authenticators);
            if (availability != BiometricManager.BIOMETRIC_SUCCESS) {
                call.reject("Android has no enrolled compatible fingerprint, supported face biometric, or secure screen lock. Check your phone's Security settings.");
                return;
            }

            String reason = call.getString("reason", "Unlock AnywherePC");
            Executor executor = ContextCompat.getMainExecutor(getContext());
            BiometricPrompt prompt = new BiometricPrompt((FragmentActivity) getActivity(), executor,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        JSObject response = new JSObject();
                        response.put("authenticated", true);
                        call.resolve(response);
                    }

                    @Override
                    public void onAuthenticationError(int code, CharSequence message) {
                        call.reject("Authentication was not completed: " + message);
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        // Android keeps the system prompt open so the user can retry.
                    }
                });

            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle("Unlock AnywherePC")
                .setSubtitle(reason)
                .setAllowedAuthenticators(authenticators)
                .build();

            prompt.authenticate(info);
        } catch (Exception error) {
            Log.e(TAG, "Could not launch Android biometric prompt", error);
            call.reject("Android could not open the authentication prompt. Your app settings have not been changed. Please try again.", error);
        }
    }
}
