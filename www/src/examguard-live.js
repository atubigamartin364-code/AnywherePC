import {createClient} from "@supabase/supabase-js";
const $=id=>document.getElementById(id),params=new URLSearchParams(location.search),sessionId=params.get("session");
const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY;
let db,channel,session;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=v=>v?new Date(v).toLocaleTimeString():"—";
async function init(){
 if(!url||!key||!sessionId){$("status").textContent="Missing configuration or examination ID.";return;}
 db=createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,storage:window.localStorage,storageKey:"anywherepc-auth-v1"}});
 const {data:{session:auth}}=await db.auth.getSession();if(!auth){$("status").textContent="Sign in to AnywherePC first.";return;}
 const {data:s,error}=await db.from("examguard_sessions").select("id,title,course_code,status").eq("id",sessionId).single();
 if(error){$("status").textContent="You do not have permission to view this examination: "+error.message;return;}
 session=s;$("title").textContent=s.title+" · "+(s.course_code||"Examination")+" · "+s.status;
 await refresh();
 channel=db.channel("examguard-projection-"+sessionId)
 .on("postgres_changes",{event:"*",schema:"public",table:"examguard_participants",filter:"session_id=eq."+sessionId},refresh)
 .on("postgres_changes",{event:"*",schema:"public",table:"examguard_answers",filter:"session_id=eq."+sessionId},refresh)
 .subscribe();
 setInterval(()=>{if(!document.hidden)refresh()},30000);
}
async function refresh(){
 const [pr,ar]=await Promise.all([
 db.from("examguard_participants").select("student_id,matrix_number,full_name,status,last_seen_at").eq("session_id",sessionId).order("matrix_number"),
 db.from("examguard_answers").select("student_id,question_id,answer_status,last_saved_at,submitted_at,marks_awarded").eq("session_id",sessionId)
 ]);
 if(pr.error||ar.error){$("status").textContent=(pr.error||ar.error).message;return;}
 const people=pr.data||[],answers=ar.data||[],byStudent={};
 for(const a of answers)(byStudent[a.student_id]??=[]).push(a);
 const now=Date.now(),writing=people.filter(p=>(byStudent[p.student_id]||[]).some(a=>a.answer_status==="draft"&&now-new Date(a.last_saved_at).getTime()<90000));
 const submitted=answers.filter(a=>a.answer_status==="submitted").length,marked=answers.filter(a=>a.marks_awarded!==null).length;
 $("total").textContent=people.length;$("writing").textContent=writing.length;$("submitted").textContent=submitted;$("marked").textContent=marked;
 $("rows").innerHTML=people.map(p=>{
  const aa=byStudent[p.student_id]||[],draft=aa.some(a=>a.answer_status==="draft"&&now-new Date(a.last_saved_at).getTime()<90000),done=aa.filter(a=>a.answer_status==="submitted").length,graded=aa.filter(a=>a.marks_awarded!==null).length;
  const online=p.status==="active"||now-new Date(p.last_seen_at).getTime()<90000;
  const label=draft?"Currently writing":done?"Submitted answers":online?"In examination":"No recent activity";
  const cls=draft?"writing":done?"submitted":online?"":"offline";
  return '<tr><td><b>'+esc(p.full_name)+'</b></td><td>'+esc(p.matrix_number)+'</td><td><span class="pill '+cls+'">'+label+'</span></td><td>'+done+' submitted · '+graded+' marked</td><td>'+fmt(p.last_seen_at)+'</td></tr>';
 }).join("")||'<tr><td colspan="5">No students have joined yet.</td></tr>';
 $("status").textContent="Last refreshed "+new Date().toLocaleTimeString()+" · Updates automatically while this page remains open.";
}
$("fullscreen").addEventListener("click",()=>{if(!document.fullscreenElement)document.documentElement.requestFullscreen?.();else document.exitFullscreen?.();});
window.addEventListener("beforeunload",()=>{if(channel)db?.removeChannel(channel);});
init().catch(e=>$("status").textContent=e.message||String(e));
