import { createClient } from "@supabase/supabase-js";
import { Capacitor, registerPlugin } from "@capacitor/core";
const NativeRecovery=registerPlugin("DeviceRecovery");
const NativeMonitoring=registerPlugin("DeviceMonitoring");
const $=id=>document.getElementById(id);
const url=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_ANON_KEY;
const client=url&&key?createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:localStorage,storageKey:"anywherepc-auth-v1"}}):null;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const set=(id,msg)=>{const el=$(id);if(el)el.textContent=msg;};
const functionUrl=url?url.replace(/\/$/,"")+"/functions/v1/recovery-portal":"";
let currentUser=null,ownedDevices=[];
async function refreshSession(){if(!client)return;const {data:{session}}=await client.auth.getSession();currentUser=session?.user||null;const signed=$("signedIn");signed.textContent=currentUser?"Signed in: "+(currentUser.email||"AnywherePC account"):"Sign in to enrol your own devices. Theft reports are open to everyone.";if(currentUser)await loadEnrollments();}
async function loadEnrollments(){
 const {data,error}=await client.from("device_records").select("id,device_name,device_type,operating_system").eq("user_id",currentUser.id).order("created_at",{ascending:false});
 if(error){set("enrollStatus","Could not load your devices: "+error.message);return;}
 ownedDevices=data||[];const select=$("enrollDevice");select.innerHTML="";
 if(!ownedDevices.length){select.add(new Option("No devices registered to this account",""));set("enrollStatus","Register your phone or computer in AnywherePC first, then return here to enrol it.");return;}
 ownedDevices.forEach(d=>select.add(new Option((d.device_name||"Device")+" · "+(d.device_type||d.operating_system||"Device"),d.id)));
 const {data:rows,error:readError}=await client.from("device_recovery_enrollments").select("device_id,enrollment_status,location_recovery_enabled,community_bluetooth_enabled,encounter_location_enabled,manufacturer_model,hardware_serial,imei_1,imei_2,registered_phone_number,device_colour").eq("owner_id",currentUser.id);
 if(readError){set("enrollStatus","Recovery settings unavailable: "+readError.message);return;}
 const existing=(rows||[]).find(x=>x.device_id===select.value);
 if(existing){$("registryModel").value=existing.manufacturer_model||"";$("registrySerial").value=existing.hardware_serial||"";$("registryImei1").value=existing.imei_1||"";$("registryImei2").value=existing.imei_2||"";$("registryPhone").value=existing.registered_phone_number||"";$("registryColour").value=existing.device_colour||"";$("recoveryLocation").checked=existing.location_recovery_enabled;$("recoveryBluetooth").checked=existing.community_bluetooth_enabled;$("encounterLocation").checked=existing.encounter_location_enabled;set("enrollStatus","Selected device status: "+existing.enrollment_status+".");}
 else{$("registryModel").value="";$("registrySerial").value="";$("registryImei1").value="";$("registryImei2").value="";$("registryPhone").value="";$("registryColour").value="";$("recoveryLocation").checked=true;$("recoveryBluetooth").checked=false;$("encounterLocation").checked=false;set("enrollStatus","This device is not enrolled yet.");}
 select.onchange=()=>{const row=(rows||[]).find(x=>x.device_id===select.value);$("registryModel").value=row?.manufacturer_model||"";$("registrySerial").value=row?.hardware_serial||"";$("registryImei1").value=row?.imei_1||"";$("registryImei2").value=row?.imei_2||"";$("registryPhone").value=row?.registered_phone_number||"";$("registryColour").value=row?.device_colour||"";$("recoveryLocation").checked=row?.location_recovery_enabled??true;$("recoveryBluetooth").checked=row?.community_bluetooth_enabled??false;$("encounterLocation").checked=row?.encounter_location_enabled??false;set("enrollStatus",row?"Selected device status: "+row.enrollment_status+".":"This device is not enrolled yet.");};
}
$("enrollSave").onclick=async()=>{
 const button=$("enrollSave");button.disabled=true;
 try{
  if(!currentUser)throw new Error("Sign in with your AnywherePC account first.");
  const deviceId=$("enrollDevice").value;if(!deviceId)throw new Error("Register a device first.");
  const location=$("recoveryLocation").checked,ble=$("recoveryBluetooth").checked,encounter=$("encounterLocation").checked;
  if(!location&&!ble)throw new Error("Enable location recovery, Bluetooth community recovery, or both.");
  if(encounter&&!ble)throw new Error("Encounter location context requires Bluetooth recovery.");
  if(!$("recoveryConsent").checked)throw new Error("Read and accept the recovery consent before enrolling.");
  const {error}=await client.from("device_recovery_enrollments").upsert({device_id:deviceId,owner_id:currentUser.id,enrollment_status:"active",location_recovery_enabled:location,community_bluetooth_enabled:ble,encounter_location_enabled:encounter,manufacturer_model:$("registryModel").value.trim()||null,hardware_serial:$("registrySerial").value.trim()||null,imei_1:$("registryImei1").value.trim()||null,imei_2:$("registryImei2").value.trim()||null,registered_phone_number:$("registryPhone").value.trim()||null,device_colour:$("registryColour").value.trim()||null,consent_version:1,consent_at:new Date().toISOString(),updated_at:new Date().toISOString()},{onConflict:"device_id"});
  if(error)throw error;
  const selected=ownedDevices.find(d=>String(d.id)===String(deviceId));
  const selectedPlatform=((selected?.device_type||"")+" "+(selected?.operating_system||"")).toLowerCase();
  const isAndroid=selectedPlatform.includes("android");
  if(isAndroid&&Capacitor.isNativePlatform()&&Capacitor.getPlatform()==="android"){
   const identity=await NativeMonitoring.getDeviceIdentity();
   if(String(identity?.installation_id)!==String(deviceId)){
    set("enrollStatus","Enrolment saved. To start background recovery, open AnywherePC on the same enrolled Android phone; this app installation is a different device.");
   }else{
    const result=await NativeRecovery.startRecovery({deviceId,locationEnabled:location,bleEnabled:ble,encounterLocationEnabled:encounter});
    set("enrollStatus","Enrolled. Android recovery service requested ("+(result?.state||"starting")+"). Check the visible AnywherePC recovery notification and grant requested permissions.");
   }
  }else if(isAndroid)set("enrollStatus","Device enrolled successfully. Open the installed AnywherePC Android app on this phone and grant the selected permissions to start background GPS/Bluetooth recovery. Browser enrolment alone cannot start native scanning.");
  else set("enrollStatus","Ownership and recovery preferences saved. The current background GPS/Bluetooth recovery agent is Android-only; Windows devices are registered in the safety registry but Windows recovery scanning is not yet implemented.");
 }catch(e){set("enrollStatus","Could not save enrolment: "+e.message);}
 finally{button.disabled=false;}
};
$("enrollPause").onclick=async()=>{
 try{if(!currentUser)throw new Error("Sign in first.");const deviceId=$("enrollDevice").value;if(!deviceId)throw new Error("Select a device.");
 const {error}=await client.from("device_recovery_enrollments").update({enrollment_status:"paused",location_recovery_enabled:false,community_bluetooth_enabled:false,encounter_location_enabled:false,updated_at:new Date().toISOString()}).eq("device_id",deviceId).eq("owner_id",currentUser.id);
 if(error)throw error;
 if(Capacitor.isNativePlatform()&&Capacitor.getPlatform()==="android"){try{const identity=await NativeMonitoring.getDeviceIdentity();if(String(identity?.installation_id)===String(deviceId))await NativeRecovery.stopRecovery();}catch{}}
 $("recoveryLocation").checked=false;$("recoveryBluetooth").checked=false;$("encounterLocation").checked=false;set("enrollStatus","Recovery enrolment paused. This device will no longer participate in the community network.");
 }catch(e){set("enrollStatus",e.message);}
};
$("reportForm").addEventListener("submit",async e=>{
 e.preventDefault();const button=$("reportSubmit");button.disabled=true;set("reportStatus","Submitting your report securely…");
 try{
  const form=new FormData(e.currentTarget),body=Object.fromEntries(form.entries());
  body.owner_attestation=$("ownerAttestation").checked;body.contact_consent=$("contactConsent").checked;body.device_registered=$("deviceRegistered").checked;
  const response=await fetch(functionUrl,{method:"POST",headers:{"Content-Type":"application/json","apikey":key},body:JSON.stringify(body)});
  const result=await response.json();if(!response.ok)throw new Error(result.error||"Report submission failed.");
  $("reportResult").classList.remove("hidden");$("caseNumber").textContent=result.case_number;$("reportForm").reset();set("reportStatus",result.message||"Report received.");
 }catch(err){set("reportStatus","Submission failed: "+err.message);}
 finally{button.disabled=false;}
});
async function loadAdminCases(){
 const {data:{session}}=await client.auth.getSession();if(!session)throw new Error("Sign in first.");
 const response=await fetch(functionUrl,{headers:{Authorization:"Bearer "+session.access_token,apikey:key}});
 const result=await response.json();if(!response.ok)throw new Error(result.error||"Admin access denied.");
 const cases=result.cases||[];set("adminIdentity","Administrator: "+(result.admin||"verified"));
 $("adminCases").innerHTML=cases.length?cases.map(c=>'<article class="case"><div class="casehead"><div><b>'+esc(c.case_number)+'</b><div class="muted">'+esc(c.device_make+" "+c.device_model)+" · "+esc(c.country+", "+c.incident_city)+'</div></div><span class="badge">'+esc(c.status)+'</span></div><p><b>Reporter:</b> '+esc(c.reporter_name)+' · '+esc(c.reporter_email||c.reporter_phone||"No contact provided")+'</p><p><b>Incident:</b> '+esc(c.incident_at||"Date not supplied")+' · '+esc(c.incident_area||"Area not supplied")+'</p><p><b>Last known location:</b> '+esc(c.last_known_location||"Not supplied")+'</p><p>'+esc(c.description)+'</p><details><summary>Private device identifiers and case details</summary><p>IMEI: '+esc(c.device_imei||"Not supplied")+'<br>Serial: '+esc(c.device_serial||"Not supplied")+'<br>Phone number: '+esc(c.device_phone_number||"Not supplied")+'<br>Colour: '+esc(c.device_color||"Not supplied")+'<br>Registered in AnywherePC: '+(c.device_registered?"Yes":"No")+'</p></details><label>Admin notes<textarea data-note="'+esc(c.id)+'" rows="2">'+esc(c.admin_notes||"")+'</textarea></label><div class="caseactions"><select data-status="'+esc(c.id)+'"><option value="under_review">Under review</option><option value="accepted">Accept case</option><option value="declined">Decline case</option><option value="more_information">Request more information</option><option value="recovery_in_progress">Recovery in progress</option><option value="recovered">Recovered</option><option value="closed">Close case</option></select><button data-save="'+esc(c.id)+'">Save decision</button></div></article>').join(""):'<p class="muted">No recovery reports have been submitted.</p>';
 $("adminCases").querySelectorAll("[data-status]").forEach(el=>{const item=cases.find(x=>x.id===el.dataset.status);el.value=item?.status==="submitted"?"under_review":item?.status||"under_review";});
 $("adminCases").querySelectorAll("[data-save]").forEach(button=>button.onclick=async()=>{
  button.disabled=true;try{const id=button.dataset.save;const {data:{session}}=await client.auth.getSession();const status=$("adminCases").querySelector('[data-status="'+id+'"]').value;const note=$("adminCases").querySelector('[data-note="'+id+'"]').value;
  const response=await fetch(functionUrl,{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token,apikey:key},body:JSON.stringify({id,status,admin_notes:note})});const result=await response.json();if(!response.ok)throw new Error(result.error||"Update failed.");set("adminStatus",result.case.case_number+" updated to "+result.case.status+".");await loadAdminCases();
  }catch(err){set("adminStatus",err.message);}finally{button.disabled=false;}
 });
}
$("adminRefresh").onclick=async()=>{try{set("adminStatus","Loading secure cases…");await loadAdminCases();set("adminStatus","Case list refreshed.");}catch(e){set("adminStatus",e.message);}};
(async()=>{if(!client){set("signedIn","Service configuration unavailable.");$("reportSubmit").disabled=true;return;}await refreshSession();const {data:{session}}=await client.auth.getSession();if(session){try{await loadAdminCases();$("adminPanel").classList.remove("hidden");}catch(e){set("adminStatus",e.message);}}client.auth.onAuthStateChange(()=>setTimeout(async()=>{await refreshSession();const {data:{session}}=await client.auth.getSession();if(session){try{await loadAdminCases();$("adminPanel").classList.remove("hidden");}catch{$("adminPanel").classList.add("hidden");}}else $("adminPanel").classList.add("hidden");},0));})();
