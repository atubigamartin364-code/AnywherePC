package com.dwsetechnologies.anywherepc;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.util.concurrent.Executor;

@CapacitorPlugin(name = "AppLock")
public class AppLockPlugin extends Plugin {
    @PluginMethod
    public void isAvailable(PluginCall call) {
        int authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG
                | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        int result = BiometricManager.from(getContext()).canAuthenticate(authenticators);
        JSObject response = new JSObject();
        response.put("available", result == BiometricManager.BIOMETRIC_SUCCESS);
        if (result != BiometricManager.BIOMETRIC_SUCCESS) {
            response.put("message", result == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED
                    ? "No fingerprint, face, or secure screen lock is enrolled. Set one up in Android Settings."
                    : "This device does not currently support an available strong biometric or secure device credential.");
        }
        call.resolve(response);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        String reason = call.getString("reason", "Unlock AnywherePC");
        if (!(getActivity() instanceof FragmentActivity)) {
            call.reject("Biometric authentication is unavailable in this activity.");
            return;
        }
        int authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG
                | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        int availability = BiometricManager.from(getContext()).canAuthenticate(authenticators);
        if (availability != BiometricManager.BIOMETRIC_SUCCESS) {
            call.reject("No supported biometric or secure device credential is enrolled.");
            return;
        }
        Executor executor = ContextCompat.getMainExecutor(getContext());
        BiometricPrompt prompt = new BiometricPrompt((FragmentActivity)getActivity(), executor,
            new BiometricPrompt.AuthenticationCallback() {
                @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    JSObject response = new JSObject();
                    response.put("authenticated", true);
                    call.resolve(response);
                }
                @Override public void onAuthenticationError(int code, CharSequence message) {
                    call.reject("Authentication cancelled or failed: " + message);
                }
                @Override public void onAuthenticationFailed() {
                    // The system biometric prompt permits retry without exposing app content.
                }
            });
        BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
            .setTitle("Unlock AnywherePC")
            .setSubtitle(reason)
            .setAllowedAuthenticators(authenticators)
            .build();
        prompt.authenticate(info);
    }
}
