import { createClient } from "@supabase/supabase-js";

const $ = (id) => document.getElementById(id);
let client = null, devices = [], selectedId = null, refreshTimer = null;
const metricFields = [
 ["Battery","battery_level","%"],["Charging","charging_status",""],["Battery temperature","battery_temperature","°C"],
 ["CPU usage","cpu_usage_percent","%"],["CPU model","cpu_model",""],["RAM used","used_ram_mb","MB"],["RAM available","available_ram_mb","MB"],["RAM total","total_ram_mb","MB"],
 ["Storage used","storage_used_mb","MB"],["Storage free","storage_free_mb","MB"],["Storage total","storage_total_mb","MB"],
 ["Network type","network_type",""],["Network connected","network_connected",""],["Local IP","local_ip",""],["Uptime","uptime_seconds","s"]
];
const setError = (id, msg) => { $(id).textContent = msg || ""; };
function show(view) { ["landing","auth","dashboard"].forEach(id => $(id).classList.toggle("hidden", id !== view)); }
function setAuthMode(mode) {
 const signup = mode === "signup";
 $("authTitle").textContent = signup ? "Create your account" : "Welcome back";
 $("authIntro").textContent = signup ? "Create an account to manage your devices." : "Sign in to open your device command center.";
 $("loginBtn").classList.toggle("hidden", signup);
 $("signupBtn").classList.toggle("hidden", signup);
}
function errorText(e) { return e?.message || String(e); }
function isOnline(row) {
 if (!row.last_heartbeat) return false;
 const age = Date.now() - new Date(row.last_heartbeat).getTime();
 return Number.isFinite(age) && age >= -60000 && age <= 120000;
}
function platform(row) {
 const value = `${row.operating_system || row.os || row.platform || ""} ${row.device_type || ""}`.toLowerCase();
 if (value.includes("windows")) return "Windows";
 if (value.includes("android")) return "Android";
 return row.device_type || "Device";
}
function fmt(value, unit) {
 if (value === null || value === undefined || value === "") return "Not available";
 if (typeof value === "boolean") return value ? "Yes" : "No";
 if (unit === "s") {
  const n = Number(value); if (!Number.isFinite(n)) return "Not available";
  const d = Math.floor(n/86400), h = Math.floor(n%86400/3600), m = Math.floor(n%3600/60);
  return (d ? `${d}d ` : "") + `${h}h ${m}m`;
 }
 return `${value}${unit ? ` ${unit}` : ""}`;
}
function esc(value) {
 return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function selectDevice(id) {
 selectedId = id;
 const row = devices.find(r => String(r.id) === String(id));
 if (!row) {
  $("detailTitle").textContent = "Device details"; $("detailMeta").textContent = "Select a device to inspect telemetry.";
  $("detailStatus").textContent = "Waiting"; $("detailStatus").className = "pill unknown";
  $("metrics").innerHTML = '<div class="empty" style="grid-column:1/-1">No device selected.</div>';
  $("heartbeat").textContent = "Heartbeat details will appear here."; return;
 }
 $("detailTitle").textContent = row.device_name || "Device";
 $("detailMeta").textContent = `${platform(row)} · ID: ${row.id}`;
 const on = isOnline(row); $("detailStatus").textContent = on ? "ONLINE" : "OFFLINE";
 $("detailStatus").className = `pill ${on ? "online" : "offline"}`;
 $("metrics").innerHTML = metricFields.map(([label,key,unit]) => `<div class="metric"><div class="label">${label}</div><div class="value">${esc(fmt(row[key],unit))}</div></div>`).join("");
 $("heartbeat").textContent = `Last heartbeat: ${row.last_heartbeat ? new Date(row.last_heartbeat).toLocaleString() : "No heartbeat received"}. Status uses a 2-minute freshness window.`;
 document.querySelectorAll(".device").forEach(el => el.classList.toggle("selected", String(el.dataset.id) === String(id)));
}
async function generateDeviceToken(id) {
  const button = document.querySelector(`[data-token-device="${id}"]`);
  if (button) {
    button.disabled = true;
    button.textContent = "Generating...";
  }

  try {
    const { data, error } = await client.functions.invoke(
      "device-agent-token",
      { body: { device_id: id } }
    );

    if (error) throw error;
    if (!data?.device_token) throw new Error(data?.error || "Token was not returned.");

    window.prompt(
      "Copy and securely save this device token. It will not be shown again:",
      data.device_token
    );
  } catch (e) {
    alert("Token generation failed: " + errorText(e));
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "Generate device token";
    }
  }
}

