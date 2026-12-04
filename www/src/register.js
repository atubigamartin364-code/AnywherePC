
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
    "https://eaacprilevlxphhipldr.supabase.co",
    "sb_publishable_YPDjyRZRlm_MbqYBk4nIqQ_dLzU0Bny"
);

const form = document.getElementById("form");
const message = document.getElementById("message");
const result = document.getElementById("result");
const deviceIdOutput = document.getElementById("deviceId");
const account = document.getElementById("account");
const registerArea = document.getElementById("registerArea");

let currentUser = null;

function showMessage(text, error = false) {
    message.textContent = text;
    message.style.color = error ? "#ff8b8b" : "#8ff0b0";
}

async function checkSession() {
    const { data, error } = await supabase.auth.getSession();

    if (error) {
        showMessage(error.message, true);
        return;
    }

    currentUser = data.session?.user || null;

    if (!currentUser) {
        account.textContent = "You are not signed in.";
        registerArea.hidden = true;
        document.getElementById("loginArea").hidden = false;
        return;
    }

    account.textContent = "Signed in as: " + currentUser.email;
    registerArea.hidden = false;
    document.getElementById("loginArea").hidden = true;
}

supabase.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user || null;
    if (currentUser) checkSession();
});

form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentUser) {
        showMessage("Please sign in with Google first.", true);
        return;
    }

    const deviceName = document.getElementById("name").value.trim();
    const deviceType = document.getElementById("type").value;

    if (!deviceName) {
        showMessage("Enter a device name.", true);
        return;
    }

    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    button.textContent = "Registering...";

    try {
        const id = crypto.randomUUID();

        const { error } = await supabase
            .from("device_records")
            .insert({
                id,
                user_id: currentUser.id,
                device_name: deviceName,
                device_type: deviceType,
                operating_system: deviceType,
                agent_version: "2.0"
            });

        if (error) throw error;

        deviceIdOutput.textContent = id;
        result.hidden = false;
        showMessage("Device registered successfully!");

        form.reset();
    } catch (error) {
        showMessage("Registration failed: " + error.message, true);
    } finally {
        button.disabled = false;
        button.textContent = "Register device";
    }
});

document.getElementById("copyId").addEventListener("click", async () => {
    try {
        await navigator.clipboard.writeText(deviceIdOutput.textContent);
        showMessage("Device UUID copied.");
    } catch {
        showMessage("Please copy the UUID manually.", true);
    }
});

checkSession();
