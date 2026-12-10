const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function initExamGuardStudent(client){
 if(!client||document.getElementById("apcExamGuardStudent"))return;
 const root=document.createElement("section");root.id="apcExamGuardStudent";root.className="apc-feature-view apc-view-hidden";
 root.innerHTML=`
 <style>
 #apcExamGuardStudent{padding:18px 0;color:#eff6ff}
 #apcExamGuardStudent .eg-card{padding:17px;margin:12px 0;border:1px solid #315878;border-radius:15px;background:linear-gradient(145deg,#12314e,#0e2741)}
 #apcExamGuardStudent h2,#apcExamGuardStudent h3{margin:0 0 8px}
 #apcExamGuardStudent p{color:#abc1d6;font-size:13px;line-height:1.55}
 #apcExamGuardStudent label{display:block;color:#c9dced;font-size:12px;font-weight:700;margin:9px 0}
 #apcExamGuardStudent input,#apcExamGuardStudent select,#apcExamGuardStudent textarea{width:100%;box-sizing:border-box;padding:10px;margin:6px 0;border:1px solid #365c7b;border-radius:9px;background:#081f36;color:#fff;font:inherit}
 #apcExamGuardStudent textarea{min-height:100px}
 #apcExamGuardStudent button{padding:10px 14px;margin:5px 5px 5px 0;border-radius:9px;font-weight:750}
 #apcExamGuardStudent .eg-row{padding:13px;margin:10px 0;border:1px solid #31506c;border-radius:10px;background:#0b2742}
 #apcExamGuardStudent .eg-meta{font-size:12px;color:#a9bfd5}
 #apcExamGuardStudent .eg-status{white-space:pre-wrap;color:#83e2ba;font-size:13px}
 #apcExamGuardStudent .eg-alert{padding:14px;border:1px solid #e7a94d;border-radius:12px;background:#4a2c13;color:#fff0d5}
 #apcExamGuardStudent .eg-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
 @media(max-width:650px){#apcExamGuardStudent .eg-grid{grid-template-columns:1fr}}
 </style>
 <div class="eg-card"><div class="eyebrow">DWSE TECHNOLOGIES · EXAMGUARD</div><h2>Secure Assessment</h2><p>Join an assessment using the code and identity details supplied by your lecturer. Your identity is checked against the class roster.</p><button id="egBack" class="secondary">← Dashboard</button></div>
 <div id="egJoinCard" class="eg-card"><h3>Join assessment</h3><div class="eg-grid"><label>Assessment code<input id="egCode" autocomplete="off" maxlength="20" placeholder="Enter lecturer's code"></label><label>Matrix number<input id="egMatrix" autocomplete="off" placeholder="Your registered matrix number"></label></div><label>Full name as listed on the class roster<input id="egName" autocomplete="name" placeholder="Full name"></label><button id="egJoin">Verify & join</button><div id="egJoinStatus" class="eg-status"></div></div>
 <div id="egBrief" class="eg-card" hidden><h3 id="egTitle">Assessment</h3><div id="egInfo" class="eg-meta"></div><p id="egInstructions"></p><div class="eg-alert"><b>ExamGuard notice</b><p style="color:#fff0d5;margin-bottom:0">During this assessment, AnywherePC may record detectable copy, cut and paste actions in answer fields and when the assessment page becomes hidden or visible. It records event type, time, question context and limited metadata only. It does not save clipboard contents, identify external apps, access chats, or prove misconduct. The lecturer can review timestamped evidence. Alerts, if enabled, are brief and dismissible.</p></div><label><input id="egAcknowledge" type="checkbox" style="width:auto"> I have read and understood the ExamGuard notice.</label><div id="egAlertPrefs" hidden><p>Optional device alert preferences. The assessment may show a brief sound or vibration after the lecturer's configured event threshold. You can dismiss the alert.</p><label><input id="egAllowSound" type="checkbox" style="width:auto"> Allow a short alert sound on this device</label><label><input id="egAllowVibration" type="checkbox" style="width:auto"> Allow vibration on this device</label></div><button id="egBegin">Begin assessment</button><div id="egBeginStatus" class="eg-status"></div></div>
 <div id="egExam" class="eg-card" hidden><div class="eg-grid"><div><h3 id="egExamTitle">Assessment</h3><div id="egExamStudent" class="eg-meta"></div></div><div style="text-align:right"><b id="egTimer">—</b><div class="eg-meta">Time remaining</div></div></div><div id="egLocalAlert" class="eg-alert" hidden role="alert"><b>ExamGuard alert</b><p id="egAlertText" style="color:#fff0d5">A detectable assessment event has been recorded. Continue the assessment normally.</p><button id="egDismissAlert" type="button">Acknowledge & dismiss</button></div><div id="egQuestions"></div><button id="egSaveAll" class="secondary">Save all answers</button><button id="egSubmit">Submit assessment</button><div id="egExamStatus" class="eg-status"></div></div>`;
 (document.getElementById("dashboard")||document.querySelector("main")).append(root);
 const $=id=>root.querySelector("#"+id),set=(id,v)=>{if($(id))$(id).textContent=v||"";};
 let user=null,session=null,participant=null,questions=[],answers=new Map(),eventCount=0,alertCount=0,tracking=false,submitted=false,alarmShown=false,audioContext=null,alarmOscillator=null,timer=null,viewObserver=null;
 const getUser=async()=>{const {data:{user},error}=await client.auth.getUser();if(error)throw error;if(!user)throw new Error("Sign in to continue.");return user;};
 const anyDetectionEnabled=()=>!!(session?.copy_paste_detection_enabled||session?.app_switch_detection_enabled);
 const record=async(type,evidence={})=>{
  if(!tracking||!session)return;
  const isClipboardEvent=["paste_event","copy_event","cut_event"].includes(type);
  if(isClipboardEvent&&!session.copy_paste_detection_enabled)return;
  if(!isClipboardEvent&&!session.app_switch_detection_enabled)return;
  try{
   const {error}=await client.rpc("examguard_record_event",{p_session_id:session.id,p_event_type:type,p_event_result:"observed",p_source_app:null,p_source_url:null,p_content_type:type==="paste_event"?"text/plain":null,p_evidence:evidence});
   if(error)throw error;
   eventCount++;if(["paste_event","visibility_hidden","assessment_view_hidden","fullscreen_exit"].includes(type))alertCount++;set("egExamStatus",eventCount+" ExamGuard event(s) recorded for this session. Evidence is timestamped and linked to your account.");
   maybeAlert();
  }catch(e){console.warn("ExamGuard event could not be recorded",e?.message||e);}
 };
 function maybeAlert(){
  if(alarmShown||!session||(session.detector_alarm_enabled!==true&&session.alarm_enabled!==true))return;
  const threshold=Math.max(1,Number(session.alert_threshold)||3);
  if(alertCount<threshold)return;
  alarmShown=true;$("egLocalAlert").hidden=false;
  set("egAlertText",alertCount+" alert-triggering indicators have been recorded. Copy/cut actions are logged separately and do not trigger this alert. This is not a finding of misconduct. Continue normally or ask the invigilator if you believe it is incorrect.");
  if($("egAllowSound").checked&&session.alarm_sound_enabled&&audioContext?.state==="running"){
   try{
    const osc=audioContext.createOscillator(),gain=audioContext.createGain(),now=audioContext.currentTime;
    osc.type="sine";osc.frequency.value=880;gain.gain.setValueAtTime(0.0001,now);
    for(let i=0;i<3;i++){const t=now+i*0.34;gain.gain.setValueAtTime(0.12,t);gain.gain.setValueAtTime(0.0001,t+0.16);}
    osc.connect(gain);gain.connect(audioContext.destination);alarmOscillator=osc;osc.start(now);osc.stop(now+1.05);
   }catch(e){console.warn("Local alert sound unavailable",e);}
  }
  if($("egAllowVibration").checked&&session.alarm_vibration_enabled&&navigator.vibrate){try{navigator.vibrate([180,100,180]);}catch{}}
 }
 function dismissAlert(){ $("egLocalAlert").hidden=true;try{navigator.vibrate?.(0);alarmOscillator?.stop();}catch{}alarmOscillator=null;}
 $("egDismissAlert").onclick=dismissAlert;
 $("egBack").onclick=()=>window.apcShowDashboardFeature?window.apcShowDashboardFeature("apcOverview"):root.classList.add("apc-view-hidden");
 $("egJoin").onclick=async()=>{
  const b=$("egJoin");b.disabled=true;
  try{
   user=await getUser();
   const code=$("egCode").value.trim().toUpperCase(),matrix=$("egMatrix").value.trim().toUpperCase(),fullName=$("egName").value.trim();
   if(!code||!matrix||!fullName)throw new Error("Enter the assessment code, matrix number and full name.");
   const {data:participantId,error}=await client.rpc("examguard_join_session",{p_session_code:code,p_matrix_number:matrix,p_full_name:fullName,p_photo_path:null,p_location_consent:false});
   if(error)throw error;
   const {data:p,error:pe}=await client.from("examguard_participants").select("id,session_id,student_id,matrix_number,full_name,status").eq("id",participantId).single();
   if(pe)throw pe;participant=p;
   const {data:s,error:se}=await client.from("examguard_sessions").select("id,title,course_code,status,starts_at,ends_at,instructions,attendance_enabled,copy_paste_detection_enabled,app_switch_detection_enabled,detector_alarm_enabled,alarm_enabled,alarm_sound_enabled,alarm_vibration_enabled,alert_threshold").eq("id",p.session_id).single();
   if(se)throw se;if(s.status!=="active")throw new Error("This assessment is not active.");session=s;
   const [q,a,e]=await Promise.all([
    client.from("examguard_questions").select("id,question_number,question_text,max_marks,question_type,choices").eq("session_id",session.id).order("question_number"),
    client.from("examguard_answers").select("id,question_id,answer_text,answer_status,submitted_at").eq("session_id",session.id).eq("student_id",user.id),
    client.from("examguard_events").select("id,event_type,occurred_at").eq("session_id",session.id).eq("student_id",user.id)
   ]);
   if(q.error)throw q.error;if(a.error)throw a.error;if(e.error)throw e.error;
   questions=q.data||[];answers=new Map((a.data||[]).map(x=>[x.question_id,x]));submitted=(a.data||[]).some(x=>x.answer_status==="submitted");eventCount=(e.data||[]).length;alertCount=(e.data||[]).filter(x=>["paste_event","visibility_hidden","assessment_view_hidden","fullscreen_exit"].includes(x.event_type)).length;
   set("egTitle",session.title);set("egInfo",(session.course_code||"Assessment")+" · "+new Date(session.starts_at).toLocaleString()+" to "+new Date(session.ends_at).toLocaleString());
   set("egInstructions",session.instructions||"Follow your lecturer's instructions. Your answers are saved only within this assessment.");
   $("egJoinCard").hidden=true;$("egBrief").hidden=false;
   $("egAlertPrefs").hidden=!(session.detector_alarm_enabled||session.alarm_enabled);
   if(submitted){set("egBeginStatus","Your answers for this assessment have already been submitted. Contact your lecturer if you need help.");$("egBegin").disabled=true;}
   else set("egBeginStatus",questions.length+" question(s) loaded. Read the notice before you begin.");
  }catch(e){set("egJoinStatus",e?.message||String(e));}
  finally{b.disabled=false;}
 };
 function renderQuestions(){
  $("egQuestions").innerHTML=questions.map(q=>{
   const a=answers.get(q.id),value=a?.answer_text||"",label="Q"+q.question_number+" · "+q.max_marks+" marks";
   let field="";
   if(["multiple_choice","true_false"].includes(q.question_type)){
    const opts=(q.choices||[]).map(v=>"<option value='"+esc(v)+"' "+(value===v?"selected":"")+">"+esc(v)+"</option>").join("");
    field="<select data-answer='"+esc(q.id)+"' aria-label='Answer for question "+esc(q.question_number)+"'><option value=''>Choose an answer</option>"+opts+"</select>";
   }else field="<textarea data-answer='"+esc(q.id)+"' aria-label='Answer for question "+esc(q.question_number)+"' placeholder='Write your answer'>"+esc(value)+"</textarea>";
   return "<article class='eg-row'><b>"+esc(label)+"</b><p style='white-space:pre-wrap;color:#fff'>"+esc(q.question_text)+"</p>"+field+"<div class='eg-meta' data-save-status='"+esc(q.id)+"'>"+(a?.answer_status==="submitted"?"Submitted":a?"Draft saved":"Not saved")+"</div></article>";
  }).join("")||"<p>No questions have been added to this assessment.</p>";
  root.querySelectorAll("[data-answer]").forEach(field=>{
   const qid=field.dataset.answer,q=questions.find(x=>x.id===qid);
   const save=()=>saveOne(qid,field.value).catch(e=>set("egExamStatus","Save failed: "+(e?.message||e)));
   field.addEventListener(field.tagName==="SELECT"?"change":"blur",save);
   field.addEventListener("focus",()=>void record("answer_field_focused",{question_id:qid,question_number:q?.question_number,field:"answer",content_collected:false}));
   field.addEventListener("blur",()=>void record("answer_field_blurred",{question_id:qid,question_number:q?.question_number,field:"answer",content_collected:false}));
   for(const type of ["paste","copy","cut"])field.addEventListener(type,event=>{
    const length=type==="paste"?null:Math.max(0,(field.selectionEnd||0)-(field.selectionStart||0));
    void record(type+"_event",{question_id:qid,question_number:q?.question_number,field:"answer",selected_text_length:length,clipboard_contents_collected:false});
   });
   if(submitted)field.disabled=true;
  });
 }
 async function saveOne(questionId,value){
  if(submitted)throw new Error("This assessment has already been submitted.");
  const existing=answers.get(questionId);if(existing?.answer_status==="submitted")return;
  const now=new Date().toISOString(),payload={session_id:session.id,question_id:questionId,student_id:user.id,answer_text:String(value||""),answer_status:"draft",last_saved_at:now};
  const {data,error}=await client.from("examguard_answers").upsert(payload,{onConflict:"question_id,student_id"}).select("id,question_id,answer_text,answer_status,submitted_at").single();
  if(error)throw error;answers.set(questionId,data);
  const status=root.querySelector("[data-save-status='"+CSS.escape(questionId)+"']");if(status)status.textContent="Draft saved · "+new Date().toLocaleTimeString();
 }
 async function saveAll(){
  for(const field of root.querySelectorAll("[data-answer]"))await saveOne(field.dataset.answer,field.value);
 }
 async function submitAssessment(){
  if(submitted)return;
  if(!confirm("Submit your answers now? You cannot edit them after submission."))return;
  const b=$("egSubmit");b.disabled=true;
  try{
   if(Date.now()<=new Date(session.ends_at).getTime())await saveAll();
   else set("egExamStatus","The assessment deadline has passed. Submitting the last successfully saved drafts within the short submission grace period.");
   const now=new Date().toISOString();
   const {error}=await client.from("examguard_answers").update({answer_status:"submitted",submitted_at:now,last_saved_at:now})
    .eq("session_id",session.id).eq("student_id",user.id).eq("answer_status","draft");
   if(error)throw error;
   submitted=true;tracking=false;clearInterval(timer);viewObserver?.disconnect();
   root.querySelectorAll("[data-answer]").forEach(x=>x.disabled=true);
   let attendanceMessage="";if(session.attendance_enabled!==false){try{const checkout=await client.rpc("examguard_check_out",{p_session_id:session.id});attendanceMessage=checkout.error?" Attendance check-out could not be recorded: "+checkout.error.message:" Attendance recorded: "+Number(checkout.data||0)+" minutes.";}catch(attendanceError){attendanceMessage=" Attendance check-out is pending lecturer review.";}}
   set("egExamStatus","Submission received. Your lecturer will review your answers. You can no longer edit this submission."+attendanceMessage);
   b.textContent="Submitted";
  }catch(e){set("egExamStatus","Submission failed: "+(e?.message||e));b.disabled=false;}
 }
 $("egSaveAll").onclick=async()=>{try{await saveAll();set("egExamStatus","All answers saved as drafts.");}catch(e){set("egExamStatus","Save failed: "+(e?.message||e));}};
 $("egSubmit").onclick=submitAssessment;
 function startTimer(){
  const tick=()=>{const ms=new Date(session.ends_at).getTime()-Date.now(),sec=Math.max(0,Math.floor(ms/1000));set("egTimer",String(Math.floor(sec/3600)).padStart(2,"0")+":"+String(Math.floor(sec%3600/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0"));if(ms<=0)set("egExamStatus","Time has ended. Submit now if the lecturer's submission window is still open.");};
  tick();timer=setInterval(tick,1000);
 }
 $("egBegin").onclick=async()=>{
  if(!$("egAcknowledge").checked){set("egBeginStatus","Acknowledge the ExamGuard notice before starting.");return;}
  if(submitted)return;
  try{
   if(session.attendance_enabled!==false){const {error}=await client.rpc("examguard_check_in",{p_session_id:session.id});if(error)throw new Error("Attendance check-in failed: "+error.message);}
   if(window.AudioContext){audioContext=new AudioContext();await audioContext.resume().catch(()=>{});}
   $("egBrief").hidden=true;$("egExam").hidden=false;
   set("egExamTitle",session.title);set("egExamStudent",participant.full_name+" · "+participant.matrix_number);
   tracking=true;renderQuestions();startTimer();
   if(anyDetectionEnabled()){
    document.addEventListener("visibilitychange",()=>{if(!tracking)return;if(document.hidden)void record("visibility_hidden",{page_visibility:"hidden"});else void record("visibility_returned",{page_visibility:"visible"});});
    document.addEventListener("fullscreenchange",()=>{if(tracking&&!document.fullscreenElement)void record("fullscreen_exit",{fullscreen:"exited"});});
    let viewWasHidden=root.classList.contains("apc-view-hidden");
    viewObserver=new MutationObserver(()=>{const hidden=root.classList.contains("apc-view-hidden");if(hidden!==viewWasHidden){viewWasHidden=hidden;void record(hidden?"assessment_view_hidden":"assessment_view_returned",{assessment_view:hidden?"hidden":"visible"});}});
    viewObserver.observe(root,{attributes:true,attributeFilter:["class"]});
   }
   maybeAlert();
  }catch(e){set("egBeginStatus",e?.message||String(e));}
 };
 client.auth.onAuthStateChange((event)=>{if(event==="SIGNED_OUT"){tracking=false;submitted=true;clearInterval(timer);viewObserver?.disconnect();root.querySelectorAll("input,textarea,select,button").forEach(x=>x.disabled=true);set("egJoinStatus","You signed out. Sign in again to join another assessment.");}});
}
