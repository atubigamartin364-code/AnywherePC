import { createClient } from "@supabase/supabase-js";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { recognizeAnswerScript, parseNumberedAnswers, normalizedAnswer, scoreAgainstRubric } from "./examguard-scan.js";
const $=id=>document.getElementById(id),url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY;
const UsageHistory=registerPlugin("UsageHistory");
let db,user,selectedSession=null,participant=null,questions=[],capture=null,usageTimer=null,sessionTimer=null,locationWatch=null,liveChannel=null,portalMessageChannel=null,lastUsageEvent=0,sessionStart=0,participantOffset=0,participantRows=[];
const say=(id,msg,kind="")=>{$(id).textContent=msg||"";$(id).className="status "+kind};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const now=()=>new Date().toISOString();
const date=v=>v?new Date(v).toLocaleString():"—";
const localInput=d=>{const x=new Date(d.getTime()-d.getTimezoneOffset()*60000);return x.toISOString().slice(0,19);};
function initTimeInputs(){const start=$("startTime"),end=$("endTime");if(!start||!end)return;const a=new Date(Date.now()+2*60000),b=new Date(a.getTime()+60*60000);start.value=localInput(a);end.value=localInput(b);start.step="1";end.step="1";}
function tab(which){$("lecturerPanel").classList.toggle("hidden",which!=="lecturer");$("studentPanel").classList.toggle("hidden",which!=="student");document.querySelectorAll("[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===which));}
document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>tab(b.dataset.tab)));
async function init(){
 if(!url||!key){say("globalStatus","Supabase configuration is missing. Open AnywherePC and check its connection settings.","error");return;}
 db=createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:window.localStorage,storageKey:"anywherepc-auth-v1"}});
 const {data:{session},error}=await db.auth.getSession();
 if(error||!session){say("globalStatus","Sign in to AnywherePC before opening ExamGuard.","error");return;}
 const {data,error:uerr}=await db.auth.getUser();if(uerr||!data.user){say("globalStatus","Could not verify your account. Sign in again.","error");return;}user=data.user;
 portalMessageChannel=db.channel("examguard-portal-messages-"+user.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"examguard_student_messages",filter:"student_id=eq."+user.id},()=>loadStudentMessages()).subscribe();
 say("globalStatus","Signed in as "+(user.email||user.id),"success");initTimeInputs();await Promise.all([loadSessions(),loadStudentPortal(),loadStudentMessages()]);
}
async function loadSessions(){
 const {data,error}=await db.from("examguard_sessions").select("id,title,course_code,session_code,status,starts_at,ends_at,alarm_enabled,location_enabled,institution").order("created_at",{ascending:false}).limit(100);
 if(error){say("globalStatus","Could not load examinations: "+error.message,"error");return;}
 $("sessionSelect").innerHTML='<option value="">Select an examination</option>'+(data||[]).map(s=>'<option value="'+esc(s.id)+'">'+esc(s.title)+" · "+esc(s.course_code||"Exam")+" · "+esc(s.status)+'</option>').join("");
 window.examSessions=data||[];
}
function parseQuestions(v){return v.split(/^\s*---\s*$/m).map(x=>x.trim()).filter(Boolean);}
async function createSession(){
 const title=$("title").value.trim(),course=$("course").value.trim(),institution=$("institution").value.trim(),parts=parseQuestions($("questions").value),questionMarks=Number($("questionMarks").value);
 const startAt=new Date($("startTime").value),endAt=new Date($("endTime").value),duration=endAt.getTime()-startAt.getTime();
 if(!title||!parts.length){say("createStatus","Enter an examination title and at least one question.","error");return;}
 if(!Number.isFinite(questionMarks)||questionMarks<=0||questionMarks>100000){say("createStatus","Enter a valid maximum mark for each question.","error");return;}
 if(!Number.isFinite(startAt.getTime())||!Number.isFinite(endAt.getTime())||duration<5000||duration>73*60*60*1000){say("createStatus","Choose valid start and end times. Duration must be from 5 seconds to 73 hours.","error");return;}
 const keyLines=$("answerKey").value.split(/\r?\n/);
 if(keyLines.slice(parts.length).some(x=>x.trim())){say("createStatus","The answer key has more lines than the number of questions. Use one line per question; leave subjective questions blank.","error");return;}
 $("createSession").disabled=true;
 try{
  const payload={lecturer_id:user.id,title,course_code:course||null,institution:institution||null,question_text:parts.join("\n\n"),starts_at:startAt.toISOString(),ends_at:endAt.toISOString(),status:startAt.getTime()<=Date.now()?"active":"draft",alarm_enabled:$("alarm").checked,alarm_sound_enabled:$("sound").checked,alarm_vibration_enabled:$("vibration").checked,location_enabled:$("location").checked};
  const {data:s,error}=await db.from("examguard_sessions").insert(payload).select("*").single();if(error)throw error;
  const qs=parts.map((question,i)=>{const accepted=(keyLines[i]||"").split("|").map(x=>x.trim()).filter(Boolean);return {session_id:s.id,question_number:i+1,question_text:question,max_marks:questionMarks,auto_mark:accepted.length>0,accepted_answers:accepted,auto_feedback:accepted.length?"Automatically marked using the lecturer's answer key.":null};});
  const {error:qerr}=await db.from("examguard_questions").insert(qs);if(qerr)throw qerr;
  say("createStatus","Examination created. Session code: "+s.session_code+". Starts: "+date(s.starts_at)+". Ends: "+date(s.ends_at)+". "+(s.status==="active"?"It is now active.":"It will activate automatically at the scheduled start time."),"success");
  await loadSessions();$("sessionSelect").value=s.id;await selectSession();
 }catch(e){say("createStatus",e.message||String(e),"error");}
 finally{$("createSession").disabled=false;}
}
async function selectSession(){
 const id=$("sessionSelect").value;selectedSession=(window.examSessions||[]).find(s=>s.id===id)||null;
 if(!selectedSession){$("sessionDetails").textContent="Select an examination to manage it.";return;}
 const s=selectedSession;
 $("sessionDetails").innerHTML='<div class="session"><h3>'+esc(s.title)+'</h3><div class="code">'+esc(s.session_code)+'</div><p>'+esc(s.course_code||"")+' · '+esc(s.institution||"")+'</p><p>Status: <b>'+esc(s.status)+'</b> · Starts: '+esc(date(s.starts_at))+' · Ends: '+esc(date(s.ends_at))+'</p><div class="row"><button data-state="active">Activate now</button><button data-state="paused" class="secondary">Pause</button><button data-state="ended" class="danger">End and finalize</button></div></div>';
 $("sessionDetails").querySelectorAll("[data-state]").forEach(b=>b.addEventListener("click",()=>setSessionState(b.dataset.state)));
 await loadParticipants();await Promise.all([loadRosterCount(),loadMonitors(),loadEvents(),loadMarkingStudents(),loadStudentRequests(),loadQuestionBank()]);
 subscribeLiveEvents();
}
async function setSessionState(status){
 if(!selectedSession)return;
 if(status==="active"){const start=new Date(selectedSession.starts_at).getTime(),end=new Date(selectedSession.ends_at).getTime();if(Date.now()<start||Date.now()>=end){say("globalStatus","This examination can only be activated between its scheduled start and end times.","error");return;}}
 if(status==="ended"&&!confirm("End this examination now? All saved drafts will be submitted and the lecturer answer key will be applied."))return;
 const patch={status};
 const {error}=await db.from("examguard_sessions").update(patch).eq("id",selectedSession.id);
 if(error){say("globalStatus",error.message,"error");return;}
 if(status==="ended")say("globalStatus","End requested. ExamGuard will finalize submissions and publish available results automatically.","success");
 if(status==="ended"&&participant?.session_id===selectedSession.id)await stopStudentMonitoring();
 await loadSessions();$("sessionSelect").value=selectedSession.id;await selectSession();
}
async function readRoster(){
 const file=$("rosterFile").files[0];if(file)return await file.text();return $("rosterText").value.trim();
}
function csvRows(text){
 const lines=text.split(/\r?\n/).filter(x=>x.trim());if(lines.length<1)return [];
 const parseLine=line=>{const out=[];let cur="",quote=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'){if(quote&&line[i+1]==='"'){cur+='"';i++;}else quote=!quote;}else if(ch===","&&!quote){out.push(cur.trim());cur="";}else cur+=ch;}out.push(cur.trim());return out;};
 const parsed=lines.map(parseLine),first=parsed[0].map(x=>x.toLowerCase());
 const hasHeader=first.includes("matrix_number")||first.includes("matrix number")||first.includes("full_name")||first.includes("full name");
 const data=hasHeader?parsed.slice(1):parsed;
 return data.map(r=>({matrix_number:r[0],full_name:r[1]})).filter(r=>r.matrix_number&&r.full_name);
}
async function importRoster(){
 if(!selectedSession){say("rosterStatus","Select an examination first.","error");return;}
 try{const raw=await readRoster(),rows=csvRows(raw);if(!rows.length)throw new Error("No valid matrix number/full name rows found.");
 const clean=rows.map(r=>({session_id:selectedSession.id,matrix_number:r.matrix_number.trim(),full_name:r.full_name.trim()}));
 for(let i=0;i<clean.length;i+=200){const {error}=await db.from("examguard_roster").upsert(clean.slice(i,i+200),{onConflict:"session_id,matrix_number"});if(error)throw error;}
 say("rosterStatus","Imported "+clean.length+" roster entries in batches.","success");await loadRosterCount();
 }catch(e){say("rosterStatus",e.message||String(e),"error");}
}
async function loadRosterCount(){if(!selectedSession)return;const {count,error}=await db.from("examguard_roster").select("id",{count:"exact",head:true}).eq("session_id",selectedSession.id);if(error){say("rosterStatus",error.message,"error");return;}say("rosterStatus","Roster entries: "+(count??0));}
async function loadMonitors(){
 if(!selectedSession)return;const {data,error}=await db.from("examguard_monitors").select("user_id,monitor_role,created_at").eq("session_id",selectedSession.id);
 if(error){$("monitorList").textContent=error.message;return;}
 $("monitorList").innerHTML=(data||[]).map(m=>'<div class="small">'+esc(m.monitor_role)+' · '+esc(m.user_id)+'</div>').join("")||'<p class="small">No monitors assigned.</p>';
}
async function addMonitor(){
 if(!selectedSession){say("monitorStatus","Select an examination.","error");return;}
 const id=$("taUserId").value.trim();if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)){say("monitorStatus","Enter a valid Supabase user UUID.","error");return;}
 const {error}=await db.from("examguard_monitors").insert({session_id:selectedSession.id,user_id:id,monitor_role:$("taRole").value,assigned_by:user.id});
 if(error){say("monitorStatus",error.message,"error");return;}say("monitorStatus","Monitor assigned.","success");$("taUserId").value="";await loadMonitors();
}
async function loadParticipants(reset=true){
 if(!selectedSession)return;
 if(reset){participantOffset=0;participantRows=[];}
 const {data,error}=await db.from("examguard_participants").select("id,student_id,matrix_number,full_name,photo_path,status,joined_at,last_seen_at").eq("session_id",selectedSession.id).order("joined_at",{ascending:true}).range(participantOffset,participantOffset+99);
 if(error){$("participants").textContent=error.message;return;}
 const page=data||[];participantRows=participantRows.concat(page);participantOffset+=page.length;
 $("participants").innerHTML=participantRows.length?participantRows.map(p=>'<div class="participant" data-person="'+esc(p.student_id)+'"><img class="avatar" src="" alt="Student photo"><div><b>'+esc(p.matrix_number)+' · '+esc(p.full_name)+'</b><div class="small">'+esc(p.status)+' · Last seen '+esc(date(p.last_seen_at))+'</div></div></div>').join(''):'<p class="muted">No students have joined this examination.</p>';
 await Promise.all(participantRows.filter(p=>p.photo_path).map(async p=>{const {data:signed}=await db.storage.from("examguard-private").createSignedUrl(p.photo_path,1800);const img=$("participants").querySelector('[data-person="'+p.student_id+'"] img');if(img&&signed?.signedUrl)img.src=signed.signedUrl;}));
 $("moreParticipants").disabled=page.length<100;
}
function subscribeLiveEvents(){
 if(liveChannel){db.removeChannel(liveChannel);liveChannel=null;}
 if(!selectedSession)return;
 liveChannel=db.channel("examguard-live-"+selectedSession.id)
  .on("postgres_changes",{event:"INSERT",schema:"public",table:"examguard_events",filter:"session_id=eq."+selectedSession.id},payload=>{
    loadEvents();
    if(document.visibilityState==="visible"&&navigator.vibrate)navigator.vibrate(70);
  })
  .on("postgres_changes",{event:"INSERT",schema:"public",table:"examguard_participants",filter:"session_id=eq."+selectedSession.id},()=>loadParticipants(true))
  .on("postgres_changes",{event:"*",schema:"public",table:"examguard_answers",filter:"session_id=eq."+selectedSession.id},()=>{if(participant?.session_id===selectedSession.id)loadStudentAnswers();if($("markingStudent")&&$("markingStudent").value)loadMarking();})
  .on("postgres_changes",{event:"*",schema:"public",table:"examguard_student_requests",filter:"session_id=eq."+selectedSession.id},()=>{loadStudentRequests();loadMyStudentRequests();})
  .on("postgres_changes",{event:"INSERT",schema:"public",table:"examguard_question_bank",filter:"session_id=eq."+selectedSession.id},()=>loadQuestionBank())
  .on("postgres_changes",{event:"INSERT",schema:"public",table:"examguard_student_messages",filter:"student_id=eq."+user.id},()=>loadStudentMessages())
  .subscribe();
}
async function loadEvents(){
 if(!selectedSession)return;const {data,error}=await db.from("examguard_events").select("id,student_id,event_type,event_result,source_app,occurred_at,evidence,activity_state").eq("session_id",selectedSession.id).order("occurred_at",{ascending:false}).limit(30);
 if(error){$("recentEvents").textContent=error.message;return;}
 $("recentEvents").innerHTML=(data||[]).map(e=>'<div class="event"><b>'+esc(e.event_type)+'</b> · '+esc(e.event_result)+' · '+esc(date(e.occurred_at))+'<br>'+esc(e.source_app||"")+' <span class="pill '+(e.activity_state==="archived"?"":"warn")+'">'+esc(e.activity_state)+'</span></div>').join("")||'<p class="muted">No events recorded yet.</p>';
}
const studentPromptLabels={
 go_out:"🚶 I want to go out",
 take_item:"📚 I want to take something from my friend",
 give_item:"🎁 I want to give out something",
 ask_question:"❓ I want to ask a question",
 start_exam:"▶️ Can we start?",
 submit_exam:"📨 Can I submit?",
 need_guidance:"🙋 Please, I need your guidance"
};
async function sendStudentPrompt(key){
 if(!participant||!selectedSession){say("studentPromptStatus","Join an examination before sending a request.","error");return;}
 const label=studentPromptLabels[key];if(!label)return;
 const detail=$("studentRequestText").value.trim();
 if(key==="ask_question"&&!detail){say("studentPromptStatus","Type your question in the details box, then tap “I want to ask a question” again.","error");$("studentRequestText").focus();return;}
 try{
  const {error}=await db.from("examguard_student_requests").insert({session_id:participant.session_id,student_id:user.id,prompt_key:key,prompt_label:label,custom_text:detail||null});
  if(error)throw error;
  $("studentRequestText").value="";
  say("studentPromptStatus","Your request has been sent to the lecturer/monitor. You will see their decision here.","success");
  await loadMyStudentRequests();
 }catch(e){say("studentPromptStatus",e.message||String(e),"error");}
}
async function loadMyStudentRequests(){
 if(!participant||!$("myStudentRequests"))return;
 const {data,error}=await db.from("examguard_student_requests").select("id,prompt_label,custom_text,status,lecturer_response,created_at,reviewed_at").eq("session_id",participant.session_id).eq("student_id",user.id).order("created_at",{ascending:false}).limit(30);
 if(error){$("myStudentRequests").textContent=error.message;return;}
 $("myStudentRequests").innerHTML=(data||[]).map(r=>'<div class="event"><b>'+esc(r.prompt_label)+'</b> · <span class="pill '+(r.status==="declined"?"bad":r.status==="pending"?"warn":"")+'">'+esc(r.status)+'</span>'+(r.custom_text?'<p>'+esc(r.custom_text)+'</p>':'')+(r.lecturer_response?'<p><b>Lecturer:</b> '+esc(r.lecturer_response)+'</p>':'')+'<div class="small">'+esc(date(r.created_at))+'</div></div>').join("")||'<p class="muted">You have not sent any requests yet.</p>';
}
async function loadStudentRequests(){
 if(!selectedSession||!$("studentRequestQueue"))return;
 const {data,error}=await db.from("examguard_student_requests").select("id,student_id,prompt_key,prompt_label,custom_text,status,lecturer_response,created_at").eq("session_id",selectedSession.id).order("created_at",{ascending:false}).limit(100);
 if(error){$("studentRequestQueue").textContent=error.message;return;}
 const people=Object.fromEntries((participantRows||[]).map(p=>[p.student_id,p.matrix_number+" · "+p.full_name]));
 $("studentRequestQueue").innerHTML=(data||[]).map(r=>'<div class="question"><b>'+esc(people[r.student_id]||r.student_id)+'</b><div>'+esc(r.prompt_label)+' · <span class="pill '+(r.status==="pending"?"warn":r.status==="declined"?"bad":"")+'">'+esc(r.status)+'</span></div>'+(r.custom_text?'<p>'+esc(r.custom_text)+'</p>':'')+(r.lecturer_response?'<p><b>Response:</b> '+esc(r.lecturer_response)+'</p>':'')+(r.status==="pending"?'<label>Optional response to student</label><input data-request-response="'+esc(r.id)+'" placeholder="Add guidance or a short explanation"><div class="activityActions"><button data-review-request="'+esc(r.id)+'" data-decision="accepted">Accept</button><button class="danger" data-review-request="'+esc(r.id)+'" data-decision="declined">Decline</button></div>':'')+'<div class="small">'+esc(date(r.created_at))+'</div></div>').join("")||'<p class="muted">No student requests yet.</p>';
 $("studentRequestQueue").querySelectorAll("[data-review-request]").forEach(b=>b.addEventListener("click",()=>reviewStudentRequest(b.dataset.reviewRequest,b.dataset.decision)));
}
async function reviewStudentRequest(id,decision){
 try{
  const {data:req,error:readError}=await db.from("examguard_student_requests").select("id,session_id,student_id,prompt_key").eq("id",id).single();if(readError)throw readError;
  const response=$("studentRequestQueue").querySelector('[data-request-response="'+id+'"]')?.value.trim()||null;
  const {error}=await db.from("examguard_student_requests").update({status:decision,lecturer_response:response,reviewed_by:user.id,reviewed_at:now()}).eq("id",id);if(error)throw error;
  if(decision==="accepted"&&req.prompt_key==="submit_exam"){
   const {error:submitError}=await db.from("examguard_answers").update({answer_status:"submitted",submitted_at:now()}).eq("session_id",req.session_id).eq("student_id",req.student_id).eq("answer_status","draft");
   if(submitError)throw submitError;
  }
  if(decision==="accepted"&&req.prompt_key==="start_exam"){
   const {data:s}=await db.from("examguard_sessions").select("status,starts_at,ends_at").eq("id",req.session_id).single();
   if(["draft","paused"].includes(s?.status)&&Date.now()>=new Date(s.starts_at).getTime()&&Date.now()<new Date(s.ends_at).getTime()){
    const {error:startError}=await db.from("examguard_sessions").update({status:"active"}).eq("id",req.session_id);if(startError)throw startError;
   }
  }
  say("globalStatus",decision==="accepted"?"Student request accepted.":"Student request declined.","success");
  await Promise.all([loadStudentRequests(),loadMyStudentRequests(),loadMarkingStudents()]);
 }catch(e){say("globalStatus","Could not review student request: "+(e.message||String(e)),"error");}
}
async function loadQuestionBank(){
 if(!selectedSession||!$("questionBank"))return;
 const {data,error}=await db.from("examguard_question_bank").select("id,question_text,review_status,created_at,source_student_id").eq("session_id",selectedSession.id).order("created_at",{ascending:false}).limit(100);
 if(error){$("questionBank").textContent=error.message;return;}
 $("questionBank").innerHTML=(data||[]).map(q=>'<div class="event"><b>'+esc(q.question_text)+'</b><div class="small">Collected '+esc(date(q.created_at))+' · '+esc(q.review_status)+'</div></div>').join("")||'<p class="muted">No student questions collected yet. Questions submitted through “I want to ask a question” will appear here for future use.</p>';
}
async function loadStudentMessages(){
 if(!user||!$("studentMessages"))return;
 const {data,error}=await db.from("examguard_student_messages").select("message_type,body,created_at").eq("student_id",user.id).order("created_at",{ascending:false}).limit(50);
 if(error){$("studentMessages").textContent=error.message;return;}
 $("studentMessages").innerHTML=(data||[]).map(m=>'<div class="event"><b>'+(m.message_type==="encouragement"?"🌟 Exam completed":"📣 Lecturer notice")+'</b><p>'+esc(m.body)+'</p><div class="small">'+esc(date(m.created_at))+'</div></div>').join("")||'<p class="muted">No messages yet. A friendly message will arrive here when you complete an examination.</p>';
}
async function exportReport(){
 if(!selectedSession){say("globalStatus","Select an examination to export.","error");return;}
 const fetchAll=async builder=>{let all=[],from=0;while(true){const {data,error}=await builder.range(from,from+999);if(error)throw error;all=all.concat(data||[]);if(!data||data.length<1000)break;from+=1000;}return all;};
 let ps,ev,qv,qs,answers;try{[ps,ev,qv,qs,answers]=await Promise.all([
 fetchAll(db.from("examguard_participants").select("student_id,matrix_number,full_name,status,joined_at,last_seen_at").eq("session_id",selectedSession.id)),
 fetchAll(db.from("examguard_events").select("student_id,event_type,event_result,source_app,source_url,content_type,occurred_at,activity_state,evidence").eq("session_id",selectedSession.id).order("occurred_at")),
 fetchAll(db.from("examguard_question_views").select("student_id,question_id,open_count,first_opened_at,last_opened_at").eq("session_id",selectedSession.id)),
 fetchAll(db.from("examguard_questions").select("id,question_number,max_marks").eq("session_id",selectedSession.id)),
 fetchAll(db.from("examguard_answers").select("student_id,question_id,answer_text,answer_status,submitted_at,marks_awarded,feedback,marked_at").eq("session_id",selectedSession.id))
 ]);}catch(e){say("globalStatus","Report error: "+e.message,"error");return;}
 const names=Object.fromEntries(ps.map(p=>[p.student_id,p.matrix_number+" "+p.full_name]));
 const records=ev.map(e=>[names[e.student_id]||e.student_id,e.event_type,e.event_result,e.source_app,e.source_url,e.content_type,e.occurred_at,e.activity_state,JSON.stringify(e.evidence)]);
 const qnum=Object.fromEntries(qs.map(q=>[q.id,q.question_number]));
 const viewRows=qv.map(v=>[names[v.student_id]||v.student_id,"question_opened","observed","Question "+(qnum[v.question_id]||""),"","",v.last_opened_at,"count="+v.open_count,""]);
 const answerRows=answers.map(a=>[names[a.student_id]||a.student_id,"Question "+(qnum[a.question_id]||""),a.answer_status,"", "", "text",a.submitted_at||"",a.marks_awarded===null?"Not marked":a.marks_awarded+" / "+(qs.find(q=>q.id===a.question_id)?.max_marks??10),JSON.stringify({answer:a.answer_text,feedback:a.feedback,marked_at:a.marked_at})]);
 const rows=[["Student","Activity / Question","Result / Answer status","Application / Question","URL","Content type","Timestamp","Marks / Count","Answer / Evidence"],...records,...viewRows,...answerRows];
 const csv=rows.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
 const blob=new Blob([csv],{type:"text/csv;charset=utf-8"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="ExamGuard-"+selectedSession.session_code+"-report.csv";a.click();URL.revokeObjectURL(a.href);
}
async function uploadProfilePhoto(file){
 if(!file)throw new Error("A profile photo is required.");
 if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw new Error("Use a JPG, PNG or WebP photo.");
 if(file.size>5*1024*1024)throw new Error("Photo must be smaller than 5 MB.");
 const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
 const path="profiles/"+user.id+"/"+Date.now()+"."+ext;
 const {error}=await db.storage.from("examguard-private").upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;return path;
}
function subscribeStudentAnswerUpdates(){
 if(liveChannel){db.removeChannel(liveChannel);liveChannel=null;}
 liveChannel=db.channel("examguard-student-grades-"+selectedSession.id+"-"+user.id)
 .on("postgres_changes",{event:"*",schema:"public",table:"examguard_answers",filter:"session_id=eq."+selectedSession.id},payload=>{
  const row=payload.new||payload.old;if(row?.student_id===user.id)loadStudentAnswers();
 })
 .on("postgres_changes",{event:"*",schema:"public",table:"examguard_results",filter:"student_id=eq."+user.id},()=>loadStudentPortal())
 .subscribe();
}
async function loadStudentPortal(){
 if(!db||!user||!$("studentResults"))return;
 const {data:rows,error}=await db.from("examguard_results").select("session_id,total_awarded,total_possible,result_status,published_at,updated_at").eq("student_id",user.id).order("published_at",{ascending:false}).limit(100);
 if(error){$("studentResults").textContent="Results will appear here when your lecturer closes an examination.";return;}
 if(!rows?.length){$("studentResults").innerHTML='<p class="muted">No examination results have been published to your portal yet.</p>';return;}
 const ids=[...new Set(rows.map(r=>r.session_id))],{data:sessions}=await db.from("examguard_sessions").select("id,title,course_code,institution,ends_at").in("id",ids),byId=Object.fromEntries((sessions||[]).map(s=>[s.id,s]));
 $("studentResults").innerHTML=rows.map(r=>{const s=byId[r.session_id]||{};return '<div class="question"><b>'+esc(s.title||"Examination")+'</b><div class="small">'+esc(s.course_code||"")+' · '+esc(s.institution||"")+' · '+esc(date(s.ends_at||r.published_at))+'</div><p><b>'+esc(r.total_awarded)+' / '+esc(r.total_possible)+' marks</b> · <span class="pill '+(r.result_status==="final"?"":"warn")+'">'+(r.result_status==="final"?"Final result":"Provisional · lecturer marking pending")+'</span></p><button class="secondary" data-result-details="'+esc(r.session_id)+'">View marked answers</button><div id="result-detail-'+esc(r.session_id)+'" class="small"></div></div>';}).join("");
 $("studentResults").querySelectorAll("[data-result-details]").forEach(btn=>btn.addEventListener("click",async()=>{const sid=btn.dataset.resultDetails,box=$("result-detail-"+sid);const [ar,qr]=await Promise.all([db.from("examguard_answers").select("question_id,answer_text,marks_awarded,feedback,answer_status").eq("session_id",sid).eq("student_id",user.id),db.from("examguard_questions").select("id,question_number,question_text,max_marks").eq("session_id",sid).order("question_number")]);if(ar.error||qr.error){box.textContent=(ar.error||qr.error).message;return;}const amap=Object.fromEntries((ar.data||[]).map(a=>[a.question_id,a]));box.innerHTML=(qr.data||[]).map(q=>{const ans=amap[q.id];return '<div class="question"><b>Question '+q.question_number+'</b><p>'+esc(q.question_text)+'</p><div>Your answer: '+esc(ans?.answer_text||"No answer")+'</div><div>Marks: '+(ans?.marks_awarded===null||ans?.marks_awarded===undefined?"Pending lecturer marking":esc(ans.marks_awarded)+" / "+esc(q.max_marks))+'</div><div>Feedback: '+esc(ans?.feedback||"—")+'</div></div>';}).join("");}));
}
async function exportFullRecords(share=false){
 if(!selectedSession){say("globalStatus","Select an examination first.","error");return;}
 const fetchAll=async builder=>{let all=[],from=0;while(true){const {data,error}=await builder.range(from,from+999);if(error)throw error;all=all.concat(data||[]);if(!data||data.length<1000)break;from+=1000;}return all;};
 try{
  const sid=selectedSession.id,[questions,roster,participants,answers,events,views,results,requests,questionBank,messages]=await Promise.all([
   fetchAll(db.from("examguard_questions").select("id,question_number,question_text,max_marks").eq("session_id",sid)),
   fetchAll(db.from("examguard_roster").select("matrix_number,full_name").eq("session_id",sid)),
   fetchAll(db.from("examguard_participants").select("student_id,matrix_number,full_name,status,joined_at,last_seen_at").eq("session_id",sid)),
   fetchAll(db.from("examguard_answers").select("student_id,question_id,answer_text,answer_status,submitted_at,marks_awarded,feedback,marked_at").eq("session_id",sid)),
   fetchAll(db.from("examguard_events").select("student_id,event_type,event_result,source_app,source_url,content_type,occurred_at,activity_state,evidence").eq("session_id",sid).order("occurred_at")),
   fetchAll(db.from("examguard_question_views").select("student_id,question_id,open_count,first_opened_at,last_opened_at").eq("session_id",sid)),
   fetchAll(db.from("examguard_results").select("student_id,total_awarded,total_possible,result_status,published_at,updated_at").eq("session_id",sid)),
   fetchAll(db.from("examguard_student_requests").select("student_id,prompt_key,prompt_label,custom_text,status,lecturer_response,created_at,reviewed_at").eq("session_id",sid)),
   fetchAll(db.from("examguard_question_bank").select("source_student_id,question_text,review_status,created_at").eq("session_id",sid)),
   fetchAll(db.from("examguard_student_messages").select("student_id,message_type,body,created_at,read_at").eq("session_id",sid))
  ]);
  const backup={format:"ExamGuard-export-v2",exported_at:now(),session:{...selectedSession},questions,roster,participants,answers,events,question_views:views,results,student_requests:requests,question_bank:questionBank,student_messages:messages};
  const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"}),file=new File([blob],"ExamGuard-"+selectedSession.session_code+"-complete-records.json",{type:"application/json"});
  if(share&&navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({title:"ExamGuard examination records",text:"Complete examination backup and results",files:[file]});say("globalStatus","Backup shared to the destination selected in your device/browser share sheet.","success");}
  else{const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);say("globalStatus",share?"This browser cannot share files directly. The complete JSON backup was downloaded; upload it to your chosen destination.":"Complete JSON backup downloaded. Save it or upload it to your preferred destination.","success");}
 }catch(e){say("globalStatus","Backup export failed: "+e.message,"error");}
}
async function joinExam(){
 const code=$("joinCode").value.trim().toUpperCase(),matrix=$("matrix").value.trim(),name=$("fullName").value.trim(),file=$("studentPhoto").files[0];
 if(!code||!matrix||!name||!file){say("joinStatus","Enter the session code, matrix number, full name and profile photo.","error");return;}
 try{
  say("joinStatus","Uploading profile photo and verifying roster…");
  const photoPath=await uploadProfilePhoto(file);
  const {data:participantId,error}=await db.rpc("examguard_join_session",{p_session_code:code,p_matrix_number:matrix,p_full_name:name,p_photo_path:photoPath,p_location_consent:$("locationConsent").checked});
  if(error)throw error;
  const {data:sessions,error:sErr}=await db.from("examguard_sessions").select("*").eq("session_code",code).limit(1).single();if(sErr)throw sErr;
  participant={id:participantId,session_id:sessions.id,matrix_number:matrix,full_name:name,photo_path:photoPath};selectedSession=sessions;sessionStart=Date.now();
  $("studentExamTitle").textContent=sessions.title+" · "+(sessions.course_code||"Examination");$("studentExam").classList.remove("hidden");say("joinStatus","Identity verified. You have joined the examination.","success");
  await loadQuestions();subscribeStudentAnswerUpdates();subscribeLiveEvents();await Promise.all([loadMyStudentRequests(),loadStudentMessages()]);await recordEvent("student_joined","observed",{matrix_number:matrix});
  if(sessions.location_enabled&&$("locationConsent").checked)await startLocation();
  startUsageMonitoring();
  sessionTimer=setInterval(async()=>{const {data:s}=await db.from("examguard_sessions").select("status,ends_at").eq("id",sessions.id).maybeSingle();if(!s||s.status==="ended"){await stopStudentMonitoring();$("studentSessionState").textContent="Session ended";say("studentCaptureNotice","The examination has ended. Your answers and available results are being finalized.","success");await Promise.all([loadStudentAnswers(),loadStudentPortal(),loadMyStudentRequests(),loadStudentMessages()]);}else if(new Date(s.ends_at).getTime()<=Date.now())$("studentSessionState").textContent="Time expired · finalizing";},5000);
 }catch(e){say("joinStatus",e.message||String(e),"error");}
}
const answerTimers=new Map();
async function loadQuestions(){
 const {data,error}=await db.from("examguard_questions").select("id,question_number,question_text,max_marks").eq("session_id",selectedSession.id).order("question_number");
 if(error){$("questionList").textContent=error.message;return;}questions=data||[];
 $("questionList").innerHTML=questions.map(q=>'<div class="question"><b>Question '+q.question_number+'</b><p>'+esc(q.question_text)+'</p><span class="small">Maximum marks: '+esc(q.max_marks??10)+'</span> <button data-open-question="'+q.id+'">Open / view question</button><span class="small" id="view-'+q.id+'"></span></div>').join("")||'<p class="muted">No questions have been published.</p>';
 $("questionList").querySelectorAll("[data-open-question]").forEach(b=>b.addEventListener("click",async()=>{const {data,error}=await db.rpc("examguard_record_question_view",{p_question_id:b.dataset.openQuestion});if(error){say("answerStatus",error.message,"error");return;}$("view-"+b.dataset.openQuestion).textContent=" Viewed "+data+" time(s)";}));
 await loadStudentAnswers();
}
async function loadStudentAnswers(){
 if(!participant)return;
 const {data,error}=await db.from("examguard_answers").select("id,question_id,answer_text,answer_status,marks_awarded,feedback,marked_at").eq("session_id",selectedSession.id).eq("student_id",user.id);
 if(error){say("answerStatus","Could not load saved answers: "+error.message,"error");return;}
 const answers=Object.fromEntries((data||[]).map(a=>[a.question_id,a]));
 const earned=(data||[]).reduce((sum,a)=>sum+(a.marks_awarded===null?0:Number(a.marks_awarded)||0),0),marked=(data||[]).filter(a=>a.marks_awarded!==null).length;
 const possible=questions.reduce((sum,q)=>sum+Number(q.max_marks??10),0);
 $("studentScoreSummary").textContent="Marks released: "+earned+" / "+possible+" · "+marked+" of "+questions.length+" questions marked";
 $("studentAnswers").innerHTML=questions.map(q=>{
  const a=answers[q.id],locked=a?.answer_status==="submitted";
  return '<div class="question" data-student-question="'+q.id+'"><b>Question '+q.question_number+' · '+esc(q.max_marks??10)+' marks</b><p>'+esc(q.question_text)+'</p><textarea data-answer="'+q.id+'" '+(locked?'disabled':'')+' placeholder="Write your answer here…">'+esc(a?.answer_text||'')+'</textarea><div class="row"><span class="small" data-save-state="'+q.id+'">'+(locked?'Submitted':a?'Draft saved':'Not yet saved')+'</span><button data-submit-answer="'+q.id+'" '+(locked?'disabled':'')+'>Submit answer</button></div><div class="small">'+(a?.marks_awarded!==null&&a?.marks_awarded!==undefined?'Marks awarded: <b>'+esc(a.marks_awarded)+' / '+esc(q.max_marks??10)+'</b>':'Not yet marked')+(a?.feedback?'<br>Lecturer feedback: '+esc(a.feedback):'')+'</div></div>';
 }).join("")||'<p class="muted">No questions are available.</p>';
 $("studentAnswers").querySelectorAll("[data-answer]").forEach(el=>el.addEventListener("input",()=>{
  const qid=el.dataset.answer;if(answerTimers.has(qid))clearTimeout(answerTimers.get(qid));
  $("studentAnswers").querySelector('[data-save-state="'+qid+'"]').textContent="Saving draft…";
  answerTimers.set(qid,setTimeout(()=>saveStudentAnswer(qid,false),750));
 }));
 $("studentAnswers").querySelectorAll("[data-submit-answer]").forEach(btn=>btn.addEventListener("click",async()=>{
  const qid=btn.dataset.submitAnswer;if(!confirm("Submit this answer? You will not be able to edit it afterwards."))return;
  if(answerTimers.has(qid))clearTimeout(answerTimers.get(qid));
  await saveStudentAnswer(qid,true);
 }));
}
async function saveStudentAnswer(questionId,submit){
 const el=$("studentAnswers").querySelector('[data-answer="'+questionId+'"]');if(!el||!participant)return false;
 const q=questions.find(x=>x.id===questionId);if(!q)return false;
 const payload={session_id:selectedSession.id,question_id:questionId,student_id:user.id,answer_text:el.value,answer_status:submit?"submitted":"draft"};
 const {error}=await db.from("examguard_answers").upsert(payload,{onConflict:"question_id,student_id"});
 if(error){say("answerStatus","Answer save failed: "+error.message,"error");return false;}
 const state=$("studentAnswers").querySelector('[data-save-state="'+questionId+'"]');if(state)state.textContent=submit?"Submitted successfully":"Draft saved";
 if(submit){el.disabled=true;const btn=$("studentAnswers").querySelector('[data-submit-answer="'+questionId+'"]');if(btn)btn.disabled=true;await recordEvent("answer_submitted","observed",{question_number:q.question_number});}
 return true;
}
async function flushPendingStudentAnswers(){
 for(const [questionId,timer] of answerTimers.entries()){
  clearTimeout(timer);answerTimers.delete(questionId);
  if(await saveStudentAnswer(questionId,false)!==true)return false;
 }
 return true;
}
async function loadMarkingStudents(){
 if(!selectedSession)return;
 const {data,error}=await db.from("examguard_participants").select("student_id,matrix_number,full_name").eq("session_id",selectedSession.id).order("matrix_number");
 if(error){say("markingStatus",error.message,"error");return;}
 const old=$("markingStudent").value;
 $("markingStudent").innerHTML='<option value="">Select a student</option>'+(data||[]).map(p=>'<option value="'+esc(p.student_id)+'">'+esc(p.matrix_number)+' · '+esc(p.full_name)+'</option>').join("");
 if(old&&data?.some(p=>p.student_id===old))$("markingStudent").value=old;
 if($("scanStudent"))$("scanStudent").innerHTML='<option value="">Select a student</option>'+(data||[]).map(p=>'<option value="'+esc(p.student_id)+'">'+esc(p.matrix_number)+' · '+esc(p.full_name)+'</option>').join("");
 await loadMarking();
}
async function loadMarking(){
 if(!selectedSession||!$("markingStudent").value){$("markingList").innerHTML='<p class="muted">Select a student to review submitted answers.</p>';return;}
 const sid=$("markingStudent").value;
 const [ar,qr]=await Promise.all([
  db.from("examguard_answers").select("id,question_id,answer_text,answer_status,marks_awarded,feedback,submitted_at").eq("session_id",selectedSession.id).eq("student_id",sid).order("last_saved_at"),
  db.from("examguard_questions").select("id,question_number,question_text,max_marks").eq("session_id",selectedSession.id).order("question_number")
 ]);
 if(ar.error||qr.error){say("markingStatus",(ar.error||qr.error).message,"error");return;}
 const answers=Object.fromEntries((ar.data||[]).map(a=>[a.question_id,a]));
 const earned=(ar.data||[]).reduce((sum,a)=>sum+(a.marks_awarded===null?0:Number(a.marks_awarded)||0),0),possible=(qr.data||[]).reduce((sum,q)=>sum+Number(q.max_marks??10),0),marked=(ar.data||[]).filter(a=>a.marks_awarded!==null).length;
 $("markingSummary").textContent="Total awarded: "+earned+" / "+possible+" · "+marked+" questions marked";
 $("markingList").innerHTML=(qr.data||[]).map(q=>{
  const a=answers[q.id];return '<div class="question"><b>Question '+q.question_number+' · Maximum '+esc(q.max_marks??10)+' marks</b><p>'+esc(q.question_text)+'</p><div class="notice">'+(a?esc(a.answer_text||"(Empty answer)"):"No answer saved yet")+'</div>'+(a?.answer_status==="submitted"?'<span class="pill">Submitted '+esc(date(a.submitted_at))+'</span>':'<span class="pill warn">Draft / not submitted</span>')+(a?'<div class="grid"><div><label>Marks awarded (0–'+esc(q.max_marks??10)+')</label><input type="number" min="0" max="'+esc(q.max_marks??10)+'" step="0.5" data-mark="'+a.id+'" value="'+(a.marks_awarded??'')+'"></div><div><label>Feedback</label><input data-feedback="'+a.id+'" value="'+esc(a.feedback||'')+'" placeholder="Optional feedback"></div></div><button data-save-mark="'+a.id+'" data-max="'+esc(q.max_marks??10)+'">Save marks</button>':'');
 }).join("")||'<p class="muted">No questions found.</p>';
 $("markingList").querySelectorAll("[data-save-mark]").forEach(btn=>btn.addEventListener("click",async()=>{
  const id=btn.dataset.saveMark,markInput=$("markingList").querySelector('[data-mark="'+id+'"]'),feedback=$("markingList").querySelector('[data-feedback="'+id+'"]');
  const value=markInput.value.trim()===""?null:Number(markInput.value),max=Number(btn.dataset.max);
  if(value!==null&&(!Number.isFinite(value)||value<0||value>max)){say("markingStatus","Marks must be between 0 and "+max+".","error");return;}
  const {error}=await db.from("examguard_answers").update({marks_awarded:value,feedback:feedback.value.trim()||null}).eq("id",id);
  if(error){say("markingStatus",error.message,"error");return;}say("markingStatus","Marks and feedback saved.","success");await loadMarking();
 }));
}
async function recognizePaperScript(){
 const file=$("answerScriptImage")?.files?.[0];if(!file){$("scanMarkStatus").textContent="Choose a clear answer-sheet image first.";return;}
 $("recognizeScript").disabled=true;$("scanProgress").textContent="Loading OCR engine on demand…";
 try{const result=await recognizeAnswerScript(file,p=>$("scanProgress").textContent="Reading image… "+p+"%");
 $("recognizedAnswers").value=result.text;$("scanProgress").textContent="OCR complete · confidence "+Math.round(result.confidence)+"% · "+result.words+" words. Check the transcription.";
 $("scanMarkStatus").textContent="OCR finished. Correct any mistakes, then analyse the answers.";
 }catch(e){$("scanProgress").textContent="OCR unavailable";$("scanMarkStatus").textContent="Could not read this image: "+(e.message||e);}
 finally{$("recognizeScript").disabled=false;}
}
async function applyScannedMarks(){
 if(!selectedSession){$("scanMarkStatus").textContent="Select an examination first.";return;}
 const studentId=$("scanStudent").value;if(!studentId){$("scanMarkStatus").textContent="Select the student whose paper you are marking.";return;}
 const answers=parseNumberedAnswers($("recognizedAnswers").value);if(!answers.size){$("scanMarkStatus").textContent="No numbered answers found. Use Q1: answer, Q2: answer, etc.";return;}
 const [{data:qs,error},{data:keyRows,error:keyError}]=await Promise.all([db.from("examguard_questions").select("id,question_number,question_text,max_marks").eq("session_id",selectedSession.id).order("question_number"),db.rpc("examguard_get_marking_key",{p_session_id:selectedSession.id})]);
 if(error||keyError){$("scanMarkStatus").textContent=(error||keyError).message;return;}
 const keyMap=new Map((keyRows||[]).map(k=>[k.question_id,k]));
 const rubric=$("theoryRubric").value.trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean).join(" ");
 const proposals=[];
 for(const q of qs||[]){
  if(!answers.has(Number(q.question_number)))continue;
  const answer=answers.get(Number(q.question_number)),max=Number(q.max_marks||10);
  const key=keyMap.get(q.id);
  if(key?.auto_mark&&Array.isArray(key.accepted_answers)&&key.accepted_answers.length){
   const norm=normalizedAnswer(answer),matched=key.accepted_answers.some(x=>normalizedAnswer(x)===norm);
   proposals.push({q,answer,marks:matched?max:0,feedback:"OCR-assisted objective comparison against lecturer's answer key. Lecturer confirmation required.",kind:"objective",matched});
  }else if(rubric){
   const score=scoreAgainstRubric(answer,rubric,max);
   proposals.push({q,answer,marks:score.proposed,feedback:"Provisional rubric keyword coverage "+Math.round(score.coverage*100)+"%; lecturer must review meaning, calculations and diagrams.",kind:"theory",matched:score.matched});
  }else proposals.push({q,answer,marks:null,feedback:"OCR transcription only. Lecturer marking required.",kind:"manual"});
 }
 if(!proposals.length){$("scanMarkStatus").textContent="No recognized answer numbers matched this examination's question numbers.";return;}
 const preview=proposals.map(p=>"Q"+p.q.question_number+": "+(p.kind==="objective"?(p.matched?"Key match":"No exact key match")+" · "+p.marks+"/"+p.q.max_marks:p.kind==="theory"?"Provisional rubric estimate · "+p.marks+"/"+p.q.max_marks:"Manual marking required")+"\n"+p.answer.slice(0,180)).join("\n\n");
 $("scanMarkStatus").textContent="Review preview:\n"+preview;
 if(!confirm("Review the OCR transcription and proposed marks shown above. Save these marks to the selected student's record? Theory marks are keyword estimates only; diagrams and calculations need human review."))return;
 $("applyScannedMarks").disabled=true;
 try{
  for(const p of proposals){
   const payload={session_id:selectedSession.id,question_id:p.q.id,student_id:studentId,answer_text:p.answer,answer_status:"submitted",marks_awarded:p.marks,feedback:p.feedback};
   const {error:saveError}=await db.from("examguard_answers").upsert(payload,{onConflict:"question_id,student_id"});
   if(saveError)throw saveError;
  }
  $("scanMarkStatus").textContent="Saved "+proposals.length+" scanned answers. Refresh marking to verify each question and check any theory, diagram or calculation manually.";
  await loadMarkingStudents();
 }catch(e){$("scanMarkStatus").textContent="Some marks could not be saved: "+(e.message||e);}
 finally{$("applyScannedMarks").disabled=false;}
}
function clearPaperScript(){
 $("answerScriptImage").value="";$("recognizedAnswers").value="";$("theoryRubric").value="";$("scanProgress").textContent="OCR is idle. No background scanning.";$("scanMarkStatus").textContent="";
}
async function recordEvent(type,result="observed",evidence={},sourceApp=null,contentType=null){
 if(!participant||!selectedSession)return;
 let evidenceData={...evidence,client_timestamp:now()};
 const imagePath=await captureEvidence(type).catch(()=>null);
 if(imagePath)evidenceData.face_screen_image_path=imagePath;
 const {error}=await db.rpc("examguard_record_event",{p_session_id:selectedSession.id,p_event_type:type,p_event_result:result,p_source_app:sourceApp,p_source_url:null,p_content_type:contentType,p_evidence:evidenceData});
 if(error)say("studentCaptureNotice","Event upload failed: "+error.message,"error");
 if(selectedSession.alarm_enabled){if(navigator.vibrate&&selectedSession.alarm_vibration_enabled)navigator.vibrate([120,70,120]);if(selectedSession.alarm_sound_enabled)shortBeep();}
 $("studentEvents").innerHTML='<div class="event"><b>'+esc(type)+'</b> · '+esc(result)+' · '+esc(date(now()))+'</div>'+$("studentEvents").innerHTML;
}
function shortBeep(){try{const ctx=new AudioContext(),osc=ctx.createOscillator(),gain=ctx.createGain();osc.connect(gain);gain.connect(ctx.destination);gain.gain.value=.08;osc.frequency.value=880;osc.start();osc.stop(ctx.currentTime+.12);osc.onended=()=>ctx.close();}catch{}}
async function startEvidence(){
 if(!navigator.mediaDevices?.getUserMedia||!navigator.mediaDevices?.getDisplayMedia){say("studentCaptureNotice","This device/browser does not expose both front-camera and screen-capture APIs. Activity metadata will still be recorded; dual image evidence is unavailable here.","error");return;}
 try{
  const face=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:640},height:{ideal:480}},audio:false});
  let screen;
  try{screen=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});}catch(e){face.getTracks().forEach(t=>t.stop());throw e;}
  $("faceVideo").srcObject=face;$("screenVideo").srcObject=screen;
  const canvas=document.createElement("canvas");canvas.width=1280;canvas.height=480;const ctx=canvas.getContext("2d");
  const draw=()=>{if(!capture)return;try{ctx.fillStyle="#0c1b2b";ctx.fillRect(0,0,1280,480);if($("faceVideo").readyState>=2)ctx.drawImage($("faceVideo"),0,0,420,480);if($("screenVideo").readyState>=2)ctx.drawImage($("screenVideo"),420,0,860,480);}catch{}capture.frame=requestAnimationFrame(draw);};
  capture={face,screen,canvas,ctx,frame:null};draw();
  screen.getVideoTracks()[0].addEventListener("ended",stopEvidence);
  $("captureState").textContent="Face + screen capture active";$("captureState").className="pill";$("startEvidence").disabled=true;$("stopEvidence").disabled=false;
  say("studentCaptureNotice","Both streams are active with your permission. A combined image is saved when ExamGuard records a detectable event. Stop capture at any time.","success");
 }catch(e){say("studentCaptureNotice","Capture did not start: "+(e.message||String(e))+". You can continue with visible activity metadata only.","error");}
}
function stopEvidence(){
 if(!capture)return;cancelAnimationFrame(capture.frame);[...capture.face.getTracks(),...capture.screen.getTracks()].forEach(t=>t.stop());capture=null;$("faceVideo").srcObject=null;$("screenVideo").srcObject=null;
 $("captureState").textContent="Face + screen evidence stopped";$("captureState").className="pill warn";$("startEvidence").disabled=false;$("stopEvidence").disabled=true;
}
async function captureEvidence(){
 if(!capture)return null;
 const blob=await new Promise(resolve=>capture.canvas.toBlob(resolve,"image/jpeg",.72));if(!blob)return null;
 const path="evidence/"+selectedSession.id+"/"+user.id+"/"+Date.now()+".jpg";
 const {error}=await db.storage.from("examguard-private").upload(path,blob,{contentType:"image/jpeg",upsert:false});if(error)throw error;return path;
}
async function startUsageMonitoring(){
 if(!Capacitor.isNativePlatform()||Capacitor.getPlatform()!=="android")return;
 try{const status=await UsageHistory.permissionStatus();if(!status.granted){say("studentCaptureNotice","App-switch monitoring requires Android Usage Access. Use the Enable app-switch detection button to grant it.","warn");return;}
  const collect=async()=>{try{const r=await UsageHistory.getEvents({hours:1});for(const e of (r.events||[]).sort((a,b)=>a.timestamp-b.timestamp)){if(e.timestamp<=lastUsageEvent||e.timestamp<sessionStart-5000)continue;lastUsageEvent=e.timestamp;await recordEvent(e.event_type,"observed",{package_name:e.package,device_event_timestamp:new Date(e.timestamp).toISOString()},e.app,"unknown");}}catch{}};
  await collect();usageTimer=setInterval(collect,8000);
 }catch(e){say("studentCaptureNotice","App usage monitoring unavailable: "+e.message,"error");}
}
async function requestUsage(){try{const s=await UsageHistory.permissionStatus();if(!s.granted){await UsageHistory.requestAccess();say("studentCaptureNotice","Enable Usage Access for AnywherePC in Android Settings, then return to ExamGuard.","success");}else{say("studentCaptureNotice","Usage Access is already enabled.","success");startUsageMonitoring();}}catch(e){say("studentCaptureNotice",e.message,"error");}}
function handleVisibility(){if(!participant||!selectedSession||selectedSession.status!=="active")return;recordEvent(document.hidden?"examguard_page_hidden":"examguard_page_visible","observed",{visibility_state:document.visibilityState});}
async function startLocation(){
 try{const {error}=await db.rpc("examguard_set_location_consent",{p_session_id:selectedSession.id,p_consent:true});if(error)throw error;
  if(!navigator.geolocation)throw new Error("Geolocation is unavailable.");
  locationWatch=navigator.geolocation.watchPosition(async pos=>{await db.rpc("examguard_record_location",{p_session_id:selectedSession.id,p_latitude:pos.coords.latitude,p_longitude:pos.coords.longitude,p_accuracy_m:pos.coords.accuracy});},err=>say("studentCaptureNotice","Location unavailable: "+err.message,"error"),{enableHighAccuracy:false,maximumAge:30000,timeout:15000});
  say("studentCaptureNotice","Location sharing is active for this examination only.","success");
 }catch(e){say("studentCaptureNotice","Location sharing did not start: "+e.message,"error");}
}
async function stopStudentMonitoring(){
 if(usageTimer)clearInterval(usageTimer);usageTimer=null;
 if(sessionTimer)clearInterval(sessionTimer);sessionTimer=null;
 if(locationWatch!==null&&navigator.geolocation)navigator.geolocation.clearWatch(locationWatch);locationWatch=null;
 stopEvidence();
 if(selectedSession&&participant)await db.rpc("examguard_set_location_consent",{p_session_id:selectedSession.id,p_consent:false}).catch(()=>{});
}
function setupSecureQuiz(){
 const withinExam=target=>{if($("studentExam").contains(target))return true;const node=window.getSelection()?.anchorNode;return !!node&&$("studentExam").contains(node.nodeType===1?node:node.parentElement);};
 const selectedText=target=>{if(target&&typeof target.selectionStart==="number"&&typeof target.selectionEnd==="number")return String(target.value||"").slice(target.selectionStart,target.selectionEnd);return window.getSelection()?.toString()||"";};
 document.addEventListener("copy",e=>{if(!participant||!withinExam(e.target))return;const text=selectedText(e.target);recordEvent("secure_quiz_copy","copied",{copied_text:text.slice(0,12000),source:"ExamGuard page"},null,"text");},true);
 document.addEventListener("cut",e=>{if(!participant||!withinExam(e.target))return;const text=selectedText(e.target);recordEvent("secure_quiz_cut","attempted",{cut_text:text.slice(0,12000),source:"ExamGuard page"},null,"text");},true);
 document.addEventListener("paste",e=>{if(!participant||!$("studentExam").contains(e.target))return;const text=e.clipboardData?.getData("text")||"";recordEvent("secure_quiz_paste","pasted",{pasted_text:text.slice(0,12000),destination:e.target?.id||e.target?.tagName||"ExamGuard page"},null,"text");},true);
 document.addEventListener("visibilitychange",handleVisibility);
}
async function leaveExam(){
 if(!participant)return;
 if(!confirm("Exit the examination view? ExamGuard will first save pending answers. Your submitted and saved answers will remain in this examination; you can rejoin the same session with the same code. This does not end the examination."))return;
 const saved=await flushPendingStudentAnswers();
 if(!saved){say("answerStatus","Could not confirm that every pending answer was saved. Stay in the examination and check your connection before exiting.","error");return;}
 await recordEvent("student_exam_view_closed","observed",{reason:"student_confirmed_exit_view"});
 await stopStudentMonitoring();participant=null;$("studentExam").classList.add("hidden");
 say("joinStatus","Examination view closed. Your saved answers remain attached to this session. Rejoin the same session code to continue; you do not need to start a new examination.","success");
});await stopStudentMonitoring();participant=null;$("studentExam").classList.add("hidden");say("joinStatus","You have left the examination monitoring session.");}
$("createSession").addEventListener("click",createSession);$("sessionSelect").addEventListener("change",selectSession);$("refreshSessions").addEventListener("click",loadSessions);$("moreParticipants").addEventListener("click",()=>loadParticipants(false));$("importRoster").addEventListener("click",importRoster);$("addMonitor").addEventListener("click",addMonitor);$("exportReport").addEventListener("click",exportReport);$("exportFullRecords").addEventListener("click",()=>exportFullRecords(false));$("shareFullRecords").addEventListener("click",()=>exportFullRecords(true));$("refreshStudentResults").addEventListener("click",()=>Promise.all([loadStudentPortal(),loadStudentMessages()]));$("openProjection").addEventListener("click",()=>{if(!selectedSession){say("globalStatus","Select an examination first.","error");return;}window.open("./examguard-live.html?session="+encodeURIComponent(selectedSession.id),"_blank","noopener");});$("markingStudent").addEventListener("change",loadMarking);$("recognizeScript")?.addEventListener("click",recognizePaperScript);$("applyScannedMarks")?.addEventListener("click",applyScannedMarks);$("clearScannedScript")?.addEventListener("click",clearPaperScript);$("refreshMarking").addEventListener("click",loadMarkingStudents);$("openActivity").addEventListener("click",()=>location.href="./examguard-activities.html");$("joinSession").addEventListener("click",joinExam);$("startEvidence").addEventListener("click",startEvidence);$("stopEvidence").addEventListener("click",stopEvidence);$("usagePermission").addEventListener("click",requestUsage);$("leaveExam").addEventListener("click",leaveExam);
document.querySelectorAll("[data-student-prompt]").forEach(button=>button.addEventListener("click",()=>sendStudentPrompt(button.dataset.studentPrompt)));
setupSecureQuiz();
 window.addEventListener("beforeunload",()=>{stopEvidence();if(portalMessageChannel)db?.removeChannel(portalMessageChannel);if(liveChannel)db?.removeChannel(liveChannel);if(locationWatch!==null&&navigator.geolocation)navigator.geolocation.clearWatch(locationWatch);});
 init().catch(e=>say("globalStatus",e.message||String(e),"error"));
