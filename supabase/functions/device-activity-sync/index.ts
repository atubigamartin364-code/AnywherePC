import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const respond=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return respond({error:"Method not allowed"},405);
  try{
    const auth=req.headers.get("Authorization")||"";
    if(!auth.startsWith("Bearer "))return respond({error:"Device token required"},401);
    const url=Deno.env.get("SUPABASE_URL"),secret=(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("ANYWHEREPC_SECRET_KEY"));
    if(!url||!secret)return respond({error:"Server configuration missing"},500);
    const body=await req.json();
    if(!body.device_id||body.consent!==true||!Array.isArray(body.apps))return respond({error:"Device, explicit consent and app summary are required"},400);
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(auth.slice(7)));
    const tokenHash=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join("");
    const admin=createClient(url,secret);
    const {data:device,error:tokenError}=await admin.from("device_agent_tokens").select("device_id,owner_id")
      .eq("token_hash",tokenHash).eq("device_id",body.device_id).is("revoked_at",null).maybeSingle();
    if(tokenError||!device)return respond({error:"Invalid or revoked device token"},401);
    // Enforce the account owner's current cloud preference as well as the
    // Windows agent's local consent. A stale local setting cannot override Pause.
    const {data:consents,error:consentError}=await admin.from("device_activity_preferences")
      .select("category").eq("user_id",device.owner_id).eq("device_id",device.device_id)
      .in("category",["app_usage","screen_time"]).eq("enabled",true).limit(1);
    if(consentError)return respond({error:"Could not verify the owner's activity-history preference"},500);
    if(!consents?.length)return respond({error:"Activity History is disabled for this device in AnywherePC. Enable App Timeline or Screen Time in Activity Centre first."},403);
    const date=new Date().toISOString().slice(0,10);
    const apps=body.apps.slice(0,40).map((a:any)=>({
      app:String(a.app||"Unknown application").replace(/[<>]/g,"").slice(0,100),
      foreground_ms:Math.max(0,Math.min(Number(a.foreground_ms)||0,86400000)),
      last_used_at:a.last_used_at?String(a.last_used_at).slice(0,40):null
    })).filter((a:any)=>a.foreground_ms>0);
    const metadata={summary_key:"windows-"+date,summary_date:date,days:1,period_start:date+"T00:00:00.000Z",
      period_end:new Date().toISOString(),apps,source:"windows_foreground_process",consent:true,
      capture_scope:"foreground process name and estimated duration only"};
    const {data:existing,error:findError}=await admin.from("device_sync_items").select("id")
      .eq("user_id",device.owner_id).eq("device_id",device.device_id).eq("item_type","activity_history")
      .eq("metadata->>summary_key",metadata.summary_key).maybeSingle();
    if(findError)return respond({error:"Could not check existing summary"},500);
    const payload={user_id:device.owner_id,device_id:device.device_id,item_type:"activity_history",title:"Windows app usage summary",metadata};
    const result=existing
      ? await admin.from("device_sync_items").update({title:payload.title,metadata,updated_at:new Date().toISOString()}).eq("id",existing.id).eq("user_id",device.owner_id)
      : await admin.from("device_sync_items").insert(payload);
    if(result.error)return respond({error:"Could not save activity summary"},500);
    await admin.from("device_sync_items").delete().eq("user_id",device.owner_id).eq("item_type","activity_history")
      .lt("created_at",new Date(Date.now()-7*86400000).toISOString());
    await admin.from("device_agent_tokens").update({last_used_at:new Date().toISOString()}).eq("device_id",device.device_id);
    return respond({success:true,saved_apps:apps.length,summary_date:date});
  }catch(error){console.error("Activity summary sync failed",error);return respond({error:"Activity summary sync failed"},500);}
});