function renderList() {
 $("totalDevices").textContent = devices.length;
 const online = devices.filter(isOnline).length;
 $("onlineDevices").textContent = online; $("offlineDevices").textContent = devices.length-online;
 $("deviceCount").textContent = `${devices.length} device${devices.length === 1 ? "" : "s"}`;
 if (!devices.length) {
  $("deviceList").innerHTML = '<div class="empty">No device records found for this account. Register a device and start its monitoring agent.</div>';
  selectDevice(null); return;
 }
 $("deviceList").innerHTML = devices.map(row => {
  const on = isOnline(row);
  return `<article class="device ${String(row.id)===String(selectedId)?"selected":""}" data-id="${esc(row.id)}"><div class="devicehead"><div><div class="devicename">${esc(row.device_name || "Unnamed device")}</div><div class="deviceinfo">${esc(platform(row))} · ${esc(row.id)}</div></div><span class="pill ${on?"online":"offline"}">${on?"ONLINE":"OFFLINE"}</span></div><div class="deviceinfo">Last heartbeat: ${row.last_heartbeat ? new Date(row.last_heartbeat).toLocaleString() : "Never reported"}</div><button type="button" data-token-device="${esc(row.id)}">Generate device token</button></article>`;
 }).join("");
 document.querySelectorAll(".device").forEach(el => el.addEventListener("click", () => selectDevice(el.dataset.id)));
  document.querySelectorAll("[data-token-device]").forEach(button =>
    button.addEventListener("click", event => {
      event.stopPropagation();
      generateDeviceToken(button.dataset.tokenDevice);
    })
  );
 if (!devices.some(r => String(r.id) === String(selectedId))) selectDevice(devices[0].id); else selectDevice(selectedId);
}
async function loadDevices() {
 $("refresh").disabled = true; setError("pageError","");
 try {
  const {data:{user},error:userError} = await client.auth.getUser();
  if (userError) throw userError; if (!user) throw new Error("Your session has expired. Please sign in again.");
  const {data,error} = await client.from("device_records").select("*").eq("user_id",user.id).order("last_heartbeat",{ascending:false});
  if (error) throw error;
  devices = data || []; renderList(); $("lastSync").textContent = new Date().toLocaleTimeString();
  $("authState").textContent = "Connected"; $("authState").style.color = "var(--mint)";
 } catch (e) { setError("pageError",errorText(e)); $("authState").textContent = "Update failed"; }
 finally { $("refresh").disabled = false; }
}


function ensureAccessPanelStyles() {
  if (document.getElementById("apcAccessStyles")) return;
  const style = document.createElement("style");
  style.id = "apcAccessStyles";
  style.textContent = `
    #anywherepcPairing,#anywherepcInvitations {
      box-sizing:border-box!important;
      max-width:850px!important;
      margin:24px auto!important;
      padding:26px!important;
      color:#f8fafc!important;
      background:linear-gradient(145deg,#111827,#1e293b)!important;
      border:1px solid #334155!important;
      border-radius:18px!important;
      box-shadow:0 12px 32px rgba(15,23,42,.18)!important;
    }
    #anywherepcPairing h2,#anywherepcInvitations h2,
    #anywherepcInvitations h3 {
      color:#60a5fa!important;
      font-weight:750!important;
      margin:0 0 14px!important;
    }
    #anywherepcPairing p,#anywherepcInvitations p {
      color:#cbd5e1!important;
      line-height:1.6!important;
    }
    #anywherepcPairing label {
      display:block!important;
      color:#e2e8f0!important;
      margin-top:16px!important;
      font-weight:600!important;
    }
    #anywherepcPairing input,#anywherepcPairing select,
    #anywherepcInvitations input {
      box-sizing:border-box!important;
      width:100%!important;
      padding:14px!important;
      margin:9px 0 15px!important;
      color:#f8fafc!important;
      background:#0f172a!important;
      border:1px solid #475569!important;
      border-radius:10px!important;
      font-size:15px!important;
    }
    #anywherepcPairing button,#anywherepcInvitations button {
      padding:12px 19px!important;
      margin:7px 7px 7px 0!important;
      border:0!important;
      border-radius:10px!important;
      background:#2563eb!important;
      color:white!important;
      font-weight:700!important;
      cursor:pointer!important;
      transition:background .2s,transform .2s!important;
    }
    #anywherepcPairing button:hover,#anywherepcInvitations button:hover {
      background:#1d4ed8!important;
      transform:translateY(-1px)!important;
    }
    #anywherepcInvitations #apcIncoming > div {
      padding:17px!important;
      margin:13px 0!important;
      background:#0f172a!important;
      border:1px solid #475569!important;
      border-radius:13px!important;
    }
    #anywherepcInvitations #apcIncoming button:first-of-type {
      background:#16a34a!important;
    }
    #anywherepcInvitations #apcIncoming button:last-of-type {
      background:#dc2626!important;
    }
    #anywherepcPairing hr,#anywherepcInvitations hr {
      border:0!important;
      border-top:1px solid #475569!important;
      margin:22px 0!important;
    }
    #anywherepcPairing button:disabled,#anywherepcInvitations button:disabled {
      opacity:.55!important;
      cursor:wait!important;
    }
    @media(max-width:600px) {
      #anywherepcPairing,#anywherepcInvitations {
        margin:16px 10px!important;
        padding:19px!important;
      }
    }
  `;
  document.head.appendChild(style);
}

