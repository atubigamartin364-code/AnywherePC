// DWSE Smart Setup — grouped first-run configuration with guided instructions.
const KEY = () => "dwse-smart-setup-v1:" + (window.apcSetupUserId || "device");
const groups = [
 {title:"1. Basic app setup",intro:"Prepare the essentials so AnywherePC can keep you informed and connected.",items:[
  ["notifications","Allow notifications","Notifications tell you when monitoring needs attention or another device requests approval.","notifications","required"],
  ["connection","Confirm account connection","Your secure sign-in and cloud connection must remain active. This is checked by AnywherePC after sign-in.","app","required"]
 ]},
 {title:"2. Background operation & performance",intro:"Help monitoring continue reliably when the app is not on screen.",items:[
  ["battery","Battery optimisation","Allow unrestricted/background battery use if you want reliable background monitoring. Some phones use different wording.","battery","recommended"],
  ["autostart","Auto-start / background launch","If your phone has an Auto-start or App launch setting, allow AnywherePC to start when needed. This setting differs by manufacturer.","app","recommended"]
 ]},
 {title:"3. Device protection & recovery",intro:"These permissions are only needed for the recovery features you choose to use.",items:[
  ["location","Location access","Needed only for location sharing and lost-device recovery. Choose the access level you are comfortable with.","location","optional"],
  ["bluetooth","Bluetooth / nearby devices","Needed only for nearby-device discovery and recovery. Nearby detection is not the same as GPS location.","bluetooth","optional"],
  ["deviceadmin","Device administration","Only enable this when you deliberately use supported device-protection commands. It does not grant silent access to your device.","security","optional"]
 ]},
 {title:"4. Camera, microphone & screen sharing",intro:"Review these only if you intend to use the corresponding communication features.",items:[
  ["camera","Camera permission","Needed when you choose a feature that captures or shares camera video.","camera","optional"],
  ["microphone","Microphone permission","Needed when you choose voice calls, live lectures or audio capture.","app","optional"],
  ["screencapture","Screen capture","Android will show a separate system confirmation whenever screen capture starts. It cannot be permanently pre-approved here.","app","optional"]
 ]},
 {title:"5. Files & productivity",intro:"Allow file access only when a file feature asks for it. Modern Android uses a system file picker for many actions.",items:[
  ["files","Files and document access","Needed when you select, import, export or save documents. Choose files through the system picker when prompted.","app","optional"]
 ]},
 {title:"6. Security & privacy",intro:"Protect access to your account and choose which optional information features you use.",items:[
  ["biometric","Biometric unlock","Set up fingerprint, face or device credential in your phone settings, then enable app lock inside AnywherePC settings.","security","recommended"],
  ["usage","Usage access","Only needed for optional app-usage summaries. It is a sensitive Android special permission.","usage","optional"]
 ]}
];
const descriptions = {
 notifications:"Open AnywherePC notification settings and allow notifications. This helps you notice device alerts, invitation requests and monitoring status.",
 app:"Open the AnywherePC app information page. From there, review Permissions, Battery and Background activity. Android menu names vary by phone.",
 battery:"Open battery optimisation settings. Find AnywherePC and allow unrestricted/background use if you want monitoring to continue reliably. This can increase battery use.",
 location:"Open app permissions and choose Location only if you want location sharing or lost-device recovery. You can revoke it later.",
 bluetooth:"Open Bluetooth settings and turn Bluetooth on if you want nearby-device features. Also allow Nearby devices for AnywherePC when Android asks.",
 security:"Review your device security settings. Enable a screen lock or biometrics only if you want those protections. Device administration is requested separately by the feature that needs it.",
 camera:"Open app permissions and allow Camera only if you plan to use camera features.",
 usage:"Open Usage access and allow AnywherePC only if you want app-usage summaries. This permission can reveal app-usage patterns.",
};
let active = null, speechTimer = null, speechPaused = false, currentIndex = 0, busy = false;
const allItems = groups.flatMap(g=>g.items);
const readState=()=>{try{return JSON.parse(localStorage.getItem(KEY())||"{}")}catch{return {}}};
const writeState=s=>{try{localStorage.setItem(KEY(),JSON.stringify(s))}catch{}};
const isDone=id=>!!readState().done?.[id];
const setDone=(id,value)=>{const s=readState();s.done={...(s.done||{}),[id]:value};writeState(s)};
const isNative=()=>!!window.Capacitor?.isNativePlatform?.();
const nativeAndroid=()=>isNative()&&window.Capacitor.getPlatform()==="android";
const speak=(message)=>{if(!active||active.mode==="text"||active.mode==="silent"||speechPaused)return;
 if(window.apcSetupSpeech?.speak){window.apcSetupSpeech.speak({text:message,rate:1.08}).catch(()=>webSpeak(message));return}
 webSpeak(message)};
