import { Capacitor, registerPlugin } from "@capacitor/core";

const NativeUsageHistory = registerPlugin("UsageHistory");
const categories = [
  ["app_usage","App timeline","Apps opened, foreground sessions and approximate time spent."],
  ["web_history","Web history","Browser history only through an explicitly supported browser integration."],
  ["screen_time","Screen time","Daily and weekly totals derived from app usage."],
  ["continue_anywhere","Continue Anywhere","Reopen supported apps, saved links and user-created checkpoints."],
  ["account_security","Account activity","AnywherePC account sign-ins and security actions; not a claim about who physically held the device."],
  ["file_activity","File activity","User-selected files and authorized file operations."],
  ["media_activity","Photos and videos","Only media selected by the user or explicitly granted through Android's media picker."],
  ["call_metadata","Call history","Permitted call metadata only, subject to Android policy and permissions."],
  ["notification_activity","Notifications","Selected notification metadata; notification content is a separate sensitive opt-in."],
  ["screen_sessions","Screen sessions","Live screen-sharing sessions started with visible Android consent."],
  ["location_history","Location history","Separate location permission and sampling controls."]
];
const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmtDuration = ms => {
  const minutes=Math.max(0,Math.round(Number(ms||0)/60000));
  return minutes<60 ? minutes+" min" : Math.floor(minutes/60)+"h "+(minutes%60)+"m";
};

