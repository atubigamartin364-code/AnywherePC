// DWSE Smart Setup — short, privacy-first first-run setup.
// Android controls that require OS consent are opened for the user; they are never silently enabled.
const KEY=()=>"dwse-smart-setup-v3:"+(window.apcSetupUserId||"device");
let active=null,busy=false;
const tasks=[
 {id:"notifications",title:"Notifications",detail:"Allow security alerts and device status notifications.",setting:"notifications",optional:true},
 {id:"battery",title:"Background operation",detail:"If your phone offers it, allow unrestricted/background battery use so monitoring can continue. This may use more battery.",setting:"battery",optional:true},
 {id:"security",title:"Phone screen lock",detail:"Use a PIN, pattern or password. Fingerprint/face unlock can be added in your phone's security settings.",setting:"security",optional:true},
 {id:"usage",title:"App-usage summaries (optional)",detail:"Only enable this if you want usage summaries. It is a sensitive permission and is not needed for normal monitoring.",setting:"usage",optional:true}
];
const nativeAndroid=()=>!!window.Capacitor?.isNativePlatform?.()&&window.Capacitor.getPlatform()==="android";
const read=()=>{try{return JSON.parse(localStorage.getItem(KEY())||"{}")}catch{return {}}};
const save=s=>{try{localStorage.setItem(KEY(),JSON.stringify(s))}catch{}};
function style(){if(document.getElementById("dwseSmartSetupStyle"))return;const s=document.createElement("style");s.id="dwseSmartSetupStyle";s.textContent=`
#dwseSmartSetup{position:fixed;inset:0;z-index:2147483600;background:#071321f5;display:grid;place-items:center;padding:12px;color:#17283d;font:15px system-ui,Arial}
#dwseSmartSetup *{box-sizing:border-box}#dwseSmartSetup .card{width:min(610px,100%);max-height:95vh;overflow:auto;background:#fff;border:1px solid #dce4ee;border-radius:18px;padding:22px;box-shadow:0 20px 65px #0007}
#dwseSmartSetup h2{margin:5px 0 8px;font-size:25px}#dwseSmartSetup p{color:#63758b;line-height:1.5}#dwseSmartSetup .brand{color:#087f72;font-weight:800;font-size:11px;letter-spacing:.13em}
#dwseSmartSetup .row{padding:13px;margin:10px 0;border:1px solid #dce4ee;border-radius:12px;background:#f8fafc}
#dwseSmartSetup .rowhead{display:flex;justify-content:space-between;gap:8px;align-items:center}#dwseSmartSetup .status{font-size:11px;color:#087f72;font-weight:700}
#dwseSmartSetup button{border:0;border-radius:9px;padding:10px 13px;min-height:42px;background:#087f72;color:white;font-weight:750}
#dwseSmartSetup button.alt{background:#e8eef5;color:#213a55}#dwseSmartSetup button:disabled{opacity:.5}
#dwseSmartSetup .actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
#dwseSmartSetup .foot{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
#dwseSmartSetup .note{font-size:12px;background:#f0f5f9;border:1px solid #dce5ee;padding:11px;border-radius:10px}
`;document.head.append(s)}
function render(){
 if(!active)return;const state=read();
 active.querySelector("#dwseSetupRows").innerHTML=tasks.map(t=>'<article class="row"><div class="rowhead"><b>'+t.title+'</b><span class="status">'+(state.done?.[t.id]?"✓ Confirmed": "Optional")+'</span></div><p>'+t.detail+'</p><div class="actions"><button type="button" data-open="'+t.id+'">Open phone setting</button><button type="button" class="alt" data-done="'+t.id+'">I’ve finished</button></div></article>').join("");
 active.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>openSetting(b.dataset.open));
 active.querySelectorAll("[data-done]").forEach(b=>b.onclick=()=>{const s=read();s.done={...(s.done||{}),[b.dataset.done]:true};save(s);render();});
}
async function openSetting(id){
 const t=tasks.find(x=>x.id===id);if(!t)return;
 const line=active.querySelector("#dwseSetupMessage");
 try{if(nativeAndroid()&&window.apcOpenGuidedSetting){await window.apcOpenGuidedSetting(t.setting);line.textContent="Android Settings opened. Change only the option you understand, then return here.";return;}
 if(window.Capacitor?.isNativePlatform?.()&&window.Capacitor.getPlatform()==="ios"){window.location.href="app-settings:";line.textContent="Return to AnywherePC after reviewing your app settings.";return;}}
 catch(e){line.textContent="Could not open Settings automatically: "+(e?.message||e);return;}
 line.textContent="Open your phone’s Settings → Apps → AnywherePC, then choose the relevant permission or battery option.";
}
function mount(client){
 if(active)return;style();active=document.createElement("div");active.id="dwseSmartSetup";active.setAttribute("role","dialog");active.setAttribute("aria-modal","true");
 active.innerHTML='<section class="card"><div class="brand">DWSE TECHNOLOGIES · ANYWHEREPC</div><h2>Quick device setup</h2><p>Most of AnywherePC works immediately. Review only the phone settings you want to use. We will not change protected settings without your approval.</p><div id="dwseSetupRows"></div><p class="note">Privacy first: camera, microphone, location, nearby-device access, usage access and device administration stay off until a feature needs them and you approve. Device administration is never requested during general setup. Android does not allow apps to silently grant these protected permissions.</p><p id="dwseSetupMessage" role="status" aria-live="polite"></p><div class="foot"><button type="button" id="dwseSetupFinish">Continue to AnywherePC</button></div></section>';
 document.body.append(active);active.querySelector("#dwseSetupFinish").onclick=()=>finish(client);render();
}
async function finish(client){
 const state=read();state.completedAt=new Date().toISOString();save(state);
 try{await client.auth.updateUser({data:{dwse_smart_setup_v3_completed_at:state.completedAt}})}catch(e){console.warn("Setup completion sync skipped",e)}
 active?.remove();active=null;window.dispatchEvent(new CustomEvent("dwse:setup-complete"));
}
export async function ensureSmartSetup(client){
 if(busy)return false;busy=true;
 try{const {data:{user},error}=await client.auth.getUser();if(error||!user)return false;
 window.apcSetupUserId=user.id;
 if(user.user_metadata?.dwse_smart_setup_v3_completed_at||read().completedAt)return true;
 mount(client);return await new Promise(resolve=>window.addEventListener("dwse:setup-complete",()=>resolve(true),{once:true}));
 }finally{busy=false}
}
export function openSmartSetup(client){mount(client);return new Promise(resolve=>window.addEventListener("dwse:setup-complete",()=>resolve(true),{once:true}))}
export function resetSmartSetup(client){localStorage.removeItem(KEY());return openSmartSetup(client)}
