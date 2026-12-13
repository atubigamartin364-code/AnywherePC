import { initRemoteFiles } from "./remote-files.js";
import { initCloudStorage } from "./cloud-storage.js";
import { initRemoteStreaming } from "./remote-stream.js";
import { initStudyCenter } from "./study-center.js";
import { initEduVault } from "./edu-vault.js";
import { initLecturerWorkspace } from "./lecturer-workspace.js";
import { initLiveClassroom } from "./live-classroom.js";
import { initExamGuardStudent } from "./examguard-student.js";
import { initAITSupport } from "./ai-it-assistant.js";
import { initSupportCenter } from "./support-center.js";
import { initActivityCentre } from "./activity-centre.js";
import { initDocumentTools } from "./document-tools.js";
import { initUpdateCenter } from "./update-center.js";
import { initDesktopAuth, startDesktopGoogleOAuth, isDesktopShell } from "./desktop-auth.js";
import { initSubscriptionCenter } from "./subscription-center.js";
import { ensureSmartSetup, openSmartSetup } from "./smart-setup.js";
import { createClient } from "@supabase/supabase-js";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { BiometricAuth } from "@aparajita/capacitor-biometric-auth";
import { invoke } from "@tauri-apps/api/core";
const NativeLocation = registerPlugin("DeviceLocation");
const NativeRecovery = registerPlugin("DeviceRecovery");
const NativeDeviceAdmin = registerPlugin("DeviceAdmin");
const NativeMonitoring = registerPlugin("DeviceMonitoring");
const NativeAppLock = registerPlugin("AppLock");
const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
const isNativeIOS = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios";

// Native mobile app shell: skip the public marketing/download landing page.
// The website keeps its full landing and downloads experience.
if (isNativeAndroid || isNativeIOS) {
  document.body.classList.add("apc-native-app");
  document.getElementById("landing")?.classList.add("hidden");
  document.getElementById("downloads")?.classList.add("hidden");
  document.querySelectorAll('a[href="./downloads.html"], footer a[href*="/releases/download/android-beta/"]').forEach(el => el.remove());
  document.getElementById("backHome")?.classList.add("hidden");
}

const $ = (id) => document.getElementById(id);
const NativeSettingsGuide = registerPlugin("SettingsGuide");
window.apcOpenGuidedSetting = async (setting) => { if (isNativeAndroid && setting === "battery") return NativeMonitoring.openBatterySettings(); if (isNativeAndroid) return NativeSettingsGuide.openDeviceSetting({setting}); if (isNativeIOS) { window.location.href = "app-settings:"; return {opened:false}; } return {opened:false}; };
window.apcCheckGuidedSetting = async (setting) => { if (isNativeAndroid) return NativeSettingsGuide.checkGuidedSetting({setting}); return {supported:false}; };
window.apcGuidePhoneSetting = (kind, explanation, retry) => {
 const old=document.getElementById("apcPhoneSettingGuide");old?.remove();
 const labels={camera:"Camera permission",location:"Location permission",notifications:"Notifications",bluetooth:"Bluetooth",usage:"Usage access",battery:"Battery optimisation",app:"AnywherePC app permissions"};
 const paths={security:"Settings → Security & privacy → Device unlock → Face unlock / Fingerprint unlock",camera:"Settings → Apps → AnywherePC → Permissions → Camera",location:"Settings → Apps → AnywherePC → Permissions → Location; also enable Location services if requested",notifications:"Settings → Apps → AnywherePC → Notifications → Allow notifications",bluetooth:"Settings → Bluetooth → turn Bluetooth on",usage:"Settings → Special app access → Usage access → AnywherePC → Allow usage access",battery:"Settings → Apps → AnywherePC → Battery → Unrestricted",app:"Settings → Apps → AnywherePC → Permissions"};
 const modal=document.createElement("div");modal.id="apcPhoneSettingGuide";modal.setAttribute("role","dialog");modal.setAttribute("aria-modal","true");modal.style.cssText="position:fixed;inset:0;z-index:2147483001;background:#061326ef;display:grid;place-items:center;padding:18px";
 const card=document.createElement("section");card.style.cssText="width:min(440px,100%);padding:22px;border:1px solid #355777;border-radius:16px;background:#10243a;color:#eff6ff;box-shadow:0 20px 60px #0008";
 const title=document.createElement("h2");title.textContent="Enable "+(labels[kind]||"phone setting");title.style.marginTop="0";
 const body=document.createElement("p");body.textContent=explanation||"AnywherePC needs this permission to complete the feature you selected.";
 const instruction=document.createElement("p");instruction.textContent=paths[kind]||paths.app;instruction.style.cssText="padding:12px;background:#1b3550;border-radius:9px;line-height:1.6;font-size:13px";
 const note=document.createElement("p");note.textContent="After enabling it, return to AnywherePC and press the feature again. You can change this permission later in phone settings.";note.style.cssText="font-size:12px;color:#b9cbe0;line-height:1.5";
 const open=document.createElement("button");open.textContent="Open the required settings";open.style.cssText="padding:11px 14px;border:0;border-radius:9px;background:#58dfae;color:#06251b;font-weight:800";
 const done=document.createElement("button");done.textContent=retry?"I enabled it — try again":"I enabled it — return to AnywherePC";done.style.cssText="padding:11px 14px;border:1px solid #52718d;border-radius:9px;background:#203b56;color:#fff;margin-left:7px";
 const close=document.createElement("button");close.textContent="Not now";close.style.cssText="padding:9px 12px;border:0;background:transparent;color:#b9cbe0;display:block;margin:10px auto 0";
 open.onclick=async()=>{try{if(isNativeAndroid&&kind==="battery")await NativeMonitoring.openBatterySettings();else if(isNativeAndroid)await NativeSettingsGuide.openDeviceSetting({setting:kind});else if(isNativeIOS)window.location.href="app-settings:";else throw new Error("Open your phone Settings and follow the path shown.");}catch(e){instruction.textContent=paths[kind]+" · "+(e?.message||"");}};
 done.onclick=()=>{modal.remove();if(typeof retry==="function")retry();};close.onclick=()=>modal.remove();card.append(title,body,instruction,note,open,done,close);modal.append(card);document.body.append(modal);
};

initUpdateCenter();
let client = null, devices = [], selectedId = null, refreshTimer = null;
let featureModulesStarted = false;
let nativeMonitoringSetup = false;
let lastOverviewRefresh = 0;
let overviewRefreshInFlight = false;
const metricFields = [
 ["Battery","battery_level","%"],["Charging","charging_status",""],["Battery temperature","battery_temperature","°C"],
 ["System CPU usage","cpu_usage_percent","%"],["AnywherePC app CPU","app_cpu_usage_percent","%"],["CPU model","cpu_model",""],["RAM used","used_ram_mb","MB"],["RAM available","available_ram_mb","MB"],["RAM total","total_ram_mb","MB"],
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
function friendlyAuthError(error) {
 const message = String(error?.message || error || "Authentication could not be completed.");
 const code = String(error?.code || error?.error_code || "");
 if (code === "over_email_send_rate_limit" || /email rate limit exceeded/i.test(message)) {
  return "The shared AnywherePC email service has reached its sending limit. Do not repeat Create account or Forgot password. Check your inbox and Spam for the confirmation email already requested. For an account created with a Gmail address, try Continue with Google using that same verified Google account; otherwise use the confirmation email when sending becomes available again. This is an email-service limit, not a phone compatibility problem.";
 }
 if (code === "email_not_confirmed" || /email not confirmed/i.test(message)) {
  return "This AnywherePC account exists, but its email address has not been confirmed. Do not create another account. Check your inbox and Spam for the confirmation link. If this address is also your Google account, try Continue with Google using that exact Google account.";
 }
 if (/password should be at least 8 characters/i.test(message)) {
  return "Choose a password with at least 8 characters.";
 }
 if (/invalid login credentials/i.test(message)) {
  return "The email or password is incorrect. Check both fields, or use Forgot password. If the account is waiting for email confirmation, check your inbox first.";
 }
 if (/failed to fetch|network request failed|fetch failed/i.test(message)) {
  return "AnywherePC could not reach the sign-in service. Check your internet connection and try again.";
 }
 return message;
}
function apcAppLockEnabled(){try{return localStorage.getItem("apc-biometric-lock-v1")==="enabled"}catch{return false}}
function apcLockTimeout(){try{const n=Number(localStorage.getItem("apc-lock-timeout-ms-v1"));return [30000,60000,90000,120000,180000].includes(n)?n:30000}catch{return 30000}}
let apcUnlockInProgress=false,apcLastHiddenAt=0,apcIdleTimer=null;
function apcArmIdleLock(){if(!apcAppLockEnabled()||(!isNativeAndroid&&!isNativeIOS)||document.getElementById("apcBiometricLock"))return;clearTimeout(apcIdleTimer);apcIdleTimer=setTimeout(()=>void apcAuthenticateUnlock(),apcLockTimeout())}
function apcRememberAccount(email){const value=String(email||"").trim().toLowerCase();if(!value)return;try{const old=JSON.parse(localStorage.getItem("anywherepc-known-accounts-v1")||"[]");localStorage.setItem("anywherepc-known-accounts-v1",JSON.stringify([value,...old.filter(x=>x!==value)].slice(0,8)));localStorage.setItem("anywherepc-last-account",value);apcRenderAccountPicker()}catch{}}
function apcRenderAccountPicker(){const host=document.getElementById("apcKnownAccounts");if(!host)return;let accounts=[];try{accounts=JSON.parse(localStorage.getItem("anywherepc-known-accounts-v1")||"[]")}catch{}host.innerHTML=accounts.length?'<div class="fine" style="margin:10px 0 6px">Accounts used on this device</div>'+accounts.map(email=>'<button type="button" class="secondary" data-account="'+esc(email)+'" style="display:block;width:100%;margin:6px 0;text-align:left">'+esc(email)+'</button>').join(""):'<p class="fine">Accounts used on this device will appear here after sign-in.</p>';host.querySelectorAll("[data-account]").forEach(b=>b.onclick=()=>{$("email").value=b.dataset.account;$("password").focus();setError("authError","Account selected. Enter its password or continue with Google. Biometrics unlock an active saved session; they do not replace account sign-in.")})}
async function apcSwitchAccount(){stopRefresh();await client?.auth.signOut();$("logout").classList.add("hidden");$("headerLogin").classList.remove("hidden");show("auth");setAuthMode("login");apcRenderAccountPicker();setError("authError","Choose a remembered account or continue with Google. Your saved device biometric protects the active account on this phone.");}
async function apcAddAccount(){await apcSwitchAccount();setError("authError","Add another account with Google or create a new AnywherePC account. The previous account is safely signed out on this device.");}
async function apcAuthenticateUnlock(){
 if(!apcAppLockEnabled())return true;
 if(apcUnlockInProgress)return false;
 apcUnlockInProgress=true;
 let overlay=document.getElementById("apcBiometricLock");
 if(!overlay){overlay=document.createElement("div");overlay.id="apcBiometricLock";overlay.style.cssText="position:fixed;inset:0;z-index:2147483000;background:#071426f5;color:#edf4ff;display:grid;place-items:center;padding:24px;text-align:center";overlay.innerHTML='<section style="max-width:360px"><div style="font-size:42px">🔐</div><h2>AnywherePC is locked</h2><p id="apcLockMessage">Confirm your identity using Face ID, Touch ID or your device passcode.</p><button id="apcUnlockNow" type="button">Unlock AnywherePC</button><button id="apcLockSignOut" type="button" style="display:block;margin:12px auto;background:#30445f;color:white">Sign out</button></section>';document.body.append(overlay);overlay.querySelector("#apcUnlockNow").onclick=()=>apcAuthenticateUnlock();overlay.querySelector("#apcLockSignOut").onclick=async()=>{localStorage.removeItem("apc-biometric-lock-v1");await client?.auth.signOut();overlay.remove()};}
 overlay.style.display="grid";
 const msg=overlay.querySelector("#apcLockMessage");
 try{
  if(isNativeAndroid){
   const available=await NativeAppLock.isAvailable();
   if(!available?.available)throw new Error(available?.message||"No supported biometric or secure device credential is enrolled.");
   await NativeAppLock.authenticate({reason:"Unlock your AnywherePC account"});
  }else if(isNativeIOS){
   const available=await BiometricAuth.checkBiometry();
   if(!available?.isAvailable)throw new Error(available?.reason||"Face ID or Touch ID is not available. Check that a passcode and biometrics are enrolled in iPhone Settings.");
   await BiometricAuth.authenticate({reason:"Unlock your AnywherePC account",allowDeviceCredential:true,iosFallbackTitle:"Use passcode"});
  }else{
   throw new Error("Native biometric unlock is available in the installed AnywherePC mobile app.");
  }
  overlay.remove();apcArmIdleLock();return true;
 }catch(e){msg.textContent=(e?.message||String(e))+" You can retry or sign out.";return false;}
 finally{apcUnlockInProgress=false;}
}
async function apcOfferBiometricSetup(userId){
 if((!isNativeAndroid&&!isNativeIOS)||apcAppLockEnabled())return;
 const key="apc-biometric-offer-v1:"+(userId||"device");
 try{if(localStorage.getItem(key))return;localStorage.setItem(key,"shown");}catch{return;}
 setTimeout(async()=>{
  if(!confirm("Protect your saved AnywherePC sign-in with fingerprint, supported face unlock, or your phone's secure screen lock? You will not need to enter your account details each time you reopen this app."))return;
  try{
   if(isNativeAndroid){const available=await NativeAppLock.isAvailable();if(!available?.available)throw new Error(available?.message||"Set up a secure screen lock or fingerprint in Android Settings first.");await NativeAppLock.authenticate({reason:"Enable secure AnywherePC sign-in"});}
   else{const available=await BiometricAuth.checkBiometry();if(!available?.isAvailable)throw new Error(available?.reason||"Set up Face ID, Touch ID and a device passcode in Settings first.");await BiometricAuth.authenticate({reason:"Enable secure AnywherePC sign-in",allowDeviceCredential:true,iosFallbackTitle:"Use passcode"});}
   localStorage.setItem("apc-biometric-lock-v1","enabled");apcSetupBiometricLock();
   alert("Biometric sign-in is enabled. Your AnywherePC cloud session stays saved; the phone verifies you when you reopen the app.");
  }catch(error){alert((error?.message||String(error))+" You can configure this later in AnywherePC Settings → Biometric app lock.");if(isNativeAndroid)window.apcGuidePhoneSetting?.("security","Set a secure screen lock and enrol fingerprint or supported face unlock in your phone's Security settings. Return to AnywherePC Settings and try again.");}
 },900);
}
function apcSetupBiometricLock(){
 if((!isNativeAndroid&&!isNativeIOS)||window.__apcBiometricLockEvents)return;
 window.__apcBiometricLockEvents=true;
 const activity=()=>apcArmIdleLock();
 ["pointerdown","keydown","touchstart","click"].forEach(type=>document.addEventListener(type,activity,{passive:true}));
 document.addEventListener("visibilitychange",()=>{if(document.hidden){apcLastHiddenAt=Date.now();clearTimeout(apcIdleTimer)}else if(apcAppLockEnabled()&&apcLastHiddenAt&&Date.now()-apcLastHiddenAt>=apcLockTimeout())void apcAuthenticateUnlock();else apcArmIdleLock()});
 window.addEventListener("pageshow",()=>{if(apcAppLockEnabled()){if(apcLastHiddenAt&&Date.now()-apcLastHiddenAt>=apcLockTimeout())void apcAuthenticateUnlock();else apcArmIdleLock()}});
 apcArmIdleLock();
}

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
 $("metrics").innerHTML = metricFields.map(([label,key,unit]) => {
  let value = fmt(row[key],unit);
  if (row[key] === null || row[key] === undefined || row[key] === "") {
   if (platform(row) === "Android" && key === "cpu_usage_percent") value = "Restricted by Android";
   else if (platform(row) === "Android" && key === "app_cpu_usage_percent") value = "No CPU sample reported";
  }
  return `<div class="metric"><div class="label">${label}</div><div class="value">${esc(value)}</div></div>`;
 }).join("");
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

    if (isNativeAndroid) {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
      if (!supabaseUrl || !anonKey) throw new Error("App connection configuration is missing.");
      await NativeMonitoring.startMonitoring({
        deviceId: id,
        deviceToken: data.device_token,
        supabaseUrl,
        anonKey
      });
      alert("Monitoring startup requested for this phone. Check for the AnywherePC monitoring notification, then refresh the dashboard after about 30 seconds.");
      return;
    }

    if (isDesktopShell()) {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
      if (!supabaseUrl || !anonKey) throw new Error("App connection configuration is missing.");
      const message = await invoke("configure_windows_agent", {
        deviceId: id,
        deviceToken: data.device_token,
        supabaseUrl,
        anonKey
      });
      alert(message);
      return;
    }

    window.prompt(
      "Copy and securely save this device token. It will not be shown again:",
      data.device_token
    );
  } catch (e) {
    alert("Token generation failed: " + errorText(e));
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = isNativeAndroid ? "Start monitoring on this phone" : isDesktopShell() ? "Install & start PC monitoring" : "Generate device token";
    }
  }
}

