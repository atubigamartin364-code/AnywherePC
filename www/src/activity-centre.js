import { Capacitor, registerPlugin } from "@capacitor/core";

const NativeUsageHistory = registerPlugin("UsageHistory");
const NativeNotificationHistory = registerPlugin("NotificationHistory");
const NativeMediaAccess = registerPlugin("MediaAccess");
const groups = [
  {title:"Apps & productivity",description:"How apps are used and supported work is resumed.",items:[
    ["app_usage","App timeline","Foreground app names and open/close times. No app contents."],
    ["screen_time","Screen time","Current daily totals from Android Usage Access; weekly history is not yet stored."],
    ["continue_anywhere","Continue Anywhere","Reopen supported apps, saved links and user-created checkpoints."],
    ["web_history","Web history","Only through a supported browser integration; not collected by this build."]
  ]},
  {title:"Communication & relationships",description:"Account and communication records with separate consent.",items:[
    ["account_security","Security history","Lost-device reports and recorded device-security actions; not who physically used the device."],
    ["call_metadata","Call history","Permitted call metadata only; not call audio or message contents."],
    ["notification_activity","Notifications","Selected notification metadata; content is a separate sensitive permission."]
  ]},
  {title:"Files & media",description:"Records of files and media that the user explicitly selects.",items:[
    ["file_activity","File activity","User-selected files and authorized file operations."],
    ["media_activity","Photos & videos","Only items selected by the user or explicitly granted through a system picker."]
  ]},
  {title:"Device, security & connections",description:"Device health and important connection events.",items:[
    ["device_health","Device health","Opt-in alerts for low battery, low storage and high battery temperature from device heartbeats."],
    ["connection_events","Connection history","Opt-in records when a device reconnects after a heartbeat gap; exact offline time is estimated."],
    ["screen_sessions","Screen sessions","Screen-sharing sessions started with visible Android consent."]
  ]},
  {title:"Location & safety",description:"Location history is independent from activity history.",items:[
    ["location_history","Location history","Separate location permission, sharing controls and recovery service."]
  ]}
];
const implemented = new Set(["app_usage","screen_time","continue_anywhere","account_security","notification_activity","file_activity","media_activity","device_health","connection_events","screen_sessions","location_history"]);
const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmtDuration = ms => {
  const minutes=Math.max(0,Math.round(Number(ms||0)/60000));
  return minutes<60 ? minutes+" min" : Math.floor(minutes/60)+"h "+(minutes%60)+"m";
};
const stamp = value => value ? new Date(value).toLocaleString() : "Time unavailable";

