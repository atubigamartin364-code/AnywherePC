import { createClient } from "@supabase/supabase-js";
import { Capacitor, registerPlugin } from "@capacitor/core";
const NativeScreenCapture=registerPlugin("ScreenCapture");
const $=id=>document.getElementById(id);
const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase=createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:window.localStorage,storageKey:"anywherepc-auth-v1"}});
let user=null,connection=null,partnerId=null,partnerEmail="",presenceChannel=null,chatChannel=null,signalChannel=null,pc=null,localStream=null,callPoll=null,seenSignalIds=new Set(),pendingCandidates=[],lastPartnerOnline=null,heartbeatTimer=null,screenPc=null,screenStream=null,screenCandidates=[],screenKind=null,nativeScreenShare=false,screenNativePoll=null;
const err=e=>e?.message||String(e);
const say=(id,msg)=>{const el=$(id);if(el)el.textContent=msg||""};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function requireUser(){const {data:{session},error}=await supabase.auth.getSession();if(error)throw error;if(!session){location.href="./index.html";return null;}const {data:{user:u},error:e}=await supabase.auth.getUser();if(e)throw e;user=u;$("account").textContent="Signed in as "+(u.email||"AnywherePC user");return u;}
function durationSince(stamp){if(!stamp)return "unknown duration";const ms=Math.max(0,Date.now()-new Date(stamp).getTime());const d=Math.floor(ms/86400000),h=Math.floor(ms%86400000/3600000),m=Math.floor(ms%3600000/60000);return d?d+"d "+h+"h":h?h+"h "+m+"m":m+"m";}
async function refreshAll(){
 if(!user)return;
 const {data:rows,error}=await supabase.from("relationship_connections").select("*").or("user_a.eq."+user.id+",user_b.eq."+user.id).order("created_at",{ascending:false});
 if(error)throw error;
 const incoming=(rows||[]).filter(x=>x.status==="pending"&&x.user_b===user.id);
 const outgoing=(rows||[]).filter(x=>x.status==="pending"&&x.user_a===user.id);
 $("pending").innerHTML=[...incoming.map(x=>'<div class="item"><b>Invitation received</b><br><small>From a registered AnywherePC user · '+new Date(x.created_at).toLocaleString()+'</small><br><button data-accept="'+x.id+'">Accept</button><button class="danger" data-decline="'+x.id+'">Decline</button></div>'),...outgoing.map(x=>'<div class="item">Invitation sent to '+esc(x.invited_email)+' · awaiting acceptance.</div>')].join("")||'<div class="item muted">No pending invitations.</div>';
 $("pending").querySelectorAll("[data-accept]").forEach(b=>b.onclick=()=>respond(b.dataset.accept,true));
 $("pending").querySelectorAll("[data-decline]").forEach(b=>b.onclick=()=>respond(b.dataset.decline,false));
 connection=(rows||[]).find(x=>x.status==="active")||null;
 if(!connection){partnerId=null;$("partnerStatus").textContent="No active relationship. Invite your partner or accept an invitation above.";$("presenceStatus").textContent="";$("endConnection").classList.add("hidden");disableSharedTools();return;}
 partnerId=connection.user_a===user.id?connection.user_b:connection.user_a;
 ["saveSettings","sendChat","audioCall","videoCall","shareWhatsAppScreen","shareBrowserScreen"].forEach(id=>{const el=$(id);if(el)el.disabled=false;});
 $("endConnection").classList.remove("hidden");
 const {data:partner}=await supabase.from("relationship_presence").select("*").eq("user_id",partnerId).maybeSingle();
 const online=!!partner?.is_online&&Date.now()-new Date(partner.heartbeat_at).getTime()<90000;
 $("partnerStatus").innerHTML='<b>Connected partner</b> <span class="pill '+(online?"online":"offline")+'">'+(online?"ONLINE":"OFFLINE")+'</span><br><small>Relationship active since '+(connection.accepted_at?new Date(connection.accepted_at).toLocaleString():"recently")+'</small>';
 const last=partner?.last_seen?new Date(partner.last_seen):null;
 $("presenceStatus").textContent=online?"Online since "+(partner.online_since?new Date(partner.online_since).toLocaleString():"recently"):last?"Last seen "+last.toLocaleString()+" · "+durationSince(last):"No presence report received yet.";
 if(lastPartnerOnline!==null&&lastPartnerOnline!==online&&Notification.permission==="granted")new Notification("AnywherePC Relationship",{body:online?"🥰 Your partner is online — send them a little love!":"💌 Your partner went offline. Leave a sweet message for when they return."});
 lastPartnerOnline=online;
 await loadSettings();await loadActivity();await loadMessages();subscribeLive();startPresence();
}
function disableSharedTools(){["saveSettings","sendChat","audioCall","videoCall","shareWhatsAppScreen","shareBrowserScreen","stopScreenShare"].forEach(id=>$(id).disabled=true);}
async function respond(id,accept){const {error}=await supabase.rpc("relationship_respond_invite",{p_connection_id:id,p_accept:accept});if(error){say("inviteStatus",err(error));return;}say("inviteStatus",accept?"Invitation accepted. Each partner can now configure their own sharing settings.":"Invitation declined.");await refreshAll();}
$("sendInvite").onclick=async()=>{try{say("inviteStatus","Sending…");const email=$("inviteEmail").value.trim();const {data,error}=await supabase.rpc("relationship_send_invite",{p_email:email});if(error)throw error;$("inviteEmail").value="";say("inviteStatus","Invitation sent. The other person must sign in and accept.");await refreshAll();}catch(e){say("inviteStatus",err(e));}};
const settingIds=["share_presence","share_app_usage","share_chat_activity","share_audio_activity","share_video_activity","share_call_activity","share_photos","share_files","share_whatsapp_screen","share_browser_screen","allow_partner_screen_share"];
async function loadSettings(){if(!connection)return;const {data,error}=await supabase.from("relationship_sharing_settings").select("*").eq("connection_id",connection.id).eq("user_id",user.id).maybeSingle();if(error)throw error;const s=data||{};settingIds.forEach(k=>$(k).checked=s[k]??(k==="share_presence"));$("duration").value="forever";if(s.duration_until){const days=Math.max(1,Math.ceil((new Date(s.duration_until)-Date.now())/86400000));$("duration").value=String([1,7,14,30,90,180].find(n=>n>=days)||180);}settingIds.forEach(id=>$(id).disabled=false);$("saveSettings").disabled=false;}
$("saveSettings").onclick=async()=>{if(!connection)return;try{const days=$("duration").value;const duration_until=days==="forever"?null:new Date(Date.now()+Number(days)*86400000).toISOString();const row={connection_id:connection.id,user_id:user.id,duration_until,updated_at:new Date().toISOString()};settingIds.forEach(k=>row[k]=$(k).checked);const {error}=await supabase.from("relationship_sharing_settings").upsert(row,{onConflict:"connection_id,user_id"});if(error)throw error;say("settingsStatus","Your sharing choices have been saved. Your partner can only see the categories you enabled.");}catch(e){say("settingsStatus",err(e));}};
async function startPresence(){if(!connection)return;clearInterval(heartbeatTimer);await beat();heartbeatTimer=setInterval(beat,60000);if(Notification.permission==="default"&&"Notification"in window)Notification.requestPermission().catch(()=>{});}
async function beat(){if(!user)return;try{const {data:old}=await supabase.from("relationship_presence").select("is_online,online_since").eq("user_id",user.id).maybeSingle();const now=new Date().toISOString();const row={user_id:user.id,is_online:true,online_since:old?.is_online&&old.online_since?old.online_since:now,last_seen:now,heartbeat_at:now};const {error}=await supabase.from("relationship_presence").upsert(row,{onConflict:"user_id"});if(error)throw error;}catch(e){say("presenceStatus","Presence heartbeat unavailable: "+err(e));}}
window.addEventListener("pagehide",()=>{if(user)supabase.from("relationship_presence").update({is_online:false,last_seen:new Date().toISOString(),heartbeat_at:new Date().toISOString()}).eq("user_id",user.id);});
async function loadActivity(){if(!connection)return;const {data,error}=await supabase.from("relationship_activity_events").select("actor_id,category,app_name,action,summary,duration_seconds,created_at").eq("connection_id",connection.id).order("created_at",{ascending:false}).limit(60);if(error)throw error;const rows=data||[];$("activityFeed").innerHTML=rows.length?rows.map(x=>'<div class="item"><b>'+esc(x.actor_id===user.id?"You": "Partner")+' · '+esc(x.category.replaceAll("_"," "))+'</b><br>'+esc(x.summary||x.action)+(x.app_name?" · "+esc(x.app_name):"")+(x.duration_seconds?" · "+Math.round(x.duration_seconds/60)+" min":"")+'<br><small>'+new Date(x.created_at).toLocaleString()+'</small></div>').join(""):'<div class="item muted">No activity is being shared yet. App activity is recorded only by supported, permission-enabled integrations.</div>';}
async function logEvent(category,action,summary){if(!connection)return;const {error}=await supabase.from("relationship_activity_events").insert({connection_id:connection.id,actor_id:user.id,category,action,summary});if(error)console.warn("relationship event not saved",error);}
async function loadMessages(){if(!connection)return;const {data,error}=await supabase.from("relationship_messages").select("id,sender_id,body,created_at").eq("connection_id",connection.id).order("created_at",{ascending:true}).limit(100);if(error)throw error;$("chatLog").innerHTML=(data||[]).map(m=>'<div class="chatmsg '+(m.sender_id===user.id?"mine":"")+'"><b>'+esc(m.sender_id===user.id?"You":"Partner")+'</b><br>'+esc(m.body)+'<br><small>'+new Date(m.created_at).toLocaleString()+'</small></div>').join("");$("chatLog").scrollTop=$("chatLog").scrollHeight;}
$("sendChat").onclick=async()=>{if(!connection)return;const body=$("chatInput").value.trim();if(!body)return;try{const {error}=await supabase.from("relationship_messages").insert({connection_id:connection.id,sender_id:user.id,body});if(error)throw error;$("chatInput").value="";await logEvent("chat","message_sent","Sent a message in Relationship Trust chat");await loadMessages();}catch(e){say("chatStatus",err(e));}};
$("chatInput").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();$("sendChat").click();}});
function subscribeLive(){if(!connection)return;if(presenceChannel)supabase.removeChannel(presenceChannel);if(chatChannel)supabase.removeChannel(chatChannel);if(signalChannel)supabase.removeChannel(signalChannel);
 presenceChannel=supabase.channel("relationship-presence-"+connection.id).on("postgres_changes",{event:"*",schema:"public",table:"relationship_presence",filter:"user_id=eq."+partnerId},()=>refreshPresence()).subscribe();
 chatChannel=supabase.channel("relationship-chat-"+connection.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"relationship_messages",filter:"connection_id=eq."+connection.id},()=>loadMessages()).subscribe();
  signalChannel=supabase.channel("relationship-signals-"+connection.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"relationship_call_signals",filter:"recipient_id=eq."+user.id},()=>pollSignals().catch(e=>say("callStatus",err(e)))).subscribe();
}
async function refreshPresence(){if(!connection)return;const {data:p}=await supabase.from("relationship_presence").select("*").eq("user_id",partnerId).maybeSingle();const online=!!p?.is_online&&Date.now()-new Date(p.heartbeat_at).getTime()<90000;$("partnerStatus").innerHTML='<b>Connected partner</b> <span class="pill '+(online?"online":"offline")+'">'+(online?"ONLINE":"OFFLINE")+'</span>';if(p?.last_seen)$("presenceStatus").textContent=online?"Online since "+new Date(p.online_since||p.heartbeat_at).toLocaleString():"Last seen "+new Date(p.last_seen).toLocaleString();if(lastPartnerOnline!==null&&lastPartnerOnline!==online&&Notification.permission==="granted")new Notification("AnywherePC Relationship",{body:online?"🥰 Your partner is online — send them a little love!":"💌 Your partner went offline. Leave a sweet message for when they return."});lastPartnerOnline=online;}
$("refresh").onclick=()=>refreshAll().catch(e=>say("pageError",err(e)));
$("endConnection").onclick=async()=>{if(!connection||!confirm("End this relationship connection now? This immediately stops sharing and disables the couple chat and calls."))return;try{await stopScreenShare(true);await endCall(false);const {error}=await supabase.rpc("relationship_revoke",{p_connection_id:connection.id});if(error)throw error;connection=null;await refreshAll();}catch(e){say("pageError",err(e));}};
async function sendSignal(recipient,signal){const {error}=await supabase.from("relationship_call_signals").insert({connection_id:connection.id,sender_id:user.id,recipient_id:recipient,signal});if(error)throw error;}
async function startCall(kind){if(!connection||!partnerId)return;try{say("callStatus","Requesting "+(kind==="video"?"camera and microphone":"microphone")+" permission…");localStream=await navigator.mediaDevices.getUserMedia({audio:true,video:kind==="video"});$("localVideo").srcObject=localStream;pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}]});localStream.getTracks().forEach(t=>pc.addTrack(t,localStream));pc.ontrack=e=>{$("remoteVideo").srcObject=e.streams[0]};pc.onicecandidate=e=>{if(e.candidate)sendSignal(partnerId,{type:"candidate",candidate:e.candidate.toJSON()}).catch(error=>say("callStatus",err(error)));};pc.onconnectionstatechange=()=>say("callStatus","Call connection: "+pc.connectionState);const offer=await pc.createOffer();await pc.setLocalDescription(offer);await sendSignal(partnerId,{type:"offer",description:offer,media:kind});$("hangup").disabled=false;say("callStatus","Calling your partner… waiting for them to answer.");await logEvent(kind==="video"?"video_call":"audio_call","call_started","Started an in-app "+kind+" call");startCallPolling();}catch(e){say("callStatus",err(e));await endCall(false);}}
$("audioCall").onclick=()=>startCall("audio");$("videoCall").onclick=()=>startCall("video");
async function pollSignals(){if(!connection)return;const {data,error}=await supabase.from("relationship_call_signals").select("id,sender_id,signal").eq("recipient_id",user.id).eq("connection_id",connection.id).order("created_at",{ascending:true}).limit(50);if(error)throw error;for(const row of data||[]){if(seenSignalIds.has(row.id))continue;seenSignalIds.add(row.id);const s=row.signal||{};
if(s.type==="screen_request"){await receiveNativeScreenRequest(row,s);}
else if(s.type==="screen_viewer_offer"&&nativeScreenShare&&Capacitor.isNativePlatform()&&Capacitor.getPlatform()==="android"){
 const state=await NativeScreenCapture.getStatus();
 if(state?.state!=="capturing-local"){await sendSignal(row.sender_id,{type:"screen_decline",reason:"capture_not_active"});await stopScreenShare(false);continue;}
 const answer=await NativeScreenCapture.connectToOffer({sdp:s.description?.sdp||""});
 await sendSignal(row.sender_id,{type:"screen_viewer_answer",description:{type:"answer",sdp:answer.sdp}});
 say("screenShareStatus","Your approved Android screen is now being shared with your partner.");
}
else if(s.type==="screen_viewer_answer"&&screenPc&&screenPc.signalingState==="have-local-offer"){
 await screenPc.setRemoteDescription(s.description);say("screenShareStatus","Your partner's Android screen is now being shared.");
}
else if(s.type==="screen_offer"){await receiveScreenOffer(row,s);}
else if(s.type==="screen_answer"&&screenPc&&screenPc.signalingState==="have-local-offer"){await screenPc.setRemoteDescription(s.description);for(const candidate of screenCandidates.splice(0)){try{await screenPc.addIceCandidate(candidate)}catch{}}say("screenShareStatus","Your partner accepted. Your selected screen is now being shared.");}
else if(s.type==="screen_candidate"&&s.candidate){if(screenPc&&screenPc.remoteDescription){try{await screenPc.addIceCandidate(s.candidate)}catch{}}else screenCandidates.push(s.candidate);}
else if(s.type==="screen_stop"){await stopScreenShare(false);say("screenShareStatus","Your partner stopped sharing their screen.");}
else if(s.type==="screen_decline"){await stopScreenShare(false);say("screenShareStatus",s.reason==="consent_not_enabled"?"Screen share could not start because mutual consent is not enabled.":"Your partner declined the screen share.");}
else if(s.type==="offer"){if(pc){await sendSignal(row.sender_id,{type:"busy"});continue;}const accepted=confirm("Your partner is calling. Answer the "+(s.media==="video"?"video":"audio")+" call?");if(!accepted){await sendSignal(row.sender_id,{type:"decline"});continue;}localStream=await navigator.mediaDevices.getUserMedia({audio:true,video:s.media==="video"});$("localVideo").srcObject=localStream;pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}]});localStream.getTracks().forEach(t=>pc.addTrack(t,localStream));pc.ontrack=e=>$("remoteVideo").srcObject=e.streams[0];pc.onicecandidate=e=>{if(e.candidate)sendSignal(row.sender_id,{type:"candidate",candidate:e.candidate.toJSON()}).catch(()=>{});};await pc.setRemoteDescription(s.description);for(const candidate of pendingCandidates.splice(0)){try{await pc.addIceCandidate(candidate)}catch{}}const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await sendSignal(row.sender_id,{type:"answer",description:answer});$("hangup").disabled=false;say("callStatus","Connected call with your partner.");startCallPolling();}
else if(s.type==="answer"&&pc&&pc.signalingState==="have-local-offer"){await pc.setRemoteDescription(s.description);for(const candidate of pendingCandidates.splice(0)){try{await pc.addIceCandidate(candidate)}catch{}}say("callStatus","Partner answered. Connecting…");}
else if(s.type==="candidate"&&s.candidate){if(pc&&pc.remoteDescription){try{await pc.addIceCandidate(s.candidate)}catch(e){console.warn(e)}}else{pendingCandidates.push(s.candidate)}}
else if(s.type==="hangup"){say("callStatus","Your partner ended the call.");await endCall(false,false);}
else if(["decline","busy"].includes(s.type)){say("callStatus",s.type==="busy"?"Partner is already on another call.":"Partner declined the call.");await endCall(false,false);}
} }
const screenIceServers=[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}];
async function startScreenShare(kind){
 if(!connection||!partnerId)return;
 const field=kind==="whatsapp"?"share_whatsapp_screen":"share_browser_screen";
 try{
  const {data:mine,error:mineError}=await supabase.from("relationship_sharing_settings").select("share_whatsapp_screen,share_browser_screen,duration_until").eq("connection_id",connection.id).eq("user_id",user.id).maybeSingle();
  if(mineError)throw mineError;
  if(!mine?.[field]||(mine.duration_until&&new Date(mine.duration_until)<=new Date()))throw new Error("First enable and save your "+(kind==="whatsapp"?"WhatsApp":"browser")+" screen-sharing consent in Your sharing controls.");
  const {data:partner,error:partnerError}=await supabase.from("relationship_sharing_settings").select("allow_partner_screen_share,duration_until").eq("connection_id",connection.id).eq("user_id",partnerId).maybeSingle();
  if(partnerError)throw partnerError;
  if(!partner?.allow_partner_screen_share||(partner.duration_until&&new Date(partner.duration_until)<=new Date()))throw new Error("Your partner has not enabled consent to receive a live screen share.");
  if(screenPc)await stopScreenShare(true);
  if(Capacitor.isNativePlatform()&&Capacitor.getPlatform()==="android"){
   say("screenShareStatus","Android will ask you to approve screen capture. A persistent AnywherePC notification will remain visible while sharing.");
   const grant=await NativeScreenCapture.requestPermission();
   if(!grant?.granted)throw new Error("Android screen-capture permission was not granted.");
   let captureState="starting";
   for(let attempt=0;attempt<15;attempt++){const state=await NativeScreenCapture.getStatus();captureState=state?.state||"unknown";if(captureState==="capturing-local")break;if(captureState==="error"||captureState==="stopped-by-system")throw new Error(state?.error||"Android screen capture could not start.");await new Promise(resolve=>setTimeout(resolve,400));}
   if(captureState!=="capturing-local")throw new Error("Android screen capture did not become active. Please try again.");
   nativeScreenShare=true;screenKind=kind;
   await sendSignal(partnerId,{type:"screen_request",media:kind});
   $("stopScreenShare").disabled=false;
   say("screenShareStatus","Android screen capture is active. Your partner must accept before viewing. You can switch to WhatsApp; the persistent notification provides a Stop sharing control.");
   await logEvent(kind==="whatsapp"?"whatsapp_screen":"browser_screen","screen_share_requested","Requested a voluntary Android "+kind+" screen share");
   if(screenNativePoll)clearInterval(screenNativePoll);
   screenNativePoll=setInterval(async()=>{if(!nativeScreenShare)return;try{const state=await NativeScreenCapture.getStatus();if(state?.state!=="capturing-local"){clearInterval(screenNativePoll);screenNativePoll=null;nativeScreenShare=false;if(connection&&partnerId)await sendSignal(partnerId,{type:"screen_stop"});$("stopScreenShare").disabled=true;say("screenShareStatus","Android screen capture stopped or was revoked.");}}catch{}},2500);
   return;
  }
  if(!navigator.mediaDevices?.getDisplayMedia)throw new Error("This browser does not support live screen capture. Use the installed Android app for Android screen sharing or a supported desktop browser.");
  say("screenShareStatus","Choose the WhatsApp window or browser screen in the operating-system screen picker. Nothing is captured until you select it.");
  screenStream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:15},audio:false});
  $("localScreenVideo").srcObject=screenStream;screenKind=kind;
  screenPc=new RTCPeerConnection({iceServers:screenIceServers});
  screenStream.getTracks().forEach(track=>screenPc.addTrack(track,screenStream));
  screenPc.onicecandidate=e=>{if(e.candidate)sendSignal(partnerId,{type:"screen_candidate",candidate:e.candidate.toJSON()}).catch(error=>say("screenShareStatus",err(error)));};
  screenPc.onconnectionstatechange=()=>say("screenShareStatus","Live screen share: "+screenPc.connectionState+". Stop sharing at any time.");
  const track=screenStream.getVideoTracks()[0];if(track)track.addEventListener("ended",()=>stopScreenShare(true));
  const offer=await screenPc.createOffer();await screenPc.setLocalDescription(offer);
  await sendSignal(partnerId,{type:"screen_offer",description:offer,media:kind});
  $("stopScreenShare").disabled=false;
  say("screenShareStatus","Screen sharing request sent. Your selected screen is visible only after your partner accepts.");
  await logEvent(kind==="whatsapp"?"whatsapp_screen":"browser_screen","screen_share_requested","Requested a voluntary live "+kind+" screen share");
 }catch(e){say("screenShareStatus",err(e));if(screenStream||screenPc)await stopScreenShare(false);}
}
async function receiveNativeScreenRequest(row,signal){
 if(screenPc){await sendSignal(row.sender_id,{type:"screen_decline",reason:"busy"});return;}
 const {data:mine,error:mineError}=await supabase.from("relationship_sharing_settings").select("allow_partner_screen_share,duration_until").eq("connection_id",connection.id).eq("user_id",user.id).maybeSingle();
 const {data:sender,error:senderError}=await supabase.from("relationship_sharing_settings").select("share_whatsapp_screen,share_browser_screen,duration_until").eq("connection_id",connection.id).eq("user_id",row.sender_id).maybeSingle();
 if(mineError||senderError)throw mineError||senderError;
 const allowed=signal.media==="whatsapp"?sender?.share_whatsapp_screen:signal.media==="browser"?sender?.share_browser_screen:false;
 const activeUntil=x=>!x?.duration_until||new Date(x.duration_until)>new Date();
 if(!mine?.allow_partner_screen_share||!activeUntil(mine)||!allowed||!activeUntil(sender)){await sendSignal(row.sender_id,{type:"screen_decline",reason:"consent_not_enabled"});return;}
 if(!confirm("Your partner requests to share their Android "+(signal.media==="whatsapp"?"WhatsApp":"browser")+" screen. Android shares the entire screen, not just WhatsApp. Accept this live share?")){await sendSignal(row.sender_id,{type:"screen_decline",reason:"declined"});return;}
 screenKind=signal.media;screenPc=new RTCPeerConnection({iceServers:screenIceServers});screenPc.addTransceiver("video",{direction:"recvonly"});
 screenPc.ontrack=e=>{$("partnerScreenVideo").srcObject=e.streams[0];say("screenShareStatus","Your partner is sharing their Android screen. You can stop viewing at any time.");};
 const offer=await screenPc.createOffer();await screenPc.setLocalDescription(offer);
 await new Promise(resolve=>{if(screenPc.iceGatheringState==="complete")return resolve();const timer=setTimeout(resolve,9000);screenPc.addEventListener("icegatheringstatechange",()=>{if(screenPc?.iceGatheringState==="complete"){clearTimeout(timer);resolve();}});});
 await sendSignal(row.sender_id,{type:"screen_viewer_offer",description:screenPc.localDescription,media:signal.media});
 say("screenShareStatus","Accepted. Connecting to your partner's Android screen…");
}
async function receiveScreenOffer(row,signal){
 if(screenPc){await sendSignal(row.sender_id,{type:"screen_decline",reason:"busy"});return;}
 const {data:mine,error:mineError}=await supabase.from("relationship_sharing_settings").select("allow_partner_screen_share,duration_until").eq("connection_id",connection.id).eq("user_id",user.id).maybeSingle();
 const {data:sender,error:senderError}=await supabase.from("relationship_sharing_settings").select("share_whatsapp_screen,share_browser_screen,duration_until").eq("connection_id",connection.id).eq("user_id",row.sender_id).maybeSingle();
 if(mineError||senderError)throw mineError||senderError;
 const categoryAllowed=signal.media==="whatsapp"?sender?.share_whatsapp_screen:signal.media==="browser"?sender?.share_browser_screen:false;
 const activeUntil=x=>!x?.duration_until||new Date(x.duration_until)>new Date();
 if(!mine?.allow_partner_screen_share||!activeUntil(mine)||!categoryAllowed||!activeUntil(sender)){
  await sendSignal(row.sender_id,{type:"screen_decline",reason:"consent_not_enabled"});
  say("screenShareStatus","Screen share declined automatically because the required mutual consent settings are not enabled.");return;
 }
 const accepted=confirm("Your partner requests to share their "+(signal.media==="whatsapp"?"WhatsApp":"browser")+" screen. You will see only the screen they select. Accept this live share?");
 if(!accepted){await sendSignal(row.sender_id,{type:"screen_decline",reason:"declined"});say("screenShareStatus","You declined the screen-sharing request.");return;}
 screenKind=signal.media;screenPc=new RTCPeerConnection({iceServers:screenIceServers});
 screenPc.ontrack=e=>{$("partnerScreenVideo").srcObject=e.streams[0];say("screenShareStatus","Your partner is sharing their selected screen. You can stop viewing at any time.");};
 screenPc.onicecandidate=e=>{if(e.candidate)sendSignal(row.sender_id,{type:"screen_candidate",candidate:e.candidate.toJSON()}).catch(error=>say("screenShareStatus",err(error)));};
 await screenPc.setRemoteDescription(signal.description);
 for(const candidate of screenCandidates.splice(0)){try{await screenPc.addIceCandidate(candidate)}catch{}}
 const answer=await screenPc.createAnswer();await screenPc.setLocalDescription(answer);
 await sendSignal(row.sender_id,{type:"screen_answer",description:answer});
 await logEvent(signal.media==="whatsapp"?"whatsapp_screen":"browser_screen","screen_share_accepted","Accepted a voluntary live "+signal.media+" screen share");
}
async function stopScreenShare(notify=true){
 if(notify&&connection&&partnerId&&(screenPc||nativeScreenShare)){try{await sendSignal(partnerId,{type:"screen_stop"});}catch{}}
 if(screenPc){screenPc.onicecandidate=null;screenPc.close();screenPc=null;}
 if(screenStream){screenStream.getTracks().forEach(t=>t.stop());screenStream=null;}
 if(screenNativePoll){clearInterval(screenNativePoll);screenNativePoll=null;}
 if(nativeScreenShare&&Capacitor.isNativePlatform()&&Capacitor.getPlatform()==="android"){try{await NativeScreenCapture.stop();}catch{}}
 nativeScreenShare=false;
 screenCandidates=[];$("localScreenVideo").srcObject=null;$("partnerScreenVideo").srcObject=null;$("stopScreenShare").disabled=true;
 say("screenShareStatus","Screen sharing is off.");
 if(connection&&screenKind)await logEvent(screenKind==="whatsapp"?"whatsapp_screen":"browser_screen","screen_share_ended","Ended the voluntary screen share");
 screenKind=null;
}
$("shareWhatsAppScreen").onclick=()=>startScreenShare("whatsapp");
$("shareBrowserScreen").onclick=()=>startScreenShare("browser");
$("stopScreenShare").onclick=()=>stopScreenShare(true);
document.querySelectorAll("[data-love-message]").forEach(button=>button.addEventListener("click",()=>{if(!connection){say("chatStatus","Connect with your partner first.");return;}$("chatInput").value=button.dataset.loveMessage;$("sendChat").click();}));
function startCallPolling(){if(callPoll)clearInterval(callPoll);callPoll=setInterval(()=>pollSignals().catch(e=>say("callStatus",err(e))),4000);}
async function endCall(log=true,notify=true){if(callPoll){clearInterval(callPoll);callPoll=null;}if(notify&&connection&&partnerId&&pc){try{await sendSignal(partnerId,{type:"hangup"});}catch{}}if(pc){pc.onicecandidate=null;pc.close();pc=null;}pendingCandidates=[];if(localStream){localStream.getTracks().forEach(t=>t.stop());localStream=null;}$("localVideo").srcObject=null;$("remoteVideo").srcObject=null;$("hangup").disabled=true;say("callStatus","Call ended.");if(log&&connection)await logEvent("audio_call","call_ended","Ended an in-app call");}
$("hangup").onclick=()=>endCall();
$("logout").onclick=async()=>{await stopScreenShare(true);await endCall(false);clearInterval(heartbeatTimer);if(presenceChannel)supabase.removeChannel(presenceChannel);if(chatChannel)supabase.removeChannel(chatChannel);await supabase.auth.signOut();location.href="./index.html";};
(async()=>{try{if(!url||!key)throw new Error("Supabase configuration is missing.");await requireUser();await refreshAll();setInterval(()=>{if(connection&&!document.hidden){refreshPresence().catch(()=>{});loadActivity().catch(()=>{});}},60000);}catch(e){say("pageError",err(e));}})();
