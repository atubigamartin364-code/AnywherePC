import { createClient } from "@supabase/supabase-js";

const form = document.getElementById("form");
const message = document.getElementById("message");
const result = document.getElementById("result");
const deviceIdOutput = document.getElementById("deviceId");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "Registering device...";
  result.hidden = true;

  try {
    const url = document.getElementById("url").value.trim().replace(/\/+$/, "");
    const key = document.getElementById("key").value.trim();
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const deviceName = document.getElementById("name").value.trim();
    const deviceType = document.getElementById("type").value;

    if (!(key.startsWith("sb_publishable_") || key.startsWith("eyJ"))) {
      throw new Error("Use your Supabase anon or publishable key. Never use a secret or service_role key.");
    }

    const supabase = createClient(url, key);
    const { data: authData, error: authError } =
      await supabase.auth
      .signInWithPassword({ email, password });

    if (authError) throw authError;
    if (!authData.user) throw new Error("Account authentication failed.");

    const id = crypto.randomUUID();

    const { error: insertError } = await supabase
      .from("device_records")
      .insert({
        id,
        user_id: authData.user.id,
        device_name: deviceName,
        device_type: deviceType,
        operating_system: deviceType,
        agent_version: "2.0"
      });

    if (insertError) throw insertError;

    deviceIdOutput.textContent = id;
    result.hidden = false;
    message.textContent = "Device registered successfully.";
  } catch (error) {
    message.textContent = "Registration failed: " + error.message;
  }
});