const webSpeak=(message)=>{if(!window.speechSynthesis||typeof SpeechSynthesisUtterance==="undefined")return;window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(message);u.rate=1.08;u.pitch=1;u.volume=1;const voices=speechSynthesis.getVoices();const preferred=voices.find(v=>/^en(-|_)(GB|US)/i.test(v.lang))||voices.find(v=>/^en/i.test(v.lang));if(preferred)u.voice=preferred;speechSynthesis.speak(u)};
const stopSpeech=()=>{clearInterval(speechTimer);speechTimer=null;window.speechSynthesis?.cancel();window.apcSetupSpeech?.stop?.().catch?.(()=>{})};
function announce(message){const line=active?.querySelector("#dwseGuideLine");if(line)line.textContent=message;if(active?.mode==="voice"||active?.mode==="both"){speak(message);clearInterval(speechTimer);speechTimer=setInterval(()=>{if(active&&!speechPaused)speak(message)},28000)}}
function statusLabel(id){const state=readState();return state.done?.[id]?"Completed":state.skipped?.[id]?"Not using this feature":"Not confirmed"}
function render(){
 if(!active)return;
 const group=groups[currentIndex],state=readState(),doneCount=allItems.filter(x=>state.done?.[x[0]]||state.skipped?.[x[0]]).length;
 active.querySelector("#dwseProgress").textContent=doneCount+" of "+allItems.length+" settings reviewed";
 active.querySelector("#dwseProgressBar").style.width=(doneCount/allItems.length*100)+"%";
 active.querySelector("#dwseGroupTitle").textContent=group.title;
 active.querySelector("#dwseGroupIntro").textContent=group.intro;
 active.querySelector("#dwseItems").innerHTML=group.items.map(([id,title,why,setting,level])=>{
  const done=!!state.done?.[id],skipped=!!state.skipped?.[id];
  return '<article class="dwse-setup-item"><div class="dwse-item-head"><strong>'+title+'</strong><span class="dwse-tag '+(level==='required'?'req':level==='recommended'?'rec':'opt')+'">'+(level==='required'?'Essential':level==='recommended'?'Recommended':'Optional')+'</span></div><p>'+why+'</p><small class="dwse-status">'+(done?'✓ Completed':skipped?'○ Not using this feature':'○ Not confirmed')+'</small><div class="dwse-item-actions"><button type="button" data-open="'+id+'">Open settings & guide me</button><button type="button" class="alt" data-done="'+id+'">'+(done?'Review again':'I have completed this')+'</button>'+(level!=="required"?'<button type="button" class="quiet" data-skip="'+id+'">'+(skipped?'Change choice':'I will not use this feature')+'</button>':'')+'</div></article>';
 }).join("");
 active.querySelector("#dwsePrev").disabled=currentIndex===0;
 active.querySelector("#dwseNext").textContent=currentIndex===groups.length-1?"Finish setup":"Next group →";
 active.querySelector("#dwseNext").disabled=group.items.some(x=>!state.done?.[x[0]]&&!state.skipped?.[x[0]]);
 active.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>openSetting(b.dataset.open));
 active.querySelectorAll("[data-done]").forEach(b=>b.onclick=()=>{setDone(b.dataset.done,true);const s=readState();s.skipped={...(s.skipped||{}),[b.dataset.done]:false};writeState(s);render();announce("Thank you. That setting has been marked as reviewed. Let's continue.");});
 active.querySelectorAll("[data-skip]").forEach(b=>b.onclick=()=>{const s=readState();s.skipped={...(s.skipped||{}),[b.dataset.skip]:true};s.done={...(s.done||{}),[b.dataset.skip]:false};writeState(s);render();announce("No problem. This feature will remain unavailable until you enable its permission later.");});
}
async function openSetting(id){
 const item=allItems.find(x=>x[0]===id);if(!item)return;
 const [,title,why,setting]=item;
 announce(title+". "+why);
 if(nativeAndroid()){
  try{
   if(window.apcOpenGuidedSetting){await window.apcOpenGuidedSetting(setting);return}
  }catch(e){console.warn("Settings deep link unavailable",e)}
 }
 if(setting==="notifications"&&"Notification"in window){try{if(Notification.permission==="default")await Notification.requestPermission()}catch{}}
 const paths={notifications:"Settings → Apps → AnywherePC → Notifications",battery:"Settings → Apps → AnywherePC → Battery → Unrestricted / Allow background activity",app:"Settings → Apps → AnywherePC → Permissions or Battery",location:"Settings → Apps → AnywherePC → Permissions → Location",bluetooth:"Settings → Bluetooth; then Settings → Apps → AnywherePC → Permissions → Nearby devices",security:"Settings → Security & privacy → Screen lock / Biometrics",camera:"Settings → Apps → AnywherePC → Permissions → Camera",usage:"Settings → Special app access → Usage access → AnywherePC"};
 const box=active.querySelector("#dwseGuideLine");if(box)box.textContent=why+"  "+(paths[setting]||"Open your device Settings and find AnywherePC.");
}
function injectStyles(){if(document.getElementById("dwseSmartSetupStyle"))return;const s=document.createElement("style");s.id="dwseSmartSetupStyle";s.textContent=`
#dwseSmartSetup{position:fixed;inset:0;z-index:2147483600;background:rgba(5,12,25,.98);color:#edf4ff;display:grid;place-items:center;padding:14px;overflow:auto;font:15px system-ui,Arial}
#dwseSmartSetup *{box-sizing:border-box}#dwseSmartSetup .dwse-card{width:min(760px,100%);max-height:96vh;overflow:auto;background:#111d31;border:1px solid #293c59;border-radius:20px;padding:clamp(16px,4vw,28px);box-shadow:0 20px 70px #0009}
#dwseSmartSetup h2{margin:5px 0 8px;font-size:clamp(23px,4vw,30px)}#dwseSmartSetup p{color:#b9c9df;line-height:1.55}
#dwseSmartSetup .dwse-brand{color:#58dfae;font-weight:800;letter-spacing:.12em;font-size:11px;text-transform:uppercase}
#dwseSmartSetup .dwse-progress{height:8px;background:#263852;border-radius:9px;overflow:hidden;margin:12px 0 5px}#dwseSmartSetup #dwseProgressBar{height:100%;width:0;background:#58dfae;transition:width .2s}
#dwseSmartSetup .dwse-controls{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}#dwseSmartSetup select{background:#17263d;color:#edf4ff;border:1px solid #38506d;border-radius:9px;padding:10px}
#dwseSmartSetup .dwse-setup-item{border:1px solid #293c59;background:#17263d;border-radius:13px;padding:13px;margin:10px 0}
#dwseSmartSetup .dwse-item-head{display:flex;justify-content:space-between;gap:10px;align-items:center}#dwseSmartSetup .dwse-setup-item p{margin:7px 0;font-size:13px}
#dwseSmartSetup .dwse-tag{font-size:10px;border-radius:20px;padding:4px 8px;white-space:nowrap}.req{background:#4a3520;color:#ffd28a}.rec{background:#173b37;color:#8af0c8}.opt{background:#263852;color:#bcd5f5}
#dwseSmartSetup .dwse-status{color:#58dfae}#dwseSmartSetup .dwse-item-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}
#dwseSmartSetup button{border:0;border-radius:9px;padding:10px 12px;background:#58dfae;color:#06251b;font-weight:750;cursor:pointer}
#dwseSmartSetup button.alt{background:#2a3e5d;color:#edf4ff}#dwseSmartSetup button.quiet{background:transparent;border:1px solid #425a78;color:#b9c9df}
#dwseSmartSetup button:disabled{opacity:.4}#dwseSmartSetup .dwse-footer{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:16px}
#dwseSmartSetup #dwseGuideLine{padding:12px;border-radius:10px;background:#0b1729;color:#d8e8ff;min-height:48px;font-size:13px}
#dwseSmartSetup .dwse-note{font-size:12px;color:#91a8c5}
`;document.head.append(s)}
async function askSetupAI(){
 const input=active?.querySelector("#dwseAIQuestion"),out=active?.querySelector("#dwseAIAnswer"),button=active?.querySelector("#dwseAskAI");
 if(!input||!out||!button)return;
 const question=input.value.trim()||"Guide me through the current AnywherePC setup step in simple terms: "+groups[currentIndex].title+". "+groups[currentIndex].intro;
 button.disabled=true;out.textContent="The AI assistant is preparing guidance…";
 try{
  const session=await active.client.auth.getSession();if(session.error)throw session.error;
  const token=session.data?.session?.access_token;if(!token)throw new Error("Your sign-in session expired. Please sign in again.");
  const {data,error}=await active.client.functions.invoke("edu-ai-tutor",{body:{mode:"it_support",messages:[{role:"user",content:"I am inside AnywherePC first-time setup. "+question+" Explain the setting, why it matters, exact safe steps for Android where possible, and what to do if the setting is unavailable. Do not claim to change settings for me."}]},headers:{Authorization:"Bearer "+token}});
  if(error)throw error;if(!data?.answer)throw new Error(data?.error||"The AI assistant returned no answer.");
  out.textContent=data.answer;announce(data.answer.slice(0,420));
 }catch(e){out.textContent="The online AI helper is unavailable right now: "+(e?.message||String(e))+". You can continue with the written guide and retry when connected."}
 finally{button.disabled=false}
}
function mount(client){
 if(active)return active;
 injectStyles();active=document.createElement("div");active.id="dwseSmartSetup";active.setAttribute("role","dialog");active.setAttribute("aria-modal","true");
 active.mode=readState().mode||"both";active.client=client;
 active.innerHTML='<section class="dwse-card"><div class="dwse-brand">DWSE Technologies · AnywherePC</div><h2>Let’s prepare your device</h2><p>Complete this guided setup before opening your dashboard. The assistant will explain each setting, take you to system settings where possible, and guide you to the next group.</p><div class="dwse-controls"><label for="dwseMode">Assistant mode</label><select id="dwseMode"><option value="both">Voice + text</option><option value="voice">Voice only</option><option value="text">Text only</option><option value="silent">Silent</option></select><button type="button" class="alt" id="dwsePause">Pause voice reminders</button></div><div id="dwseProgress">0 settings reviewed</div><div class="dwse-progress"><div id="dwseProgressBar"></div></div><h2 id="dwseGroupTitle"></h2><p id="dwseGroupIntro"></p><div id="dwseItems"></div><p id="dwseGuideLine" aria-live="polite">I’ll stay with you. Select “Open settings & guide me”, then return here when you are ready.</p><div class="dwse-ai-box"><label for="dwseAIQuestion">Ask the AI setup assistant</label><input id="dwseAIQuestion" maxlength="1200" placeholder="Ask why a setting is needed or how to find it" style="width:100%;padding:11px;border-radius:9px;background:#0b1729;color:#edf4ff;border:1px solid #38506d"><button type="button" id="dwseAskAI" style="margin-top:8px">Ask AI assistant</button><p id="dwseAIAnswer" aria-live="polite" style="white-space:pre-wrap;font-size:13px"></p></div><p class="dwse-note">Privacy note: sensitive permissions are optional until you choose the related feature. “Completed” records your confirmation; the app does not pretend it can verify settings that the operating system does not expose. You can change permissions later in system settings.</p><div class="dwse-footer"><button type="button" class="alt" id="dwsePrev">← Previous</button><button type="button" id="dwseNext">Next group →</button></div></section>';
 document.body.append(active);
 const mode=active.querySelector("#dwseMode");mode.value=active.mode;mode.onchange=()=>{active.mode=mode.value;const s=readState();s.mode=mode.value;writeState(s);if(mode.value==="voice"||mode.value==="both")announce("Voice guidance is now enabled. I will gently remind you about the current step.");else stopSpeech()};
 active.querySelector("#dwseAskAI").onclick=()=>askSetupAI();
 active.querySelector("#dwsePause").onclick=()=>{speechPaused=!speechPaused;active.querySelector("#dwsePause").textContent=speechPaused?"Resume voice reminders":"Pause voice reminders";if(speechPaused)stopSpeech();else announce("Voice reminders have resumed.")};
 active.querySelector("#dwsePrev").onclick=()=>{currentIndex=Math.max(0,currentIndex-1);render();announce(groups[currentIndex].title+". "+groups[currentIndex].intro)};
 active.querySelector("#dwseNext").onclick=()=>{if(currentIndex<groups.length-1){currentIndex++;render();announce(groups[currentIndex].title+". "+groups[currentIndex].intro);return}finish()};
 render();announce("Welcome to AnywherePC Smart Setup. I will guide you through each group. Choose voice, text, both or silent guidance.");
 return active;
}
function finish(){
 const s=readState(),missing=allItems.filter(x=>x[4]==="required"&&!s.done?.[x[0]]);
 if(missing.length){announce("Please complete the essential settings before continuing.");return}
 s.completedAt=new Date().toISOString();writeState(s);
 const setupClient=active?.client;
 if(setupClient?.auth?.updateUser)setupClient.auth.updateUser({data:{dwse_smart_setup_completed_at:s.completedAt}}).catch(error=>console.warn("Could not sync Smart Setup completion to account:",error));
 stopSpeech();active?.remove();active=null;window.dispatchEvent(new CustomEvent("dwse:setup-complete"));
}
export async function ensureSmartSetup(client){
 let s=readState();
 if(busy)return false;busy=true;
 try{
  let accountCompletedAt=null;
  try{const {data:{user},error}=await client.auth.getUser();if(!error)accountCompletedAt=user?.user_metadata?.dwse_smart_setup_completed_at||null}catch{}
  if(accountCompletedAt){s.completedAt=s.completedAt||accountCompletedAt;writeState(s);return true}
  if(s.completedAt)return true;
  const alreadyReviewed=allItems.every(([id])=>!!s.done?.[id]||!!s.skipped?.[id]);
  if(alreadyReviewed){s.completedAt=new Date().toISOString();writeState(s);client.auth.updateUser({data:{dwse_smart_setup_completed_at:s.completedAt}}).catch(error=>console.warn("Could not sync migrated Smart Setup completion:",error));return true}
  mount(client);
  return await new Promise(resolve=>window.addEventListener("dwse:setup-complete",()=>resolve(true),{once:true}));
 }finally{busy=false}
}
export function openSmartSetup(client){currentIndex=0;mount(client);return new Promise(resolve=>window.addEventListener("dwse:setup-complete",()=>resolve(true),{once:true}))}
export function resetSmartSetup(client){localStorage.removeItem(KEY());return openSmartSetup(client)}
