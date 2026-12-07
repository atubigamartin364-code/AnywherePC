import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const respond = (body: unknown, status=200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type":"application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", {headers:cors});
  if (req.method !== "POST") return respond({error:"Method not allowed"},405);
  try {
    const auth=req.headers.get("Authorization")||"";
    if (!auth.startsWith("Bearer ")) return respond({error:"Device token required"},401);
    const token=auth.slice(7), url=Deno.env.get("SUPABASE_URL"), secret=(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("ANYWHEREPC_SECRET_KEY"));
    if (!url||!secret) return respond({error:"Server configuration missing"},500);
    const body=await req.json();
    if (!body.device_id) return respond({error:"Device ID required"},400);
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
    const tokenHash=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join("");
    const admin=createClient(url,secret);
    const {data:device,error:tokenError}=await admin.from("device_agent_tokens")
      .select("device_id,owner_id").eq("token_hash",tokenHash).eq("device_id",body.device_id)
      .is("revoked_at",null).maybeSingle();
    if(tokenError||!device)return respond({error:"Invalid or revoked device token"},401);
    await admin.from("device_agent_tokens").update({last_used_at:new Date().toISOString()}).eq("device_id",device.device_id);
    const now=new Date().toISOString();
    const {data,error}=await admin.from("device_sync_items")
      .select("id,title,metadata").eq("user_id",device.owner_id).eq("item_type","study_reminder")
      .is("metadata->completed_at",null).lte("metadata->>alarm_at",now)
      .order("updated_at",{ascending:true}).limit(30);
    if(error)return respond({error:"Could not retrieve study reminders"},500);
    const due=(data||[]).filter((item:any)=>!item.metadata?.completed_at && !item.metadata?.notified_at)
      .map((item:any)=>({id:item.id,title:item.title,kind:item.metadata?.kind||"Reminder",
        alarm_at:item.metadata?.alarm_at,attached_path:item.metadata?.attached_path||null}));
    return respond({success:true,reminders:due,server_time:now});
  } catch(error) {
    console.error("Study reminder polling failed",error);
    return respond({error:"Study reminder polling failed"},500);
  }
});