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
let registering = false;

async function initRegistration() {
  if (!url || !key) {
    authMessage.textContent = "Authentication is not configured.";
    return;
  }
  const supabase = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
      storage: window.localStorage, storageKey: "anywherepc-auth-v1" }
  });
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) { authMessage.textContent = error.message; return; }
  if (!session) {
    authMessage.textContent = "Please sign in with your existing AnywherePC account before registering a device.";
    loginLink.hidden = false;
    return;
  }
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    authMessage.textContent = "Your sign-in session could not be verified. Sign in again.";
    loginLink.hidden = false;
    return;
  }
  authMessage.textContent = "Signed in as " + (user.email || "your existing account") + ". Register this device only once.";
  form.style.display = "block";

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (registering) return;
    registering = true;
    const submit = form.querySelector('[type="submit"]');
    if (submit) submit.disabled = true;
    message.textContent = "Checking whether this device is already registered…";
    result.hidden = true;
    try {
      const deviceName = document.getElementById("name").value.trim();
      const deviceType = document.getElementById("type").value;
      if (!deviceName) throw new Error("Enter a device name.");

      let id;
      const nativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
      if (nativeAndroid) {
        const identity = await NativeMonitoring.getDeviceIdentity();
        id = identity?.installation_id;
        if (!id) throw new Error("The Android installation identity is unavailable. Open the installed AnywherePC app and retry.");
      } else {
        // For manually registered desktop devices, reuse a same-owner matching
        // record rather than creating another record every time the form is submitted.
        const { data: matches, error: matchError } = await supabase
          .from("device_records").select("id,user_id,device_name,device_type")
          .eq("user_id", user.id).eq("device_name", deviceName).eq("device_type", deviceType)
          .order("created_at", { ascending: true }).limit(1);
        if (matchError) throw matchError;
        id = matches?.[0]?.id || crypto.randomUUID();
      }

      const { data: existing, error: lookupError } = await supabase
        .from("device_records").select("id,user_id")
        .eq("id", id).maybeSingle();
      if (lookupError) throw lookupError;
      if (existing && existing.user_id !== user.id) {
        throw new Error("This installation is already registered to a different account. Sign in with the account that owns it; no second account or device record was created.");
      }
      if (!existing) {
        const { error: insertError } = await supabase.from("device_records").insert({
          id, user_id: user.id, device_name: deviceName,
          device_type: deviceType, operating_system: deviceType,
          agent_version: nativeAndroid ? "2.3" : "2.1"
        });
        if (insertError) {
          if (insertError.code === "23505") throw new Error("This device was registered moments ago. Refresh the device list; do not submit again.");
          throw insertError;
        }
      }

      message.textContent = existing
        ? "This device is already registered to your account. Reconnecting its secure monitoring token…"
        : "Device registered once. Creating its secure monitoring token…";
      const { data: tokenData, error: tokenError } = await supabase.functions.invoke(
        "device-agent-token", { body: { device_id: id } }
      );
      if (tokenError) throw new Error("The device record is saved, but secure token setup failed: " + tokenError.message);
      if (!tokenData?.success || !tokenData?.device_token) throw new Error(tokenData?.error || "Device token was not generated.");

      deviceIdOutput.textContent = id;
      if (nativeAndroid) {
        await NativeMonitoring.startMonitoring({
          deviceId: id, deviceToken: tokenData.device_token,
          supabaseUrl: url, anonKey: key
        });
        result.hidden = false;
        message.textContent = "Existing device record reused. AnywherePC monitoring has been started. Keep the visible monitoring notification enabled.";
      } else {
        let tokenOutput = document.getElementById("deviceToken");
        if (!tokenOutput) {
          const label = document.createElement("p");
          label.textContent = "Device token (keep it private):";
          tokenOutput = document.createElement("textarea");
          tokenOutput.id = "deviceToken"; tokenOutput.readOnly = true; tokenOutput.rows = 3;
          tokenOutput.style.width = "100%";
          const copyButton = document.createElement("button");
          copyButton.type = "button"; copyButton.textContent = "Copy device token";
          copyButton.addEventListener("click", async () => {
            try { await navigator.clipboard.writeText(tokenOutput.value); message.textContent = "Device token copied."; }
            catch { tokenOutput.select(); document.execCommand("copy"); message.textContent = "Device token copied."; }
          });
          result.append(label, tokenOutput, copyButton);
        }
        tokenOutput.value = tokenData.device_token;
        result.hidden = false;
        message.textContent = existing
          ? "Existing device record reused. Secure token regenerated; update the agent using this token."
          : "Device registered successfully. Save this token securely; it will not be shown again.";
      }
      form.reset();
    } catch (error) {
      message.textContent = "Registration result: " + (error?.message || String(error));
    } finally {
      registering = false;
      if (submit) submit.disabled = false;
    }
  });
}
initRegistration();
