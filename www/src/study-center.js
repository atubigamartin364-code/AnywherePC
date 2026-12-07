import { Capacitor, registerPlugin } from "@capacitor/core";
const NativeStudyAlarms = registerPlugin("StudyAlarms");
const BUCKET = "user-files";
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const cleanFolder = v => (v || "Assignments").trim().replace(/[^a-zA-Z0-9 _-]/g,"").replace(/\s+/g,"-").slice(0,48) || "Assignments";
const fmtSize = n => n < 1024 ? n+" B" : n < 1048576 ? (n/1024).toFixed(1)+" KB" : (n/1048576).toFixed(2)+" MB";

export function initStudyCenter(client) {
  if (!client || document.getElementById("apcStudyCenter")) return;
  const root = document.createElement("section");
  root.id = "apcStudyCenter";
  root.innerHTML = `
  <style>
  #apcStudyCenter{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:20px 0}
  #apcStudyCenter .study-card{min-width:0;padding:20px;border:1px solid var(--line);border-radius:18px;background:linear-gradient(150deg,#14243a,#101b2d);box-shadow:0 8px 22px #0002}
  #apcStudyCenter h3{margin:0 0 8px;font-size:18px}#apcStudyCenter p{color:var(--muted);font-size:12px;line-height:1.55}
  #apcStudyCenter input,#apcStudyCenter select{width:100%;min-height:44px;margin:6px 0 10px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:#091426;color:var(--text)}
  #apcStudyCenter button{min-height:42px;margin:4px 5px 4px 0}#apcStudyCenter .study-row{padding:11px 0;border-top:1px solid var(--line);display:flex;gap:10px;justify-content:space-between;align-items:center}
  #apcStudyCenter .study-row small{display:block;color:var(--muted);margin-top:4px;overflow-wrap:anywhere}
  #apcStudyCenter .study-status{font-size:12px;color:var(--mint);white-space:pre-wrap;margin-top:8px}
  #apcStudyCenter .study-list{max-height:310px;overflow:auto}#apcStudyCenter .study-empty{padding:14px;border:1px dashed var(--line);border-radius:10px;color:var(--muted);font-size:12px}
  @media(max-width:760px){#apcStudyCenter{grid-template-columns:1fr}#apcStudyCenter .study-card{padding:16px}}
  </style>
  <section class="study-card" id="apcAssignments">
    <div class="eyebrow">CLOUD STORAGE · PRIVATE TO YOUR ACCOUNT</div><h3>📚 My Files & Assignments</h3>
    <p>Save selected documents to your private AnywherePC account. Open this account on another device to retrieve them. Large uploads are not automatic.</p>
    <label class="muted" for="apcFileFolder">Folder</label><input id="apcFileFolder" value="Assignments" maxlength="48" placeholder="Assignments, Notes, Projects">
    <input id="apcFileInput" type="file" aria-label="Choose assignment or document">
    <button id="apcUploadFile">Save selected file</button><button id="apcReloadFiles" class="secondary">Refresh files</button>
    <div id="apcFileStatus" class="study-status" aria-live="polite"></div><div id="apcFileList" class="study-list"><div class="study-empty">Your saved files will appear here.</div></div>
  </section>
  <section class="study-card" id="apcStudyPlanner">
    <div class="eyebrow">STUDY PLANNER · SYNCHRONISED REMINDERS</div><h3>⏰ Study & Submission Alarms</h3>
    <p>Create study sessions and submission deadlines. On Android, alarms are saved to the phone and restored after reboot. On web/Windows, notifications require AnywherePC to be running.</p>
    <input id="apcReminderTitle" maxlength="100" placeholder="e.g. Submit Programming assignment">
    <label class="muted" for="apcReminderWhen">Reminder date and time</label><input id="apcReminderWhen" type="datetime-local">
    <select id="apcReminderType"><option value="study">Study session</option><option value="submission">Assignment submission</option><option value="general">General reminder</option></select>
    <select id="apcReminderRepeat"><option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option></select>
    <select id="apcReminderFile"><option value="">No attached file</option></select>
    <button id="apcSaveReminder">Save reminder</button><button id="apcEnableNotifications" class="secondary">Enable notifications</button>
    <div id="apcReminderStatus" class="study-status" aria-live="polite"></div><div id="apcReminderList" class="study-list"><div class="study-empty">Your reminders will appear here.</div></div>
  </section>`;
  const dashboard = document.getElementById("dashboard");
  (dashboard || document.querySelector("main")).appendChild(root);
  const el = id => root.querySelector("#"+id);
  const userNow = async () => { const {data:{user},error}=await client.auth.getUser(); if(error) throw error; if(!user) throw new Error("Sign in again."); return user; };
  let currentFiles = [], reminderTimer = null;

  async function loadFiles() {
    const user = await userNow(), folder = cleanFolder(el("apcFileFolder").value);
    const prefix = user.id+"/"+folder;
    const {data,error}=await client.storage.from(BUCKET).list(prefix,{limit:100,sortBy:{column:"created_at",order:"desc"}});
    if(error) throw error;
    currentFiles=(data||[]).filter(x=>x.name && x.id);
    el("apcFileList").innerHTML="";
    if(!currentFiles.length) el("apcFileList").innerHTML='<div class="study-empty">No files in this folder yet.</div>';
    currentFiles.forEach(file=>{
      const path=prefix+"/"+file.name, row=document.createElement("div"); row.className="study-row";
      const meta=document.createElement("div"); meta.innerHTML="<b>"+esc(file.name)+"</b><small>"+fmtSize(file.metadata?.size||0)+" · "+esc(new Date(file.created_at||Date.now()).toLocaleString())+"</small>";
      const actions=document.createElement("div"), download=document.createElement("button"), remove=document.createElement("button");
      download.className="secondary";download.textContent="Download";remove.className="danger";remove.textContent="Delete";
      download.onclick=async()=>{download.disabled=true;try{const {data,error}=await client.storage.from(BUCKET).download(path);if(error)throw error;const url=URL.createObjectURL(data),a=document.createElement("a");a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}catch(e){el("apcFileStatus").textContent=e.message;}finally{download.disabled=false;}};
      remove.onclick=async()=>{if(!confirm("Delete "+file.name+" from your private cloud files?"))return;remove.disabled=true;try{const {error}=await client.storage.from(BUCKET).remove([path]);if(error)throw error;await loadFiles();await loadReminders();}catch(e){el("apcFileStatus").textContent=e.message;}};
      actions.append(download,remove);row.append(meta,actions);el("apcFileList").append(row);
    });
    const select=el("apcReminderFile");select.innerHTML='<option value="">No attached file</option>';
    currentFiles.forEach(file=>select.add(new Option(file.name,prefix+"/"+file.name)));
  }

  async function loadReminders() {
    const user=await userNow();
    const {data,error}=await client.from("device_sync_items").select("id,title,content,metadata,created_at,updated_at").eq("user_id",user.id).eq("item_type","study_reminder").order("updated_at",{ascending:true}).limit(100);
    if(error)throw error;
    const list=el("apcReminderList");list.innerHTML="";
    if(!data?.length){list.innerHTML='<div class="study-empty">No study alarms or deadlines yet.</div>';return;}
    if(Capacitor.isNativePlatform()) { for (const item of data||[]) { const m=item.metadata||{}; if(!m.completed_at && m.alarm_at && new Date(m.alarm_at).getTime()>Date.now()) { try { await NativeStudyAlarms.schedule({id:String(item.id),title:item.title,at:new Date(m.alarm_at).getTime(),repeat:m.repeat||"none"}); } catch(e) { el("apcReminderStatus").textContent="Native alarm setup: "+(e.message||e); } } } }
    data.forEach(item=>{
      const m=item.metadata||{},row=document.createElement("div");row.className="study-row";
      const info=document.createElement("div");info.innerHTML="<b>"+esc(item.title)+"</b><small>"+esc(m.kind||"Reminder")+" · "+esc(new Date(m.alarm_at).toLocaleString())+" · "+esc(m.repeat||"none")+(m.attached_path?" · File attached":"")+"</small>";
      const actions=document.createElement("div"),done=document.createElement("button"),del=document.createElement("button");
      done.className="secondary";done.textContent=m.completed_at?"Completed":"Complete";done.disabled=!!m.completed_at;
      del.className="danger";del.textContent="Delete";
      done.onclick=async()=>{try{if(Capacitor.isNativePlatform())await NativeStudyAlarms.cancel({id:String(item.id)});const {error}=await client.from("device_sync_items").update({metadata:{...m,completed_at:new Date().toISOString()}}).eq("id",item.id);if(error)throw error;await loadReminders();}catch(e){el("apcReminderStatus").textContent=e.message;}};
      del.onclick=async()=>{try{if(Capacitor.isNativePlatform())await NativeStudyAlarms.cancel({id:String(item.id)});const {error}=await client.from("device_sync_items").delete().eq("id",item.id);if(error)throw error;await loadReminders();}catch(e){el("apcReminderStatus").textContent=e.message;}};
      actions.append(done,del);row.append(info,actions);list.append(row);
    });
  }

  async function checkDueReminders() {
    if (!("Notification" in window) || Notification.permission!=="granted")return;
    try {
      const user=await userNow(),nowIso=new Date().toISOString();
      const {data,error}=await client.from("device_sync_items").select("id,title,metadata").eq("user_id",user.id).eq("item_type","study_reminder").lte("metadata->>alarm_at",nowIso).limit(20);
      if(error)throw error;
      for(const item of data||[]){
        const m=item.metadata||{};if(m.completed_at||m.notified_at)continue;
        new Notification(item.title,{body:(m.kind||"Reminder")+" · "+(m.attached_path?"An assignment file is attached.":"Open AnywherePC to view your planner."),tag:"anywherepc-"+item.id});
        const next={...m,notified_at:new Date().toISOString()};
        if(m.repeat==="daily"||m.repeat==="weekly"){const d=new Date(m.alarm_at);d.setDate(d.getDate()+(m.repeat==="daily"?1:7));next.alarm_at=d.toISOString();delete next.notified_at;}
        const {error:updateError}=await client.from("device_sync_items").update({metadata:next}).eq("id",item.id);if(updateError)throw updateError;
      }
      if(data?.length)await loadReminders();
    } catch(e){el("apcReminderStatus").textContent="Reminder check: "+e.message;}
  }

  el("apcUploadFile").onclick=async()=>{
    const button=el("apcUploadFile"),file=el("apcFileInput").files?.[0];button.disabled=true;
    try{
      if(!file)throw new Error("Choose a file first.");
      if(file.size>MAX_FILE_BYTES)throw new Error("This first release supports files up to 20 MB. Compress the file or choose a smaller copy.");
      const user=await userNow(),folder=cleanFolder(el("apcFileFolder").value),safeName=file.name.replace(/[^a-zA-Z0-9._ -]/g,"_").slice(0,140),path=user.id+"/"+folder+"/"+Date.now()+"_"+safeName;
      el("apcFileStatus").textContent="Uploading selected file…";
      const {error}=await client.storage.from(BUCKET).upload(path,file,{cacheControl:"3600",upsert:false,contentType:file.type||"application/octet-stream"});
      if(error)throw error;
      el("apcFileInput").value="";el("apcFileStatus").textContent="Saved privately to your AnywherePC account.";await loadFiles();
    }catch(e){el("apcFileStatus").textContent=e.message;}finally{button.disabled=false;}
  };
  el("apcReloadFiles").onclick=()=>loadFiles().catch(e=>el("apcFileStatus").textContent=e.message);
  el("apcFileFolder").onchange=()=>loadFiles().catch(e=>el("apcFileStatus").textContent=e.message);
  el("apcEnableNotifications").onclick=async()=>{try{if(!("Notification" in window))throw new Error("Notifications are not supported in this browser.");const p=await Notification.requestPermission();el("apcReminderStatus").textContent=p==="granted"?"Notifications enabled while AnywherePC is running.":"Notification permission was not granted.";}catch(e){el("apcReminderStatus").textContent=e.message;}};
  el("apcSaveReminder").onclick=async()=>{
    const button=el("apcSaveReminder");button.disabled=true;
    try{
      const title=el("apcReminderTitle").value.trim(),when=el("apcReminderWhen").value,at=new Date(when);
      if(!title||!when||!Number.isFinite(at.getTime())||at.getTime()<=Date.now())throw new Error("Enter a title and a future date/time.");
      const user=await userNow(),kind=el("apcReminderType").selectedOptions[0].text,repeat=el("apcReminderRepeat").value,attached_path=el("apcReminderFile").value||null;
      const {data:created,error}=await client.from("device_sync_items").insert({user_id:user.id,item_type:"study_reminder",title,content:null,metadata:{kind,alarm_at:at.toISOString(),repeat,attached_path,completed_at:null}}).select("id").single();
      if(error)throw error;
      if(Capacitor.isNativePlatform()) await NativeStudyAlarms.schedule({id:String(created.id),title,at:at.getTime(),repeat});
      el("apcReminderTitle").value="";el("apcReminderStatus").textContent="Reminder saved and synchronised to your account. Enable notifications on each device where you want alerts.";
      await loadReminders();
    }catch(e){el("apcReminderStatus").textContent=e.message;}finally{button.disabled=false;}
  };
  Promise.all([loadFiles(),loadReminders()]).catch(e=>{el("apcFileStatus").textContent=e.message;});
  if(reminderTimer)clearInterval(reminderTimer);
  reminderTimer=setInterval(checkDueReminders,60000);
  checkDueReminders();
  window.addEventListener("beforeunload",()=>{if(reminderTimer)clearInterval(reminderTimer);},{once:true});
}