function renderList() {
 $("totalDevices").textContent = devices.length;
 const online = devices.filter(isOnline).length;
 $("onlineDevices").textContent = online; $("offlineDevices").textContent = devices.length-online;
 $("reportingDevices").textContent = devices.filter(row => row.last_heartbeat && Date.now()-new Date(row.last_heartbeat).getTime() <= 300000).length;
 $("attentionDevices").textContent = devices.length-online;
 $("deviceCount").textContent = `${devices.length} device${devices.length === 1 ? "" : "s"}`;
 if (!devices.length) {
  $("deviceList").innerHTML = '<div class="empty">No device records found for this account. Register a device and start its monitoring agent.</div>';
  selectDevice(null); return;
 }
 $("deviceList").innerHTML = devices.map(row => {
  const on = isOnline(row);
  return `<article class="device ${String(row.id)===String(selectedId)?"selected":""}" data-id="${esc(row.id)}"><div class="devicehead"><div><div class="devicename">${esc(row.device_name || "Unnamed device")}</div><div class="deviceinfo">${esc(platform(row))} · ${esc(row.id)}</div></div><span class="pill ${on?"online":"offline"}">${on?"ONLINE":"OFFLINE"}</span></div><div class="deviceinfo">Last heartbeat: ${row.last_heartbeat ? new Date(row.last_heartbeat).toLocaleString() : "Never reported"}</div><div class="device-actions"><button type="button" data-token-device="${esc(row.id)}">${isNativeAndroid ? "Start monitoring on this phone" : isDesktopShell() ? "Install & start PC monitoring" : "Generate device token"}</button><button type="button" class="device-delete" data-delete-device="${esc(row.id)}">Delete device</button></div></article>`;
 }).join("");
 document.querySelectorAll(".device").forEach(el => el.addEventListener("click", () => selectDevice(el.dataset.id)));
  document.querySelectorAll("[data-token-device]").forEach(button =>
    button.addEventListener("click", event => {
      event.stopPropagation();
      generateDeviceToken(button.dataset.tokenDevice);
    })
  );
 document.querySelectorAll("[data-delete-device]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); deleteRegisteredDevice(button.dataset.deleteDevice); }));
 if (!devices.some(r => String(r.id) === String(selectedId))) selectDevice(devices[0].id); else selectDevice(selectedId);
}
async function deleteRegisteredDevice(deviceId) {
 const row=devices.find(d=>String(d.id)===String(deviceId)); if(!row)return;
 if(!confirm("Delete "+(row.device_name||row.id)+" and its associated AnywherePC cloud records (including telemetry, location history, commands and activity history)? This does NOT erase or factory-reset the physical phone or computer."))return;
 try { const {data:{user},error:userError}=await client.auth.getUser(); if(userError)throw userError; if(!user)throw new Error("Your session has expired. Sign in again.");
  const {data,error}=await client.from("device_records").delete().eq("id",deviceId).eq("user_id",user.id).select("id");
  if(error)throw error; if(!data||data.length!==1)throw new Error("No registration was deleted. Check account ownership and permissions.");
  if(String(selectedId)===String(deviceId))selectedId=null; await loadDevices();
 } catch(e){alert("Could not delete device: "+errorText(e));}
}

async function loadDashboardOverview(user) {
  const now = Date.now();
  if (overviewRefreshInFlight || now - lastOverviewRefresh < 60000) return;
  overviewRefreshInFlight = true;
  lastOverviewRefresh = now;
  const since = new Date(now-7*86400000).toISOString();
  try {
    const [alertsResult, openResult, recentCasesResult] = await Promise.all([
      client.from("device_security_events").select("id,device_id,event_type,severity,created_at,details",{count:"exact"}).eq("user_id",user.id).gte("created_at",since).order("created_at",{ascending:false}).limit(5),
      client.from("device_support_requests").select("id",{count:"exact",head:true}).eq("user_id",user.id).in("status",["open","in_progress"]),
      client.from("device_support_requests").select("id,subject,priority,status,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(4)
    ]);
    if(alertsResult.error)throw alertsResult.error;
    if(openResult.error)throw openResult.error;
    if(recentCasesResult.error)throw recentCasesResult.error;
    const alerts=alertsResult.data||[],cases=recentCasesResult.data||[];
    const attentionIds=new Set(devices.filter(row=>!isOnline(row)).map(row=>String(row.id)));
    let unlinkedAlerts=0;
    alerts.forEach(alert=>{if(["warning","critical","error"].includes(String(alert.severity||"").toLowerCase())){if(alert.device_id)attentionIds.add(String(alert.device_id));else unlinkedAlerts++;}});
    const attention=attentionIds.size+unlinkedAlerts;
    $("attentionDevices").textContent=attention;
    $("alertCount").textContent=alertsResult.count ?? alerts.length;
    $("supportOpenCount").textContent=openResult.count ?? 0;
    const health=$("workspaceHealth");
    if(health){health.textContent=attention?"Needs attention":"Healthy";health.className="pill "+(attention?"unknown":"online");}
    $("apcRecentAlerts").innerHTML=alerts.length?alerts.map(alert=>'<div class="apc-mini-row"><div><b>'+esc(String(alert.event_type||"Security event").replaceAll("_"," "))+'</b><small>'+esc(new Date(alert.created_at).toLocaleString())+' · '+esc(alert.severity||"info")+'</small></div><span class="pill '+(["warning","critical","error"].includes(String(alert.severity||"").toLowerCase())?"unknown":"online")+'">'+esc(alert.severity||"info")+'</span></div>').join(""):'<div class="empty">No recent security alerts in the last 7 days.</div>';
    $("apcSupportPreview").innerHTML=cases.length?cases.map(item=>'<div class="apc-mini-row"><div><b>'+esc(item.subject)+'</b><small>'+esc(new Date(item.created_at).toLocaleString())+' · '+esc(item.priority)+' priority</small></div><span class="pill '+(["resolved","closed"].includes(item.status)?"online":"unknown")+'">'+esc(String(item.status).replaceAll("_"," "))+'</span></div>').join(""):'<div class="empty">No support cases yet.</div>';
    $("apcSupportSummary").textContent=(openResult.count||0)+" open · "+cases.filter(x=>["resolved","closed"].includes(x.status)).length+" recently completed";
  } catch(error) {
    $("apcRecentAlerts").textContent="Recent alerts could not be loaded: "+errorText(error);
    $("apcSupportPreview").textContent="Support cases could not be loaded: "+errorText(error);
  } finally {
    overviewRefreshInFlight = false;
  }
}

async function loadDevices() {
 $("refresh").disabled = true; setError("pageError","");
 try {
  const {data:{user},error:userError} = await client.auth.getUser();
  if (userError) throw userError; if (!user) throw new Error("Your session has expired. Please sign in again.");
  const {data,error} = await client.from("device_records").select("id,device_name,device_type,operating_system,last_heartbeat,battery_level,charging_status,battery_temperature,cpu_usage_percent,app_cpu_usage_percent,cpu_model,used_ram_mb,available_ram_mb,total_ram_mb,storage_used_mb,storage_free_mb,storage_total_mb,network_type,network_connected,local_ip,uptime_seconds").eq("user_id",user.id).order("last_heartbeat",{ascending:false});
  if (error) throw error;
  devices = data || []; renderList(); if (window.apcRefreshFeatureDeviceSelects) window.apcRefreshFeatureDeviceSelects(); $("lastSync").textContent = new Date().toLocaleTimeString();
  void loadDashboardOverview(user);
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
  (document.getElementById("dashboard") || document.body).appendChild(panel);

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
    <hr><h3>Device relationships</h3>
    <p>Devices are grouped by how they are connected to your account.</p>
    <div id="apcRelationships">Loading device relationships...</div>
  `;
  (document.getElementById("dashboard") || document.querySelector("main") || document.body).appendChild(panel);

  const status = panel.querySelector("#apcInviteStatus");
  const incoming = panel.querySelector("#apcIncoming");
  const relationships = panel.querySelector("#apcRelationships");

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

      const [allInvites, ownedDevices] = await Promise.all([
        client.from("device_invitations")
          .select("id,device_name,status,created_at,owner_id,recipient_id")
          .or("owner_id.eq." + user.id + ",recipient_id.eq." + user.id)
          .order("created_at", { ascending: false }).limit(100),
        client.from("device_records").select("id,device_name,device_type")
          .eq("user_id", user.id).order("created_at", { ascending: false }).limit(100)
      ]);
      if (allInvites.error) throw allInvites.error;
      if (ownedDevices.error) throw ownedDevices.error;
      const relationshipsData = allInvites.data || [];
      const owned = ownedDevices.data || [];
      const sharedWithMe = relationshipsData.filter(x => x.recipient_id === user.id && x.status === "accepted");
      const sharedByMe = relationshipsData.filter(x => x.owner_id === user.id && x.status === "accepted");
      const pendingSent = relationshipsData.filter(x => x.owner_id === user.id && x.status === "pending");
      const group = (title, rows, empty) => '<section style="padding:12px;margin:10px 0;border:1px solid #475569;border-radius:10px"><b>' + title + '</b>' +
        (rows.length ? rows.map(x => '<p style="margin:8px 0;color:#cbd5e1">' + esc(x.device_name || x.device_type || "Device") +
          (x.status ? ' · ' + esc(x.status) : '') + (x.created_at ? ' · ' + esc(new Date(x.created_at).toLocaleDateString()) : '') + '</p>').join("") :
          '<p style="margin:8px 0;color:#94a3b8">' + empty + '</p>') + '</section>';
      relationships.innerHTML =
        group("Owned by me", owned, "No devices registered to this account.") +
        group("Shared with me", sharedWithMe, "No accepted device shares.") +
        group("Shared by me", sharedByMe, "No devices shared with another account yet.") +
        group("Invitations sent", pendingSent, "No pending outgoing invitations.");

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



function ensureFeatureCenters() {
 if (document.getElementById("apcFeatureCenters")) return;
 const root=document.createElement("section"); root.id="apcFeatureCenters";
 root.style.cssText="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin:20px 0";
 root.innerHTML=`
 <style>#apcFeatureCenters .fc{background:var(--panel,#111d31);border:1px solid var(--line,#293c59);border-radius:15px;padding:16px;min-width:0}#apcFeatureCenters h3{margin:0 0 8px}#apcFeatureCenters p{color:var(--muted);font-size:12px;line-height:1.5}#apcFeatureCenters input,#apcFeatureCenters textarea,#apcFeatureCenters select{width:100%;box-sizing:border-box;margin:6px 0;padding:10px;border-radius:8px;border:1px solid var(--line);background:#091426;color:var(--text)}#apcFeatureCenters button{margin:5px 4px 5px 0}#apcFeatureCenters .fcstatus{font-size:12px;white-space:pre-wrap}@media(max-width:900px){#apcFeatureCenters{grid-template-columns:repeat(2,minmax(0,1fr))!important}}@media(max-width:620px){#apcFeatureCenters{grid-template-columns:1fr!important}}</style>
 <section class="fc"><h3>📍 Share this phone's location</h3><p>Use the installed Android app to share this phone's location after granting permission. To see another device, enable location sharing on that device itself.</p><button id="fcLocation">Share this phone's current location</button><div id="fcLocationStatus" class="fcstatus"></div><div id="fcLocationHistory"></div></section><section class="fc"><h3>📡 Lost-device recovery</h3><p>Select this phone's registered device and start its monitoring agent first. Start only on a phone you own or are authorized to manage. Location and Bluetooth are optional, visible, and can be stopped at any time. Bluetooth encounters are proximity evidence, not GPS fixes.</p><label><input id="fcRecoveryLocation" type="checkbox"> I consent to continuous location sharing from this phone</label><label><input id="fcRecoveryBle" type="checkbox"> I consent to Bluetooth beacon advertising and nearby scanning</label><label><input id="fcRecoveryEncounterLocation" type="checkbox"> I consent to share approximate GPS with owners when this phone detects their missing device by Bluetooth</label><button id="fcRecoveryStart">Start recovery</button><button id="fcRecoveryStop">Stop recovery</button><div id="fcRecoveryStatus" class="fcstatus">Recovery is stopped until you explicitly start it.</div><div id="fcBleHistory" class="fcstatus"></div></section>
 <section class="fc"><h3>🛡️ Security Center</h3><p>Android device administration is enabled only on the selected physical phone after local approval. Lost/stolen reports display the latest location that the device previously shared with your account. New locations require the device to be powered on, online and location sharing enabled; no hidden tracking is activated.</p><select id="fcSecurityDevice"></select><button id="fcAdminEnable">Enable Android device controls</button><button id="fcLost">Mark as lost</button><button id="fcStolen" class="danger" type="button">Report as stolen</button><div id="fcSecurityStatus" class="fcstatus"></div><div id="fcSecurityMap" class="fcstatus" aria-live="polite">Select a device to view its last shared location.</div><div id="fcSecurityEvents"></div></section>
 <section class="fc"><h3>⚙️ Command Queue</h3><p>Queue refresh, ring, or screen-lock requests. Android requires device administration to be enabled on the phone; Windows requires the updated agent. Wipe requests always need confirmation on the Android device.</p><select id="fcCommandDevice"></select><select id="fcCommandType"><option value="refresh_status">Refresh status</option><option value="ring">Ring / alert</option><option value="lock_screen">Lock screen (Android / Windows)</option><option value="wipe_request">Request device wipe (on-device confirmation)</option></select><button id="fcQueue">Queue command</button><div id="fcCommandStatus" class="fcstatus"></div></section>
 <section class="fc"><h3>☁️ Sync Center</h3><p>Save personal notes and links in your AnywherePC account.</p><input id="fcSyncTitle" placeholder="Title"><textarea id="fcSyncContent" rows="2" placeholder="Note or link"></textarea><button id="fcSyncSave">Save item</button><div id="fcSyncItems"></div></section>
 <section class="fc"><h3>📋 Universal Clipboard</h3><p>Sync text securely to your AnywherePC account. Use Paste from this device or Copy on a saved item to move text manually between signed-in devices. Clipboard contents are never read or copied automatically.</p><textarea id="fcClipText" rows="3" placeholder="Type or paste text to sync"></textarea><button id="fcClipPaste" type="button">Paste from this device</button><button id="fcClipSave" type="button">Save to cloud clipboard</button><button id="fcClipRefresh" type="button">Refresh synced items</button><div id="fcClipStatus" class="fcstatus" role="status"></div><div id="fcClipItems"></div></section>
 <section class="fc"><h3>📊 DWSE Office Suite</h3><p>Create and edit lightweight spreadsheets, use common formulas, import/export XLSX and CSV, and build PowerPoint-compatible slide decks. Files are saved locally unless exported.</p><a href="./office.html" style="display:inline-block;padding:10px 14px;border-radius:9px;background:#087f72;color:#fff;text-decoration:none;font-weight:750">Open Office Suite</a></section><section class="fc"><h3>💗 Relationship · Trust & Love</h3><p>Connect by mutual invitation, send private messages and love notes, and manage optional sharing with clear consent controls.</p><a href="./relationship.html" style="display:inline-block;padding:10px 14px;border-radius:9px;background:#087f72;color:#fff;text-decoration:none;font-weight:750">Open Relationship</a></section>
 <section class="fc"><h3>↔️ Continue Anywhere</h3><p>Save a link or text handoff and open it on another signed-in device.</p><input id="fcHandoffTitle" placeholder="Handoff title"><textarea id="fcHandoffContent" rows="2" placeholder="Paste a URL or text"></textarea><button id="fcHandoffSave">Save handoff</button><div id="fcHandoffItems"></div></section>`;
 const trackCard=document.createElement("section");trackCard.className="fc";trackCard.innerHTML='<h3>📍 Track my devices</h3><p>Latest location reports shared by your registered devices. Each device must explicitly enable location sharing on that device. Offline devices cannot send a new location.</p><div id="fcTrackDevices" class="fcstatus">Loading device locations...</div>';root.insertBefore(trackCard,root.firstChild);
 const cards=[...root.querySelectorAll(".fc")];
 const security=document.createElement("div");security.className="fc-group";security.innerHTML='<div class="fc-group-title">Device intelligence & protection</div>';
 const continuity=document.createElement("div");continuity.className="fc-group";continuity.innerHTML='<div class="fc-group-title">Personal workspace & continuity</div>';
 const securityTitles=["Track my devices","Share this phone","Lost-device recovery","Security Center","Command Queue"];
 cards.forEach(card=>{const title=card.querySelector("h3")?.textContent||"";(securityTitles.some(label=>title.includes(label))?security:continuity).appendChild(card);});
 root.append(security,continuity);
 const dashboard=document.getElementById("dashboard"); (dashboard||document.querySelector("main")).appendChild(root);
 const status=id=>root.querySelector("#"+id);
 const escHtml=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const userNow=async()=>{const {data:{user},error}=await client.auth.getUser();if(error)throw error;if(!user)throw new Error("Sign in again.");return user;};
 let latestLocations=[];
 let latestBleEncounters=[];
 const renderSecurityMap=()=>{const box=status("fcSecurityMap");if(!box)return;box.replaceChildren();const id=status("fcSecurityDevice").value,device=devices.find(d=>String(d.id)===String(id));if(!device){box.textContent="Select a registered device.";return;}const heading=document.createElement("strong");heading.textContent="Recovery map · "+(device.device_name||"Selected device");box.append(heading);const direct=latestLocations.find(x=>String(x.device_id)===String(id));const encounters=latestBleEncounters.filter(x=>String(x.observed_device_id)===String(id));const gpsEncounters=encounters.filter(x=>x.scanner_latitude!=null&&x.scanner_longitude!=null);const newestEncounter=gpsEncounters[0];let point=null,label="";if(direct&&(!newestEncounter||new Date(direct.captured_at)>=new Date(newestEncounter.detected_at))){point={lat:direct.latitude,lon:direct.longitude};label="Last GPS location shared by the device · "+new Date(direct.captured_at).toLocaleString()+" · "+(Number(direct.accuracy_m)>5000?"LOW ACCURACY ±"+(Number(direct.accuracy_m)/1000).toFixed(1)+" km":"±"+Math.round(Number(direct.accuracy_m)||0)+" m");}else if(newestEncounter){point={lat:newestEncounter.scanner_latitude,lon:newestEncounter.scanner_longitude};label="Bluetooth encounter area (scanner phone location, NOT the missing phone GPS) · "+new Date(newestEncounter.detected_at).toLocaleString()+" · RSSI "+(newestEncounter.rssi??"unknown")+" dBm";}if(point){const note=document.createElement("p");note.textContent=label+" · "+(isOnline(device)?"Target device currently online":"Target device currently offline")+". Bluetooth marks show where another participating device detected its beacon, not the exact position of the missing phone.";const map=document.createElement("iframe");map.title="Device recovery and Bluetooth encounter map";map.loading="lazy";map.referrerPolicy="no-referrer-when-downgrade";map.style.cssText="width:100%;height:280px;border:0;border-radius:12px;margin:8px 0;background:#0b2035";map.src="https://maps.google.com/maps?q="+encodeURIComponent(point.lat+","+point.lon)+"&z=15&output=embed";const link=document.createElement("a");link.href="https://www.google.com/maps?q="+encodeURIComponent(point.lat+","+point.lon);link.target="_blank";link.rel="noopener noreferrer";link.textContent="Open this recovery / encounter area in Google Maps";box.append(note,map,link);}else{const note=document.createElement("p");note.textContent="No GPS point or Bluetooth scanner location is available yet. Enable owner-consented recovery on the target phone and nearby participating phones. Bluetooth can record a nearby encounter without internet and upload it when connectivity returns, but without scanner GPS it gives proximity evidence rather than a map coordinate.";box.append(note);}const sub=document.createElement("h4");sub.textContent="Bluetooth encounters ("+encounters.length+")";box.append(sub);if(!encounters.length){const empty=document.createElement("p");empty.textContent="No participating phone has reported detecting this device beacon.";box.append(empty);}encounters.forEach(e=>{const row=document.createElement("p");row.textContent=new Date(e.detected_at).toLocaleString()+" · "+(e.source==="ble-offline-queued"?"Detected offline; uploaded later":"Detected nearby")+" · RSSI "+(e.rssi??"unknown")+" dBm"+(e.scanner_latitude!=null?" · scanner area "+(e.scanner_area_name||"available"):" · no scanner GPS; proximity only");box.append(row);if(e.scanner_latitude!=null){const a=document.createElement("a");a.href="https://www.google.com/maps?q="+encodeURIComponent(e.scanner_latitude+","+e.scanner_longitude);a.target="_blank";a.rel="noopener noreferrer";a.textContent="Map this Bluetooth encounter area";box.append(a);}});};
 const renderTrackedDevices=()=>{const box=status("fcTrackDevices");if(!box)return;box.replaceChildren();if(!devices.length){box.textContent="No registered devices found.";return;}devices.forEach(device=>{const item=document.createElement("div");item.style.cssText="padding:10px 0;border-bottom:1px solid #294d6c";const title=document.createElement("strong");title.textContent=device.device_name||device.id;const location=latestLocations.find(x=>String(x.device_id)===String(device.id));const detail=document.createElement("p");if(!location){detail.textContent="No location shared yet · "+(isOnline(device)?"Device online":"Device offline");item.append(title,detail);}else{const stamp=new Date(location.captured_at);const age=Math.max(0,Date.now()-stamp.getTime());const accuracy=Number(location.accuracy_m);const accuracyLabel=Number.isFinite(accuracy)?(accuracy>5000?"LOW ACCURACY ±"+(accuracy/1000).toFixed(1)+" km":"Accuracy ±"+Math.round(accuracy)+" m"):"Accuracy unknown";detail.textContent=(age<300000?"Just updated":age<3600000?"Updated recently":"Last known location")+" · "+stamp.toLocaleString()+" · "+accuracyLabel;const link=document.createElement("a");link.href="https://www.google.com/maps?q="+encodeURIComponent(location.latitude+","+location.longitude);link.target="_blank";link.rel="noopener";link.textContent="Open last shared location in Google Maps";item.append(title,detail,link);}box.append(item);});};
 const fillDevices=()=>{const ordered=[...devices].sort((a,b)=>Number(isOnline(b))-Number(isOnline(a)));for(const id of ["fcSecurityDevice","fcCommandDevice"]){const el=status(id),previous=el.value;el.innerHTML="";ordered.forEach(d=>{const label=d.device_name||d.id;const duplicates=ordered.filter(x=>(x.device_name||x.id)===label).length;el.add(new Option(label+(duplicates>1?" · "+String(d.id).slice(0,6):"")+(isOnline(d)?" · ONLINE":" · OFFLINE"),d.id));});if(!ordered.length)el.add(new Option("Register a device first",""));if(ordered.some(d=>String(d.id)===String(previous)))el.value=previous;else if(ordered.length)el.value=String(ordered[0].id);}renderTrackedDevices();};
 const loadLatest=async()=>{
  const user=await userNow();
  const [loc,events,notes,clips,handoffs,ble]=await Promise.all([
   client.from("device_locations").select("device_id,latitude,longitude,accuracy_m,captured_at,source,area_name").eq("user_id",user.id).order("captured_at",{ascending:false}).limit(100),
   client.from("device_security_events").select("id,device_id,event_type,severity,created_at,details").eq("user_id",user.id).order("created_at",{ascending:false}).limit(20),
   client.from("device_sync_items").select("id,title,content,updated_at").eq("user_id",user.id).order("updated_at",{ascending:false}).limit(5),
   client.from("device_clipboard_events").select("id,content,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(20),
   client.from("device_handoffs").select("id,title,content,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(5),
   client.from("device_ble_encounters").select("id,observed_device_id,scanner_device_id,detected_at,rssi,scanner_latitude,scanner_longitude,location_accuracy_m,scanner_area_name,source").eq("observed_owner_id",user.id).order("detected_at",{ascending:false}).limit(10)
  ]);
  for(const x of [loc,events,notes,clips,handoffs,ble])if(x.error)throw x.error;
  latestLocations=loc.data||[];latestBleEncounters=(ble.data||[]).sort((a,b)=>new Date(b.detected_at)-new Date(a.detected_at));renderTrackedDevices();renderSecurityMap();
  status("fcLocationHistory").innerHTML=(loc.data||[]).map(x=>'<p>'+escHtml(new Date(x.captured_at).toLocaleString())+' · '+escHtml(x.source==="offline-queued-android-location"?"Delayed offline GPS report":"GPS/network location")+' · '+escHtml(x.area_name||"Area unavailable")+(Number(x.accuracy_m)>5000?' · LOW ACCURACY ±'+(Number(x.accuracy_m)/1000).toFixed(1)+' km':' · ±'+escHtml(x.accuracy_m??"unknown")+' m')+' · <a target="_blank" rel="noopener" href="https://www.google.com/maps?q='+encodeURIComponent(x.latitude+","+x.longitude)+'">Open map</a></p>').join("")||"<p>No shared locations yet.</p>";
  status("fcBleHistory").innerHTML=(ble.data||[]).map(x=>'<p>'+escHtml(x.source==="ble-offline-queued"?"Delayed Bluetooth encounter":"Bluetooth proximity encounter")+' · '+escHtml(new Date(x.detected_at).toLocaleString())+' · '+escHtml(x.rssi??"unknown")+' dBm'+(x.scanner_latitude!=null?' · '+escHtml(x.scanner_area_name||"Area unavailable")+' · scanner GPS '+Number(x.scanner_latitude).toFixed(4)+', '+Number(x.scanner_longitude).toFixed(4)+' (±'+escHtml(x.location_accuracy_m??"unknown")+' m)':' · no GPS attached; proximity only')+(x.scanner_latitude!=null?' · <a target="_blank" rel="noopener" href="https://www.google.com/maps?q='+encodeURIComponent(x.scanner_latitude+","+x.scanner_longitude)+'">Open encounter area</a>':'')+'</p>').join("")||"No Bluetooth encounters recorded. This does not mean Bluetooth scanning is active on this phone.";
  const securityBox=status("fcSecurityEvents");securityBox.replaceChildren();(events.data||[]).forEach(event=>{const row=document.createElement("div");row.style.cssText="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid var(--line,#294d6c)";const detail=document.createElement("span");detail.textContent=event.severity+" · "+event.event_type+" · "+new Date(event.created_at).toLocaleString();row.append(detail);if(["lost_device_reported","stolen_device_reported"].includes(event.event_type)){const del=document.createElement("button");del.type="button";del.className="danger";del.textContent="Delete report";del.onclick=async()=>{if(!confirm("Delete this "+(event.event_type==="stolen_device_reported"?"stolen":"lost")+" device report from your Security Center? This removes the report record only; it does not change device location sharing, lock state or recovery settings."))return;del.disabled=true;try{const {error}=await client.from("device_security_events").delete().eq("id",event.id).eq("user_id",user.id).eq("device_id",event.device_id);if(error)throw error;await loadLatest();}catch(e){del.disabled=false;detail.textContent+=" · Delete failed: "+(e?.message||e);}};row.append(del);}securityBox.append(row)});if(!(events.data||[]).length)securityBox.textContent="No security events.";
  status("fcSyncItems").innerHTML=(notes.data||[]).map(x=>'<p><b>'+escHtml(x.title)+'</b>: '+escHtml((x.content||"").slice(0,100))+'</p>').join("")||"<p>No saved items.</p>";
  status("fcClipItems").innerHTML=(clips.data||[]).map(x=>'<article style="padding:10px 0;border-bottom:1px solid var(--line,#294d6c)"><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+escHtml(x.content)+'</p><small>'+escHtml(new Date(x.created_at).toLocaleString())+'</small><br><button type="button" data-clip-copy="'+escHtml(x.id)+'">Copy to this device</button></article>').join("")||"<p>No clipboard snippets saved yet.</p>";
  status("fcClipItems").querySelectorAll("[data-clip-copy]").forEach(button=>button.addEventListener("click",async()=>{try{const item=(clips.data||[]).find(x=>String(x.id)===String(button.dataset.clipCopy));if(!item)throw new Error("Clipboard item is no longer available.");await navigator.clipboard.writeText(item.content);status("fcClipStatus").textContent="Copied to this device clipboard. You can now paste it into another app.";}catch(e){status("fcClipStatus").textContent="Copy failed: "+(e?.message||e)+". Use HTTPS and allow clipboard access.";}}));
  status("fcHandoffItems").innerHTML=(handoffs.data||[]).map(x=>'<p><b>'+escHtml(x.title)+'</b>: '+escHtml((x.content||"").slice(0,100))+'</p>').join("")||"<p>No handoffs.</p>";
 };
 status("fcLocation").onclick=async()=>{
  const out=status("fcLocationStatus");out.textContent="Requesting location permission...";
  try{
   if(!isNativeAndroid)throw new Error("Open AnywherePC on the Android phone whose location you want to share. Browser location cannot be safely assigned to a registered phone.");
   const identity=await NativeMonitoring.getDeviceIdentity();
   const ownDeviceId=identity?.installation_id;
   if(!ownDeviceId||!devices.some(d=>String(d.id)===String(ownDeviceId)))throw new Error("This phone is not registered to this account yet. Start monitoring on this phone first.");
   const location=await NativeLocation.shareCurrentLocation({deviceId:ownDeviceId});
   out.textContent="Location shared successfully. Accuracy: "+(location.accuracy>=0?Math.round(location.accuracy)+" m":"not reported")+".";
   await loadLatest();return;
  }catch(e){out.textContent=e.message;if(/permission|location services|GPS|provider/i.test(e.message||""))window.apcGuidePhoneSetting?.("location","Location access lets AnywherePC share this phone’s current position only when you press the location-sharing action. It is not a silent tracking permission.",()=>status("fcLocation").click());}
 };
 status("fcRecoveryStart").onclick=async()=>{
  const out=status("fcRecoveryStatus"),locationEnabled=status("fcRecoveryLocation").checked,bleEnabled=status("fcRecoveryBle").checked,encounterLocationEnabled=status("fcRecoveryEncounterLocation").checked;
  try{
   if(!isNativeAndroid)throw new Error("Continuous recovery currently requires the Android app.");
   const identity=await NativeMonitoring.getDeviceIdentity();
   const ownDeviceId=identity?.installation_id;
   if(!ownDeviceId||!devices.some(d=>String(d.id)===String(ownDeviceId)))throw new Error("This phone is not registered to this account. Start monitoring on this phone first.");
   if(!locationEnabled&&!bleEnabled)throw new Error("Choose location sharing, Bluetooth recovery, or both.");
   if(encounterLocationEnabled&&!bleEnabled)throw new Error("GPS context for encounters requires Bluetooth recovery.");
   out.textContent="Requesting the permissions you selected...";
   const result=await NativeRecovery.startRecovery({deviceId:ownDeviceId,locationEnabled,bleEnabled,encounterLocationEnabled});
   out.textContent="Recovery service requested. Android should show the persistent AnywherePC recovery notification. Location reports are queued when offline; Bluetooth encounters need another participating phone nearby.";
  }catch(e){out.textContent=e?.message||String(e);}
 };
 status("fcRecoveryStop").onclick=async()=>{
  const out=status("fcRecoveryStatus");
  try{if(!isNativeAndroid)throw new Error("Open the Android app to stop native recovery.");await NativeRecovery.stopRecovery();out.textContent="Recovery stop requested. The foreground notification should disappear."; }
  catch(e){out.textContent=e?.message||String(e);}
 };
 const refreshAdminStatus=async()=>{const out=status("fcSecurityStatus"),selected=status("fcSecurityDevice").value;if(!selected)return;if(!isNativeAndroid){out.textContent="Open the Android app on the selected phone to check and enable its device controls.";return;}try{const identity=await NativeMonitoring.getDeviceIdentity();if(String(identity?.installation_id)!==String(selected)){out.textContent="Selected device controls can only be approved on that same physical Android phone.";return;}const state=await NativeDeviceAdmin.getAdminStatus();out.textContent=state?.active?"✓ Android device administration is ACTIVE on this phone.":"Android device administration is not enabled yet. Press Enable to open the phone's local approval screen.";}catch(e){out.textContent="Could not check device administration: "+(e?.message||e);}};
status("fcSecurityDevice").addEventListener("change",()=>{refreshAdminStatus();renderSecurityMap();});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshAdminStatus();});
status("fcAdminEnable").onclick=async()=>{const button=status("fcAdminEnable"),out=status("fcSecurityStatus");if(button.disabled)return;button.disabled=true;button.textContent="Opening phone approval…";try{if(!isNativeAndroid)throw new Error("Open AnywherePC on the Android phone whose controls you want to enable.");const selected=status("fcSecurityDevice").value;if(!selected)throw new Error("Select the registered Android phone first.");const identity=await NativeMonitoring.getDeviceIdentity();if(String(identity?.installation_id)!==String(selected))throw new Error("For safety, approval must happen on the same physical Android phone selected above. Open AnywherePC on that phone and select it.");const current=await NativeDeviceAdmin.getAdminStatus();if(current?.active){out.textContent="✓ Android device administration is already ACTIVE on this phone.";return;}await NativeDeviceAdmin.requestAdminAccess();out.textContent="Android's device-administrator approval screen has opened. Review and approve locally on this phone. AnywherePC cannot silently enable administrator access. Return here; status will refresh automatically.";setTimeout(refreshAdminStatus,1200);}catch(e){out.textContent="Could not open Android device controls: "+(e?.message||e);}finally{button.disabled=false;button.textContent="Enable Android device controls";}};

 status("fcLost").onclick=async()=>{
  const button=status("fcLost"),out=status("fcSecurityStatus");if(button.disabled)return;button.disabled=true;
  try{const user=await userNow(),id=status("fcSecurityDevice").value;if(!id)throw new Error("Select a device.");
   const since=new Date(Date.now()-300000).toISOString();
   const {data:recent,error:checkError}=await client.from("device_security_events").select("id,created_at").eq("user_id",user.id).eq("device_id",id).eq("event_type","lost_device_reported").gte("created_at",since).order("created_at",{ascending:false}).limit(1);
   if(checkError)throw checkError;if(recent?.length){out.textContent="This device was already marked as lost at "+new Date(recent[0].created_at).toLocaleString()+". No duplicate report was created.";return;}
   const {error}=await client.from("device_security_events").insert({user_id:user.id,device_id:id,event_type:"lost_device_reported",severity:"warning",details:{reported_at:new Date().toISOString(),source:"account_owner"}});
   if(error)throw error;out.textContent="Lost-device report recorded once. This does not remotely lock, wipe or secretly track the device.";await loadLatest();
  }catch(e){out.textContent="Could not mark device as lost: "+(e?.message||e);}
  finally{button.disabled=false;}
 };
 status("fcStolen").onclick=async()=>{
  const button=status("fcStolen"),out=status("fcSecurityStatus");if(button.disabled)return;button.disabled=true;
  try{const user=await userNow(),id=status("fcSecurityDevice").value;if(!id)throw new Error("Select a device.");const target=devices.find(d=>String(d.id)===String(id));
   if(!confirm("Report "+(target?.device_name||"this device")+" as stolen? This records an alert and shows only previously shared recovery information. It does not secretly activate tracking."))return;
   const since=new Date(Date.now()-300000).toISOString();
   const {data:recent,error:checkError}=await client.from("device_security_events").select("id,created_at").eq("user_id",user.id).eq("device_id",id).eq("event_type","stolen_device_reported").gte("created_at",since).order("created_at",{ascending:false}).limit(1);
   if(checkError)throw checkError;if(recent?.length){out.textContent="A stolen-device report already exists at "+new Date(recent[0].created_at).toLocaleString()+". No duplicate was created.";return;}
   const {error}=await client.from("device_security_events").insert({user_id:user.id,device_id:id,event_type:"stolen_device_reported",severity:"critical",details:{reported_at:new Date().toISOString(),source:"account_owner",tracking_note:"Only previously enabled, permission-based location reports are available."}});
   if(error)throw error;out.textContent="Stolen-device report recorded once. Review the last shared location; no new location can be obtained while the device is offline or location sharing is unavailable.";await loadLatest();
  }catch(e){out.textContent="Could not report stolen device: "+(e?.message||e);}
  finally{button.disabled=false;}
 };
 status("fcQueue").onclick=async()=>{
  const button=status("fcQueue"),out=status("fcCommandStatus");
  if(button.disabled)return;
  button.disabled=true;out.textContent="Checking device connection…";
  try{
   const user=await userNow(),id=status("fcCommandDevice").value;
   if(!id)throw new Error("Select a device.");
   const commandType=status("fcCommandType").value;
   const target=devices.find(d=>String(d.id)===String(id));
   if(commandType==="wipe_request" && platform(target)!=="Android")throw new Error("Remote wipe requests are supported only for Android devices. Windows wipe is not available.");
   if(!isOnline(target) && !confirm("This device is OFFLINE. Its last heartbeat is not fresh, so it cannot receive a command now. Queue one request for later delivery? Do not press Queue repeatedly.")){
    out.textContent="No command was queued. Start the device agent first.";return;
   }
   const recentSince=new Date(Date.now()-30000).toISOString();
   const {data:recent,error:recentError}=await client.from("device_commands").select("id").eq("user_id",user.id).eq("device_id",id).eq("command_type",commandType).eq("status","queued").gte("created_at",recentSince).limit(1);
   if(recentError)throw recentError;
   if(recent?.length){out.textContent="A matching command is already queued. Wait for the device agent; do not create another copy.";return;}
   const {data:queued,error}=await client.from("device_commands").insert({user_id:user.id,device_id:id,command_type:commandType,payload:{requested_by:"owner"}}).select("id").single();
   if(error)throw error;
   out.textContent="✓ Command queued. Checking delivery in the background…";
   const labels={queued:"Still queued · the selected device agent has not polled yet. Make sure its monitoring service is running.",delivered:"Delivered to the device agent · awaiting execution confirmation.",completed:"Command completed successfully.",failed:"The device agent reported that the command failed.",awaiting_confirmation:"Received · waiting for confirmation on the target phone.",cancelled:"The command was cancelled."};
   // Return control to the user immediately; status checks continue without holding the button.
   (async()=>{for(let attempt=0;attempt<4;attempt++){await new Promise(resolve=>setTimeout(resolve,700));const {data:state,error:stateError}=await client.from("device_commands").select("status").eq("id",queued.id).eq("user_id",user.id).maybeSingle();if(stateError){out.textContent="Command queued. Delivery status check failed: "+stateError.message;return;}if(!state){out.textContent="Command queued, but its status could not be found.";return;}if(state.status!=="queued"){out.textContent=labels[state.status]||("Command status: "+state.status);return;}}out.textContent=commandType==="wipe_request"?"Wipe request queued. The target Android phone must be online before its on-device confirmation can appear.":labels.queued;})().catch(()=>{});
  }catch(e){out.textContent=e.message;}
  finally{button.disabled=false;}
 };
 status("fcSyncSave").onclick=async()=>{try{const user=await userNow(),title=status("fcSyncTitle").value.trim(),content=status("fcSyncContent").value.trim();if(!title||!content)throw new Error("Enter a title and content.");const {error}=await client.from("device_sync_items").insert({user_id:user.id,title,content,item_type:/^https?:\/\//i.test(content)?"link":"note"});if(error)throw error;status("fcSyncTitle").value="";status("fcSyncContent").value="";await loadLatest();}catch(e){status("fcSyncItems").textContent=e.message;}};
 status("fcClipRefresh").onclick=async()=>{const button=status("fcClipRefresh"),out=status("fcClipStatus");button.disabled=true;out.textContent="Refreshing cloud clipboard...";try{await loadLatest();out.textContent="Cloud clipboard refreshed.";}catch(e){out.textContent="Refresh failed: "+(e?.message||e);}finally{button.disabled=false;}};
 status("fcClipPaste").onclick=async()=>{const out=status("fcClipStatus");try{if(!navigator.clipboard?.readText)throw new Error("Clipboard reading is not supported here. Paste directly into the text box instead.");status("fcClipPaste").disabled=true;const text=await navigator.clipboard.readText();if(!text)throw new Error("The device clipboard is empty.");status("fcClipText").value=text;out.textContent="Pasted from this device. Tap Save to cloud clipboard to sync it.";}catch(e){out.textContent="Paste unavailable: "+(e?.message||e)+". You can still paste directly into the text box.";}finally{status("fcClipPaste").disabled=false;}};
 status("fcClipSave").onclick=async()=>{const button=status("fcClipSave"),out=status("fcClipStatus");try{const user=await userNow(),content=status("fcClipText").value;if(!content.trim())throw new Error("Enter text to sync.");button.disabled=true;out.textContent="Saving to your account...";const {error}=await client.from("device_clipboard_events").insert({user_id:user.id,content:content.slice(0,20000)});if(error)throw error;status("fcClipText").value="";out.textContent="Saved. Open AnywherePC on another signed-in device and use Copy to this device.";await loadLatest();}catch(e){out.textContent="Save failed: "+(e?.message||e);}finally{button.disabled=false;}};
 status("fcHandoffSave").onclick=async()=>{try{const user=await userNow(),title=status("fcHandoffTitle").value.trim(),content=status("fcHandoffContent").value.trim();if(!title||!content)throw new Error("Enter a title and URL or text.");const {error}=await client.from("device_handoffs").insert({user_id:user.id,title,content,handoff_type:/^https?:\/\//i.test(content)?"url":"text",expires_at:new Date(Date.now()+7*86400000).toISOString()});if(error)throw error;status("fcHandoffTitle").value="";status("fcHandoffContent").value="";await loadLatest();}catch(e){status("fcHandoffItems").textContent=e.message;}};
 window.apcRefreshFeatureDeviceSelects=fillDevices;fillDevices();refreshAdminStatus();loadLatest().catch(e=>status("fcLocationStatus").textContent="Feature data unavailable: "+e.message);
}


function openAnywherePCSettings(){document.getElementById("apcAppSettings")?.classList.add("open");}
async function openPhoneSystemSettings(){
 window.apcGuidePhoneSetting?.("battery","Unrestricted battery use helps Android keep the user-started AnywherePC monitoring service alive when the app is in the background. If your phone offers Auto-start, enable it too. These settings do not bypass force-stop or power-off.");
}

function ensureDashboardNavigation() {
  const dashboard=document.getElementById("dashboard");
  if(!dashboard)return;
  if(!document.getElementById("apcGlobalSearch")){
    const top=dashboard.querySelector(".topline");
    const search=document.createElement("section");
    search.id="apcGlobalSearch";
    search.innerHTML='<label for="apcSearchInput">Search AnywherePC</label><input id="apcSearchInput" type="search" placeholder="Search devices, security, activity, files, study, settings..." autocomplete="off"><div id="apcSearchResults" aria-live="polite"></div>';
    if(top)top.after(search);
    const input=search.querySelector("#apcSearchInput"),results=search.querySelector("#apcSearchResults");
    const quick=[
      {label:"Phone system settings",terms:"phone settings android",action:openPhoneSystemSettings},
      {label:"App settings",terms:"app settings appearance notifications",action:openAnywherePCSettings},
      {label:"Activity & continuity",terms:"activity history timeline continue resume browser tabs apps",action:()=>showDashboardFeature("apcActivityCentre")}
    ];
    input.addEventListener("input",()=>{
      const q=input.value.trim().toLowerCase();results.replaceChildren();
      if(!q){results.innerHTML='<span class="muted" style="font-size:12px">Find a tool or setting by name.</span>';return;}
      const nodes=[...dashboard.querySelectorAll(".fc,.panel,[id^='apc'],#anywherepcPairing,#anywherepcInvitations")];
      let n=0;const used=new Set();
      for(const node of nodes){
        if(!node.id||used.has(node)||["apcGlobalSearch","apcDashboardNav","apcAppSettings"].includes(node.id))continue;
        const label=(node.innerText||node.textContent||"").replace(/\s+/g," ").trim();
        if(label.toLowerCase().includes(q)){used.add(node);const b=document.createElement("button");b.type="button";b.textContent=label.slice(0,64)||node.id;b.onclick=()=>{const target=node.id||node.closest("#apcFeatureCenters")?.id||node.closest("#dashboard .panel")?.id||"apcFeatureCenters";showDashboardFeature(target);node.scrollIntoView({behavior:"smooth",block:"start"});closeAnywherePCMenu()};results.append(b);if(++n>=7)break;}
      }
      for(const item of quick){if(item.terms.includes(q)||q.split(/\s+/).some(w=>w.length>2&&item.terms.includes(w))){const b=document.createElement("button");b.type="button";b.textContent=item.label;b.onclick=item.action;results.append(b)}}
      if(!results.children.length)results.textContent="No matching feature. Try another keyword.";
    });
    results.innerHTML='<span class="muted" style="font-size:12px">Find a tool or setting by name.</span>';
  }
  if(!document.getElementById("apcSideMenu")){
    const shade=document.createElement("div");shade.id="apcMenuShade";shade.onclick=closeAnywherePCMenu;document.body.append(shade);
    const menu=document.createElement("aside");menu.id="apcSideMenu";menu.setAttribute("aria-label","AnywherePC feature menu");
    menu.innerHTML='<div class="menu-brand"><div class="menu-logo">A</div><div><b>AnywherePC</b><div style="font-size:10px;color:#9bb9d3">DWSE TECHNOLOGIES</div></div><button id="apcMenuClose" class="secondary" style="margin-left:auto;padding:7px 10px">✕</button></div>'+
      '<div class="menu-caption">Command centre</div><a href="#apcOverview"><span class="menu-icon">▦</span>Overview & device status</a><a href="#deviceList"><span class="menu-icon">▣</span>My devices</a>'+
      '<div class="menu-caption">Device management</div><a href="#apcFeatureCenters"><span class="menu-icon">📍</span>Track my devices</a><a href="#apcFeatureCenters"><span class="menu-icon">⌖</span>Location & lost-device recovery</a><a href="#apcFeatureCenters"><span class="menu-icon">⚡</span>Device commands</a><a href="#anywherepcInvitations"><span class="menu-icon">♧</span>Device relationships & invitations</a>'+
      ''+
      '<div class="menu-caption">Documents & productivity</div><a href="#apcDocumentTools"><span class="menu-icon">▧</span>PDF tools, converter & scanner</a><a href="#apcFeatureCenters" data-open-workspace="office"><span class="menu-icon">📊</span>DWSE Office Suite · Sheets & Presentations</a><a href="#apcFeatureCenters" data-open-workspace="relationship"><span class="menu-icon">💗</span>Relationship · Trust & Love</a><div class="menu-caption">Work continuity</div><a href="#apcActivityCentre"><span class="menu-icon">◷</span>Activity Centre & Continue Anywhere</a><a href="#apcFeatureCenters"><span class="menu-icon">▤</span>Sync notes & clipboard</a><a href="#apcCloudPanel"><span class="menu-icon">☁</span>Cloud files</a><a href="#apcFilesPanel"><span class="menu-icon">⇄</span>File transfer</a>'+
      '<div class="menu-caption">Support & intelligence</div><a href="#apcSupportCenter"><span class="menu-icon">✉</span>Support requests & cases</a><a href="#apcAITSupport"><span class="menu-icon">✧</span>AI IT Assistant</a><div class="menu-caption">Learning</div><a href="#apcStudyCenter"><span class="menu-icon">▣</span>Study centre</a><a href="#apcEduVault"><span class="menu-icon">✧</span>EduVault AI tutor</a><a href="#apcExamGuardStudent"><span class="menu-icon">📝</span>Secure assessments</a><a href="#apcLecturerWorkspace"><span class="menu-icon">🎓</span>Lecturer workspace</a><a href="#apcLiveClassroom"><span class="menu-icon">🎥</span>Live lectures & classroom</a><a href="#apcStreamPanel"><span class="menu-icon">▣</span>Screen sharing</a>'+
      '<div class="menu-caption">Preferences</div><button class="menu-item" id="apcMenuSettings"><span class="menu-icon">⚙</span>Settings</button>';
    const searchPanel=document.getElementById("apcGlobalSearch");
    if(searchPanel){searchPanel.classList.add("apc-menu-search");menu.insertBefore(searchPanel,menu.children[1]||null);}

    document.body.append(menu);
    menu.querySelector("#apcMenuClose").onclick=closeAnywherePCMenu;
    const screenShareLink=menu.querySelector('a[href="#apcStreamPanel"]');
    if(screenShareLink && (isNativeAndroid || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent))) screenShareLink.hidden=true;
    menu.querySelector("#apcMenuSettings").onclick=()=>{closeAnywherePCMenu();openAnywherePCSettings()};
    menu.querySelectorAll("a").forEach(a=>a.addEventListener("click",event=>{const href=a.getAttribute("href")||"";if(href.startsWith("#")){event.preventDefault();showDashboardFeature(href.slice(1));const key=a.dataset.openWorkspace;if(key){const title=key==="office"?"DWSE Office Suite":"Relationship · Trust & Love";setTimeout(()=>{const card=[...document.querySelectorAll("#apcFeatureCenters .fc")].find(el=>el.querySelector("h3")?.textContent.includes(title));card?.scrollIntoView({behavior:"smooth",block:"start"});},80);}}closeAnywherePCMenu()}));
    const toggle=document.createElement("button");toggle.id="apcMenuToggle";toggle.type="button";toggle.setAttribute("aria-label","Open feature menu");toggle.textContent="☰";toggle.onclick=openAnywherePCMenu;document.body.append(toggle);
  }
  if(!document.getElementById("apcAppSettings")){
    const modal=document.createElement("div");modal.id="apcAppSettings";modal.setAttribute("role","dialog");modal.setAttribute("aria-modal","true");modal.setAttribute("aria-label","AnywherePC settings");
    modal.innerHTML='<div class="settings-card"><div style="display:flex;justify-content:space-between;gap:12px;align-items:center"><div><div class="eyebrow">DWSE TECHNOLOGIES</div><h2>AnywherePC settings</h2><div class="muted" style="font-size:13px">Workspace, device and notification preferences</div></div><button class="close-settings" id="apcCloseSettings" type="button">Close</button></div><div class="setting-row"><strong>Appearance</strong><p>Blue professional command-centre theme with grouped tools and a slide-out feature menu.</p></div><div class="setting-row"><strong>Keep device heartbeat running</strong><p>AnywherePC uses an Android foreground monitoring service. After you start monitoring once, it can resume when the app reopens and after a normal phone restart. For the best background reliability, set battery use to Unrestricted battery use, allow notifications, and enable Auto-start if your phone provides it.</p><button id="apcOpenPhoneSettings" class="secondary" type="button">Configure background heartbeat</button></div><div class="setting-row" id="apcNotificationInfo"><strong>Background operation limits</strong><p>Android and phone manufacturers can still stop background work after a force-stop, power-off, battery exhaustion, or restrictive system policy. A powered-off device cannot send heartbeats. Cloud push notifications also require a separate Firebase Cloud Messaging setup.</p></div><div class="setting-row"><strong>Privacy & automatic app lock</strong><p>Lock AnywherePC after it is unused or left in the background. Choose 30 seconds to 3 minutes. Unlock uses enrolled fingerprint or supported face authentication, with secure device PIN, pattern or password fallback when available.</p><label for="apcLockTimeoutSelect">Lock after inactivity</label><select id="apcLockTimeoutSelect" style="display:block;width:100%;padding:11px;margin:8px 0;background:#0b2745;color:#fff;border:1px solid #4779a5;border-radius:9px"><option value="30000">30 seconds</option><option value="60000">1 minute</option><option value="90000">1 minute 30 seconds</option><option value="120000">2 minutes</option><option value="180000">3 minutes</option></select><p class="fine">The timer activates after biometric app lock is enabled. This local device lock does not replace your AnywherePC password or Google sign-in.</p></div><div class="setting-row"><strong>Biometric app lock</strong><p>Android/iOS performs the biometric check. AnywherePC never stores face images or fingerprints. Your cloud session stays saved while the local app lock protects access.</p><button id="apcEnableBiometricLock" type="button">Set up fingerprint / face lock</button> <button id="apcDisableBiometricLock" class="secondary" type="button">Disable app lock</button><div id="apcBiometricStatus" class="muted" style="font-size:12px;margin-top:8px" aria-live="polite"></div></div><div class="setting-row"><strong>Smart Setup & permissions guide</strong><p>Review the one-time setup checklist whenever you choose. Missing permissions will also be requested only when you open the feature that needs them.</p><button id="apcReviewSmartSetup" class="secondary" type="button">Review Smart Setup</button></div><div class="setting-row"><strong>Account connection</strong><p>Check your signed-in cloud session.</p><button id="apcCheckConnection" type="button">Check connection</button><div id="apcSettingsStatus" class="muted" style="font-size:12px;margin-top:8px" aria-live="polite"></div></div></div>';
    document.body.append(modal);modal.addEventListener("click",e=>{if(e.target===modal)modal.classList.remove("open")});
    if(isNativeIOS){
      const backgroundRow=modal.querySelector("#apcOpenPhoneSettings")?.closest(".setting-row");
      if(backgroundRow){backgroundRow.querySelector("strong").textContent="iOS background activity";backgroundRow.querySelector("p").textContent="iOS controls background execution and app permissions. Continuous device heartbeat and unrestricted background monitoring are not available in this build.";backgroundRow.querySelector("button").textContent="View iOS Settings";}
      const notificationRow=modal.querySelector("#apcNotificationInfo");
      if(notificationRow){notificationRow.querySelector("strong").textContent="iOS platform limits";notificationRow.querySelector("p").textContent="iOS does not expose Android device-administration, unrestricted background monitoring or equivalent recovery APIs to ordinary apps. These features must not be assumed to work on iPhone."}
      const biometricRow=modal.querySelector("#apcEnableBiometricLock")?.closest(".setting-row");
      if(biometricRow){biometricRow.querySelector("strong").textContent="Face ID / Touch ID app lock";biometricRow.querySelector("p").textContent="Protect AnywherePC with Face ID or Touch ID, with your iPhone passcode as the system fallback. Authentication is performed by iOS; your cloud sign-in remains saved.";modal.querySelector("#apcEnableBiometricLock").textContent="Set up Face ID / Touch ID";}
    }
    const timeoutSelect=modal.querySelector("#apcLockTimeoutSelect");if(timeoutSelect){timeoutSelect.value=String(apcLockTimeout());timeoutSelect.onchange=()=>{const n=Number(timeoutSelect.value);localStorage.setItem("apc-lock-timeout-ms-v1",String([30000,60000,90000,120000,180000].includes(n)?n:30000));apcArmIdleLock()};}
    modal.querySelector("#apcCloseSettings").onclick=()=>modal.classList.remove("open");
    modal.querySelector("#apcOpenPhoneSettings").onclick=openPhoneSystemSettings;
    modal.querySelector("#apcEnableBiometricLock").onclick=async()=>{const out=modal.querySelector("#apcBiometricStatus");const button=modal.querySelector("#apcEnableBiometricLock");button.disabled=true;out.textContent=isNativeIOS?"Checking Face ID / Touch ID availability…":"Checking Android fingerprint, face and screen-lock support…";try{if(isNativeAndroid){const a=await NativeAppLock.isAvailable();if(!a?.available)throw new Error(a?.message||"No compatible biometric or secure screen lock is available. Enrol one in Android Settings, then try again.");await NativeAppLock.authenticate({reason:"Confirm biometric app lock setup"});out.textContent="Android authentication confirmed.";}else if(isNativeIOS){const a=await BiometricAuth.checkBiometry();if(!a?.isAvailable)throw new Error(a?.reason||"Face ID or Touch ID is unavailable. Enrol biometrics and set an iPhone passcode in Settings.");await BiometricAuth.authenticate({reason:"Confirm AnywherePC app lock setup",allowDeviceCredential:true,iosFallbackTitle:"Use passcode"});out.textContent="Face ID / Touch ID authentication confirmed.";}else{throw new Error("Install the native AnywherePC app to enable biometric app lock.");}localStorage.setItem("apc-biometric-lock-v1","enabled");apcSetupBiometricLock();out.textContent=isNativeIOS?"iPhone app lock enabled. When AnywherePC returns after being in the background for more than 30 seconds, iOS will request Face ID / Touch ID or your device passcode. Your cloud sign-in remains saved.":`Android app lock enabled. AnywherePC locks after ${Math.round(apcLockTimeout()/1000)} seconds of inactivity or background time, then Android requests an enrolled fingerprint, supported face biometric, or secure screen-lock credential. Your Google session remains saved.`;}catch(e){out.textContent=(e?.message||String(e))+" Your app-lock setting was not enabled.";if(isNativeAndroid&&/enrol|enrolled|screen lock|security settings|biometric/i.test(e?.message||""))window.apcGuidePhoneSetting?.("security","Set up a secure screen lock and, if your phone supports them, fingerprint and face unlock. Android will use whichever supported method is available and may provide the secure screen-lock fallback. Return here and press Set up again.",()=>modal.querySelector("#apcEnableBiometricLock")?.click());}finally{button.disabled=false;}};
    modal.querySelector("#apcDisableBiometricLock").onclick=()=>{localStorage.removeItem("apc-biometric-lock-v1");document.getElementById("apcBiometricLock")?.remove();modal.querySelector("#apcBiometricStatus").textContent="Biometric app lock disabled."};
    modal.querySelector("#apcReviewSmartSetup").onclick=()=>{modal.classList.remove("open");void openSmartSetup(client);};
     modal.querySelector("#apcCheckConnection").onclick=async()=>{const out=modal.querySelector("#apcSettingsStatus");out.textContent="Checking...";try{const {data:{session},error}=await client.auth.getSession();if(error)throw error;out.textContent=session?"Connected · signed-in session valid.":"No active session. Sign in again."}catch(e){out.textContent="Connection check failed: "+errorText(e)}};
  }
  const stats=dashboard.querySelector(".stats");if(stats){stats.id="apcOverview";}
  const openAI=$("apcOpenAI");if(openAI)openAI.onclick=()=>showDashboardFeature("apcAITSupport");
  const openSupport=$("apcOpenSupport");if(openSupport)openSupport.onclick=()=>showDashboardFeature("apcSupportCenter");
  const settings=$("settings");if(settings)settings.onclick=openAnywherePCSettings;
  const switchAccount=$("apcSwitchAccount");if(switchAccount)switchAccount.onclick=apcSwitchAccount;
  const addAccount=$("apcAddAccount");if(addAccount)addAccount.onclick=apcAddAccount;
}
function showDashboardFeature(targetId, recordHistory=true){
 const dashboard=document.getElementById("dashboard");if(!dashboard)return;
 if(!history.state?.apcDashboard)history.replaceState({apcDashboard:true,feature:"apcOverview"},"",location.href);
 if(recordHistory&&history.state?.feature!==targetId)history.pushState({apcDashboard:true,feature:targetId},"",location.href);
 const historyNames={apcOverview:"Workspace overview",deviceList:"My devices",apcFeatureCenters:"Device tools",apcDocumentTools:"PDF tools, converter and scanner",anywherepcPairing:"Device pairing",anywherepcInvitations:"Device invitations",apcStudyCenter:"Study centre",apcEduVault:"AnywherePC EduVault",apcAITSupport:"AI IT Assistant",apcSupportCenter:"Support centre",apcFilesPanel:"File transfer",apcStreamPanel:"Screen sharing",apcCloudPanel:"Cloud files",apcActivityCentre:"Activity Centre",apcLecturerWorkspace:"Lecturer workspace",apcLiveClassroom:"Live lectures & classroom"};
 const historyTarget=targetId==="deviceList"?"#deviceList":"#"+targetId;
 window.apcRecordWorkspaceActivity?.({kind:"page",action:"visit",title:historyNames[targetId]||targetId,destination:historyTarget});
 const roots=["apcFeatureCenters","apcDocumentTools","anywherepcPairing","anywherepcInvitations","apcStudyCenter","apcEduVault","apcAITSupport","apcSupportCenter","apcFilesPanel","apcStreamPanel","apcCloudPanel","apcActivityCentre","apcLecturerWorkspace","apcLiveClassroom"];
 roots.forEach(id=>document.getElementById(id)?.classList.add("apc-view-hidden"));
 const topline=dashboard.querySelector(":scope > .topline");
 const stats=dashboard.querySelector(":scope > .stats");
 const layout=dashboard.querySelector(":scope > .layout");
 const error=dashboard.querySelector(":scope > #pageError");
 [topline,stats,layout,error].filter(Boolean).forEach(el=>el.classList.add("apc-view-hidden"));
 if(targetId==="apcOverview"){
  [topline,stats,layout,error].filter(Boolean).forEach(el=>el.classList.remove("apc-view-hidden"));
  return;
 }
 if(targetId==="deviceList"){
  layout?.classList.remove("apc-view-hidden");
  document.getElementById("deviceList")?.scrollIntoView({behavior:"smooth",block:"start"});
  return;
 }
 const target=document.getElementById(targetId);if(!target)return;
 let root=target;
 while(root.parentElement&&root.parentElement!==dashboard)root=root.parentElement;
 if(root===dashboard)root=target;
 root.classList.remove("apc-view-hidden");
 root.classList.add("apc-feature-view");
 target.scrollIntoView({behavior:"smooth",block:"start"});
}
window.addEventListener("popstate",event=>{if(event.state?.apcDashboard)showDashboardFeature(event.state.feature||"apcOverview",false)});
window.apcNavigateTo=(targetId)=>showDashboardFeature(String(targetId||"apcOverview").replace(/^#/,""));
window.apcShowDashboardFeature=window.apcNavigateTo;
window.apcReturnToDashboard=()=>{
 const url=new URL(location.href);url.searchParams.delete("lecture");url.hash="";
 history.replaceState({apcDashboard:true,feature:"apcOverview"},"",url.toString());
 showDashboardFeature("apcOverview",false);
};
window.apcOpenLiveClassroom=()=>{
 const open=()=>{
  const target=document.getElementById("apcLiveClassroom");
  if(!target)return false;
  showDashboardFeature("apcLiveClassroom");
  target.classList.remove("apc-view-hidden");
  target.scrollIntoView({behavior:"smooth",block:"start"});
  return true;
 };
 if(open())return;
 let attempts=0;
 const timer=setInterval(()=>{if(open()||++attempts>=40)clearInterval(timer);},100);
};
function openAnywherePCMenu(){document.getElementById("apcSideMenu")?.classList.add("open");document.getElementById("apcMenuShade")?.classList.add("open");}
function closeAnywherePCMenu(){document.getElementById("apcSideMenu")?.classList.remove("open");document.getElementById("apcMenuShade")?.classList.remove("open");}

async function ensureNativeDeviceMonitoring() {
  if (!isNativeAndroid || !client || nativeMonitoringSetup) return;
  nativeMonitoringSetup = true;
  const report = message => setError("pageError", message);
  try {
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (userError) throw userError;
    if (!user) { nativeMonitoringSetup = false; return; }

    const identity = await NativeMonitoring.getDeviceIdentity();
    if (!identity?.installation_id) throw new Error("Could not identify this Android installation.");
    const deviceId = identity.installation_id;

    const { data: existing, error: lookupError } = await client
      .from("device_records").select("id,user_id")
      .eq("id", deviceId).maybeSingle();
    if (lookupError) throw lookupError;
    if (existing && existing.user_id !== user.id) {
      throw new Error("This Android installation is already registered to another AnywherePC account.");
    }
    if (!existing) {
      const { error: insertError } = await client.from("device_records").insert({
        id: deviceId,
        user_id: user.id,
        device_name: identity.device_name || "Android phone",
        device_type: "Android",
        operating_system: "Android",
        agent_version: "2.2"
      });
      if (insertError) throw insertError;
    }

    // Always issue a fresh device token when the signed-in app starts monitoring.
    // This repairs the common case where a browser-generated token replaced the
    // token previously encrypted on the phone.
    const { data: tokenData, error: tokenError } = await client.functions.invoke(
      "device-agent-token", { body: { device_id: deviceId } }
    );
    if (tokenError) throw tokenError;
    if (!tokenData?.device_token) throw new Error(tokenData?.error || "A device token was not issued.");

    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !anonKey) throw new Error("App connection configuration is missing.");

    const result = await NativeMonitoring.startMonitoring({
      deviceId, deviceToken: tokenData.device_token, supabaseUrl, anonKey
    });
    report("Android monitoring startup requested. Checking the foreground service and first heartbeat…");
    console.info("AnywherePC Android monitoring startup response:", result);

    setTimeout(async () => {
      try {
        const service = await NativeMonitoring.getStatus();
        await loadDevices();
        const current = devices.find(row => String(row.id) === String(deviceId));
        if (current && isOnline(current)) {
          report("Android monitoring is active. Latest heartbeat received at " + new Date(current.last_heartbeat).toLocaleTimeString() + ".");
        } else {
          report("Android monitoring service state: " + (service?.state || "unknown") + ". No fresh heartbeat has arrived yet. Check the visible monitoring notification, network access, and Android notification permission.");
        }
      } catch (checkError) {
        report("Monitoring started, but status verification failed: " + errorText(checkError));
      }
    }, 10000);
  } catch (error) {
    console.error("AnywherePC automatic Android monitoring setup failed:", error);
    try {
      const saved = await NativeMonitoring.startSavedMonitoring();
      if (saved?.state === "starting") {
        report("Could not refresh the device token because the network or account service is unavailable. Retrying with the phone's previously saved credentials.");
        return;
      }
    } catch (fallbackError) {
      console.error("Saved Android monitoring fallback failed:", fallbackError);
    }
    nativeMonitoringSetup = false;
    report("Android monitoring could not start: " + errorText(error));
  }
}


function ensureIOSCapabilityNotice() {
  if (!isNativeIOS || document.getElementById("apcIOSCapabilityNotice")) return;
  const notice = document.createElement("section");
  notice.id = "apcIOSCapabilityNotice";
  notice.setAttribute("role", "status");
  notice.style.cssText = "margin:14px 0;padding:15px 17px;border:1px solid #d6a84b88;border-radius:13px;background:#382d18;color:#ffe7b0;line-height:1.6";
  notice.innerHTML = "<strong>iPhone version — feature status</strong><br>Your account, cloud dashboard, device list and web-based workspace are available. Native iPhone heartbeat/telemetry, continuous background monitoring, location/recovery services, biometric app lock and native screen capture are not implemented in this iOS build yet. Android-only controls are not available on iPhone; we will not report them as working until implemented and tested on a real iPhone.";
  const target = document.querySelector("#dashboard .topline");
  if (target) target.insertAdjacentElement("afterend", notice);
}

function ensureBrowserMonitoringHint() {
  if (isNativeAndroid || !/Android/i.test(navigator.userAgent) || document.getElementById("apcBrowserMonitoringHint")) return;
  const hint = document.createElement("section");
  hint.id = "apcBrowserMonitoringHint";
  hint.setAttribute("role", "status");
  hint.style.cssText = "margin:14px 0;padding:14px 16px;border:1px solid #60a5fa55;border-radius:12px;background:#eff6ff;color:#1e3a8a;line-height:1.5";
  hint.innerHTML = "<strong>This is the AnywherePC website, not the installed Android app</strong><br>You are signed in through Chrome. You do not need to create another account: open the actual AnywherePC app from your Android app drawer (not a Chrome shortcut), choose <b>Continue with Google</b>, and select the same Google account. The native app will show a visible monitoring notification when its agent starts. Then return to this website and refresh.";
  const target = document.getElementById("deviceList") || document.querySelector("#dashboard .layout");
  if (target) target.parentNode.insertBefore(hint, target);
}

async function ensureLecturerApprovalShortcut(){
  const dashboard=document.getElementById("dashboard");
  if(!dashboard||document.getElementById("apcLecturerApprovalShortcut"))return;
  let allowed=false;
  try{const results=await Promise.all([client.rpc("is_platform_owner"),client.rpc("is_platform_admin")]);allowed=results.some(r=>r.data===true);}catch(e){console.warn("Lecturer approval role check failed:",e);}
  if(!allowed)return;
  const bar=document.createElement("section");bar.id="apcLecturerApprovalShortcut";
  bar.style.cssText="margin:0 0 16px;padding:14px 16px;border:2px solid #ef4444;border-radius:15px;background:linear-gradient(110deg,#351923,#201a2b);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap";
  bar.innerHTML='<div><b style="color:#ffdce1">🎓 Lecturer applications</b><div id="apcLecturerApprovalCount" style="font-size:12px;color:#e8cbd1;margin-top:4px">Checking pending applications…</div></div><button id="apcApprovalRefresh" type="button" style="background:#30445f;color:#fff;border:0;padding:11px 14px;border-radius:10px;font-weight:800">Refresh queue</button>';
  const top=dashboard.querySelector(".topline");dashboard.insertBefore(bar,top||dashboard.firstChild);
  const queue=document.createElement("section");queue.id="apcLecturerApprovalQueue";queue.style.cssText="margin:0 0 16px;padding:12px;border:1px solid #314761;border-radius:14px;background:#101e30;display:none";bar.after(queue);
  let previous=null;const refresh=async()=>{try{const r=await client.from("lecturer_profiles").select("user_id,full_name,email,institution,department,staff_id,requested_at").eq("status","pending").order("requested_at",{ascending:true}).limit(50);if(r.error)throw r.error;const rows=r.data||[],n=rows.length;bar.querySelector("#apcLecturerApprovalCount").textContent=n+" pending application"+(n===1?"":"s")+" · review below";bar.style.borderColor=n?"#ef4444":"#25364b";bar.style.background=n?"linear-gradient(110deg,#351923,#201a2b)":"#111d2e";queue.style.display=n?"block":"none";queue.replaceChildren();if(n){const heading=document.createElement("h3");heading.textContent="Applications awaiting your decision";heading.style.color="#fff";queue.append(heading);for(const row of rows){const card=document.createElement("article");card.style.cssText="padding:12px;margin:8px 0;border:1px solid #344b64;border-radius:10px;background:#17283d;color:#fff";const details=document.createElement("div");details.textContent=[row.full_name||"Name not supplied",row.email||"Email not supplied",row.institution||"Institution not supplied",row.department||"Department not supplied","Staff ID: "+(row.staff_id||"Not supplied"),row.requested_at?new Date(row.requested_at).toLocaleString():""].join(" · ");card.append(details);for(const [label,status] of [["Approve","approved"],["Reject","rejected"]]){const btn=document.createElement("button");btn.type="button";btn.textContent=label;btn.style.cssText="margin:8px 8px 0 0;padding:9px 13px;border:0;border-radius:8px;background:"+(status==="approved"?"#087f72":"#a83e48")+";color:white;font-weight:800";btn.onclick=async()=>{if(status==="rejected"&&!confirm("Reject this lecturer application?"))return;btn.disabled=true;try{const note=status==="rejected"?(prompt("Optional reason for rejection:")||null):null;const result=await client.from("lecturer_profiles").update({status,reviewed_at:new Date().toISOString(),reviewed_by:setupUserIdForApproval,review_note:note}).eq("user_id",row.user_id).eq("status","pending");if(result.error)throw result.error;await refresh();}catch(e){alert("Could not "+label.toLowerCase()+" application: "+(e.message||e));btn.disabled=false;}};card.append(btn);}queue.append(card);}}if(n>0&&previous!==null&&n>previous&&document.visibilityState==="visible"){try{navigator.vibrate?.([250,120,250]);}catch{}}previous=n;}catch(e){bar.querySelector("#apcLecturerApprovalCount").textContent="Approval queue unavailable: "+(e.message||"check administrator permissions");}};
  const setupUserIdForApproval=(await client.auth.getUser()).data?.user?.id;bar.querySelector("#apcApprovalRefresh").onclick=refresh;await refresh();bar._timer=setInterval(refresh,30000);
}
async function startDashboard() {
  // A persisted cloud session is not exposed until the device owner passes local biometric verification.
  if(apcAppLockEnabled()&&(isNativeAndroid||isNativeIOS)){
    apcSetupBiometricLock();
    if(!(await apcAuthenticateUnlock()))return;
  }
  const { data: { user: setupUser } } = await client.auth.getUser();
  window.apcSetupUserId = setupUser?.id || "signed-in-user";
  if (!(await ensureSmartSetup(client))) return;
  // First authenticated view is the command centre; secondary tools stay behind the side menu.
  ensureBrowserMonitoringHint();
  show("dashboard");
  void ensureLecturerApprovalShortcut();
  ensureIOSCapabilityNotice();
  void apcOfferBiometricSetup(setupUser?.id);
  ["apcFeatureCenters","apcDocumentTools","anywherepcPairing","anywherepcInvitations","apcStudyCenter","apcEduVault","apcAITSupport","apcFilesPanel","apcStreamPanel","apcCloudPanel","apcActivityCentre","apcSubscriptionCenter","apcLecturerWorkspace"].forEach(id=>document.getElementById(id)?.classList.add("apc-view-hidden"));document.querySelector("#dashboard > .layout")?.classList.add("apc-view-hidden");
  $("logout").classList.remove("hidden");
  $("headerLogin").classList.add("hidden");

  if (!featureModulesStarted) {
    featureModulesStarted = true;
    const modules = [
      ["Remote files", () => initRemoteFiles(client)],
      ["Cloud storage", () => initCloudStorage(client)],
      ["Remote screen sharing", () => initRemoteStreaming(client)],
      ["Study center", () => initStudyCenter(client)],
      ["EduVault", () => initEduVault(client)],
      ["AI IT Assistant", () => initAITSupport(client)],
      ["Support requests", () => initSupportCenter(client)],
      ["Device tools", ensureFeatureCenters],
      ["Activity Centre", () => initActivityCentre(client)],
      ["PDF, converter & scanner", initDocumentTools],
      ["Device pairing", ensurePairingPanel],
      ["Device invitations", ensureInvitationPanel],
      // Personal plan/usage is not loaded into the public user workspace. Platform governance stays in the owner-only console.
      ["Student secure assessments", () => initExamGuardStudent(client)],
      ["Lecturer workspace", () => initLecturerWorkspace(client)],
      ["Live classroom", () => initLiveClassroom(client)],
      ["Dashboard navigation", ensureDashboardNavigation]
    ];
    for (const [name, initialize] of modules) {
      try {
        Promise.resolve(initialize()).then(() => {
          const featureId = ({ "Remote files":"apcFilesPanel", "Cloud storage":"apcCloudPanel", "Remote screen sharing":"apcStreamPanel", "Study center":"apcStudyCenter", "EduVault":"apcEduVault", "AI IT Assistant":"apcAITSupport", "Support requests":"apcSupportCenter", "Device tools":"apcFeatureCenters", "PDF, converter & scanner":"apcDocumentTools", "Device pairing":"anywherepcPairing", "Device invitations":"anywherepcInvitations", "Lecturer workspace":"apcLecturerWorkspace", "Live classroom":"apcLiveClassroom", "Student secure assessments":"apcExamGuardStudent" })[name];
          if (featureId) document.getElementById(featureId)?.classList.add("apc-view-hidden");
        }).catch(error => console.error("AnywherePC feature failed to initialize:", name, error));
      } catch (error) {
        console.error("AnywherePC feature failed to initialize:", name, error);
      }
    }
  }

  ensureNativeDeviceMonitoring();
  loadDevices();
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = setInterval(loadDevices, 15000);
}
function stopRefresh() { if (refreshTimer) clearInterval(refreshTimer); refreshTimer = null; }
async function signIn() {
 setError("authError",""); $("loginBtn").disabled = true;
 try {
  if (!client) throw new Error("Authentication is not configured.");
  const { data, error } = await client.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });
  if (error) throw error;
  if (!data?.session) throw new Error("Sign-in completed but no session was created. Please try again.");
  // signInWithPassword already returns the authenticated user and session.
  // Avoid a second network-only getUser() call here: if that follow-up request
  // briefly fails, it incorrectly reports "Failed to fetch" after valid login.
  if (!data.user) throw new Error("Authentication succeeded but no user profile was returned. Please retry.");
  apcRememberAccount(data.user.email || $("email").value);
  startDashboard();
 } catch(e) { setError("authError",friendlyAuthError(e)); }
 finally { $("loginBtn").disabled = false; }
}
async function signUp() {
 setError("authError",""); $("signupBtn").disabled = true;
 try {
  if (!client) throw new Error("Authentication is not configured.");
  const {data:{session},error:sessionError} = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (session) { startDashboard(); setError("authError","You are already signed in. Your existing account will be reused; no new account is needed."); return; }
  const email = $("email").value.trim();
  if (!email) throw new Error("Enter an email address. If you already have an AnywherePC account, choose Sign in or Continue with Google instead of Create account.");
  const password = $("password").value;
  if (!password || password.length < 8) throw new Error("Password should be at least 8 characters.");
  const {data,error} = await client.auth.signUp({email:email.toLowerCase(),password});
  if (error) throw error;
  // Supabase intentionally returns an empty identities array when this email
  // already belongs to an account (email-enumeration protection).
  if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    setError("authError","An AnywherePC account already exists for this email. No new account was created. Switch to Sign in, or use Forgot password if needed.");
    setAuthMode("login");
    return;
  }
  if (data.session && data.user) {
    apcRememberAccount(data.user.email || email);
    setError("authError","Account created successfully. Let’s prepare this device.");
    startDashboard();
  } else {
    setError("authError","Your account request was accepted. Check your inbox and Spam for the confirmation email, then open its link and return here to sign in. Do not create the same account again. If you used a Gmail address, Continue with Google with that same verified Google account may also verify the existing identity.");
    setAuthMode("login");
  }
 } catch(e) { setError("authError",friendlyAuthError(e)); }
 finally { $("signupBtn").disabled = false; }
}

async function googleSignIn() {
  try {
    if (!client) throw new Error("Authentication is not configured.");
    if (isDesktopShell()) {
      await startDesktopGoogleOAuth(client);
      setError("authError", "Continue signing in through your default browser. AnywherePC will reopen automatically after Google confirms your account.");
      return;
    }
    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: "select_account" } }
    });
    if (error) throw error;
  } catch(e) {
    setError("authError", friendlyAuthError(e));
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
 } catch(e) { setError("authError",friendlyAuthError(e)); }
};
$("refresh").onclick = loadDevices;
$("settings").onclick = async () => {
  const button = $("settings");
  button.disabled = true;
  setError("pageError", "");
  try {
    if (!client) throw new Error("Supabase connection is not configured.");
    await initDesktopAuth(client, (message) => setError("authError", message));

  const { data: { session }, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    if (!session) {
      show("auth");
      setError("authError", "No active session. Please sign in again.");
      return;
    }
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (userError) throw userError;
    $("authState").textContent = "Connected";
    $("authState").style.color = "var(--mint)";
    setError("pageError", "Connection active · Signed in as " + (user?.email || "authenticated user") + " · Supabase session is valid.");
  } catch (e) {
    setError("pageError", "Connection check failed: " + errorText(e));
  } finally {
    button.disabled = false;
  }
};
$("logout").onclick = async () => {
 stopRefresh(); if (client) await client.auth.signOut();
 $("logout").classList.add("hidden"); $("headerLogin").classList.remove("hidden"); show("auth");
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
  client = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: window.localStorage,
      storageKey: "anywherepc-auth-v1"
    }
  });

  // Register the desktop OAuth callback listener before reading the saved session.
  // This is required when Google reopens an already-running or freshly-launched app.
  await initDesktopAuth(client, (message) => setError("authError", message));

  const { data: { session }, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (session) {
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (!userError && user) { startDashboard(); return; }
    await client.auth.signOut();
  }

  client.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
      if (session) { apcRememberAccount(session.user?.email); setTimeout(() => startDashboard(), 0); }
    } else if (event === "SIGNED_OUT") {
      stopRefresh();
      featureModulesStarted = false;
      nativeMonitoringSetup = false;
      $("logout").classList.add("hidden");
      $("headerLogin").classList.remove("hidden");
      show((isNativeAndroid || isNativeIOS) ? "auth" : "landing");
    }
  });

  try { const remembered=localStorage.getItem("anywherepc-last-account"); if(remembered && $("email")) $("email").value=remembered; } catch {}
  apcRenderAccountPicker();
  show("auth");
})();