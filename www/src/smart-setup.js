// DWSE Smart Setup — text-only, first-login guided device configuration.
const KEY = () => "dwse-smart-setup-v2:" + (window.apcSetupUserId || "device");
const groups = [
 {title:"1. Notifications",intro:"Turn on notifications so AnywherePC can alert you about device status, security events and approval requests.",items:[
  {id:"notifications",title:"Allow AnywherePC notifications",why:"Open the app's notification controls and enable notifications. If Android shows notification categories, allow the important alert categories too.",setting:"notifications",required:true,steps:["Open AnywherePC's notification settings.","Turn on Allow notifications.","If notification categories are shown, enable the categories you want to receive."]}]},
 {title:"2. Background operation",intro:"These settings help device monitoring continue while AnywherePC is not open. They may use more battery.",items:[
  {id:"battery",title:"Allow background battery use",why:"Set AnywherePC to Unrestricted or Allow background activity if your phone offers that option.",setting:"battery",required:false,steps:["Open Android battery optimisation settings.","Find AnywherePC in the list.","Choose Don't optimise, Unrestricted or Allow background activity, depending on the wording."]},
  {id:"autostart",title:"Allow auto-start (if available)",why:"Some Android manufacturers provide an additional Auto-start or App launch switch. This is optional and the menu differs by phone.",setting:"app",required:false,steps:["Open AnywherePC App info.","Look for Auto-start, App launch or Background activity if your phone provides it.","Allow AnywherePC to start in the background. If no such option exists, leave this step as not available."]}]},
 {title:"3. App permissions",intro:"Camera, microphone and location are grouped because they are managed from AnywherePC's App info / Permissions area. Enable only the permissions for features you intend to use.",items:[
  {id:"camera",title:"Camera access",why:"Needed only when you use document scanning, camera sharing or video features.",setting:"app",required:false,steps:["Open App info → Permissions.","Select Camera.","Choose Allow only while using the app when you use camera features."]},
  {id:"microphone",title:"Microphone access",why:"Needed for voice calls, live classes or audio features.",setting:"app",required:false,steps:["In the same App permissions screen, select Microphone.","Choose Allow only while using the app when you use audio features."]},
  {id:"location",title:"Location access",why:"Needed only for location sharing or lost-device recovery. Choose the least access that supports your intended feature.",setting:"app",required:false,steps:["In App permissions, select Location.","Choose Allow only while using the app if you use location features.","If the feature requires it, enable the phone's Location service too."]}]},
 {title:"4. Nearby devices & Bluetooth",intro:"These two controls work together but live on different Android screens. Turn Bluetooth on, then grant AnywherePC Nearby devices access only if you use nearby discovery.",items:[
  {id:"bluetooth",title:"Turn Bluetooth on",why:"Needed only for nearby-device discovery. This changes the phone's Bluetooth radio setting.",setting:"bluetooth",required:false,steps:["Open Android Bluetooth settings.","Turn Bluetooth on.","Return to AnywherePC and verify the Bluetooth switch."]},
  {id:"nearby",title:"Allow Nearby devices for AnywherePC",why:"This app permission lets AnywherePC discover nearby devices when you deliberately use that feature.",setting:"app",required:false,steps:["Open AnywherePC App info → Permissions.","Select Nearby devices.","Choose Allow, then return to AnywherePC and verify."]}]},
 {title:"5. Device security",intro:"Protect the phone itself. Device lock and biometric unlock are separate from your AnywherePC account password.",items:[
  {id:"security",title:"Screen lock and biometrics",why:"Set a PIN, pattern or password first. Then enrol fingerprint or face unlock if your phone supports it. You can enable AnywherePC app lock later in Security settings.",setting:"security",required:false,steps:["Open Security & privacy or Security settings.","Set a secure screen lock (PIN, pattern or password).","Open Fingerprint or Face unlock and follow the phone's enrolment prompts.","Return to AnywherePC. You can enable app lock from the app's Security settings."]},
  {id:"deviceadmin",title:"Device administration (only when a feature asks)",why:"Do not enable device administration during general setup. AnywherePC will request it only when you deliberately activate a supported device-protection feature.",setting:"security",required:false,steps:["Leave this disabled unless you are activating a feature that explicitly requests it.","When requested, review the Android system explanation and the exact permissions before approving."]}]},
 {title:"6. Optional usage summaries",intro:"Usage access is a sensitive special permission. It is not required for ordinary device monitoring.",items:[
  {id:"usage",title:"Usage access",why:"Enable only if you want optional app-usage summaries. This can reveal patterns about app usage on this phone.",setting:"usage",required:false,steps:["Open Special app access → Usage access.","Select AnywherePC.","Turn on Allow usage access only if you want app-usage summaries."]}]},
 {title:"7. Account connection",intro:"Your AnywherePC account must remain signed in for cloud device records and cross-device features.",items:[
  {id:"connection",title:"Confirm secure account connection",why:"We check your signed-in session. This step does not ask you to share your password or security codes.",setting:null,required:true,steps:["Keep your AnywherePC account signed in.","If the connection check succeeds, continue to your dashboard."]}]}
];
let active=null,currentIndex=0,busy=false;
const readState=()=>{try{return JSON.parse(localStorage.getItem(KEY())||"{}")}catch{return {}}};
const writeState=s=>{try{localStorage.setItem(KEY(),JSON.stringify(s))}catch{}};
const allItems=groups.flatMap(g=>g.items);
const done=id=>!!readState().done?.[id];
const skipped=id=>!!readState().skipped?.[id];
function mark(id,status,verified=false){
 const s=readState();s.done={...(s.done||{}),[id]:status==="done"};s.skipped={...(s.skipped||{}),[id]:status==="skip"};s.verified={...(s.verified||{}),[id]:verified};writeState(s);
}
const nativeAndroid=()=>!!window.Capacitor?.isNativePlatform?.()&&window.Capacitor.getPlatform()==="android";
const nativeIOS=()=>!!window.Capacitor?.isNativePlatform?.()&&window.Capacitor.getPlatform()==="ios";
function injectStyles(){if(document.getElementById("dwseSmartSetupStyle"))return;const s=document.createElement("style");s.id="dwseSmartSetupStyle";s.textContent=`
#dwseSmartSetup{position:fixed;inset:0;z-index:2147483600;background:rgba(5,12,25,.98);color:#edf4ff;display:grid;place-items:center;padding:12px;overflow:auto;font:15px system-ui,Arial}
#dwseSmartSetup *{box-sizing:border-box}#dwseSmartSetup .dwse-card{width:min(760px,100%);max-height:97vh;overflow:auto;background:#111d31;border:1px solid #293c59;border-radius:20px;padding:clamp(15px,4vw,27px);box-shadow:0 20px 70px #0009}
#dwseSmartSetup h2{margin:5px 0 8px;font-size:clamp(22px,4vw,29px)}#dwseSmartSetup p{color:#b9c9df;line-height:1.55}
#dwseSmartSetup .dwse-brand{color:#58dfae;font-weight:800;letter-spacing:.12em;font-size:11px;text-transform:uppercase}
#dwseSmartSetup .dwse-progress{height:8px;background:#263852;border-radius:9px;overflow:hidden;margin:12px 0 5px}#dwseSmartSetup #dwseProgressBar{height:100%;width:0;background:#58dfae;transition:width .2s}
#dwseSmartSetup .dwse-setup-item{border:1px solid #293c59;background:#17263d;border-radius:13px;padding:13px;margin:10px 0}
#dwseSmartSetup .dwse-item-head{display:flex;justify-content:space-between;gap:10px;align-items:center}#dwseSmartSetup .dwse-setup-item p{margin:7px 0;font-size:13px}
#dwseSmartSetup .dwse-tag{font-size:10px;border-radius:20px;padding:4px 8px;white-space:nowrap}.req{background:#4a3520;color:#ffd28a}.opt{background:#263852;color:#bcd5f5}
#dwseSmartSetup .dwse-status{display:block;color:#58dfae;font-size:12px;margin-top:8px}
#dwseSmartSetup .dwse-steps{margin:10px 0;padding:10px 12px;background:#0b1729;border-radius:10px;color:#d8e8ff;font-size:13px;line-height:1.65}
#dwseSmartSetup .dwse-item-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}
#dwseSmartSetup button{border:0;border-radius:9px;padding:10px 12px;background:#58dfae;color:#06251b;font-weight:750;cursor:pointer;min-height:42px}
#dwseSmartSetup button.alt{background:#2a3e5d;color:#edf4ff}#dwseSmartSetup button.quiet{background:transparent;border:1px solid #425a78;color:#b9c9df}
#dwseSmartSetup button:disabled{opacity:.4}#dwseSmartSetup .dwse-footer{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:16px}
#dwseSmartSetup #dwseGuideLine{padding:12px;border-radius:10px;background:#0b1729;color:#d8e8ff;min-height:48px;font-size:13px}
#dwseSmartSetup .dwse-note{font-size:12px;color:#91a8c5}
`;document.head.append(s)}
function progress(){const state=readState();return allItems.filter(x=>state.done?.[x.id]||state.skipped?.[x.id]).length}
function render(){
 if(!active)return;
 const group=groups[currentIndex],state=readState();
 active.querySelector("#dwseProgress").textContent=progress()+" of "+allItems.length+" steps reviewed";
 active.querySelector("#dwseProgressBar").style.width=(progress()/allItems.length*100)+"%";
 active.querySelector("#dwseGroupTitle").textContent=group.title;
 active.querySelector("#dwseGroupIntro").textContent=group.intro;
 active.querySelector("#dwseItems").innerHTML=group.items.map(item=>{
  const stateLabel=state.done?.[item.id]?(state.verified?.[item.id]?"✓ Enabled and checked":"✓ Confirmed by you"):state.skipped?.[item.id]?"Not using this feature":"Not confirmed";
  const stepIndex=Math.min(Number(state.steps?.[item.id]||0),item.steps.length-1);
  const finalStep=stepIndex===item.steps.length-1;
  const stepText="Step "+(stepIndex+1)+" of "+item.steps.length+": "+item.steps[stepIndex];
  return '<article class="dwse-setup-item" data-item="'+item.id+'"><div class="dwse-item-head"><strong>'+item.title+'</strong><span class="dwse-tag '+(item.required?'req':'opt')+'">'+(item.required?'Essential':'Optional')+'</span></div><p>'+item.why+'</p><div class="dwse-steps" aria-live="polite">'+stepText+'</div><small class="dwse-status">'+stateLabel+'</small><div class="dwse-item-actions">'+(item.setting?'<button type="button" data-open="'+item.id+'">Open this setting</button>':'')+(finalStep?'<button type="button" class="alt" data-check="'+item.id+'">Verify / confirm completed</button>':'<button type="button" class="alt" data-next-step="'+item.id+'">Next instruction →</button>')+(stepIndex>0?'<button type="button" class="quiet" data-prev-step="'+item.id+'">← Previous step</button>':'')+(item.required?'':'<button type="button" class="quiet" data-skip="'+item.id+'">Not now</button>')+'</div></article>';
 }).join("");
 active.querySelector("#dwsePrev").disabled=currentIndex===0;
 active.querySelector("#dwseNext").textContent=currentIndex===groups.length-1?"Finish setup":"Next group →";
 active.querySelector("#dwseNext").disabled=group.items.some(x=>x.required&&!state.done?.[x.id]&&!state.skipped?.[x.id]);
 active.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>openSetting(b.dataset.open));
 active.querySelectorAll("[data-next-step]").forEach(b=>b.onclick=()=>{const s=readState();s.steps={...(s.steps||{}),[b.dataset.nextStep]:Math.min(Number(s.steps?.[b.dataset.nextStep]||0)+1,(allItems.find(x=>x.id===b.dataset.nextStep)?.steps.length||1)-1)};writeState(s);render();});
 active.querySelectorAll("[data-prev-step]").forEach(b=>b.onclick=()=>{const s=readState();s.steps={...(s.steps||{}),[b.dataset.prevStep]:Math.max(0,Number(s.steps?.[b.dataset.prevStep]||0)-1)};writeState(s);render();});
 active.querySelectorAll("[data-check]").forEach(b=>b.onclick=()=>verifySetting(b.dataset.check));
 active.querySelectorAll("[data-skip]").forEach(b=>b.onclick=()=>{mark(b.dataset.skip,"skip");render();message("This optional feature remains off. You can enable it later from the feature that needs it.");});
}
function message(text){const el=active?.querySelector("#dwseGuideLine");if(el)el.textContent=text;}
async function openSetting(id){
 const item=allItems.find(x=>x.id===id);if(!item)return;
 message("Follow the numbered instructions for "+item.title+". When you return, press “Verify / I have enabled it”.");
 if(!item.setting)return;
 try{
  if(nativeAndroid()&&window.apcOpenGuidedSetting){await window.apcOpenGuidedSetting(item.setting);return;}
  if(nativeIOS()){window.location.href="app-settings:";return;}
 }catch(e){message("Settings could not be opened automatically. Follow the steps shown on this screen. "+(e?.message||""));return;}
 message("If Android did not open a settings page, follow the instructions shown here manually. Return to AnywherePC and complete each step in order.");
}
async function verifySetting(id){
 const item=allItems.find(x=>x.id===id);if(!item)return;
 const currentStep=Number(readState().steps?.[id]||0);
 if(currentStep<item.steps.length-1){message("Please complete each instruction in order. Use “Next instruction” to continue through all "+item.steps.length+" steps.");return;}
 if(id==="connection"){
  try{const {data:{user},error}=await active.client.auth.getUser();if(error)throw error;if(!user)throw new Error("No active signed-in account was confirmed. Sign in again.");mark(id,"done",true);render();message("Account connection verified with the secure AnywherePC cloud account.");return;}
  catch(e){message("Connection not confirmed: "+(e?.message||String(e)));return;}
 }
 let result=null;
 if(nativeAndroid()&&window.apcCheckGuidedSetting&&item.setting){
  try{result=await window.apcCheckGuidedSetting(item.id);}catch(e){console.info("Native setting verification unavailable",e);}
 }
 if(result?.supported&&result.enabled===false){
  message("Not enabled yet. Android reports this setting is still off. Please follow the steps and try verification again.");return;
 }
 if(result?.supported&&result.enabled===true){
  mark(id,"done",true);render();message(item.title+" is enabled. The phone confirmed the setting.");return;
 }
 const confirmed=window.confirm("Please confirm: have you completed the steps for “"+item.title+"” in Android Settings? Choose OK only if you enabled it. If you could not find the option, choose Cancel and use “Not now” if this is optional.");
 if(!confirmed)return;
 mark(id,"done",false);render();message("Your confirmation has been recorded. This phone does not expose a reliable automatic check for this setting, so AnywherePC records your confirmation rather than claiming independent verification.");
}
function mount(client){
 if(active)return active;
 injectStyles();active=document.createElement("div");active.id="dwseSmartSetup";active.setAttribute("role","dialog");active.setAttribute("aria-modal","true");active.client=client;
 active.innerHTML='<section class="dwse-card"><div class="dwse-brand">DWSE Technologies · AnywherePC</div><h2>Prepare AnywherePC on this device</h2><p>Complete this text-guided first-time setup after registering or signing in. Each step explains what to enable and opens the closest matching Android settings screen. Return to verify before moving on.</p><div id="dwseProgress">0 settings reviewed</div><div class="dwse-progress"><div id="dwseProgressBar"></div></div><h2 id="dwseGroupTitle"></h2><p id="dwseGroupIntro"></p><div id="dwseItems"></div><p id="dwseGuideLine" aria-live="polite">Read the steps, open the setting, enable what you need, then return and verify. Optional features can be skipped.</p><p class="dwse-note">Privacy and safety: optional permissions remain off unless you enable them. Android may use different menu names. AnywherePC checks a setting only when Android exposes a reliable status; otherwise it asks you to confirm. It never claims that an unverified setting is enabled.</p><div class="dwse-footer"><button type="button" class="alt" id="dwsePrev">← Previous</button><button type="button" id="dwseNext">Next group →</button></div></section>';
 document.body.append(active);
 active.querySelector("#dwsePrev").onclick=()=>{currentIndex=Math.max(0,currentIndex-1);render();};
 active.querySelector("#dwseNext").onclick=()=>{if(currentIndex<groups.length-1){currentIndex++;render();return;}void finish();};
 render();return active;
}
async function finish(){
 const state=readState(),missing=allItems.filter(x=>x.required&&!state.done?.[x.id]);
 if(missing.length){message("Complete and verify the essential steps before finishing: "+missing.map(x=>x.title).join(", "));return;}
 state.completedAt=new Date().toISOString();writeState(state);
 try{await active?.client?.auth?.updateUser({data:{dwse_smart_setup_completed_at:state.completedAt}});}catch(error){console.warn("Could not sync Smart Setup completion to account:",error);}
 active?.remove();active=null;window.dispatchEvent(new CustomEvent("dwse:setup-complete"));
}
export async function ensureSmartSetup(client){
 if(busy)return false;busy=true;
 try{
  let user=null;try{const {data,error}=await client.auth.getUser();if(error)throw error;user=data?.user||null;}catch(e){console.warn("Could not retrieve setup account:",e);return false;}
  if(!user)return false;
  window.apcSetupUserId=user.id;
  const key=KEY(),state=readState();
  const accountCompletedAt=user.user_metadata?.dwse_smart_setup_completed_at;
  if(accountCompletedAt||state.completedAt)return true;
  // Migration: users who completed the previous voice-enabled wizard do not see setup again.
  const oldKey="dwse-smart-setup-v1:"+user.id;
  try{const old=JSON.parse(localStorage.getItem(oldKey)||"{}");if(old.completedAt){state.completedAt=old.completedAt;writeState(state);return true;}}catch{}
  currentIndex=0;mount(client);
  return await new Promise(resolve=>window.addEventListener("dwse:setup-complete",()=>resolve(true),{once:true}));
 }finally{busy=false;}
}
export function openSmartSetup(client){currentIndex=0;mount(client);return new Promise(resolve=>window.addEventListener("dwse:setup-complete",()=>resolve(true),{once:true}));}
export function resetSmartSetup(client){localStorage.removeItem(KEY());return openSmartSetup(client);}
