export function sharePanelMarkup(prefix="apcShare"){
 return `<div class="apc-share-tools" id="${prefix}Tools" style="margin-top:12px;padding:12px;border:1px solid #cbd8e6;border-radius:12px;background:#f7fafc;color:#19324b">
 <b>Share with students</b><p style="font-size:12px;line-height:1.5">Choose an app, or use your phone's share sheet. Each app opens with the invitation ready where supported. You must confirm sending inside that app.</p>
 <div style="display:flex;flex-wrap:wrap;gap:7px;margin:10px 0">
 <button type="button" data-share="native">Share…</button><button type="button" data-share="whatsapp">WhatsApp</button><button type="button" data-share="telegram">Telegram</button><button type="button" data-share="facebook">Facebook</button><button type="button" data-share="instagram">Instagram</button><button type="button" data-share="tiktok">TikTok</button><button type="button" data-share="zoom">Zoom</button><button type="button" data-share="copy">Copy invitation</button>
 </div>
 <details><summary style="cursor:pointer;font-weight:700">Link an existing class WhatsApp / Telegram group</summary>
 <p style="font-size:12px">Paste the group's invite link once. AnywherePC stores it on this device for this class and opens it when selected. External apps do not allow AnywherePC to read group messages or silently post on your behalf.</p>
 <input data-group-url type="url" placeholder="Paste group invite link (https://…)" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #cbd8e6;border-radius:8px">
 <div style="margin-top:8px"><button type="button" data-group-save>Save group link</button><button type="button" data-group-open>Open linked group</button></div>
 </details><div data-share-status role="status" aria-live="polite" style="font-size:12px;margin-top:8px"></div></div>`;
}
export function bindSharePanel(root,prefix,getPayload,onStatus=()=>{}){
 const box=root?.querySelector("#"+prefix+"Tools");if(!box||box.dataset.bound==="yes")return;box.dataset.bound="yes";
 const status=msg=>{const el=box.querySelector("[data-share-status]");if(el)el.textContent=msg;onStatus(msg);};
 const payload=()=>{const p=getPayload()||{};return {title:p.title||"AnywherePC class invitation",text:p.text||"Join my AnywherePC class.",url:p.url||location.href,groupKey:p.groupKey||"default"};};
 const storageKey=()=> "apc-class-group-link-v1:"+prefix+":"+String(payload().groupKey);
 const groupInput=box.querySelector("[data-group-url]");
 try{groupInput.value=localStorage.getItem(storageKey())||"";}catch{}
 const copy=async text=>{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(text);else{const t=document.createElement("textarea");t.value=text;document.body.append(t);t.select();document.execCommand("copy");t.remove();}};
 box.querySelectorAll("[data-share]").forEach(btn=>btn.addEventListener("click",async()=>{
  const p=payload(),full=p.text+"\n"+p.url,action=btn.dataset.share;
  try{
   if(action==="native"){if(navigator.share)await navigator.share({title:p.title,text:p.text,url:p.url});else{await copy(full);status("Invitation copied. Paste it into your preferred app.");}return;}
   if(action==="copy"){await copy(full);status("Invitation copied. Paste it into any class platform.");return;}
   if(action==="whatsapp"){window.open("https://wa.me/?text="+encodeURIComponent(full),"_blank","noopener");status("WhatsApp opened. Select the class or group and press Send.");return;}
   if(action==="telegram"){window.open("https://t.me/share/url?url="+encodeURIComponent(p.url)+"&text="+encodeURIComponent(p.text),"_blank","noopener");status("Telegram opened. Choose the group and confirm sending.");return;}
   if(action==="facebook"){window.open("https://www.facebook.com/sharer/sharer.php?u="+encodeURIComponent(p.url),"_blank","noopener");status("Facebook opened. Add your message and publish.");return;}
   if(action==="instagram"||action==="tiktok"){await copy(full);window.open(action==="instagram"?"https://www.instagram.com/":"https://www.tiktok.com/","_blank","noopener");status("Invitation copied. Paste it into your Instagram/TikTok post, story or message; these apps do not provide a universal prefilled-link share endpoint.");return;}
   if(action==="zoom"){await copy(full);window.open("https://zoom.us/","_blank","noopener");status("Invitation copied. Open your Zoom meeting chat or invitation and paste it.");}
  }catch(e){if(e?.name!=="AbortError")status("Could not open sharing: "+(e?.message||String(e)));}
 }));
 box.querySelector("[data-group-save]").onclick=()=>{const value=groupInput.value.trim();if(!/^https:\/\//i.test(value)){status("Enter a valid HTTPS group invitation link.");return;}try{localStorage.setItem(storageKey(),value);status("External class-group link saved on this device.");}catch{status("This browser cannot save the group link.");}};
 box.querySelector("[data-group-open]").onclick=()=>{const value=groupInput.value.trim();if(!/^https:\/\//i.test(value)){status("Paste and save a valid HTTPS group invitation link first.");return;}window.open(value,"_blank","noopener");};
}
