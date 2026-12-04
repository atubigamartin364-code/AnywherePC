import { createClient } from "@supabase/supabase-js";

const $ = (id) => document.getElementById(id);
const client = createClient(
 "https://eaacprilevlxphhipldr.supabase.co",
 "sb_publishable_YPDjyRZRlm_MbqYBk4nIqQ_dLzU0Bny"
);
let devices = [], selectedId = null, refreshTimer = null;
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
  return `<article class="device ${String(row.id)===String(selectedId)?"selected":""}" data-id="${esc(row.id)}"><div class="devicehead"><div><div class="devicename">${esc(row.device_name || "Unnamed device")}</div><div class="deviceinfo">${esc(platform(row))} · ${esc(row.id)}</div></div><span class="pill ${on?"online":"offline"}">${on?"ONLINE":"OFFLINE"}</span></div><div class="deviceinfo">Last heartbeat: ${row.last_heartbeat ? new Date(row.last_heartbeat).toLocaleString() : "Never reported"}</div></article>`;
 }).join("");
 document.querySelectorAll(".device").forEach(el => el.addEventListener("click", () => selectDevice(el.dataset.id)));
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
function startDashboard() {
 show("dashboard");
 ensureRemotePanel();
 loadRemoteData(); $("logout").classList.remove("hidden"); $("headerLogin").classList.add("hidden");
 loadDevices(); if (refreshTimer) clearInterval(refreshTimer); refreshTimer = setInterval(loadDevices,15000);
}
function stopRefresh() { if (refreshTimer) clearInterval(refreshTimer); refreshTimer = null; }
async function signInWithGoogle() {
 setError("authError","");
 try {
  const {error} = await client.auth.signInWithOAuth({
   provider:"google",
   options:{
    redirectTo:"https://atubigamartin364-code.github.io/AnywherePC/"
   }
  });
  if (error) throw error;
 } catch(e) {
  setError("authError",errorText(e));
 }
}
async function signIn() {
 setError("authError",""); $("loginBtn").disabled = true;
 try {
  if (!client) throw new Error("Save your Supabase connection first.");
  const {error} = await client.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
  if (error) throw error; startDashboard();
 } catch(e) { setError("authError",errorText(e)); }
 finally { $("loginBtn").disabled = false; }
}
async function signUp() {
 setError("authError",""); $("signupBtn").disabled = true;
 try {
  if (!client) throw new Error("Save your Supabase connection first.");
  const {data,error} = await client.auth.signUp({email:$("email").value.trim(),password:$("password").value});
  if (error) throw error;
  setError("authError",data.session ? "Account created. You can now sign in." : "Account created. Check your email for a confirmation link, then return here to sign in.");
  setAuthMode("login");
 } catch(e) { setError("authError",errorText(e)); }
 finally { $("signupBtn").disabled = false; }
}
$("getStarted").onclick = $("headerLogin").onclick = $("heroSignIn").onclick = () => { show("auth"); setAuthMode("login"); };
$("backHome").onclick = () => show("landing");
$("googleLogin").onclick = signInWithGoogle;
$("loginBtn").onclick = signIn; $("signupBtn").onclick = signUp;
$("forgotBtn").onclick = async () => {
 try {
  if (!client) throw new Error("Save your connection first.");
  const email = $("email").value.trim(); if (!email) throw new Error("Enter your email address first.");
  const {error} = await client.auth.resetPasswordForEmail(email,{redirectTo:location.origin});
  if (error) throw error; setError("authError","Password reset instructions have been sent if the account exists.");
 } catch(e) { setError("authError",errorText(e)); }
};
$("refresh").onclick = loadDevices;
$("logout").onclick = async () => {
 stopRefresh(); if (client) await client.auth.signOut();
 $("logout").classList.add("hidden"); $("headerLogin").classList.remove("hidden"); show("landing");
 $("authState").textContent = "Secure device monitoring";
};