export function initActivityCentre(client) {
  if (document.getElementById("apcActivityCentre")) return;
  const root=document.createElement("section");
  root.id="apcActivityCentre";
  root.style.cssText="margin:22px 0;padding:22px;background:#fff;border:1px solid #dce4ee;border-radius:16px;box-shadow:0 8px 26px rgba(24,43,66,.07);color:#17283d";
  root.innerHTML=`
    <style>
      #apcActivityCentre .ac-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
      #apcActivityCentre .ac-choice{display:flex;gap:10px;align-items:flex-start;padding:12px;border:1px solid #dce4ee;border-radius:11px;background:#f8fafc}
      #apcActivityCentre .ac-choice input{width:19px;height:19px;flex:0 0 auto;margin:2px 0}
      #apcActivityCentre .ac-choice b{display:block;font-size:13px}
      #apcActivityCentre .ac-choice small{display:block;color:#63758b;line-height:1.45;margin-top:4px}
      #apcActivityCentre select,#apcActivityCentre input[type=date]{padding:11px;border:1px solid #d3deea;border-radius:9px;background:#f8fafc;color:#17283d;min-height:42px}
      #apcActivityCentre .ac-row{display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin:12px 0}
      #apcActivityCentre .ac-timeline{display:grid;gap:8px;margin-top:12px}
      #apcActivityCentre .ac-event{display:flex;gap:12px;justify-content:space-between;align-items:center;padding:12px;border:1px solid #e1e8f0;border-radius:10px;background:#f8fafc}
      #apcActivityCentre .ac-muted{color:#63758b;font-size:12px;line-height:1.5}
      #apcActivityCentre button{min-height:40px}
      @media(max-width:650px){#apcActivityCentre .ac-grid{grid-template-columns:1fr}#apcActivityCentre{padding:15px!important}#apcActivityCentre .ac-event{align-items:flex-start;flex-direction:column}}
    </style>
    <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap">
      <div><div style="font-size:11px;font-weight:800;letter-spacing:.14em;color:#087f72;text-transform:uppercase">Activity & Continuity</div><h2 style="margin:6px 0;font-size:23px">Activity Centre</h2><p class="ac-muted">Choose what this device records. Optional categories are off until you enable them and grant any required system permission.</p></div>
      <span id="acStatus" class="ac-muted">Monitoring preferences not loaded</span>
    </div>
    <div class="ac-row"><label for="acDevice"><b>Device</b></label><select id="acDevice"></select><button id="acRefresh" class="secondary">Refresh activity</button></div>
    <h3 style="font-size:16px;margin:18px 0 10px">Choose your activity categories</h3>
    <div id="acChoices" class="ac-grid"></div>
    <div class="ac-row"><button id="acSave">Save my selections</button><button id="acPause" class="secondary">Pause all collection</button></div>
    <p class="ac-muted">Available in this Android build: app usage timeline and screen-time summaries using Android Usage Access. Other categories can be selected as preferences but will remain marked unavailable until their specific, permission-based integration is delivered. Nothing is silently collected.</p>
    <hr style="border:0;border-top:1px solid #e1e8f0;margin:20px 0">
    <h3 style="font-size:16px;margin:0 0 6px">Recent app activity</h3>
    <p class="ac-muted">Shows foreground app events returned by Android. It cannot read private app contents, messages, passwords or keystrokes.</p>
    <div class="ac-row"><button id="acGrant" class="secondary">Grant / check Usage Access</button><span id="acPermission" class="ac-muted">Checking permission…</span></div>
    <div id="acUsageSummary" class="ac-timeline"></div><div id="acTimeline" class="ac-timeline"><div class="ac-muted">Select a device and refresh.</div></div>
  `;
  const dashboard=document.getElementById("dashboard")||document.querySelector("main");
  dashboard.appendChild(root);
  const el=id=>root.querySelector("#"+id);
  const setStatus=message=>{el("acStatus").textContent=message;};
  const getUser=async()=>{const {data:{user},error}=await client.auth.getUser();if(error)throw error;if(!user)throw new Error("Sign in again.");return user;};
  const deviceList=async()=>{
    const user=await getUser();
    const {data,error}=await client.from("device_records").select("id,device_name,device_type,operating_system").eq("user_id",user.id).order("created_at",{ascending:false});
    if(error)throw error;
    const select=el("acDevice"),old=select.value;select.innerHTML="";
    (data||[]).forEach(d=>select.add(new Option(d.device_name||d.id,d.id)));
    if(!data?.length)select.add(new Option("Register a device first",""));
    if((data||[]).some(d=>d.id===old))select.value=old;
  };
  const renderChoices=enabled=>{
    el("acChoices").innerHTML=categories.map(([key,title,description])=>`
      <label class="ac-choice"><input type="checkbox" data-category="${key}" ${enabled.has(key)?"checked":""}>
      <span><b>${title}</b><small>${description}</small></span></label>`).join("");
  };
  const loadPreferences=async()=>{
    const id=el("acDevice").value;if(!id)return;
    const user=await getUser();
    const {data,error}=await client.from("device_activity_preferences").select("category,enabled").eq("user_id",user.id).eq("device_id",id);
    if(error)throw error;
    const enabled=new Set((data||[]).filter(x=>x.enabled).map(x=>x.category));
    renderChoices(enabled);
    setStatus(enabled.size+" category preference(s) enabled");
  };
  const savePreferences=async(forceOff=false)=>{
    const id=el("acDevice").value;if(!id)throw new Error("Register or select a device first.");
    const user=await getUser();
    const selected=new Set(forceOff?[]:[...root.querySelectorAll("[data-category]:checked")].map(x=>x.dataset.category));
    const rows=categories.map(([category])=>({user_id:user.id,device_id:id,category,enabled:selected.has(category),consent_version:1,updated_at:new Date().toISOString()}));
    const {error}=await client.from("device_activity_preferences").upsert(rows,{onConflict:"user_id,device_id,category"});
    if(error)throw error;
    setStatus(forceOff?"All activity collection preferences paused.":selected.size+" category preference(s) saved.");
    if(selected.has("app_usage")||selected.has("screen_time")) await collectUsage();
  };
  const collectUsage=async()=>{
    const id=el("acDevice").value;if(!id)return;
    if(!Capacitor.isNativePlatform()||Capacitor.getPlatform()!=="android"){
      el("acPermission").textContent="Android device required for app-usage collection.";
      return;
    }
    const permission=await NativeUsageHistory.permissionStatus();
    el("acPermission").textContent=permission.granted?"Usage Access granted":"Usage Access not granted";
    if(!permission.granted){el("acTimeline").innerHTML='<div class="ac-muted">Tap “Grant / check Usage Access”, enable AnywherePC, return and refresh.</div>';return;}
    const user=await getUser();
    const {data:prefs,error:pErr}=await client.from("device_activity_preferences").select("category,enabled").eq("user_id",user.id).eq("device_id",id);
    if(pErr)throw pErr;
    const enabled=new Set((prefs||[]).filter(x=>x.enabled).map(x=>x.category));
    if(!enabled.has("app_usage")&&!enabled.has("screen_time")){
      el("acTimeline").innerHTML='<div class="ac-muted">App Timeline and Screen Time are currently off for this device.</div>';return;
    }
    const summary=await NativeUsageHistory.getSummary({days:1});
    const topApps=(summary.apps||[]).slice(0,8);
    el("acUsageSummary").innerHTML=topApps.length?'<h4 style="margin:8px 0">Today’s screen time</h4>'+topApps.map(app=>`<div class="ac-event"><b>${esc(app.app)}</b><span class="ac-muted">${fmtDuration(app.foreground_ms)}</span></div>`).join(""):'<div class="ac-muted">No screen-time totals available yet.</div>';
    const result=await NativeUsageHistory.getEvents({hours:24});
    const events=result.events||[];
    const rows=events.map(ev=>{
      const stamp=new Date(Number(ev.timestamp)).toISOString();
      const key=[ev.package,ev.event_type,ev.timestamp].join("|");
      return {user_id:user.id,device_id:id,category:"app_usage",event_type:ev.event_type,app_package:ev.package,app_name:ev.app,started_at:stamp,source:"android_usage_stats",idempotency_key:key,metadata:{platform:"android"}};
    });
    if(rows.length){
      const {error}=await client.from("device_activity_events").upsert(rows,{onConflict:"user_id,device_id,idempotency_key",ignoreDuplicates:true});
      if(error)throw error;
    }
    const {data:saved,error}=await client.from("device_activity_events").select("id,event_type,app_name,app_package,started_at,metadata").eq("user_id",user.id).eq("device_id",id).eq("category","app_usage").order("started_at",{ascending:false}).limit(100);
    if(error)throw error;
    el("acTimeline").innerHTML=(saved||[]).map(ev=>`
      <div class="ac-event"><div><b>${esc(ev.app_name||ev.app_package||"Application")}</b><div class="ac-muted">${esc(ev.event_type.replaceAll("_"," "))} · ${esc(new Date(ev.started_at).toLocaleString())}</div></div>
      <button class="secondary" data-resume="${esc(ev.app_package||"")}">Open app</button></div>`).join("")||'<div class="ac-muted">No app events found for the last 24 hours. Android may not provide events while Usage Access was disabled.</div>';
    root.querySelectorAll("[data-resume]").forEach(button=>button.addEventListener("click",async()=>{
      try{const pkg=button.dataset.resume;if(!pkg)throw new Error("Application package unavailable.");await NativeUsageHistory.launchApp({packageName:pkg});}
      catch(e){setStatus("Could not reopen app: "+e.message);}
    }));
    setStatus("Synced "+rows.length+" recent app event(s). Timeline coverage depends on Android Usage Access.");
  };
  el("acSave").onclick=async()=>{el("acSave").disabled=true;try{await savePreferences();}catch(e){setStatus(e.message);}finally{el("acSave").disabled=false;}};
  el("acPause").onclick=async()=>{try{await savePreferences(true);await loadPreferences();}catch(e){setStatus(e.message);}};
  el("acRefresh").onclick=async()=>{try{await collectUsage();}catch(e){setStatus("Activity refresh failed: "+e.message);}};
  el("acGrant").onclick=async()=>{try{if(!Capacitor.isNativePlatform())throw new Error("Open AnywherePC on Android.");const p=await NativeUsageHistory.permissionStatus();if(!p.granted)await NativeUsageHistory.requestAccess();else el("acPermission").textContent="Usage Access is already granted."; }catch(e){el("acPermission").textContent=e.message;}};
  el("acDevice").onchange=async()=>{try{await loadPreferences();await collectUsage();}catch(e){setStatus(e.message);}};
  (async()=>{try{await deviceList();await loadPreferences();await collectUsage();}catch(e){setStatus("Activity Centre setup: "+e.message);}})();
}
