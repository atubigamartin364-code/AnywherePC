import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 try{
  const authorization=req.headers.get("Authorization")||"";
  if(!authorization.startsWith("Bearer "))return reply({error:"Device token required"},401);
  const url=Deno.env.get("SUPABASE_URL"),secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||Deno.env.get("ANYWHEREPC_SECRET_KEY");
  if(!url||!secret)return reply({error:"Server configuration missing"},500);
  const admin=createClient(url,secret);
  const body=await req.json(),deviceId=String(body.device_id||""),action=String(body.action||"");
  if(!deviceId||!["publish","encounter"].includes(action))return reply({error:"Device ID and valid action required"},400);
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(authorization.slice(7)));
  const tokenHash=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join("");
  const {data:token,error:tokenError}=await admin.from("device_agent_tokens").select("device_id,owner_id").eq("token_hash",tokenHash).eq("device_id",deviceId).is("revoked_at",null).maybeSingle();
  if(tokenError||!token)return reply({error:"Invalid or revoked device token"},401);
  const {data:scannerEnrollment,error:scannerEnrollmentError}=await admin.from("device_recovery_enrollments")
    .select("enrollment_status,community_bluetooth_enabled,encounter_location_enabled")
    .eq("device_id",token.device_id).eq("owner_id",token.owner_id).maybeSingle();
  if(scannerEnrollmentError)throw scannerEnrollmentError;
  if(!scannerEnrollment||scannerEnrollment.enrollment_status!=="active"||!scannerEnrollment.community_bluetooth_enabled)
    return reply({error:"Bluetooth community recovery is not enabled for this device"},403);
  // Only a token-authenticated device request may trigger expired-beacon cleanup.
  await admin.from("device_ble_beacons").delete().lt("expires_at",new Date().toISOString());
  const beaconHash=String(body.beacon_hash||"");
  if(!/^[a-f0-9]{32,128}$/i.test(beaconHash))return reply({error:"Invalid beacon identifier"},400);
  if(action==="publish"){
   const published=body.published_at?new Date(body.published_at):new Date();
   if(!Number.isFinite(published.getTime())||published.getTime()>Date.now()+300000||Date.now()-published.getTime()>86400000)return reply({success:true,expired:true});
   const ttl=Math.min(1440,Math.max(1,Number(body.ttl_minutes)||1440));
   const expiresAt=new Date(published.getTime()+ttl*60000).toISOString();
   if(new Date(expiresAt).getTime()<=Date.now())return reply({success:true,expired:true});
   const {error}=await admin.from("device_ble_beacons").upsert({beacon_hash:beaconHash,device_id:token.device_id,owner_id:token.owner_id,expires_at:expiresAt,updated_at:new Date().toISOString()},{onConflict:"beacon_hash"});
   if(error)throw error;
   return reply({success:true,expires_at:expiresAt});
  }
  const detected=body.detected_at?new Date(body.detected_at):new Date();
  if(!Number.isFinite(detected.getTime())||detected.getTime()>Date.now()+300000||Date.now()-detected.getTime()>86400000)return reply({error:"Encounter timestamp outside accepted 24-hour window"},400);
  const {data:beacon,error:beaconError}=await admin.from("device_ble_beacons").select("device_id,owner_id").eq("beacon_hash",beaconHash).gt("expires_at",new Date().toISOString()).maybeSingle();
  if(beaconError)throw beaconError;
  if(!beacon)return reply({success:true,matched:false,pending:true,retry_after_seconds:60},409);
  const {data:observedEnrollment,error:observedEnrollmentError}=await admin.from("device_recovery_enrollments")
    .select("enrollment_status,community_bluetooth_enabled")
    .eq("device_id",beacon.device_id).eq("owner_id",beacon.owner_id).maybeSingle();
  if(observedEnrollmentError)throw observedEnrollmentError;
  if(!observedEnrollment||observedEnrollment.enrollment_status!=="active"||!observedEnrollment.community_bluetooth_enabled)
    return reply({success:true,matched:false});
  if(beacon.device_id===token.device_id)return reply({success:true,matched:false});
  const lat=Number(body.latitude),lon=Number(body.longitude),accuracy=Number(body.accuracy_m);
  const hasCoords=scannerEnrollment.encounter_location_enabled&&Number.isFinite(lat)&&lat>=-90&&lat<=90&&Number.isFinite(lon)&&lon>=-180&&lon<=180;
  const delayed=Date.now()-detected.getTime()>120000;
  const {data:encounter,error:insertError}=await admin.from("device_ble_encounters").insert({
   observed_device_id:beacon.device_id,observed_owner_id:beacon.owner_id,scanner_device_id:token.device_id,scanner_owner_id:token.owner_id,
   detected_at:detected.toISOString(),rssi:Number.isInteger(body.rssi)&&body.rssi>=-127&&body.rssi<=20?body.rssi:null,
   scanner_latitude:hasCoords?lat:null,scanner_longitude:hasCoords?lon:null,
   location_accuracy_m:hasCoords&&Number.isFinite(accuracy)&&accuracy>=0?accuracy:null,
   scanner_area_name:typeof body.area_name==="string"?body.area_name.slice(0,180):null,source:delayed?"ble-offline-queued":"ble"
  }).select("id,detected_at,source").single();
  if(insertError)throw insertError;
  return reply({success:true,matched:true,delayed,encounter});
 }catch(error){console.error("BLE recovery report failed",error);return reply({error:"BLE recovery report failed"},500);}
});