function ensurePairingPanel() {
  ensureAccessPanelStyles();
  if (document.getElementById("anywherepcPairing")) return;

  const panel = document.createElement("section");
  panel.id = "anywherepcPairing";
  panel.style.cssText = "margin:24px auto;padding:20px;max-width:850px;border:1px solid #8885;border-radius:14px;background:var(--card-bg,#fff);color:inherit";
  panel.innerHTML = `
    <h2>Secure Device Pairing</h2>
    <p>Generate a temporary code for a device you own, or enter another device owner's code to request access.</p>
    <label for="apcDevice">Your registered device</label>
    <select id="apcDevice" style="display:block;width:100%;padding:12px;margin:8px 0">
      <option value="">Loading devices...</option>
    </select>
    <button id="apcGenerate" type="button">Generate pairing code</button>
    <p id="apcGenerated" style="overflow-wrap:anywhere"></p>
    <hr style="margin:18px 0">
    <label for="apcCode">Enter pairing code</label>
    <input id="apcCode" maxlength="16" placeholder="Enter 16-character code"
      style="display:block;width:100%;padding:12px;margin:8px 0">
    <button id="apcClaim" type="button">Request device access</button>
    <p id="apcPairStatus" role="status" style="overflow-wrap:anywhere"></p>
  `;
  document.body.appendChild(panel);

  const status = panel.querySelector("#apcPairStatus");
  const select = panel.querySelector("#apcDevice");

  (async () => {
    try {
      const { data: { user } } = await client.auth.getUser();
      if (!user) throw new Error("Please sign in again.");
      const { data, error } = await client.from("device_records")
        .select("id,device_name")
        .eq("user_id", user.id);
      if (error) throw error;
      select.innerHTML = "";
      if (!data || !data.length) {
        select.add(new Option("No registered devices found", ""));
      } else {
        data.forEach(d => select.add(new Option(d.device_name || d.id, d.id)));
      }
    } catch (e) {
      select.innerHTML = "";
      select.add(new Option("Could not load devices", ""));
      status.textContent = e.message;
    }
  })();

  panel.querySelector("#apcGenerate").onclick = async () => {
    const button = panel.querySelector("#apcGenerate");
    const output = panel.querySelector("#apcGenerated");
    button.disabled = true;
    output.textContent = "Generating...";
    try {
      if (!select.value) throw new Error("Select a registered device first.");
      const { data, error } = await client.rpc(
        "anywherepc_create_pairing_code",
        { p_device_id: select.value }
      );
      if (error) throw error;
      output.textContent = "Your pairing code: " + data + " (expires in 10 minutes). Share it only with the person you approve.";
    } catch (e) {
      output.textContent = e.message;
    } finally {
      button.disabled = false;
    }
  };

  panel.querySelector("#apcClaim").onclick = async () => {
    const button = panel.querySelector("#apcClaim");
    button.disabled = true;
    status.textContent = "Submitting access request...";
    try {
      const code = panel.querySelector("#apcCode").value.trim().toUpperCase();
      if (!code) throw new Error("Enter a pairing code.");
      const { data, error } = await client.rpc(
        "anywherepc_claim_pairing_code",
        { p_code: code }
      );
      if (error) throw error;
      status.textContent = "Access request submitted. Request ID: " + data + ". The device owner must approve it.";
      panel.querySelector("#apcCode").value = "";
    } catch (e) {
      status.textContent = e.message;
    } finally {
      button.disabled = false;
    }
  };
}


