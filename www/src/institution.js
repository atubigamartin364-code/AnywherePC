import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL=import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY=import.meta.env.VITE_SUPABASE_ANON_KEY;
const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const say=(id,msg,kind="status")=>{const el=$(id);if(el){el.textContent=msg;el.className=kind;}};
const slugify=s=>String(s||"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48);
const safeFile=s=>String(s||"file").normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g,"_").replace(/^\.+/,"").slice(0,100)||"file";
const fmtDate=s=>s?new Date(s).toLocaleDateString():"—";
let client,user,org,students=[],documents=[],backups=[],selectedStudent=null,latestBackupBlob=null;
const bucketName="institution-records";
const bucket=()=>client.storage.from(bucketName);

function csvCell(v){const s=String(v??"");return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
function logAction(action,entityType,entityId,details={}){return client.from("institution_audit_log").insert({organization_id:org.id,actor_id:user.id,action,entity_type:entityType,entity_id:entityId||null,details});}
async function fetchAllRows(queryFactory){
 const all=[];let offset=0;
 while(true){const {data,error}=await queryFactory().range(offset,offset+999);if(error)throw error;const page=data||[];all.push(...page);if(page.length<1000)break;offset+=page.length;}
 return all;
}
function setTab(name){document.querySelectorAll("[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===name));["students","add","attendance","results","documents","backups","staff","audit"].forEach(n=>$("tab-"+n).classList.toggle("hidden",n!==name));if(name==="documents")loadDocuments();if(name==="backups")loadBackups();if(name==="audit")loadAudit();if(name==="results")loadResults();if(name==="attendance")populateAttendanceStudents();if(name==="staff")loadStaff();}
document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>setTab(b.dataset.tab)));

async function loadOrganizations(){
 const {data:members,error}=await client.from("organization_members").select("organization_id,role").eq("user_id",user.id);
 if(error)throw error;
 const ids=(members||[]).map(x=>x.organization_id);
 const select=$("orgSelect");select.replaceChildren();
 if(!ids.length){select.add(new Option("No institution yet",""));return;}
 const {data,error:orgError}=await client.from("organizations").select("id,name,org_type,slug").in("id",ids).order("name");
 if(orgError)throw orgError;
 for(const row of data||[])select.add(new Option(row.name+" · "+(members.find(m=>m.organization_id===row.id)?.role||"member"),row.id));
 if(org && ids.includes(org.id))select.value=org.id;
 else if(select.options.length)select.selectedIndex=0;
 await selectOrganization(select.value);
}
async function selectOrganization(id){
 if(!id){org=null;$("workspace").classList.add("hidden");return;}
 const {data,error}=await client.from("organizations").select("id,name,org_type,slug").eq("id",id).single();
 if(error)throw error;org=data;
 $("workspace").classList.remove("hidden");
 $("status").textContent="Connected · "+org.name+" · institution data is isolated by database access policies.";
 await Promise.all([loadStudents(),loadDocumentsCount(),loadBackups()]);
}
async function createOrganization(){
 const name=$("newOrgName").value.trim();if(!name)throw new Error("Enter the institution name.");
 const slug=slugify(name)+"-"+Math.random().toString(36).slice(2,6);
 const {data,error}=await client.rpc("create_organization",{p_name:name,p_type:"school",p_slug:slug});
 if(error)throw error;
 $("newOrgName").value="";
 await loadOrganizations();$("orgSelect").value=data;await selectOrganization(data);
 say("status","Institution created. Your account is its owner.","success");
}
function visibleStudents(){
 const q=$("search").value.trim().toLowerCase(),filter=$("statusFilter").value;
 return students.filter(s=>{
  if(filter==="archived"&&!s.archived_at)return false;
  if(filter!=="all"&&filter!=="archived"&&(s.archived_at||s.status!==filter))return false;
  if(!q)return true;
  return [s.student_number,s.full_name,s.email,s.phone,s.programme,s.department,s.class_group].some(v=>String(v||"").toLowerCase().includes(q));
 });
}
function renderStudents(){
 $("totalStudents").textContent=students.length;
 $("activeStudents").textContent=students.filter(s=>!s.archived_at&&s.status==="active").length;
 $("archivedStudents").textContent=students.filter(s=>!!s.archived_at).length;
 const rows=visibleStudents();
 if(!rows.length){$("studentTable").innerHTML='<div class="empty">No student records match this view.</div>';return;}
 $("studentTable").innerHTML='<div class="tablewrap"><table><thead><tr><th>Student number</th><th>Full name</th><th>Programme / class</th><th>Status</th><th>Contact</th><th>Actions</th></tr></thead><tbody>'+rows.map(s=>'<tr><td><b>'+esc(s.student_number)+'</b></td><td>'+esc(s.full_name)+'<div class="muted">'+esc(s.academic_year||"")+'</div></td><td>'+esc(s.programme||"—")+'<div class="muted">'+esc([s.department,s.level,s.class_group].filter(Boolean).join(" · "))+'</div></td><td><span class="pill">'+esc(s.archived_at?"Archived":s.status)+'</span></td><td>'+esc(s.email||s.phone||"—")+'</td><td><div class="actions"><button class="secondary" data-edit="'+s.id+'">Edit</button><button class="secondary" data-files="'+s.id+'">Files</button>'+(s.archived_at?'<button data-restore="'+s.id+'">Restore</button><button class="danger" data-purge="'+s.id+'">Permanently delete</button>':'<button class="danger" data-archive="'+s.id+'">Archive</button>')+'</div></td></tr>').join("")+'</tbody></table></div>';
 $("studentTable").querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>editStudent(b.dataset.edit));
 $("studentTable").querySelectorAll("[data-files]").forEach(b=>b.onclick=()=>{selectStudent(b.dataset.files);setTab("documents")});
 $("studentTable").querySelectorAll("[data-archive]").forEach(b=>b.onclick=()=>archiveStudent(b.dataset.archive));
 $("studentTable").querySelectorAll("[data-restore]").forEach(b=>b.onclick=()=>restoreStudent(b.dataset.restore));
 $("studentTable").querySelectorAll("[data-purge]").forEach(b=>b.onclick=()=>purgeStudent(b.dataset.purge));
}
async function loadStudents(){
 if(!org)return;
 say("studentStatus","Loading institution register…");
 students=await fetchAllRows(()=>client.from("institution_students").select("*").eq("organization_id",org.id).order("full_name"));renderStudents();say("studentStatus",students.length+" student record(s) loaded.");
}
async function loadDocumentsCount(){
 if(!org)return;
 const {count,error}=await client.from("institution_student_documents").select("id",{count:"exact",head:true}).eq("organization_id",org.id);
 if(error)throw error;$("totalDocuments").textContent=count||0;
}
function clearForm(){selectedStudent=null;$("studentForm").reset();$("formTitle").textContent="Register a student";$("saveStudent").textContent="Save student record";say("formStatus","");}
function editStudent(id){
 const s=students.find(x=>x.id===id);if(!s)return;selectedStudent=s;
 ["student_number","full_name","email","phone","date_of_birth","gender","admission_date","academic_year","department","programme","level","class_group","guardian_name","guardian_phone","emergency_contact","address","notes"].forEach(k=>$(k).value=s[k]||"");
 $("record_status").value=s.status;$("formTitle").textContent="Edit student · "+s.student_number;$("saveStudent").textContent="Save changes";setTab("add");
}
function formPayload(){
 const keys=["student_number","full_name","email","phone","date_of_birth","gender","admission_date","academic_year","department","programme","level","class_group","guardian_name","guardian_phone","emergency_contact","address","notes"];
 const data={};keys.forEach(k=>data[k]=$(k).value.trim()||null);
 data.student_number=$( "student_number").value.trim();data.full_name=$("full_name").value.trim();data.status=$("record_status").value;
 return data;
}
async function saveStudent(event){
 event.preventDefault();const payload=formPayload();
 if(!payload.student_number||!payload.full_name)throw new Error("Student number and full name are required.");
 if(selectedStudent){
  const {data,error}=await client.from("institution_students").update(payload).eq("id",selectedStudent.id).eq("organization_id",org.id).select().single();if(error)throw error;
  await logAction("student_updated","student",data.id,{student_number:data.student_number});
  say("formStatus","Student record updated.","success");
 }else{
  payload.organization_id=org.id;payload.created_by=user.id;
  const {data,error}=await client.from("institution_students").insert(payload).select().single();if(error)throw error;
  await logAction("student_created","student",data.id,{student_number:data.student_number});
  say("formStatus","Student registered successfully.","success");
 }
 clearForm();await loadStudents();setTab("students");
}
async function archiveStudent(id){
 const s=students.find(x=>x.id===id);if(!s||!confirm("Archive "+s.full_name+"? The record and its documents remain available to authorized staff and can be restored."))return;
 const {error}=await client.from("institution_students").update({archived_at:new Date().toISOString()}).eq("id",id).eq("organization_id",org.id);if(error)throw error;
 await logAction("student_archived","student",id,{student_number:s.student_number});await loadStudents();
}
async function purgeStudent(id){
 const s=students.find(x=>x.id===id);if(!s||!s.archived_at)return;
 if(!confirm("Permanently delete "+s.full_name+" and all linked document records? This cannot be undone. First download an institution backup if you may need this record later."))return;
 const {data:files,error:lookupError}=await client.from("institution_student_documents").select("id,storage_path").eq("organization_id",org.id).eq("student_id",id);
 if(lookupError)throw lookupError;
 if(files?.length){const {error}=await bucket().remove(files.map(f=>f.storage_path));if(error)throw error;}
 await logAction("student_permanently_deleted","student",id,{student_number:s.student_number});
 const {error}=await client.from("institution_students").delete().eq("id",id).eq("organization_id",org.id);if(error)throw error;
 await loadStudents();await loadDocumentsCount();say("studentStatus","Student record and linked files permanently deleted.","success");
}
async function restoreStudent(id){
 const s=students.find(x=>x.id===id);if(!s)return;
 const {error}=await client.from("institution_students").update({archived_at:null}).eq("id",id).eq("organization_id",org.id);if(error)throw error;
 await logAction("student_restored","student",id,{student_number:s.student_number});await loadStudents();
}
function selectStudent(id){
 selectedStudent=students.find(s=>s.id===id)||null;
 $("selectedStudent").textContent=selectedStudent?selectedStudent.full_name+" · "+selectedStudent.student_number:"Select a student from the Students tab first.";
 loadDocuments();
}
async function loadDocuments(){
 if(!org)return;
 if(!selectedStudent){$("documentList").innerHTML='<div class="empty">Select a student from the Students tab first.</div>';return;}
 const {data,error}=await client.from("institution_student_documents").select("*").eq("organization_id",org.id).eq("student_id",selectedStudent.id).order("created_at",{ascending:false});
 if(error)throw error;documents=data||[];
 $("documentList").innerHTML=documents.length?documents.map(d=>'<div class="doc"><div><b>'+esc(d.file_name)+'</b><div class="muted">'+esc(d.category)+' · '+(Number(d.size_bytes)/1024).toFixed(1)+' KB · '+fmtDate(d.created_at)+'</div></div><div class="actions"><button class="secondary" data-download-doc="'+d.id+'">Download</button><button class="danger" data-delete-doc="'+d.id+'">Delete</button></div></div>').join(""):'<div class="empty">No files uploaded for this student yet.</div>';
 $("documentList").querySelectorAll("[data-download-doc]").forEach(b=>b.onclick=()=>downloadDocument(b.dataset.downloadDoc));
 $("documentList").querySelectorAll("[data-delete-doc]").forEach(b=>b.onclick=()=>deleteDocument(b.dataset.deleteDoc));
}
async function uploadDocument(){
 if(!selectedStudent)throw new Error("Select a student first.");
 const file=$("docFile").files[0];if(!file)throw new Error("Choose a file to upload.");
 if(file.size>30*1024*1024)throw new Error("Each file must be 30 MB or smaller.");
 const allowed=["application/pdf","image/jpeg","image/png","image/webp","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","text/csv","text/plain"];
 if(file.type&&!allowed.includes(file.type))throw new Error("This file type is not allowed.");
 const path=org.id+"/"+selectedStudent.id+"/"+crypto.randomUUID()+"-"+safeFile(file.name);
 say("docStatus","Uploading to private institution cloud…");
 const {error:uploadError}=await bucket().upload(path,file,{upsert:false,contentType:file.type||"application/octet-stream"});
 if(uploadError)throw uploadError;
 const {data,error}=await client.from("institution_student_documents").insert({organization_id:org.id,student_id:selectedStudent.id,file_name:file.name,storage_path:path,mime_type:file.type||null,size_bytes:file.size,category:$("docCategory").value,uploaded_by:user.id}).select().single();
 if(error){await bucket().remove([path]);throw error;}
 await logAction("document_uploaded","document",data.id,{file_name:file.name,student_number:selectedStudent.student_number});
 $("docFile").value="";await loadDocuments();await loadDocumentsCount();say("docStatus","File uploaded and stored privately in the institution cloud.","success");
}
async function downloadDocument(id){
 const d=documents.find(x=>x.id===id);if(!d)return;
 const {data,error}=await bucket().download(d.storage_path);if(error)throw error;
 downloadBlob(data,d.file_name);
}
async function deleteDocument(id){
 const d=documents.find(x=>x.id===id);if(!d||!confirm("Permanently delete "+d.file_name+" from institution cloud storage?"))return;
 const {error:storageError}=await bucket().remove([d.storage_path]);if(storageError)throw storageError;
 const {error}=await client.from("institution_student_documents").delete().eq("id",id).eq("organization_id",org.id);if(error)throw error;
 await logAction("document_deleted","document",id,{file_name:d.file_name});await loadDocuments();await loadDocumentsCount();
}
async function populateAttendanceStudents(){
 const active=students.filter(s=>!s.archived_at&&s.status==="active");
 const cls=$("attClass").value.trim().toLowerCase();
 const filtered=cls?active.filter(s=>[s.class_group,s.level,s.programme,s.department].some(v=>String(v||"").toLowerCase().includes(cls))):active;
 $("attendanceRegister").innerHTML=filtered.length?'<div class="tablewrap"><table><thead><tr><th>Student number</th><th>Student name</th><th>Attendance</th><th>Note</th></tr></thead><tbody>'+filtered.map(s=>'<tr><td>'+esc(s.student_number)+'</td><td>'+esc(s.full_name)+'</td><td><select data-att-status="'+s.id+'"><option value="">Select status</option><option value="present">Present</option><option value="absent">Absent</option><option value="late">Late</option><option value="excused">Excused</option></select></td><td><input data-att-note="'+s.id+'" placeholder="Optional note"></td></tr>').join("")+'</tbody></table></div>':'<div class="empty">No active students match this class filter.</div>';
}
async function loadAttendanceRegister(){
 if(!$("attDate").value)$("attDate").value=new Date().toISOString().slice(0,10);
 await populateAttendanceStudents();
 say("attendanceStatus","Class register ready. Set an attendance status for every listed student before saving.");
}
async function saveAttendance(){
 const controls=[...$("attendanceRegister").querySelectorAll("[data-att-status]")];
 if(!controls.length)throw new Error("Load a class register first.");
 const records=controls.map(control=>({student_id:control.dataset.attStatus,status:control.value,note:$("attendanceRegister").querySelector('[data-att-note="'+control.dataset.attStatus+'"]')?.value.trim()||null}));
 if(records.some(r=>!r.status))throw new Error("Choose a status for every student before saving attendance.");
 const {data:session,error}=await client.from("institution_attendance_sessions").insert({
  organization_id:org.id,session_date:$("attDate").value,course_name:$("attCourse").value.trim()||null,
  course_code:$("attCode").value.trim()||null,topic:$("attTopic").value.trim()||null,
  academic_year:$("attYear").value.trim()||null,term:$("attTerm").value.trim()||null,
  class_group:$("attClass").value.trim()||null,created_by:user.id
 }).select().single();
 if(error)throw error;
 const payload=records.map(r=>({organization_id:org.id,attendance_session_id:session.id,student_id:r.student_id,attendance_status:r.status,notes:r.note,check_in_time:["present","late"].includes(r.status)?new Date().toISOString():null,recorded_by:user.id}));
 const {error:saveError}=await client.from("institution_attendance_records").upsert(payload,{onConflict:"attendance_session_id,student_id"});
 if(saveError)throw saveError;
 await logAction("attendance_saved","attendance_session",session.id,{date:session.session_date,student_count:payload.length,course:session.course_name});
 say("attendanceStatus","Attendance saved for "+payload.length+" students.","success");
}
async function loadResults(){
 const select=$("resultStudent"),previous=select.value;select.replaceChildren(new Option("Choose student",""));
 students.filter(s=>!s.archived_at).forEach(s=>select.add(new Option(s.full_name+" · "+s.student_number,s.id)));
 if(previous)select.value=previous;
 const {data,error}=await client.from("institution_academic_results").select("*").eq("organization_id",org.id).order("created_at",{ascending:false}).limit(150);
 if(error)throw error;
 const byId=new Map(students.map(s=>[s.id,s]));
 $("resultList").innerHTML=data?.length?'<div class="tablewrap"><table><thead><tr><th>Student</th><th>Course / assessment</th><th>Academic period</th><th>Score</th><th>Grade</th><th>Recorded</th><th></th></tr></thead><tbody>'+data.map(r=>{const s=byId.get(r.student_id);return '<tr><td>'+esc(s?.full_name||"Student record")+'<div class="muted">'+esc(s?.student_number||"")+'</div></td><td>'+esc(r.course_name)+'<div class="muted">'+esc([r.course_code,r.assessment_type].filter(Boolean).join(" · "))+'</div></td><td>'+esc([r.academic_year,r.term].filter(Boolean).join(" · "))+'</td><td><b>'+esc(r.score)+' / '+esc(r.max_score)+'</b></td><td>'+esc(r.grade||"—")+'</td><td>'+fmtDate(r.created_at)+'</td><td><button class="danger" data-delete-result="'+r.id+'">Delete</button></td></tr>'}).join("")+'</tbody></table></div>':'<div class="empty">No academic results recorded yet.</div>';
 $("resultList").querySelectorAll("[data-delete-result]").forEach(b=>b.onclick=()=>deleteResult(b.dataset.deleteResult));
}
async function saveResult(event){
 event.preventDefault();
 const studentId=$("resultStudent").value,score=Number($("resultScore").value),max=Number($("resultMax").value);
 if(!studentId)throw new Error("Choose a student.");
 if(!Number.isFinite(score)||!Number.isFinite(max)||max<=0||score<0||score>max)throw new Error("Score must be between zero and the maximum score.");
 const {data,error}=await client.from("institution_academic_results").insert({
  organization_id:org.id,student_id:studentId,academic_year:$("resultYear").value.trim()||null,
  term:$("resultTerm").value.trim()||null,course_code:$("resultCode").value.trim()||null,
  course_name:$("resultCourse").value.trim(),assessment_type:$("resultType").value,score,max_score:max,
  grade:$("resultGrade").value.trim()||null,remarks:$("resultRemarks").value.trim()||null,recorded_by:user.id
 }).select().single();
 if(error)throw error;
 await logAction("academic_result_created","academic_result",data.id,{student_id:studentId,course:data.course_name,score,max_score:max});
 $("resultForm").reset();$("resultMax").value="100";await loadResults();say("resultStatus","Academic result saved.","success");
}
async function deleteResult(id){
 if(!confirm("Delete this academic result?"))return;
 const {error}=await client.from("institution_academic_results").delete().eq("id",id).eq("organization_id",org.id);if(error)throw error;
 await logAction("academic_result_deleted","academic_result",id,{});await loadResults();
}
function exportCsv(){
 const headers=["student_number","full_name","email","phone","date_of_birth","gender","admission_date","academic_year","department","programme","level","class_group","status","guardian_name","guardian_phone","emergency_contact","address","notes","archived_at"];
 const lines=[headers.join(","),...students.map(s=>headers.map(k=>csvCell(s[k])).join(","))];
 downloadBlob(new Blob(["\ufeff"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"}),safeFile(org.name)+"-student-records.csv");
}
function parseCsv(text){
 const rows=[];let row=[],field="",quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){field+='"';i++}else if(c==='"')quoted=false;else field+=c;}else if(c==='"')quoted=true;else if(c===","){row.push(field);field=""}else if(c==="\n"){row.push(field);rows.push(row);row=[];field=""}else if(c!=="\r")field+=c;}
 row.push(field);if(row.some(x=>x.trim()))rows.push(row);
 const headers=(rows.shift()||[]).map(h=>h.trim().toLowerCase());
 return rows.filter(r=>r.some(x=>x.trim())).map(r=>Object.fromEntries(headers.map((h,i)=>[h,(r[i]||"").trim()||null])));
}
async function importCsv(){
 const file=$("csvImport").files[0];if(!file)throw new Error("Choose a CSV file first.");
 const rows=parseCsv(await file.text());
 const payload=rows.filter(r=>r.student_number&&r.full_name).map(r=>({organization_id:org.id,created_by:user.id,student_number:r.student_number,full_name:r.full_name,email:r.email,phone:r.phone,date_of_birth:r.date_of_birth,gender:r.gender,admission_date:r.admission_date,academic_year:r.academic_year,department:r.department,programme:r.programme,level:r.level,class_group:r.class_group,status:["active","graduated","deferred","withdrawn","suspended"].includes(r.status)?r.status:"active",guardian_name:r.guardian_name,guardian_phone:r.guardian_phone,emergency_contact:r.emergency_contact,address:r.address,notes:r.notes}));
 if(!payload.length)throw new Error("No valid rows. The CSV must include student_number and full_name columns.");
 let imported=0;
 for(let i=0;i<payload.length;i+=250){const {data,error}=await client.from("institution_students").insert(payload.slice(i,i+250)).select("id");if(error)throw error;imported+=data?.length||0;}
 await logAction("students_imported","student",null,{count:imported,source:file.name});
 await loadStudents();say("studentStatus",imported+" student record(s) imported successfully.","success");$("csvImport").value="";
}
function downloadTemplate(){const cols=["student_number","full_name","email","phone","date_of_birth","gender","admission_date","academic_year","department","programme","level","class_group","status","guardian_name","guardian_phone","emergency_contact","address","notes"];downloadBlob(new Blob([cols.join(",")+"\r\n"],{type:"text/csv"}),"institution-student-template.csv");}
async function createBackup(){
 say("backupStatus","Preparing institution records and file index…");
 const [rows,docs,sessions,attendance,results]=await Promise.all([
  fetchAllRows(()=>client.from("institution_students").select("*").eq("organization_id",org.id)),
  fetchAllRows(()=>client.from("institution_student_documents").select("*").eq("organization_id",org.id)),
  fetchAllRows(()=>client.from("institution_attendance_sessions").select("*").eq("organization_id",org.id)),
  fetchAllRows(()=>client.from("institution_attendance_records").select("*").eq("organization_id",org.id)),
  fetchAllRows(()=>client.from("institution_academic_results").select("*").eq("organization_id",org.id))
 ]);
 const payload={format:"anywherepc-institution-backup",version:1,organization:{id:org.id,name:org.name,slug:org.slug},exported_at:new Date().toISOString(),students:rows,documents:docs,attendance_sessions:sessions,attendance,results};
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
 const stamp=new Date().toISOString().replace(/[:.]/g,"-");
 const fileName="institution-backup-"+stamp+".json",path=org.id+"/backups/"+crypto.randomUUID()+"-"+fileName;
 const {error:uploadError}=await bucket().upload(path,blob,{upsert:false,contentType:"application/json"});
 if(uploadError)throw uploadError;
 const {data,error}=await client.from("institution_backups").insert({organization_id:org.id,backup_name:fileName,backup_format:"json",storage_path:path,student_count:rows?.length||0,document_count:docs?.length||0,created_by:user.id}).select().single();
 if(error){await bucket().remove([path]);throw error;}
 latestBackupBlob=blob;downloadBlob(blob,fileName);
 await logAction("backup_created","backup",data.id,{student_count:rows?.length||0,document_count:docs?.length||0});
 await loadBackups();say("backupStatus","Cloud backup created and a local copy downloaded. "+(rows?.length||0)+" student records and "+(docs?.length||0)+" document references.","success");
}
async function loadBackups(){
 if(!org)return;
 const {data,error}=await client.from("institution_backups").select("*").eq("organization_id",org.id).order("created_at",{ascending:false});
 if(error)throw error;backups=data||[];
 $("backupList").innerHTML=backups.length?backups.map(b=>'<div class="backup"><div><b>'+esc(b.backup_name)+'</b><div class="muted">'+fmtDate(b.created_at)+' · '+b.student_count+' students · '+b.document_count+' file references</div></div><div class="actions"><button class="secondary" data-get-backup="'+b.id+'">Download</button><button class="danger" data-delete-backup="'+b.id+'">Delete</button></div></div>').join(""):'<div class="empty">No cloud backups yet.</div>';
 $("backupList").querySelectorAll("[data-get-backup]").forEach(b=>b.onclick=()=>downloadCloudBackup(b.dataset.getBackup));
 $("backupList").querySelectorAll("[data-delete-backup]").forEach(b=>b.onclick=()=>deleteBackup(b.dataset.deleteBackup));
}
async function downloadCloudBackup(id){
 const b=backups.find(x=>x.id===id);if(!b)return;
 const {data,error}=await bucket().download(b.storage_path);if(error)throw error;downloadBlob(data,b.backup_name);
}
async function deleteBackup(id){
 const b=backups.find(x=>x.id===id);if(!b||!confirm("Permanently delete this cloud backup? Download a copy first if you need to retain it."))return;
 const {error:storageError}=await bucket().remove([b.storage_path]);if(storageError)throw storageError;
 const {error}=await client.from("institution_backups").delete().eq("id",id).eq("organization_id",org.id);if(error)throw error;
 await logAction("backup_deleted","backup",id,{backup_name:b.backup_name});await loadBackups();say("backupStatus","Cloud backup deleted.","success");
}
async function downloadLatestBackup(){if(!backups.length)throw new Error("No backup is available yet.");await downloadCloudBackup(backups[0].id);}
async function restoreBackup(){
 const file=$("restoreFile").files[0];if(!file)throw new Error("Choose a JSON backup file.");
 const backup=JSON.parse(await file.text());
 if(backup.format!=="anywherepc-institution-backup"||backup.version!==1)throw new Error("This is not a supported AnywherePC institution backup.");
 if(backup.organization?.id!==org.id)throw new Error("This backup belongs to a different institution. Restore is blocked to prevent cross-school data mixing.");
 if(!Array.isArray(backup.students))throw new Error("Backup has no student records.");
 if(!confirm("Restore "+backup.students.length+" student record(s) into "+org.name+"? Existing records with matching IDs will be updated."))return;
 const records=backup.students.map(s=>({...s,organization_id:org.id,created_by:user.id,updated_at:new Date().toISOString()}));
 for(let i=0;i<records.length;i+=250){const {error}=await client.from("institution_students").upsert(records.slice(i,i+250),{onConflict:"id"});if(error)throw error;}
 const restoredDocs=(backup.documents||[]).map(d=>({...d,organization_id:org.id,uploaded_by:user.id}));
 for(let i=0;i<restoredDocs.length;i+=250){const {error}=await client.from("institution_student_documents").upsert(restoredDocs.slice(i,i+250),{onConflict:"id"});if(error)throw error;}
 const sessions=(backup.attendance_sessions||[]).map(s=>({...s,organization_id:org.id,created_by:user.id}));
 for(let i=0;i<sessions.length;i+=250){const {error}=await client.from("institution_attendance_sessions").upsert(sessions.slice(i,i+250),{onConflict:"id"});if(error)throw error;}
 const attendance=(backup.attendance||[]).map(a=>({...a,organization_id:org.id,recorded_by:user.id}));
 for(let i=0;i<attendance.length;i+=250){const {error}=await client.from("institution_attendance_records").upsert(attendance.slice(i,i+250),{onConflict:"id"});if(error)throw error;}
 const results=(backup.results||[]).map(r=>({...r,organization_id:org.id,recorded_by:user.id}));
 for(let i=0;i<results.length;i+=250){const {error}=await client.from("institution_academic_results").upsert(results.slice(i,i+250),{onConflict:"id"});if(error)throw error;}
 await logAction("backup_restored","backup",null,{student_count:records.length,attendance_count:attendance.length,result_count:results.length,source:file.name});
 await loadStudents();say("backupStatus","Restore completed: "+records.length+" students, "+(backup.attendance||[]).length+" attendance records and "+(backup.results||[]).length+" academic results. Existing cloud documents were not duplicated; their original cloud paths remain referenced in the backup.","success");$("restoreFile").value="";
}
async function loadStaff(){
 const {data:members,error}=await client.from("organization_members").select("user_id,role,joined_at").eq("organization_id",org.id).order("joined_at");
 if(error)throw error;
 $("staffMembers").innerHTML=members?.length?members.map(m=>'<div class="doc"><div><b>'+esc(m.role)+'</b><div class="muted">'+esc(m.user_id)+' · joined '+fmtDate(m.joined_at)+'</div></div><span class="pill">'+esc(m.user_id===user.id?"You":"Member")+'</span></div>').join(""):'<div class="empty">No members found.</div>';
 const {data:invites,error:inviteError}=await client.from("organization_invitations").select("id,email,role,expires_at,accepted_at,created_at").eq("organization_id",org.id).order("created_at",{ascending:false});
 if(inviteError){$("staffInvitations").textContent="Only institution administrators can manage invitations. "+inviteError.message;return;}
 $("staffInvitations").innerHTML=invites?.length?invites.map(i=>'<div class="doc"><div><b>'+esc(i.email)+'</b><div class="muted">'+esc(i.role)+' · '+(i.accepted_at?"Accepted "+fmtDate(i.accepted_at):"Expires "+fmtDate(i.expires_at))+'</div></div><div class="actions">'+(!i.accepted_at?'<button class="secondary" data-copy-invite="'+i.id+'">Copy link</button><button class="danger" data-revoke-invite="'+i.id+'">Revoke</button>':'<span class="pill">Accepted</span>')+'</div></div>').join(""):'<div class="empty">No invitations yet.</div>';
 $("staffInvitations").querySelectorAll("[data-copy-invite]").forEach(b=>b.onclick=()=>copyInvitation(b.dataset.copyInvite));
 $("staffInvitations").querySelectorAll("[data-revoke-invite]").forEach(b=>b.onclick=()=>revokeInvitation(b.dataset.revokeInvite));
}
async function createStaffInvitation(){
 const email=$("staffEmail").value.trim().toLowerCase(),role=$("staffRole").value;
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error("Enter a valid staff email address.");
 const token=crypto.randomUUID(),expires=new Date(Date.now()+7*86400000).toISOString();
 const {data,error}=await client.from("organization_invitations").insert({organization_id:org.id,email,role,invite_token:token,invited_by:user.id,expires_at:expires}).select().single();
 if(error)throw error;
 const inviteUrl=location.origin+location.pathname+"?invite="+token;
 await logAction("staff_invitation_created","invitation",data.id,{email,role,expires_at:expires});
 $("staffEmail").value="";await loadStaff();
 try{await navigator.clipboard.writeText(inviteUrl);say("staffInviteStatus","Invitation created. Link copied to clipboard: "+inviteUrl,"success");}
 catch{say("staffInviteStatus","Invitation created. Share this link with the invited email: "+inviteUrl,"success");}
}
async function copyInvitation(id){
 const {data,error}=await client.from("organization_invitations").select("invite_token,email").eq("id",id).eq("organization_id",org.id).single();if(error)throw error;
 const url=location.origin+location.pathname+"?invite="+data.invite_token;
 try{await navigator.clipboard.writeText(url);say("staffInviteStatus","Invitation link copied for "+data.email,"success");}
 catch{prompt("Copy this invitation link:",url);}
}
async function revokeInvitation(id){
 if(!confirm("Revoke this staff invitation? The link will no longer work."))return;
 const {error}=await client.from("organization_invitations").delete().eq("id",id).eq("organization_id",org.id);if(error)throw error;
 await logAction("staff_invitation_revoked","invitation",id,{});await loadStaff();
}
async function loadAudit(){
 const {data,error}=await client.from("institution_audit_log").select("*").eq("organization_id",org.id).order("created_at",{ascending:false}).limit(100);
 if(error){$("auditList").textContent="Audit history is restricted to institution administrators: "+error.message;return;}
 $("auditList").innerHTML=data?.length?data.map(a=>'<div class="audit"><div><b>'+esc(a.action.replaceAll("_"," "))+'</b><div class="muted">'+esc(a.entity_type)+' · '+fmtDate(a.created_at)+' · '+esc(JSON.stringify(a.details||{}))+'</div></div><span class="pill">'+esc(a.actor_id===user.id?"You":"Staff")+'</span></div>').join(""):'<div class="empty">No audit events yet.</div>';
}
$("orgSelect").onchange=()=>selectOrganization($("orgSelect").value).catch(e=>say("status",e.message,"error"));
$("createOrg").onclick=async()=>{const b=$("createOrg");b.disabled=true;try{await createOrganization()}catch(e){say("status",e.message,"error")}finally{b.disabled=false}};
$("search").oninput=renderStudents;$("statusFilter").onchange=renderStudents;
$("studentForm").onsubmit=async e=>{const b=$("saveStudent");b.disabled=true;try{await saveStudent(e)}catch(err){e.preventDefault();say("formStatus",err.message,"error")}finally{b.disabled=false}};
$("cancelEdit").onclick=clearForm;$("sendStaffInvite").onclick=async()=>{const b=$("sendStaffInvite");b.disabled=true;try{await createStaffInvitation()}catch(e){say("staffInviteStatus",e.message,"error")}finally{b.disabled=false}};$("loadAttendance").onclick=()=>loadAttendanceRegister().catch(e=>say("attendanceStatus",e.message,"error"));$("saveAttendance").onclick=()=>saveAttendance().catch(e=>say("attendanceStatus",e.message,"error"));$("attClass").onchange=()=>populateAttendanceStudents().catch(e=>say("attendanceStatus",e.message,"error"));$("resultForm").onsubmit=e=>saveResult(e).catch(err=>{e.preventDefault();say("resultStatus",err.message,"error")});$("refreshStudents").onclick=()=>loadStudents().catch(e=>say("studentStatus",e.message,"error"));
$("exportCsv").onclick=exportCsv;$("downloadTemplate").onclick=downloadTemplate;
$("importCsv").onclick=async()=>{try{await importCsv()}catch(e){say("studentStatus",e.message,"error")}};
$("uploadDoc").onclick=async()=>{const b=$("uploadDoc");b.disabled=true;try{await uploadDocument()}catch(e){say("docStatus",e.message,"error")}finally{b.disabled=false}};
$("createBackup").onclick=async()=>{const b=$("createBackup");b.disabled=true;try{await createBackup()}catch(e){say("backupStatus",e.message,"error")}finally{b.disabled=false}};
$("downloadBackup").onclick=()=>downloadLatestBackup().catch(e=>say("backupStatus",e.message,"error"));
$("restoreBackup").onclick=async()=>{try{await restoreBackup()}catch(e){say("backupStatus",e.message,"error")}};
$("signOut").onclick=async()=>{await client?.auth.signOut();location.href="./index.html"};
(async()=>{
 try{
  if(!SUPABASE_URL||!SUPABASE_KEY)throw new Error("AnywherePC cloud connection is not configured.");
  client=createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:window.localStorage,storageKey:"anywherepc-auth-v1"}});
  const {data:{user:current},error}=await client.auth.getUser();if(error)throw error;if(!current)throw new Error("Sign in to AnywherePC before opening institution records.");
  user=current;
  const inviteToken=new URLSearchParams(location.search).get("invite");
  let invitedOrganizationId=null;
  if(inviteToken){const {data:joinedOrg,error:inviteError}=await client.rpc("accept_organization_invitation",{p_invite_token:inviteToken});if(inviteError)throw inviteError;invitedOrganizationId=joinedOrg;history.replaceState({}, "", location.pathname);say("status","Invitation accepted. You have joined the institution.","success");}
  if(invitedOrganizationId)org={id:invitedOrganizationId};
  await loadOrganizations();
  if(!org){say("status","No school workspace is linked to this account. Create an institution above, or ask its owner to add your account.","status");}
 }catch(e){say("status",e.message,"error");}
})();
