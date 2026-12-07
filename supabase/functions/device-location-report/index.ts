import { createClient } from "npm:@supabase/supabase-js@2";
const headers = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
Deno.serve(async (req) => {
 const respond=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...headers,"Content-Type":"application/json"}});
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(req.method!=="POST")return respond({error:"Method not allowed"},405);
 try{
  const auth=req.headers.get("Authorization")||"";
  if(!auth.startsWith("Bearer "))return respond({error:"Device token required"},401);
  const url=Deno.env.get("SUPABASE_URL"),secret=(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("ANYWHEREPC_SECRET_KEY"));
  if(!url||!secret)return respond({error:"Server configuration missing"},500);
  const admin=createClient(url,secret),body=await req.json();
  if(!body.device_id||!Number.isFinite(body.latitude)||!Number.isFinite(body.longitude))return respond({error:"Device ID and valid coordinates required"},400);
  if(body.latitude < -90 || body.latitude > 90 || body.longitude < -180 || body.longitude > 180)return respond({error:"Coordinates out of range"},400);
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(auth.slice(7)));
  const hash=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join("");
  const {data:token,error}=await admin.from("device_agent_tokens").select("device_id,owner_id").eq("token_hash",hash).is("revoked_at",null).eq("device_id",body.device_id).maybeSingle();
  if(error||!token)return respond({error:"Invalid or revoked device token"},401);
  const {data,error:insertError}=await admin.from("device_locations").insert({
   device_id:token.device_id,user_id:token.owner_id,latitude:body.latitude,longitude:body.longitude,
   accuracy_m:Number.isFinite(body.accuracy_m)?body.accuracy_m:null,captured_at:new Date().toISOString(),source:"user-consented-android-location"
  }).select("id,captured_at").single();
  if(insertError){console.error(insertError.message);return respond({error:"Could not save device location"},500);}
  return respond({success:true,location:data});
 }catch(error){console.error(error);return respond({error:"Location report failed"},500);}
});