function ensureInvitationPanel() {
  ensureAccessPanelStyles();
  if (document.getElementById("anywherepcInvitations")) return;

  const panel = document.createElement("section");
  panel.id = "anywherepcInvitations";
  panel.style.cssText = "margin:24px auto;padding:20px;max-width:850px;border:1px solid #8885;border-radius:14px;background:var(--card-bg,#fff);color:inherit";
  panel.innerHTML = `
    <h2>Share Device</h2>
    <p>Invite another registered AnywherePC user by email.</p>
    <input id="apcInviteEmail" type="email" placeholder="Recipient's registered email"
      style="display:block;width:100%;padding:12px;margin:8px 0">
    <button id="apcSendInvite" type="button">Send Invitation</button>
    <p id="apcInviteStatus" role="status"></p>
    <hr>
    <h3>Incoming Invitations</h3>
    <div id="apcIncoming">Loading invitations...</div>
  `;
  document.body.appendChild(panel);

  const status = panel.querySelector("#apcInviteStatus");
  const incoming = panel.querySelector("#apcIncoming");

  panel.querySelector("#apcSendInvite").onclick = async () => {
    const button = panel.querySelector("#apcSendInvite");
    button.disabled = true;
    try {
      const email = panel.querySelector("#apcInviteEmail").value.trim();
      const device = document.getElementById("apcDevice");
      if (!device || !device.value) throw new Error("Select your registered device in Secure Device Pairing first.");
      if (!email) throw new Error("Enter the recipient's registered email.");

      const { data, error } = await client.rpc("anywherepc_send_invitation", {
        p_device_id: device.value,
        p_recipient_email: email
      });
      if (error) throw error;

      status.textContent = "Invitation sent successfully. Invitation ID: " + data;
      panel.querySelector("#apcInviteEmail").value = "";
    } catch (e) {
      status.textContent = e.message;
    } finally {
      button.disabled = false;
    }
  };

  async function loadInvitations() {
    try {
      const { data: { user } } = await client.auth.getUser();
      if (!user) return;

      const { data, error } = await client
        .from("device_invitations")
        .select("id,device_name,created_at")
        .eq("recipient_id", user.id)
        .eq("status", "pending")
        .order("created_at", { ascending: false });

      if (error) throw error;
      incoming.innerHTML = "";

      if (!data || !data.length) {
        incoming.textContent = "No incoming invitations.";
        return;
      }

      data.forEach(invite => {
        const row = document.createElement("div");
        row.style.cssText = "padding:12px;margin:10px 0;border:1px solid #8885;border-radius:10px";
        const title = document.createElement("strong");
        title.textContent = invite.device_name || "Shared device";
        const date = document.createElement("p");
        date.textContent = new Date(invite.created_at).toLocaleString();
        const approve = document.createElement("button");
        approve.textContent = "Approve";
        const decline = document.createElement("button");
        decline.textContent = "Decline";
        decline.style.marginLeft = "8px";
        const result = document.createElement("p");

        async function respond(decision) {
          approve.disabled = decline.disabled = true;
          result.textContent = "Processing...";
          try {
            const { data: requestId, error } = await client.rpc(
              "anywherepc_respond_invitation",
              { p_invitation_id: invite.id, p_decision: decision }
            );
            if (error) throw error;

            if (decision === "accepted" && requestId) {
              const { data: sessionId, error: sessionError } = await client.rpc(
                "anywherepc_start_session",
                { p_request_id: requestId }
              );
              if (sessionError) throw sessionError;
              result.textContent = "Approved. Session created: " + sessionId;
            } else {
              result.textContent = "Invitation declined.";
            }
            await loadInvitations();
          } catch (e) {
            result.textContent = e.message;
            approve.disabled = decline.disabled = false;
          }
        }

        approve.onclick = () => respond("accepted");
        decline.onclick = () => respond("declined");
        row.append(title, date, approve, decline, result);
        incoming.appendChild(row);
      });
    } catch (e) {
      incoming.textContent = "Could not load invitations: " + e.message;
    }
  }

  loadInvitations();
  setInterval(loadInvitations, 15000);
}


