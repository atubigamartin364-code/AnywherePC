import { createClient } from "npm:@supabase/supabase-js@2";
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type, x-supabase-api-version","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const b64=(v:Uint8Array)=>btoa(String.fromCharCode(...v)).replace(/=/g,"").replaceAll("+","-").replaceAll("/","_");
const enc=(v:unknown)=>b64(new TextEncoder().encode(JSON.stringify(v)));
async function adminJwt(key:string,secret:string,room:string){const now=Math.floor(Date.now()/1000),input=enc({alg:"HS256",typ:"JWT"})+"."+enc({iss:key,sub:"anywherepc-room-moderator",nbf:now-5,iat:now,exp:now+300,video:{roomAdmin:true,room}}),cryptoKey=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]),sig=new Uint8Array(await crypto.subtle.sign("HMAC",cryptoKey,new TextEncoder().encode(input)));return input+"."+b64(sig);}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 try{
  const auth=req.headers.get("Authorization");if(!auth?.startsWith("Bearer "))return reply({error:"Sign in is required"},401);
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY"),lkUrl=Deno.env.get("LIVEKIT_URL"),lkKey=Deno.env.get("LIVEKIT_API_KEY"),lkSecret=Deno.env.get("LIVEKIT_API_SECRET");
  if(!url||!anon)return reply({error:"Supabase configuration is incomplete"},500);
  if(!lkUrl||!lkKey||!lkSecret)return reply({error:"LiveKit moderation is not configured. Add LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET to Supabase function secrets."},503);
  const db=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{autoRefreshToken:false,persistSession:false}});
  const {data:authData,error:authError}=await db.auth.getUser();if(authError||!authData.user)return reply({error:"Your session is invalid or expired"},401);
  const body=await req.json().catch(()=>({})),roomId=String(body?.room_id||""),action=String(body?.action||""),target=String(body?.user_id||"");
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if(!uuid.test(roomId))return reply({error:"A valid room ID is required"},400);
  if(!["speaker","student_video","revoke_all","remove"].includes(action))return reply({error:"Unsupported moderation action"},400);
  if(action!=="revoke_all"&&!uuid.test(target))return reply({error:"A valid student ID is required"},400);
  const {data:room,error:roomErr}=await db.from("lecture_rooms").select("id,lecturer_id,status").eq("id",roomId).eq("lecturer_id",authData.user.id).maybeSingle();
  if(roomErr)return reply({error:roomErr.message},400);if(!room||room.status!=="live")return reply({error:"Only the lecturer can moderate an active live room"},403);
  const {data:students,error:studentsErr}=await db.from("lecture_participants").select("user_id,can_speak,can_show_video").eq("room_id",roomId).eq("role","student").is("left_at",null);
  if(studentsErr)return reply({error:studentsErr.message},400);
  const active=students||[],targets=action==="revoke_all"?active:active.filter(p=>p.user_id===target);
  if(action!=="revoke_all"&&!targets.length)return reply({error:"Active student not found"},404);
  const roomName="apc-"+roomId,base=lkUrl.replace(/^wss:/i,"https:").replace(/^ws:/i,"http:").replace(/\/+$/,""),token=await adminJwt(lkKey,lkSecret,roomName);
  const call=async(method:string,payload:Record<string,unknown>)=>{const res=await fetch(base+"/twirp/livekit.RoomService/"+method,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload)});const raw=await res.text();let data:any={};try{data=raw?JSON.parse(raw):{};}catch{data={message:raw};}return {ok:res.ok,status:res.status,data};};
  const setPermission=async(identity:string,canPublish:boolean,sources:string[]=[] )=>{
   const found=await call("GetParticipant",{room:roomName,identity});
   if(!found.ok){if(found.status===404||/participant.*not found|does not exist/i.test(String(found.data?.msg||found.data?.message||"")))return false;throw new Error(found.data?.msg||found.data?.message||"Could not inspect participant");}
   const updated=await call("UpdateParticipant",{room:roomName,identity,permission:{canPublish,canPublishData:true,canSubscribe:true,canPublishSources:canPublish?sources:[]}});
   if(!updated.ok)throw new Error(updated.data?.msg||updated.data?.message||"Could not update participant permissions");
   if(!sources.includes("MICROPHONE")){for(const track of (Array.isArray(found.data?.tracks)?found.data.tracks:[])){const type=String(track?.type??"").toUpperCase(),source=String(track?.source??"").toUpperCase();if(type==="AUDIO"||type==="0"||source==="MICROPHONE"||source==="2"){const muted=await call("MutePublishedTrack",{room:roomName,identity,trackSid:track.sid,muted:true});if(!muted.ok&&muted.status!==404)throw new Error(muted.data?.msg||muted.data?.message||"Could not mute microphone");}}}
   return true;
  };
  if(action==="remove"){
   const removed=await call("RemoveParticipant",{room:roomName,identity:target});
   if(!removed.ok&&removed.status!==404&&!/participant.*not found|does not exist/i.test(String(removed.data?.msg||removed.data?.message||"")))throw new Error(removed.data?.msg||removed.data?.message||"Could not remove participant");
   const {error}=await db.from("lecture_participants").update({left_at:new Date().toISOString(),removed_at:new Date().toISOString(),can_speak:false,can_show_video:false}).eq("room_id",roomId).eq("user_id",target).eq("role","student").is("left_at",null);
   if(error)throw error;return reply({ok:true,action,message:"Student removed from the live room and blocked from rejoining."});
  }
  if(action==="revoke_all"||(action==="speaker"&&body?.allowed===true)){
   const exclude=action==="speaker"?target:null;
   let revoke=db.from("lecture_participants").update({can_speak:false,can_show_video:false}).eq("room_id",roomId).eq("role","student").is("left_at",null);
   if(exclude)revoke=revoke.neq("user_id",exclude);
   const {error}=await revoke;if(error)throw error;
   for(const p of active.filter(p=>p.user_id!==exclude))await setPermission(p.user_id,false,[]);
  }
  if(action==="revoke_all")return reply({ok:true,action,message:"All student microphone and camera permissions were revoked."});
  const allowed=body?.allowed===true;
  if(action==="student_video"){
   const {error:flagErr}=await db.from("lecture_participants").update({can_show_video:allowed}).eq("room_id",roomId).eq("user_id",target).eq("role","student").is("left_at",null);
   if(flagErr)throw flagErr;
   const student=active.find(p=>p.user_id===target);
   const sources:string[]=[];if(student?.can_speak)sources.push("MICROPHONE");if(allowed)sources.push("CAMERA");
   const connected=await setPermission(target,sources.length>0,sources);
   return reply({ok:true,action,allowed,connected,message:allowed?"Student camera permission granted. They can now join live video and start their camera.":"Student camera permission revoked."});
  }
  const {error:flagErr}=await db.from("lecture_participants").update({can_speak:allowed}).eq("room_id",roomId).eq("user_id",target).eq("role","student").is("left_at",null);
  if(flagErr)throw flagErr;
  const student=active.find(p=>p.user_id===target);
  const sources:string[]=[];if(allowed)sources.push("MICROPHONE");if(student?.can_show_video)sources.push("CAMERA");
  const connected=await setPermission(target,sources.length>0,sources);
  return reply({ok:true,action,allowed,connected,message:allowed?"Student microphone permission granted.":"Student microphone permission revoked."});
 }catch(e){console.error("livekit-moderate",e);return reply({error:e instanceof Error?e.message:"Moderation failed"},500);}
});