// ANYWHEREPC_REMOTE_ACCESS_V2
function ensureRemotePanel() {
 if ($("remoteAccessPanel")) return;

 const panel = document.createElement("section");
 panel.id = "remoteAccessPanel";
 panel.style.cssText = "margin:24px auto;padding:22px;border:1px solid #888;border-radius:12px;max-width:1100px";
 panel.innerHTML = `
  <h2>Remote Access Centre</h2>
  <p>Request permission to access another device.</p>
  <div style="display:flex;gap:10px;flex-wrap:wrap">
   <input id="remoteDeviceId" placeholder="Enter device UUID" style="flex:1;min-width:220px;padding:12px">
   <button id="remoteRequestBtn" type="button">Request access</button>
  </div>
  <p id="remoteError" style="color:#c0392b"></p>
  <h3>Incoming requests</h3><div id="incomingRequests">Loading...</div>
  <h3>Outgoing requests</h3><div id="outgoingRequests">Loading...</div>
  <h3>Remote sessions</h3><div id="remoteSessions">Loading...</div>
  <p style="font-size:13px;opacity:.7">Session management is available. Live screen viewing and device control are the next development stage.</p>
 `;
 $("dashboard").appendChild(panel);

 $("remoteRequestBtn").onclick = async () => {
  const btn = $("remoteRequestBtn");
  try {
   remoteMessage("");
   const deviceId = $("remoteDeviceId").value.trim();
   if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(deviceId))
    throw new Error("Enter a valid device UUID.");
   btn.disabled = true;
   const {error} = await client.rpc("anywherepc_request_access",{p_device_id:deviceId});
   if (error) throw error;
   $("remoteDeviceId").value = "";
   remoteMessage("Access request submitted.");
   await loadRemoteData();
  } catch(e) {
   remoteMessage(errorText(e));
  } finally {
   btn.disabled = false;
  }
 };

 panel.addEventListener("click", async event => {
  const btn = event.target.closest("[data-action]");
  if (!btn) return;
  const action = btn.dataset.action;
  try {
   btn.disabled = true;
   remoteMessage("");
   let result;
   if (action === "approve" || action === "reject") {
    result = await client.rpc("anywherepc_respond_access",{
     p_request_id:btn.dataset.id,
     p_decision:action === "approve" ? "approved" : "rejected"
    });
   } else if (action === "start") {
    result = await client.rpc("anywherepc_start_session",{p_request_id:btn.dataset.id});
   } else {
    result = await client.rpc("anywherepc_end_session",{
     p_session_id:btn.dataset.id,
     p_action:action === "revoke" ? "revoked" : "ended"
    });
   }
   if (result.error) throw result.error;
   remoteMessage("Action completed successfully.");
   await loadRemoteData();
  } catch(e) {
   remoteMessage(errorText(e));
  } finally {
   btn.disabled = false;
  }
 });
}

function remoteMessage(message) {
 if ($("remoteError")) $("remoteError").textContent = message || "";
}

function remoteAction(label, action, id) {
 return `<button type="button" data-action="${action}" data-id="${esc(id)}">${label}</button>`;
}

async function loadRemoteData() {
 if (!$("remoteAccessPanel")) return;
 try {
  const {data:{user},error:userError} = await client.auth.getUser();
  if (userError) throw userError;
  if (!user) return;

  const results = await Promise.all([
   client.from("remote_access_requests").select("*").eq("owner_id",user.id).order("created_at",{ascending:false}),
   client.from("remote_access_requests").select("*").eq("requester_id",user.id).order("created_at",{ascending:false}),
   client.from("remote_access_sessions").select("*").eq("owner_id",user.id).order("created_at",{ascending:false}),
   client.from("remote_access_sessions").select("*").eq("requester_id",user.id).order("created_at",{ascending:false})
  ]);

  for (const r of results) if (r.error) throw r.error;

  const incoming = results[0].data || [];
  const outgoing = results[1].data || [];
  const sessions = [...(results[2].data || []),...(results[3].data || [])]
   .filter((s,i,a) => a.findIndex(x => x.id === s.id) === i);

  $("incomingRequests").innerHTML = incoming.length ? incoming.map(r => `
   <div style="padding:12px;margin:8px 0;border:1px solid #aaa;border-radius:8px">
    <b>${esc(r.device_name || "Device")}</b> — ${esc(r.status)}
    ${r.status === "pending" ? remoteAction("Approve","approve",r.id)+" "+remoteAction("Reject","reject",r.id) : ""}
   </div>`).join("") : "<p>No incoming requests.</p>";

  $("outgoingRequests").innerHTML = outgoing.length ? outgoing.map(r => `
   <div style="padding:12px;margin:8px 0;border:1px solid #aaa;border-radius:8px">
    <b>${esc(r.device_name || "Device")}</b> — ${esc(r.status)}
    ${r.status === "approved" ? remoteAction("Start session","start",r.id) : ""}
   </div>`).join("") : "<p>No outgoing requests.</p>";

  $("remoteSessions").innerHTML = sessions.length ? sessions.map(s => `
   <div style="padding:12px;margin:8px 0;border:1px solid #aaa;border-radius:8px">
    <b>${esc(s.device_name || "Device")}</b> — ${esc(s.status)}
    ${s.status === "active" ? remoteAction("End session","end",s.id)+(s.owner_id === user.id ? " "+remoteAction("Revoke access","revoke",s.id) : "") : ""}
   </div>`).join("") : "<p>No remote sessions.</p>";

 } catch(e) {
  remoteMessage("Remote access error: " + errorText(e));
 }
}
// END ANYWHEREPC_REMOTE_ACCESS_V2

(async function init(){
 const {data:{session},error} = await client.auth.getSession();
 if (error) setError("authError",error.message);
 if (session) startDashboard();
 else show("landing");
})();
