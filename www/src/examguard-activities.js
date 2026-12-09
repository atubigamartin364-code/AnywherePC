import { createClient } from "@supabase/supabase-js";

const $ = (id) => document.getElementById(id);
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
let client, user, currentFilter = "active", rows = [], offset = 0, busy = false;
const PAGE_SIZE = 100;
const say = (message, kind = "") => { $("status").textContent = message || ""; $("status").className = "status " + kind; };
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const date = value => value ? new Date(value).toLocaleString() : "—";
const sessionId = () => $("sessionSelect").value;

async function init() {
  if (!url || !key) { say("Supabase configuration is missing. Open AnywherePC and check its connection settings.", "error"); return; }
  client = createClient(url, key, {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:window.localStorage,storageKey:"anywherepc-auth-v1"}});
  const {data:{session},error} = await client.auth.getSession();
  if (error || !session) { say("Please sign in to AnywherePC first, then reopen ExamGuard.", "error"); return; }
  const {data,error:userError} = await client.auth.getUser();
  if (userError || !data.user) { say("Your sign-in could not be verified. Please sign in again.", "error"); return; }
  user = data.user;
  await loadSessions();
}
async function loadSessions() {
  say("Loading your examination sessions…");
  const {data,error} = await client.from("examguard_sessions").select("id,title,course_code,status,starts_at").order("created_at",{ascending:false}).limit(200);
  if (error) throw error;
  $("sessionSelect").innerHTML = (data || []).map(s=>`<option value="${esc(s.id)}">${esc(s.title)} · ${esc(s.course_code || "Exam")} · ${esc(s.status)}</option>`).join("") || '<option value="">No accessible sessions</option>';
  if (data?.length) await loadActivities(true); else { $("activityList").innerHTML='<div class="empty">No examination sessions are available to this account yet.</div>'; say(""); }
}
async function loadActivities(reset=false) {
  if (busy || !sessionId()) return;
  busy=true; $("refreshBtn").disabled=true;
  try {
    if (reset) { rows=[]; offset=0; $("activityList").innerHTML=""; }
    let q=client.from("examguard_events").select("id,session_id,student_id,event_type,event_result,source_app,source_url,content_type,occurred_at,evidence,activity_state,cleared_by,cleared_at,restored_by,restored_at").eq("session_id",sessionId()).order("occurred_at",{ascending:false}).range(offset,offset+PAGE_SIZE-1);
    if(currentFilter!=="all") q=q.eq("activity_state",currentFilter);
    const {data,error}=await q;
    if(error) throw error;
    const events=data||[];
    rows=reset?events:rows.concat(events);
    offset+=events.length;
    const ids=[...new Set(rows.map(e=>e.student_id))];
    let people={};
    if(ids.length){
      const {data:participants}=await client.from("examguard_participants").select("student_id,matrix_number,full_name,photo_path").eq("session_id",sessionId()).in("student_id",ids);
      for(const p of participants||[]) people[p.student_id]=p;
    }
    const imageUrls={};
    await Promise.all(rows.map(async e=>{const shot=e.evidence?.face_screen_image_path;if(shot){const {data:signed}=await client.storage.from("examguard-private").createSignedUrl(shot,900);if(signed?.signedUrl)imageUrls["event:"+e.id]=signed.signedUrl;}}));
    await Promise.all(Object.entries(people).map(async ([id,p])=>{if(p.photo_path){const {data:signed}=await client.storage.from("examguard-private").createSignedUrl(p.photo_path,900);if(signed?.signedUrl)imageUrls["student:"+id]=signed.signedUrl;}}));
    render(people,imageUrls);
    $("loadMore").disabled=events.length<PAGE_SIZE;
    say(`Showing ${rows.length} activity record(s). Original evidence is retained when an alert is cleared.`, "success");
    const {count:activeCount}=await client.from("examguard_events").select("id",{count:"exact",head:true}).eq("session_id",sessionId()).eq("activity_state","active");
    const {count:archivedCount}=await client.from("examguard_events").select("id",{count:"exact",head:true}).eq("session_id",sessionId()).eq("activity_state","archived");
    $("summary").innerHTML=`<span>Active alerts: <b>${activeCount??"—"}</b></span><span>Archived: <b>${archivedCount??"—"}</b></span><span>Loaded: <b>${rows.length}</b></span>`;
  } catch(e) { say("Could not load activities: "+(e.message||e),"error"); }
  finally { busy=false; $("refreshBtn").disabled=false; }
}
function render(people={},imageUrls={}) {
  if(!rows.length){$("activityList").innerHTML='<div class="empty">No activities in this view.</div>';return;}
  $("activityList").innerHTML=rows.map(e=>{
    const p=people[e.student_id]||{};
    const archived=e.activity_state==="archived";
    const details={result:e.event_result,app:e.source_app,url:e.source_url,content_type:e.content_type,evidence:e.evidence,cleared_at:e.cleared_at,restored_at:e.restored_at};
    return `<article class="activity"><div><h3><input type="checkbox" class="pick" value="${e.id}" aria-label="Select activity"> ${esc(e.event_type)} <span class="badge ${archived?"archived":""}">${archived?"Archived":"Active"}</span></h3><div class="meta"><b>${esc(p.matrix_number||"Matrix unavailable")} · ${esc(p.full_name||"Student")}</b><br>${esc(date(e.occurred_at))} · ${esc(e.event_result)}<br>${esc(e.source_app||"App not identified")}${e.source_url?" · "+esc(e.source_url):""}</div>${imageUrls["student:"+e.student_id]?`<img src="${esc(imageUrls["student:"+e.student_id])}" alt="Student profile" style="width:54px;height:54px;object-fit:cover;border-radius:50%;margin-top:8px">`:""}${imageUrls["event:"+e.id]?`<div><b>Face + screen evidence</b><br><img src="${esc(imageUrls["event:"+e.id])}" alt="Timestamped face and screen evidence" style="width:min(100%,520px);border-radius:10px;margin-top:8px;border:1px solid #dce4ee"></div>`:""}<details><summary>View event evidence and audit details</summary><pre class="evidence">${esc(JSON.stringify(details,null,2))}</pre></details></div><div class="row-actions">${archived?`<button class="secondary" data-restore="${e.id}">Restore</button>`:`<button class="danger" data-clear="${e.id}">Clear activity</button>`}</div></article>`;
  }).join("");
}
function selectedIds(){return [...document.querySelectorAll(".pick:checked")].map(x=>Number(x.value));}
async function archive(ids=null){
  if(!sessionId())return;
  const message=ids?.length?`Clear ${ids.length} selected activity record(s) from the active dashboard?`:"Clear ALL active activities for this examination from the dashboard?";
  if(!confirm(message+" Original evidence will remain in the audit history."))return;
  say("Archiving activities…");
  let q=client.from("examguard_events").update({activity_state:"archived"}).eq("session_id",sessionId()).eq("activity_state","active");
  if(ids?.length)q=q.in("id",ids);
  const {data,error}=await q.select("id");
  if(error){say("Could not clear activities: "+error.message,"error");return;}
  if(!data?.length){say("No activities were cleared. Check that you are an authorised monitor for this session.","error");return;}
  await loadActivities(true);
}
async function restore(ids){
  if(!ids.length){say("Select at least one archived activity to restore.","error");return;}
  const {data,error}=await client.from("examguard_events").update({activity_state:"active"}).eq("session_id",sessionId()).eq("activity_state","archived").in("id",ids).select("id");
  if(error){say("Could not restore activities: "+error.message,"error");return;}
  if(!data?.length){say("No activities were restored. Check that you are an authorised monitor for this session.","error");return;}
  await loadActivities(true);
}
$("sessionSelect").addEventListener("change",()=>loadActivities(true));
$("refreshBtn").addEventListener("click",()=>loadActivities(true));
$("loadMore").addEventListener("click",()=>loadActivities(false));
$("clearSelected").addEventListener("click",()=>{const ids=selectedIds();if(!ids.length){say("Select one or more active activities first.","error");return;}archive(ids);});
$("clearAll").addEventListener("click",()=>archive());
$("restoreSelected").addEventListener("click",()=>restore(selectedIds()));
document.querySelectorAll("[data-filter]").forEach(b=>b.addEventListener("click",()=>{currentFilter=b.dataset.filter;document.querySelectorAll("[data-filter]").forEach(x=>x.classList.toggle("active",x===b));loadActivities(true);}));
$("activityList").addEventListener("click",e=>{const clear=e.target.closest("[data-clear]"),restoreBtn=e.target.closest("[data-restore]");if(clear)archive([Number(clear.dataset.clear)]);if(restoreBtn)restore([Number(restoreBtn.dataset.restore)]);});
init().catch(e=>say("ExamGuard could not start: "+(e.message||e),"error"));