export function initActivityCentre(client) {
  if (document.getElementById("apcActivityCentre")) return;
  const root=document.createElement("section");
  root.id="apcActivityCentre";
  root.style.cssText="margin:22px 0;padding:22px;background:#fff;border:1px solid #dce4ee;border-radius:16px;box-shadow:0 8px 26px rgba(24,43,66,.07);color:#17283d";
  root.innerHTML=`
    <style>
      #apcActivityCentre .ac-groups{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px}
      #apcActivityCentre .ac-group{padding:14px;border:1px solid #dce4ee;border-radius:12px;background:#fbfcfe;min-width:0}
      #apcActivityCentre .ac-group h3{font-size:15px;margin:0 0 5px;color:#17324d}
      #apcActivityCentre .ac-group>p{margin:0 0 10px}
      #apcActivityCentre .ac-choice{display:flex;gap:9px;align-items:flex-start;padding:10px 0;border-top:1px solid #e8edf3}
      #apcActivityCentre .ac-choice input{width:18px;height:18px;flex:0 0 auto;margin:2px 0}
      #apcActivityCentre .ac-choice b{display:block;font-size:13px}
      #apcActivityCentre .ac-choice small{display:block;color:#63758b;line-height:1.4;margin-top:3px}
      #apcActivityCentre .ac-badge{display:inline-block;margin-top:5px;padding:2px 7px;border-radius:20px;background:#e8eef5;color:#486078;font-size:10px;font-weight:700}
      #apcActivityCentre .ac-badge.ready{background:#dff4eb;color:#087f58}
      #apcActivityCentre select{padding:11px;border:1px solid #d3deea;border-radius:9px;background:#f8fafc;color:#17283d;min-height:42px}
      #apcActivityCentre .ac-row{display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin:12px 0}
      #apcActivityCentre .ac-timeline{display:grid;gap:8px;margin-top:12px}
      #apcActivityCentre .ac-event{display:flex;gap:12px;justify-content:space-between;align-items:center;padding:12px;border:1px solid #e1e8f0;border-radius:10px;background:#f8fafc}
      #apcActivityCentre .ac-muted{color:#63758b;font-size:12px;line-height:1.5}
      #apcActivityCentre button{min-height:40px}
      @media(max-width:700px){#apcActivityCentre .ac-groups{grid-template-columns:1fr}#apcActivityCentre{padding:15px!important}#apcActivityCentre .ac-event{align-items:flex-start;flex-direction:column}}
      /* Sapphire Activity Centre: keep every nested surface dark and readable. */
      #apcActivityCentre{background:linear-gradient(145deg,#103e68,#092846)!important;color:#eaf5ff!important;border:1px solid #285579!important}
      #apcActivityCentre .ac-group{background:linear-gradient(145deg,#123f67,#092846)!important;border:1px solid #285579!important;color:#eaf5ff}
      #apcActivityCentre .ac-group h3{color:#edf7ff!important}
      #apcActivityCentre .ac-choice{border-top-color:#285579!important}
      #apcActivityCentre .ac-choice small,#apcActivityCentre .ac-muted{color:#b3cce2!important}
      #apcActivityCentre .ac-badge{background:#123b5d!important;color:#c7e5fa!important}
      #apcActivityCentre .ac-badge.ready{background:#123f39!important;color:#8ce0ba!important}
      #apcActivityCentre select{background:#061d34!important;color:#f2f8ff!important;border-color:#39729b!important}
      #apcActivityCentre .ac-event{background:#0b2b49!important;color:#eaf5ff!important;border-color:#285579!important}
      #apcActivityCentre hr{border-top-color:#285579!important}
    </style>
    <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap">
      <div><div style="font-size:11px;font-weight:800;letter-spacing:.14em;color:#087f72;text-transform:uppercase">Activity & Continuity</div><h2 style="margin:6px 0;font-size:23px">Activity Centre</h2><p class="ac-muted">Activities are grouped by purpose. Each device has its own consent settings; every optional category starts OFF.</p></div>
      <span id="acStatus" class="ac-muted">Loading preferences…</span>
    </div>
    <div class="ac-row"><label for="acDevice"><b>Device</b></label><select id="acDevice"></select><button id="acRefresh" class="secondary">Refresh activity</button></div>
    <div id="acGroups" class="ac-groups"></div>
    <div class="ac-row"><button id="acSave">Save selections</button><button id="acPause" class="secondary">Pause all</button><button id="acDelete" class="danger">Delete recent activity history</button></div>
    <p class="ac-muted">Available now: Android App Timeline and current daily Screen Time (requires Android Usage Access); Windows foreground-app summaries (requires the Windows agent consent prompt and app-usage preference); security events; opt-in device-health threshold alerts and reconnection events from heartbeats; screen-session records; and owner-enabled location history. Browser history and call history remain unavailable. Notifications record app and event-time metadata only. Files and photos/videos are recorded only after you select them in Android’s system picker; file contents are not uploaded by this activity feature.</p>
    <hr style="border:0;border-top:1px solid #e1e8f0;margin:20px 0">
    <h3 style="font-size:16px;margin:0 0 6px">Recent activity</h3>
    <p class="ac-muted">The timeline combines supported activity records across devices. It never reads private messages, passwords, keystrokes or screen contents.</p>
    <div class="ac-row"><button id="acGrant" class="secondary">Grant / check Usage Access</button><button id="acNotificationAccess" class="secondary">Enable notification metadata</button><button id="acSyncNotifications" class="secondary">Sync notification metadata</button><button id="acPickFiles" class="secondary">Select files</button><button id="acPickMedia" class="secondary">Select photos / videos</button><span id="acPermission" class="ac-muted">Checking permission…</span></div>
    <div id="acUsageSummary" class="ac-timeline"></div>
    <div id="acTimeline" class="ac-timeline"><div class="ac-muted">Select a device and refresh.</div></div>
    <hr style="border:0;border-top:1px solid #285579;margin:20px 0">
    <h3 style="font-size:16px;margin:0 0 6px">Workspace history &amp; Continue Anywhere</h3>
    <p class="ac-muted">When Continue Anywhere is enabled, AnywherePC saves supported page visits and links. You can also save a place manually. Saved AI chats and cloud-file records can be reopened here. This is not a full phone activity recorder.</p>
    <div class="ac-row"><input id="acSaveTitle" type="text" maxlength="180" placeholder="Name this place or work" aria-label="Saved item title"><select id="acSaveKind" aria-label="Saved item type"><option value="page">Page</option><option value="app">App</option><option value="link">Link</option><option value="note">Note</option></select><input id="acSaveTarget" type="text" maxlength="3000" placeholder="Page URL, app link or destination" aria-label="Saved destination"><button id="acSavePlace" type="button">Save place</button><span id="acSaveStatus" class="ac-muted" role="status"></span></div>
    <div class="ac-row"><input id="acHistorySearch" type="search" placeholder="Search saved work, links and chats" aria-label="Search workspace history"><select id="acHistoryFilter" aria-label="Filter workspace history"><option value="">All saved work</option><option value="page">Pages</option><option value="app">Apps</option><option value="link">Links</option><option value="note">Notes</option><option value="file">Files</option><option value="chat">AI chats</option></select><button id="acHistoryRefresh" class="secondary" type="button">Refresh saved work</button></div>
    <div class="ac-row"><label for="acRetention"><b>Automatically delete workspace history</b></label><select id="acRetention" aria-label="Workspace history retention"><option value="1">After 24 hours</option><option value="3">After 3 days</option><option value="7">After 7 days</option><option value="14">After 14 days</option><option value="21">After 3 weeks</option><option value="-1">Until I delete it (never auto-delete)</option></select><button id="acRetentionSave" type="button">Save retention</button><button id="acDeleteAllHistory" type="button" class="danger">Delete all saved history</button><span id="acRetentionStatus" class="ac-muted" role="status"></span></div>
    <div id="acHistoryList" class="ac-timeline"><div class="ac-muted">Loading saved work…</div></div>
  `;
  const dashboard=document.getElementById("dashboard")||document.querySelector("main");
  dashboard.appendChild(root);
  const el=id=>root.querySelector("#"+id);
  const setStatus=message=>{el("acStatus").textContent=message;};
  const getUser=async()=>{const {data:{user},error}=await client.auth.getUser();if(error)throw error;if(!user)throw new Error("Sign in again.");return user;};
  const allCategories=()=>groups.flatMap(g=>g.items);
  let workspaceHistoryEnabled=false;
  let retentionDays=7;
  let lastWorkspaceRecord="";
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
    el("acGroups").innerHTML=groups.map(group=>`
      <section class="ac-group"><h3>${esc(group.title)}</h3><p class="ac-muted">${esc(group.description)}</p>
      ${group.items.map(([key,title,description])=>`
        <label class="ac-choice"><input type="checkbox" data-category="${key}" ${enabled.has(key)?"checked":""} ${implemented.has(key)?"":"disabled"}>
        <span><b>${esc(title)}</b><small>${esc(description)}</small><span class="ac-badge ${implemented.has(key)?"ready":""}">${implemented.has(key)?"Available":"Not available in this build"}</span></span></label>`).join("")}
      </section>`).join("");
  };
  const loadPreferences=async()=>{
    const id=el("acDevice").value;if(!id)return;
    const user=await getUser();
    const {data,error}=await client.from("device_activity_preferences").select("category,enabled").eq("user_id",user.id).eq("device_id",id);
    if(error)throw error;
    const enabled=new Set((data||[]).filter(x=>x.enabled&&implemented.has(x.category)).map(x=>x.category));
    workspaceHistoryEnabled=enabled.has("continue_anywhere");
    renderChoices(enabled);
    const unavailable=(data||[]).filter(x=>x.enabled&&!implemented.has(x.category)).length;
    setStatus(enabled.size+" supported preference(s) enabled"+(unavailable?"; "+unavailable+" saved preference(s) are not supported in this build":""));
  };
  const savePreferences=async(forceOff=false)=>{
    const id=el("acDevice").value;if(!id)throw new Error("Register or select a device first.");
    const user=await getUser();
    const selected=new Set(forceOff?[]:[...root.querySelectorAll("[data-category]:checked")].map(x=>x.dataset.category).filter(category=>implemented.has(category)));
    const rows=allCategories().map(([category])=>({user_id:user.id,device_id:id,category,enabled:implemented.has(category)&&selected.has(category),consent_version:2,updated_at:new Date().toISOString()}));
    const {error}=await client.from("device_activity_preferences").upsert(rows,{onConflict:"user_id,device_id,category"});
    if(error)throw error;
    workspaceHistoryEnabled=selected.has("continue_anywhere");
    setStatus(forceOff?"All supported activity collection preferences paused.":selected.size+" supported category preference(s) saved. Unsupported integrations remain off.");
    if(selected.has("app_usage")||selected.has("screen_time"))await collectUsage();
    else await renderTimeline();
    await renderWorkspaceHistory();
  };
  const recordSelectedActivity=async({category,eventType,title="",timestamp=Date.now(),source,metadata={}})=>{
    const user=await getUser(),deviceId=el("acDevice").value;if(!deviceId)throw new Error("Select a device first.");
    const {data:prefs,error:pErr}=await client.from("device_activity_preferences").select("enabled").eq("user_id",user.id).eq("device_id",deviceId).eq("category",category).maybeSingle();
    if(pErr)throw pErr;if(!prefs?.enabled)throw new Error("Enable this activity category and save your selections first.");
    const when=Number(timestamp)||Date.now();
    const row={user_id:user.id,device_id:deviceId,category,event_type:eventType,resource_title:String(title||"").slice(0,180)||null,started_at:new Date(when).toISOString(),source,idempotency_key:[category,eventType,title,when].join("|").slice(0,240),metadata:{...metadata,consent_version:2},created_at:new Date().toISOString()};
    const {error}=await client.from("device_activity_events").upsert(row,{onConflict:"user_id,device_id,idempotency_key",ignoreDuplicates:true});if(error)throw error;
  };
  const syncNotificationMetadata=async()=>{
    if(!Capacitor.isNativePlatform()||Capacitor.getPlatform()!=="android")throw new Error("Use the AnywherePC Android app.");
    const status=await NativeNotificationHistory.permissionStatus();
    if(!status.granted)throw new Error("Enable AnywherePC in Android Settings → Notification Access, then return and sync.");
    const result=await NativeNotificationHistory.getEvents(),events=(result.events||[]).slice(-250);
    for(const event of events)await recordSelectedActivity({category:"notification_activity",eventType:"notification_"+String(event.event_type||"event"),timestamp:event.event_time,source:"android_notification_listener_metadata",metadata:{app_package:event.package_name||"",notification_key_hash:event.notification_key_hash||"",content_captured:false}});
    setStatus("Synced "+events.length+" notification metadata events. Notification content was not collected.");await renderTimeline();
  };
  const pickActivityFiles=async(mediaOnly)=>{
    if(!Capacitor.isNativePlatform()||Capacitor.getPlatform()!=="android")throw new Error("Use the AnywherePC Android app.");
    const result=mediaOnly?await NativeMediaAccess.pickPhotosAndVideos():await NativeMediaAccess.pickFiles();if(result.cancelled)return;
    const files=result.files||[],category=mediaOnly?"media_activity":"file_activity";
    for(const file of files)await recordSelectedActivity({category,eventType:mediaOnly?"media_selected":"file_selected",title:file.name||"User-selected item",source:"android_system_document_picker",metadata:{mime_type:file.mime_type||null,size_bytes:Number(file.size_bytes||0),user_selected:true,file_content_uploaded:false,uri_saved:false}});
    setStatus("Recorded "+files.length+" user-selected "+(mediaOnly?"photo/video":"file")+" item(s). No file contents were uploaded.");await renderTimeline();
  };
  const syncAndroidUsage=async(user,id)=>{
    const {data:prefs,error:pErr}=await client.from("device_activity_preferences").select("category,enabled").eq("user_id",user.id).eq("device_id",id);
    if(pErr)throw pErr;
    const enabled=new Set((prefs||[]).filter(x=>x.enabled&&implemented.has(x.category)).map(x=>x.category));
    if(!enabled.has("app_usage")&&!enabled.has("screen_time")){
      el("acPermission").textContent="Usage Access is not needed while App Timeline and Screen Time are OFF.";
      el("acUsageSummary").innerHTML="";
      return;
    }
    const permission=await NativeUsageHistory.permissionStatus();
    el("acPermission").textContent=permission.granted?"Android Usage Access granted":"Android Usage Access not granted";
    if(!permission.granted){el("acTimeline").innerHTML='<div class="ac-muted">Tap “Grant / check Usage Access”, enable AnywherePC, return and refresh.</div>';return;}
    const summary=enabled.has("screen_time")?await NativeUsageHistory.getSummary({days:1}):{apps:[]};
    const topApps=(summary.apps||[]).slice(0,8);
    el("acUsageSummary").innerHTML=topApps.length?'<h4 style="margin:8px 0">Today’s screen time</h4>'+topApps.map(app=>`<div class="ac-event"><b>${esc(app.app)}</b><span class="ac-muted">${fmtDuration(app.foreground_ms)}</span></div>`).join(""):"";
    if(!enabled.has("app_usage"))return;
    const result=await NativeUsageHistory.getEvents({hours:24});
    const rows=(result.events||[]).slice(0,500).map(ev=>{
      const timestamp=Number(ev.timestamp),valid=Number.isFinite(timestamp)&&timestamp>0;
      const iso=valid?new Date(timestamp).toISOString():null;
      return {user_id:user.id,device_id:id,category:"app_usage",event_type:String(ev.event_type||"app_activity").slice(0,60),app_package:String(ev.package||"").slice(0,200),app_name:String(ev.app||ev.package||"Application").slice(0,100),started_at:iso,source:"android_usage_stats",idempotency_key:[ev.package,ev.event_type,timestamp].join("|").slice(0,240),metadata:{platform:"android"}};
    }).filter(row=>row.started_at);
    if(rows.length){
      const {error}=await client.from("device_activity_events").upsert(rows,{onConflict:"user_id,device_id,idempotency_key",ignoreDuplicates:true});
      if(error)throw error;
    }
  };
  const cleanupExpiredHistory=async(user,id)=>{
    const key="apcActivityRetention:"+user.id+":"+id+":"+retentionDays;
    try{const last=Number(localStorage.getItem(key)||0);if(Date.now()-last<3600000)return;}catch(_){}
    if(retentionDays<0)return;
    const cutoff=new Date(Date.now()-retentionDays*86400000).toISOString();
    const {error}=await client.from("device_activity_events").delete().eq("user_id",user.id).eq("device_id",id).lt("created_at",cutoff);
    if(error)throw error;
    const {error:syncError}=await client.from("device_sync_items").delete().eq("user_id",user.id).eq("device_id",id).eq("item_type","activity_history").lt("created_at",cutoff);
    if(syncError)throw syncError;
    const {error:workspaceError}=await client.from("device_sync_items").delete().eq("user_id",user.id).in("item_type",["link","note","edu_ai_conversation"]).lt("created_at",cutoff);
    if(workspaceError)throw workspaceError;
    try{localStorage.setItem(key,String(Date.now()));}catch(_){}
  };
  const renderTimeline=async()=>{
    const id=el("acDevice").value;if(!id)return;
    const user=await getUser();
    await cleanupExpiredHistory(user,id);
    const cutoff=(retentionDays<0?new Date(0).toISOString():new Date(Date.now()-retentionDays*86400000).toISOString());
    const {data:prefs,error:prefError}=await client.from("device_activity_preferences").select("category,enabled").eq("user_id",user.id).eq("device_id",id);
    if(prefError)throw prefError;
    const enabled=new Set((prefs||[]).filter(x=>x.enabled&&implemented.has(x.category)).map(x=>x.category));
    const requests=[];
    if(["app_usage","device_health","connection_events","notification_activity","file_activity","media_activity"].some(x=>enabled.has(x))){
      requests.push(client.from("device_activity_events").select("id,category,event_type,app_name,app_package,resource_title,started_at,ended_at,duration_ms,source,metadata").eq("user_id",user.id).eq("device_id",id).gte("created_at",cutoff).order("started_at",{ascending:false}).limit(100).then(r=>({kind:"events",...r})));
    }
    // Windows summaries are visible only while app-usage history is enabled.
    if(enabled.has("app_usage")||enabled.has("screen_time")){
      requests.push(client.from("device_sync_items").select("title,metadata,created_at,device_id").eq("user_id",user.id).eq("item_type","activity_history").gte("created_at",cutoff).order("created_at",{ascending:false}).limit(14).then(r=>({kind:"saved_summaries",...r})));
    }
    if(enabled.has("continue_anywhere")){
      requests.push(client.from("device_handoffs").select("title,handoff_type,status,created_at,expires_at").eq("user_id",user.id).or("source_device_id.eq."+id+",target_device_id.eq."+id).gte("created_at",cutoff).order("created_at",{ascending:false}).limit(20).then(r=>({kind:"handoffs",...r})));
    }
    if(enabled.has("location_history")){
      requests.push(client.from("device_locations").select("latitude,longitude,accuracy_m,captured_at,source,area_name").eq("user_id",user.id).eq("device_id",id).gte("captured_at",cutoff).order("captured_at",{ascending:false}).limit(20).then(r=>({kind:"locations",...r})));
    }
    if(enabled.has("screen_sessions")){
      requests.push(client.from("remote_access_sessions").select("device_name,status,created_at,started_at,ended_at").or("owner_id.eq."+user.id+",requester_id.eq."+user.id).gte("created_at",cutoff).order("created_at",{ascending:false}).limit(20).then(r=>({kind:"sessions",...r})));
    }
    if(enabled.has("account_security")){
      requests.push(client.from("device_security_events").select("event_type,severity,created_at,details").eq("user_id",user.id).eq("device_id",id).gte("created_at",cutoff).order("created_at",{ascending:false}).limit(20).then(r=>({kind:"security",...r})));
    }
    const results=await Promise.all(requests);
    const rows=[];
    for(const result of results){
      if(result.error)throw result.error;
      (result.data||[]).forEach(item=>{
        if(result.kind==="events"){
          const label=item.app_name||item.resource_title||String(item.event_type||"Activity").replaceAll("_"," ");
          const detail=[item.category.replaceAll("_"," "),item.metadata?.app_package||"",stamp(item.started_at),item.duration_ms?fmtDuration(item.duration_ms):"",item.source||"device"].filter(Boolean).join(" · ");
          rows.push({time:new Date(item.started_at||item.created_at||0).getTime(),html:`<div class="ac-event"><div><b>${esc(label)}</b><div class="ac-muted">${esc(detail)}</div></div><span class="ac-badge">${esc(item.category.replaceAll("_"," "))}</span></div>`});
        }else if(result.kind==="saved_summaries"){
          if(item.metadata?.consent!==true) return;
          const apps=Array.isArray(item.metadata?.apps)?item.metadata.apps:[];
          const detail=apps.slice(0,6).map(app=>esc(app.app||"Application")+" · "+fmtDuration(app.foreground_ms)).join("<br>");
          rows.push({time:new Date(item.created_at).getTime(),html:`<div class="ac-event"><div><b>${esc(item.title||"Windows activity summary")}</b><div class="ac-muted">${esc(stamp(item.created_at))} · ${apps.length} application(s) · consented summary</div><div class="ac-muted">${detail||"No application detail saved."}</div></div><span class="ac-badge">${esc(item.metadata?.source==="android_usage_stats"?"Android usage summary":"Windows activity summary")}</span></div>`});
        }else if(result.kind==="handoffs"){
          rows.push({time:new Date(item.created_at).getTime(),html:`<div class="ac-event"><div><b>${esc(item.title||"Saved handoff")}</b><div class="ac-muted">${esc(stamp(item.created_at))} · ${esc(item.handoff_type||"handoff")} · ${esc(item.status||"saved")}</div></div><span class="ac-badge">Continue Anywhere</span></div>`});
        }else if(result.kind==="locations"){
          const map="https://www.google.com/maps?q="+encodeURIComponent(item.latitude+","+item.longitude);
          rows.push({time:new Date(item.captured_at).getTime(),html:`<div class="ac-event"><div><b>${esc(item.area_name||"Saved location")}</b><div class="ac-muted">${esc(stamp(item.captured_at))} · ${esc(item.source||"location")} · ±${esc(item.accuracy_m??"unknown")} m</div></div><a target="_blank" rel="noopener" href="${map}">Open map</a></div>`});
        }else if(result.kind==="sessions"){
          rows.push({time:new Date(item.started_at||item.created_at).getTime(),html:`<div class="ac-event"><div><b>${esc(item.device_name||"Remote access session")}</b><div class="ac-muted">${esc(stamp(item.started_at||item.created_at))} · ${esc(item.status||"session")}${item.ended_at?" · ended "+esc(stamp(item.ended_at)):""}</div></div><span class="ac-badge">Screen session</span></div>`});
        }else if(result.kind==="security"){
          rows.push({time:new Date(item.created_at).getTime(),html:`<div class="ac-event"><div><b>${esc(String(item.event_type||"Security event").replaceAll("_"," "))}</b><div class="ac-muted">${esc(stamp(item.created_at))} · ${esc(item.severity||"info")}</div></div><span class="ac-badge">Security</span></div>`});
        }
      });
    }
    rows.sort((a,b)=>b.time-a.time);
    el("acTimeline").innerHTML=rows.slice(0,100).map(x=>x.html).join("")||'<div class="ac-muted">No enabled activity history has been saved for this device in your plan’s retention period.</div>';
  };
  const saveWorkspaceRecord=async({title,destination,kind="link",action="bookmark",details=""})=>{
    const user=await getUser(),deviceId=el("acDevice").value||null;
    const row={user_id:user.id,device_id:deviceId,item_type:"link",title:String(title||"Saved work").slice(0,180),content:String(destination||"").slice(0,3000),metadata:{kind:"workspace_history",record_type:kind,action,details:String(details||"").slice(0,500),platform:Capacitor.getPlatform?.()||"web",saved_by_user:action==="bookmark"},created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
    const {data,error}=await client.from("device_sync_items").insert(row).select("id").single();if(error)throw error;return {...row,id:data.id};
  };
  window.apcRecordWorkspaceActivity=async(payload={})=>{
    if(!workspaceHistoryEnabled)return;
    const title=String(payload.title||"Visited page").trim(),destination=String(payload.destination||payload.target||"").trim();
    if(!destination)return;
    const key=title+"|"+destination;if(key===lastWorkspaceRecord)return;
    try{await saveWorkspaceRecord({title,destination,kind:payload.kind||"page",action:payload.action||"visit",details:payload.details||""});lastWorkspaceRecord=key;}
    catch(error){console.warn("Workspace history could not be saved:",error);}
  };
  const restoreWorkspaceRecord=async(row)=>{
    const destination=String(row.content||"");
    if(row.item_type==="edu_ai_conversation"){
      let messages=[];try{messages=JSON.parse(row.content||"[]");}catch(_){}
      if(row.metadata?.kind==="it_support_conversation"){
        if(typeof window.apcOpenITSupportConversation!=="function")throw new Error("Open the AI IT Assistant first, then try again.");
        window.apcOpenITSupportConversation(messages,row.title,row.metadata?.conversation_id||row.id);
      }else{
        if(typeof window.apcOpenEduConversation!=="function")throw new Error("Open EduVault first, then try again.");
        window.apcOpenEduConversation(row.metadata?.conversation_id||row.id);
      }return;
    }
    if(row.item_type==="file"||destination.startsWith("cloud-file:")){
      if(typeof window.apcOpenCloudFile!=="function")throw new Error("Open Cloud Files first, then try again.");
      await window.apcOpenCloudFile(destination.startsWith("cloud-file:")?destination.slice(11):(row.storage_path||destination));return;
    }
    if(destination.startsWith("#")){const target=destination.slice(1);if(typeof window.apcNavigateTo==="function")window.apcNavigateTo(target);else location.hash=target;return;}
    if(destination.startsWith("https://")||destination.startsWith("http://")){window.open(destination,"_blank","noopener,noreferrer");return;}
    if(destination.startsWith("intent:")||destination.includes("://")){location.href=destination;return;}
    if(row.storage_path)throw new Error("The file is saved in cloud storage, but its file viewer is not yet connected to Continue Anywhere.");
    if(destination)throw new Error("This item has no supported reopen destination. Save a page or secure link to resume it.");
    throw new Error("No reopen destination is saved for this item.");
  };
  const renderWorkspaceHistory=async()=>{
    const user=await getUser();
    const currentDevice=el("acDevice").value;if(currentDevice)await cleanupExpiredHistory(user,currentDevice);
    let historyQuery=client.from("device_sync_items").select("id,item_type,title,content,storage_path,metadata,created_at,updated_at").eq("user_id",user.id).in("item_type",["link","note","file","edu_ai_conversation"]);
    if(retentionDays>=0)historyQuery=historyQuery.gte("created_at",new Date(Date.now()-retentionDays*86400000).toISOString());
    const {data,error}=await historyQuery.order("updated_at",{ascending:false}).limit(120);
    if(error)throw error;
    const query=(el("acHistorySearch").value||"").trim().toLowerCase(),filter=el("acHistoryFilter").value;
    const rows=(data||[]).filter(row=>{
      const kind=row.item_type==="edu_ai_conversation"?"chat":(row.metadata?.record_type||row.item_type);
      const visible=["file","note","link","edu_ai_conversation"].includes(row.item_type);
      const matchesFilter=!filter||kind===filter||(filter==="app"&&kind==="link");
      return visible&&matchesFilter&&(!query||(row.title+" "+(row.content||"")+" "+JSON.stringify(row.metadata||{})).toLowerCase().includes(query));
    });
    const list=el("acHistoryList");
    if(!rows.length){list.innerHTML='<div class="ac-muted">No saved work matches. Enable Workspace history & Resume to record pages, or use “Save a place to return to”.</div>';return;}
    list.innerHTML=rows.map(row=>{
      const chat=row.item_type==="edu_ai_conversation",kind=chat?(row.metadata?.kind==="it_support_conversation"?"AI IT support chat":"EduVault AI Tutor chat"):(row.metadata?.record_type||"Saved work");
      let preview=row.content||row.storage_path||"Saved workspace item";
      if(chat){try{const msgs=JSON.parse(row.content||"[]");preview=(msgs.filter(x=>x.role==="user").at(-1)?.content||"Previous conversation");}catch(_){preview="Previous conversation";}}
      return '<article class="ac-event"><div><b>'+esc(row.title||"Untitled work")+'</b><div class="ac-muted">'+esc(kind)+' · '+esc(stamp(row.updated_at||row.created_at))+'</div><div class="ac-muted">'+esc(String(preview).slice(0,140))+'</div></div><div class="ac-history-actions"><button type="button" data-resume="'+esc(row.id)+'">Return to work</button><button type="button" class="secondary" data-remove-history="'+esc(row.id)+'">Delete</button></div></article>';
    }).join("");
    list.querySelectorAll("[data-resume]").forEach(button=>button.onclick=async()=>{const row=rows.find(x=>x.id===button.dataset.resume);try{await restoreWorkspaceRecord(row);}catch(e){setStatus(e.message);}});
    list.querySelectorAll("[data-remove-history]").forEach(button=>button.onclick=async()=>{const row=rows.find(x=>x.id===button.dataset.removeHistory);if(!row||!confirm("Delete this saved history item? This does not delete the original file or chat source."))return;try{const {error}=await client.from("device_sync_items").delete().eq("id",row.id).eq("user_id",user.id);if(error)throw error;await renderWorkspaceHistory();}catch(e){setStatus("Could not delete item: "+e.message);}});
  };
  el("acSavePlace").onclick=async()=>{
    const button=el("acSavePlace");button.disabled=true;el("acSaveStatus").textContent="Saving…";
    try{const title=el("acSaveTitle").value.trim(),destination=el("acSaveTarget").value.trim(),kind=el("acSaveKind").value;if(!title||!destination)throw new Error("Enter a title and a destination.");await saveWorkspaceRecord({title,destination,kind,action:"bookmark"});el("acSaveTitle").value="";el("acSaveTarget").value="";el("acSaveStatus").textContent="Saved to your cross-device workspace history.";await renderWorkspaceHistory();}
    catch(e){el("acSaveStatus").textContent="Could not save: "+e.message;}finally{button.disabled=false;}
  };
  el("acHistoryRefresh").onclick=async()=>{try{await renderWorkspaceHistory();}catch(e){setStatus("History refresh failed: "+e.message);}};
  const loadRetention=async()=>{const user=await getUser();const {data,error}=await client.from("workspace_history_retention").select("retention_days").eq("user_id",user.id).maybeSingle();if(error)throw error;if(data?.retention_days!==undefined)retentionDays=Number(data.retention_days);el("acRetention").value=String(retentionDays);el("acRetentionStatus").textContent=retentionDays<0?"Automatic deletion is off.": "Saved history is automatically cleaned after "+(retentionDays===1?"24 hours":retentionDays+" days")+" when AnywherePC next runs cleanup.";};
  el("acRetentionSave").onclick=async()=>{const b=el("acRetentionSave");b.disabled=true;try{const user=await getUser(),value=Number(el("acRetention").value);if(![1,3,7,14,21,-1].includes(value))throw new Error("Choose a supported retention period.");const {error}=await client.from("workspace_history_retention").upsert({user_id:user.id,retention_days:value,updated_at:new Date().toISOString()},{onConflict:"user_id"});if(error)throw error;retentionDays=value;el("acRetentionStatus").textContent=value<0?"Saved: history will remain until you delete it.":"Saved: history expires after "+(value===1?"24 hours":value+" days")+". Cleanup runs when AnywherePC is opened.";await renderWorkspaceHistory();await renderTimeline();}catch(e){el("acRetentionStatus").textContent="Could not save retention: "+e.message;}finally{b.disabled=false;}};
  el("acDeleteAllHistory").onclick=async()=>{if(!confirm("Delete all saved workspace links, notes and AI chat history across your account? This does not delete original cloud files or account data."))return;const b=el("acDeleteAllHistory");b.disabled=true;try{const user=await getUser();const {error}=await client.from("device_sync_items").delete().eq("user_id",user.id).in("item_type",["link","note","edu_ai_conversation"]);if(error)throw error;await renderWorkspaceHistory();el("acRetentionStatus").textContent="Saved workspace history deleted."; }catch(e){el("acRetentionStatus").textContent="Delete failed: "+e.message;}finally{b.disabled=false;}};
  el("acHistorySearch").addEventListener("input",()=>renderWorkspaceHistory().catch(e=>setStatus(e.message)));
  el("acHistoryFilter").addEventListener("change",()=>renderWorkspaceHistory().catch(e=>setStatus(e.message)));
  document.addEventListener("click",event=>{
    const link=event.target.closest?.("a[href]");if(!link||root.contains(link))return;
    const href=link.getAttribute("href")||"";
    if(!href||href.startsWith("#")||href.startsWith("javascript:")||href.startsWith("mailto:")||href.startsWith("tel:"))return;
    if(href.startsWith("http://")||href.startsWith("https://")||href.startsWith("intent:")||href.includes("://"))window.apcRecordWorkspaceActivity?.({kind:"app",action:"open_link",title:(link.innerText||link.getAttribute("aria-label")||"Opened link").trim().slice(0,160),destination:href});
  },true);
  const collectUsage=async()=>{
    const id=el("acDevice").value;if(!id)return;
    if(!Capacitor.isNativePlatform()||Capacitor.getPlatform()!=="android"){
      el("acPermission").textContent="Android Usage Access is only needed for Android app timeline and screen time.";
      await renderTimeline();return;
    }
    const user=await getUser();
    await syncAndroidUsage(user,id);
    await renderTimeline();
    setStatus("Activity refreshed. Only enabled categories are processed.");
  };
  el("acSave").onclick=async()=>{el("acSave").disabled=true;try{await savePreferences();}catch(e){setStatus(e.message);}finally{el("acSave").disabled=false;}};
  el("acPause").onclick=async()=>{el("acPause").disabled=true;try{await savePreferences(true);await loadPreferences();}catch(e){setStatus(e.message);}finally{el("acPause").disabled=false;}};
  el("acDelete").onclick=async()=>{
    if(!confirm("Delete this device’s activity events and saved Windows activity summaries within the current plan history window? This cannot be undone."))return;
    el("acDelete").disabled=true;
    try{
      const id=el("acDevice").value;if(!id)throw new Error("Select a device first.");
      const user=await getUser();
      const cutoff=new Date(Date.now()-(retentionDays<0?36500:retentionDays)*86400000).toISOString();
      const {error}=await client.from("device_activity_events").delete().eq("user_id",user.id).eq("device_id",id).gte("created_at",cutoff);
      if(error)throw error;
      const {error:syncError}=await client.from("device_sync_items").delete().eq("user_id",user.id).eq("device_id",id).eq("item_type","activity_history").gte("created_at",cutoff);
      if(syncError)throw syncError;
      await renderTimeline();setStatus("Recent activity history deleted.");
    }catch(e){setStatus("Delete failed: "+e.message);}finally{el("acDelete").disabled=false;}
  };
  el("acRefresh").onclick=async()=>{el("acRefresh").disabled=true;try{await collectUsage();await renderWorkspaceHistory();}catch(e){setStatus("Activity refresh failed: "+e.message);}finally{el("acRefresh").disabled=false;}};
  el("acNotificationAccess").onclick=async()=>{try{if(!Capacitor.isNativePlatform()||Capacitor.getPlatform()!=="android")throw new Error("Open AnywherePC on Android.");const p=await NativeNotificationHistory.permissionStatus();if(!p.granted)await NativeNotificationHistory.requestAccess();else el("acPermission").textContent="Notification metadata access is already enabled."; }catch(e){setStatus(e.message);}};
  el("acSyncNotifications").onclick=async()=>{try{await syncNotificationMetadata();}catch(e){setStatus("Notification sync: "+e.message);}};
  el("acPickFiles").onclick=async()=>{try{await pickActivityFiles(false);}catch(e){setStatus("File selection: "+e.message);}};
  el("acPickMedia").onclick=async()=>{try{await pickActivityFiles(true);}catch(e){setStatus("Media selection: "+e.message);}};
  el("acGrant").onclick=async()=>{try{if(!Capacitor.isNativePlatform()||Capacitor.getPlatform()!=="android")throw new Error("Open AnywherePC on Android.");const p=await NativeUsageHistory.permissionStatus();if(!p.granted)await NativeUsageHistory.requestAccess();else el("acPermission").textContent="Usage Access is already granted."; }catch(e){el("acPermission").textContent=e.message;}};
  el("acDevice").onchange=async()=>{try{await loadPreferences();await collectUsage();}catch(e){setStatus(e.message);}};
  (async()=>{try{const {data:plan,error:planError}=await client.rpc("get_effective_subscription");if(planError)throw planError;const n=Number(plan?.entitlements?.device_health_history_days??7);retentionDays=Number.isFinite(n)?Math.max(-1,n):7;await loadRetention();await deviceList();await loadPreferences();await collectUsage();await renderWorkspaceHistory();}catch(e){setStatus("Activity Centre setup: "+e.message);}})();
}
