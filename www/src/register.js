import { createClient } from "@supabase/supabase-js";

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
} else {
  const supabase = createClient(url, key);
  const { data: { session }, error } = await supabase.auth.getSession();

  if (error) {
    authMessage.textContent = error.message;
  } else if (!session) {
    authMessage.textContent = "Please sign in before registering a device.";
    loginLink.hidden = false;
  } else {
    authMessage.textContent = "Signed in. You can register your device.";
    form.style.display = "block";
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    message.textContent = "Registering device...";
    result.hidden = true;

    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Your session has expired. Please sign in again.");

      const id = crypto.randomUUID();
      const deviceName = document.getElementById("name").value.trim();
      const deviceType = document.getElementById("type").value;

      const { error: insertError } = await supabase.from("device_records").insert({
        id,
        user_id: user.id,
        device_name: deviceName,
        device_type: deviceType,
        operating_system: deviceType,
        agent_version: "2.0"
      });

      if (insertError) throw insertError;

      deviceIdOutput.textContent = id;
      result.hidden = false;
      message.textContent = "Device registered successfully.";
      form.reset();
    } catch (error) {
      message.textContent = "Registration failed: " + error.message;
    }
  });
}
}

initRegistration();