let dashboardModulesPromise = null;

async function startDashboard() {
  ensurePairingPanel();
  ensureInvitationPanel();
  show("dashboard");
  $("logout").classList.remove("hidden");
  $("headerLogin").classList.add("hidden");

  loadDevices();
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = setInterval(loadDevices, 15000);

  try {
    if (!dashboardModulesPromise) {
      dashboardModulesPromise = Promise.all([
        import("./remote-files.js"),
        import("./cloud-storage.js"),
        import("./remote-stream.js")
      ]).then(([files, cloud, streaming]) => {
        files.initRemoteFiles(client);
        cloud.initCloudStorage(client);
        streaming.initRemoteStreaming(client);
      });
    }
    await dashboardModulesPromise;
  } catch (e) {
    dashboardModulesPromise = null;
    setError("pageError", "Could not load dashboard features: " + errorText(e));
  }
}
function stopRefresh() { if (refreshTimer) clearInterval(refreshTimer); refreshTimer = null; }
async function signIn() {
 setError("authError",""); $("loginBtn").disabled = true;
 try {
  if (!client) throw new Error("Authentication is not configured.");
  const {error} = await client.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
  if (error) throw error; startDashboard();
 } catch(e) { setError("authError",errorText(e)); }
 finally { $("loginBtn").disabled = false; }
}
async function signUp() {
 setError("authError",""); $("signupBtn").disabled = true;
 try {
  if (!client) throw new Error("Authentication is not configured.");
  const {data,error} = await client.auth.signUp({email:$("email").value.trim(),password:$("password").value});
  if (error) throw error;
  setError("authError",data.session ? "Account created. You can now sign in." : "Account created. Check your email for a confirmation link, then return here to sign in.");
  setAuthMode("login");
 } catch(e) { setError("authError",errorText(e)); }
 finally { $("signupBtn").disabled = false; }
}

async function googleSignIn() {
  try {
    if (!client) throw new Error("Authentication is not configured.");
    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: location.origin + location.pathname }
    });
    if (error) throw error;
  } catch(e) {
    setError("authError", errorText(e));
  }
}
$("getStarted").onclick = $("headerLogin").onclick = $("heroSignIn").onclick = () => { show("auth"); setAuthMode("login"); };
$("backHome").onclick = () => show("landing");

$("googleBtn").onclick = googleSignIn; $("loginBtn").onclick = signIn; $("signupBtn").onclick = signUp;
$("forgotBtn").onclick = async () => {
 try {
  if (!client) throw new Error("Authentication is not configured.");
  const email = $("email").value.trim(); if (!email) throw new Error("Enter your email address first.");
  const {error} = await client.auth.resetPasswordForEmail(email,{redirectTo:location.origin});
  if (error) throw error; setError("authError","Password reset instructions have been sent if the account exists.");
 } catch(e) { setError("authError",errorText(e)); }
};
$("refresh").onclick = loadDevices;
$("settings").onclick = async () => { stopRefresh(); if (client) await client.auth.signOut(); show("auth"); setError("authError","Signed out. Sign in again."); };
$("logout").onclick = async () => {
 stopRefresh(); if (client) await client.auth.signOut();
 $("logout").classList.add("hidden"); $("headerLogin").classList.remove("hidden"); show("landing");
 $("authState").textContent = "Secure device monitoring";
};
(async function init(){
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) {
    show("auth");
    setError("authError","Authentication configuration is missing.");
    return;
  }
  client = createClient(url, key);
  show("landing");
  try {
    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Session check timed out")), 5000)
    );
    const {data:{session}} = await Promise.race([
      client.auth.getSession(), timeout
    ]);
    if (session) { startDashboard(); return; }
  } catch (e) {
    console.warn("Session check delayed; showing landing page.", e);
  }
})();