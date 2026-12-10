package com.dwsetechnologies.anywherepc;

import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.util.Locale;

@CapacitorPlugin(name = "SetupSpeech")
public final class SetupSpeechPlugin extends Plugin {
    private TextToSpeech engine;
    private boolean ready = false;

    @PluginMethod
    public void speak(PluginCall call) {
        String message = call.getString("text", "").trim();
        if (message.isEmpty()) { call.reject("Speech text is empty."); return; }
        Double requestedRate = call.getDouble("rate");
        final float rate = (float) Math.max(0.85, Math.min(1.25, requestedRate == null ? 1.08 : requestedRate));
        if (engine != null && ready) {
            engine.setSpeechRate(rate);
            int result = engine.speak(message, TextToSpeech.QUEUE_FLUSH, null, "dwse-setup-" + System.currentTimeMillis());
            if (result == TextToSpeech.ERROR) call.reject("Device text-to-speech could not start.");
            else call.resolve();
            return;
        }
        engine = new TextToSpeech(getContext(), status -> {
            if (status != TextToSpeech.SUCCESS) { ready = false; call.reject("Text-to-speech is unavailable on this device."); return; }
            ready = true;
            engine.setLanguage(Locale.getDefault());
            engine.setSpeechRate(rate);
            int result = engine.speak(message, TextToSpeech.QUEUE_FLUSH, null, "dwse-setup-" + System.currentTimeMillis());
            if (result == TextToSpeech.ERROR) call.reject("Device text-to-speech could not start.");
            else call.resolve();
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (engine != null) engine.stop();
        call.resolve();
    }

    @PluginMethod
    public void available(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", engine == null || ready);
        call.resolve(result);
    }
}
