import { createClient } from "@supabase/supabase-js";
import { Capacitor, registerPlugin } from "@capacitor/core";

const NativeMonitoring = registerPlugin("DeviceMonitoring");

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

const message = document.getElementById("message");
const form = document.getElementById("form");
const authMessage = document.getElementById("authMessage");
const loginLink = document.getElementById("loginLink");
const result = document.getElementById("result");
const deviceIdOutput = document.getElementById("deviceId");

async function initRegistration() {
  if (!url || !key) {
    authMessage.textContent = "Authentication is not configured.";
    return;
  }

  const supabase = createClient(url, key);

  const { data: { session }, error } = await supabase.auth.getSession();

  if (error) {
    authMessage.textContent = error.message;
    return;
  }

  if (!session) {
    authMessage.textContent = "Please sign in before registering a device.";
    loginLink.hidden = false;
    return;
  }

  authMessage.textContent = "Signed in. You can register your device.";
  form.style.display = "block";

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    message.textContent = "Registering device...";
    result.hidden = true;

    try {
      const { data: { user }, error: userError } =
        await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) throw new Error("Session expired. Please sign in again.");

      const id = crypto.randomUUID();
      const deviceName = document.getElementById("name").value.trim();
      const deviceType = document.getElementById("type").value;

      const { error: insertError } = await supabase
        .from("device_records")
        .insert({
          id,
          user_id: user.id,
          device_name: deviceName,
          device_type: deviceType,
          operating_system: deviceType,
          agent_version: "2.0"
        });

      if (insertError) throw insertError;

      message.textContent = "Device registered. Generating secure device token...";

      const { data: tokenData, error: tokenError } =
        await supabase.functions.invoke("device-agent-token", {
          body: { device_id: id }
        });

      if (tokenError) {
        throw new Error(
          "Device registered, but token generation failed: " +
          tokenError.message
        );
      }

      if (!tokenData?.success || !tokenData?.device_token) {
        throw new Error(
          tokenData?.error || "Device token was not generated."
        );
      }

      // Native Android keeps its device token encrypted in Android Keystore.
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
        try {
          await NativeMonitoring.startMonitoring({
            deviceId: id,
            deviceToken: tokenData.device_token,
            supabaseUrl: url,
            anonKey: key
          });
          deviceIdOutput.textContent = id;
          result.hidden = false;
          message.textContent = "Device registered. AnywherePC background monitoring is active. You can close Termux; keep AnywherePC monitoring enabled and do not force-stop the app. Use its notification to stop monitoring.";
          form.reset();
          return;
        } catch (nativeError) {
          message.textContent = "Device registered, but automatic monitoring could not start: " + nativeError.message + ". Your token is shown below for manual setup.";
        }
      }

      deviceIdOutput.textContent = id;

      let tokenOutput = document.getElementById("deviceToken");
      if (!tokenOutput) {
        const label = document.createElement("p");
        label.textContent = "Your device token (save it securely):";

        tokenOutput = document.createElement("textarea");
        tokenOutput.id = "deviceToken";
        tokenOutput.readOnly = true;
        tokenOutput.rows = 3;
        tokenOutput.style.width = "100%";

        const copyButton = document.createElement("button");
        copyButton.type = "button";
        copyButton.textContent = "Copy device token";
        copyButton.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(tokenOutput.value);
            message.textContent = "Device token copied.";
          } catch {
            tokenOutput.select();
            document.execCommand("copy");
            message.textContent = "Device token copied.";
          }
        });

        result.appendChild(label);
        result.appendChild(tokenOutput);
        result.appendChild(copyButton);
      }

      tokenOutput.value = tokenData.device_token;

      result.hidden = false;
      message.textContent =
        "Device registered successfully. Save your device token now; it will not be shown again.";

      form.reset();

    } catch (error) {
      message.textContent = "Registration result: " + error.message;
    }
  });
}

initRegistration();
