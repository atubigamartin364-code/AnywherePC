const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const makeConversationId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i=0;i<16;i++) bytes[i]=Math.floor(Math.random()*256);
  bytes[6]=(bytes[6]&0x0f)|0x40; bytes[8]=(bytes[8]&0x3f)|0x80;
  const h=[...bytes].map(x=>x.toString(16).padStart(2,"0")).join("");
  return h.slice(0,8)+"-"+h.slice(8,12)+"-"+h.slice(12,16)+"-"+h.slice(16,20)+"-"+h.slice(20);
};
export function initAITSupport(client) {
  if (!client || document.getElementById("apcAITSupport")) return;
  const root = document.createElement("section");
  root.id = "apcAITSupport";
  root.className = "apc-ai-support";
  root.innerHTML = `
    <div class="ai-shell">
      <div class="ai-kicker">DWSE TECHNOLOGIES · SUPPORT & INTELLIGENCE</div>
      <h2>AI IT Assistant</h2>
      <p>Describe a device, network, security or application problem. Get a structured diagnosis, safe checks and practical next steps.</p>
      <div class="ai-notice">The assistant cannot remotely change settings, access private files or run commands. It explains actions; you remain in control.</div>
      <div id="apcAIChat" class="ai-chat" aria-live="polite"><div class="ai-message assistant">Hello. Tell me what is wrong with your device or AnywherePC. Include any error message you see.</div></div>
      <label for="apcAIQuestion">Describe the problem</label>
      <textarea id="apcAIQuestion" maxlength="8000" rows="4" placeholder="Example: My Android device is online, but device commands remain queued."></textarea>
      <div class="ai-actions"><button id="apcAIAsk" type="button">Diagnose problem</button><button id="apcAINew" class="secondary" type="button">New conversation</button></div>
      <div id="apcAIStatus" class="ai-status" role="status" aria-live="polite"></div>
      <div class="ai-shortcuts"><button type="button" data-prompt="My device is showing offline even though it has internet access. Help me diagnose the heartbeat connection.">Device offline</button><button type="button" data-prompt="My device command is queued and is not reaching the device. Help me diagnose the command agent and acknowledgement flow.">Queued commands</button><button type="button" data-prompt="Help me interpret battery, CPU, RAM, storage and network telemetry and identify unusual readings.">Device health</button></div>
    </div>`;
  root.style.cssText = "margin:14px 0;color:#eaf5ff";
  const style = document.createElement("style");
  style.textContent = `
  #apcAITSupport .ai-shell{padding:clamp(16px,3vw,26px);border:1px solid #28618e;border-radius:20px;background:radial-gradient(ellipse at 15% 0%,#1b5a91 0%,transparent 48%),linear-gradient(145deg,#103e68,#092a4b 58%,#071e39);box-shadow:0 14px 38px #00172b88}
  #apcAITSupport h2{font-size:25px;margin:8px 0;color:#f1f8ff}#apcAITSupport p{color:#b9d2e8;line-height:1.55}
  #apcAITSupport .ai-kicker{font-size:11px;letter-spacing:1px;color:#7bd3ff;font-weight:700}
  #apcAITSupport .ai-notice{padding:11px 13px;border:1px solid #3976a4;border-radius:12px;background:#092846;color:#b9d9f0;font-size:13px}
  #apcAITSupport .ai-chat{display:flex;flex-direction:column;gap:10px;min-height:150px;max-height:440px;overflow:auto;padding:14px;margin:16px 0;background:#061c33;border:1px solid #285579;border-radius:14px}
  #apcAITSupport .ai-message{max-width:94%;padding:11px 13px;border-radius:12px;white-space:pre-wrap;line-height:1.55;font-size:14px}
  #apcAITSupport .ai-message.assistant{align-self:flex-start;background:#123e63;color:#eaf5ff;border:1px solid #2b6086}
  #apcAITSupport .ai-message.user{align-self:flex-end;background:#14558b;color:#fff;border:1px solid #3889c2}
  #apcAITSupport label{display:block;margin:12px 0 6px;color:#d9edff;font-weight:600}
  #apcAITSupport textarea{width:100%;box-sizing:border-box;resize:vertical;min-height:100px;padding:12px;border-radius:11px;background:#061d34!important;color:#f2f8ff!important;border:1px solid #39729b!important}
  #apcAITSupport textarea::placeholder{color:#87a9c5}
  #apcAITSupport button{border-radius:10px;padding:10px 14px;background:linear-gradient(135deg,#1689d5,#1760a7);color:#fff;border:1px solid #4ca7e5;font-weight:600}
  #apcAITSupport button.secondary,#apcAITSupport .ai-shortcuts button{background:#103453;border-color:#356a91}
  #apcAITSupport button:disabled{opacity:.6}
  #apcAITSupport .ai-actions,.ai-shortcuts{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
  #apcAITSupport .ai-status{min-height:22px;margin-top:10px;color:#a9c8e1;font-size:13px}
  #apcAITSupport .ai-shortcuts button{font-size:12px}
  `;
  root.append(style);
  document.getElementById("dashboard")?.append(root);
  const chat=root.querySelector("#apcAIChat"), input=root.querySelector("#apcAIQuestion"), ask=root.querySelector("#apcAIAsk"), status=root.querySelector("#apcAIStatus");
  const getAuthenticatedAccessToken = async () => {
    let { data: { session }, error } = await client.auth.getSession();
    if (error) throw error;
    if (!session?.access_token) {
      const refreshed = await client.auth.refreshSession();
      if (refreshed.error) throw refreshed.error;
      session = refreshed.data?.session;
    }
    if (!session?.access_token) throw new Error("Your sign-in session has expired. Please sign in again.");
    return session.access_token;
  };
  let messages=[];
  let conversationId=makeConversationId();
  const persistConversation=async()=>{
    if(!messages.length)return;
    const {data:{user},error:userError}=await client.auth.getUser();if(userError)throw userError;if(!user)return;
    const first=messages.find(m=>m.role==="user");
    const row={id:conversationId,user_id:user.id,item_type:"edu_ai_conversation",title:(first?.content||"AI IT support conversation").slice(0,90),content:JSON.stringify(messages.slice(-100)),updated_at:new Date().toISOString(),metadata:{kind:"it_support_conversation",conversation_id:conversationId,message_count:messages.length}};
    const {error}=await client.from("device_sync_items").upsert(row,{onConflict:"id"});if(error)throw error;
  };
  window.apcOpenITSupportConversation=(savedMessages,title,savedId)=>{
    conversationId=savedId||conversationId;
    messages=Array.isArray(savedMessages)?savedMessages.filter(m=>m&&["user","assistant"].includes(m.role)&&typeof m.content==="string").slice(-100):[];
    chat.innerHTML="";messages.forEach(m=>add(m.role,m.content));status.textContent="Previous support conversation reopened: "+(title||"Saved conversation");
    if(typeof window.apcNavigateTo==="function")window.apcNavigateTo("apcAITSupport");root.scrollIntoView({behavior:"smooth",block:"start"});
  };
  const add=(role,content)=>{const node=document.createElement("div");node.className="ai-message "+role;node.textContent=content;chat.append(node);chat.scrollTop=chat.scrollHeight;};
  const reset=()=>{persistConversation().catch(()=>{});messages=[];conversationId=globalThis.crypto?.randomUUID?.()||("support-"+Date.now());chat.innerHTML="";add("assistant","New support session. Describe the problem and include any error text or recent changes.");status.textContent="";};
  async function send(){
    const question=input.value.trim();if(!question)return;
    ask.disabled=true;status.textContent="Checking the issue and preparing troubleshooting steps...";
    messages.push({role:"user",content:question});add("user",question);input.value="";
    persistConversation().catch(error=>console.warn("Support chat could not be synced:",error));
    try{
      const accessToken=await getAuthenticatedAccessToken();
      const {data,error}=await client.functions.invoke("edu-ai-tutor",{body:{mode:"it_support",messages:messages.slice(-12)},headers:{Authorization:"Bearer "+accessToken}});
      if(error)throw error;
      if(!data?.answer)throw new Error(data?.error||"The assistant did not return an answer.");
      messages.push({role:"assistant",content:data.answer});add("assistant",data.answer);persistConversation().catch(error=>console.warn("Support chat could not be synced:",error));status.textContent="Diagnosis received. Verify each step before applying changes.";
    }catch(e){let detail=e?.message||String(e);try{if(e?.context&&typeof e.context.json==="function"){const body=await e.context.clone().json();if(body?.error)detail=body.error;}}catch{}const code=e?.context?.status||e?.status||null;const message=(code?"HTTP "+code+": ":"")+detail;add("assistant","The online troubleshooting service could not complete this request. "+message+"\n\nYour message was not counted as a successful AI request. Check your connection and try again. If the problem repeats, share this exact error with support.");status.textContent=code?"Online AI request failed ("+code+").":"Online AI unavailable.";persistConversation().catch(error=>console.warn("Support chat could not be synced:",error));}
    finally{ask.disabled=false;input.focus();}
  }
  ask.addEventListener("click",send);
  let lastEnterSendAt=0;
  root.addEventListener("keydown",e=>{
    if(e.target!==input||e.key!=="Enter"||e.shiftKey||e.isComposing||e.keyCode===229)return;
    e.preventDefault();e.stopPropagation();
    const now=Date.now();if(now-lastEnterSendAt<500)return;lastEnterSendAt=now;
    if(!ask.disabled&&input.value.trim())send();
  },true);
  root.querySelector("#apcAINew").onclick=reset;
  root.querySelectorAll("[data-prompt]").forEach(b=>b.addEventListener("click",()=>{input.value=b.dataset.prompt;input.focus();}));
}
