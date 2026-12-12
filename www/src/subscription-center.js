export async function initSubscriptionCenter(client) {
  if (document.getElementById("apcSubscriptionCenter")) return;
  // Private owner console only. Do not expose developer plan, allowances, billing,
  // trial state, or usage counters in public pages or ordinary customer dashboards.
  let owner=false;
  try {
    const {data,error}=await client.rpc("is_platform_owner");
    if(error||data!==true)return;
    owner=true;
  } catch { return; }
  if(!owner)return;
  const root=document.createElement("section");
  root.id="apcSubscriptionCenter";
  root.className="panel";
  root.style.cssText="margin:20px 0;padding:22px;border:1px solid var(--line);border-radius:18px;background:var(--panel);color:var(--text)";
  root.innerHTML=`
    <div class="eyebrow">PRIVATE DEVELOPER CONSOLE</div>
    <h2 style="margin:7px 0">Developer plan & usage</h2>
    <p class="muted">Visible only to the authenticated platform owner. This information is not displayed on public pages or ordinary user dashboards.</p>
    <span id="apcPlanBadge" class="pill unknown">Checking…</span>
    <div id="apcPlanSummary" class="notice" style="margin:14px 0">Loading private account details…</div>
    <div id="apcPlanUsage" class="stats" style="margin:14px 0"></div>
    <div id="apcPlanError" class="error" role="status"></div>`;
  const dashboard=document.getElementById("dashboard")||document.querySelector("main");
  if(!dashboard)return;
  dashboard.appendChild(root);
  const el=id=>root.querySelector("#"+id);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  try{
    const [{data:access,error:aErr},{data:{user},error:uErr}]=await Promise.all([client.rpc("get_effective_subscription"),client.auth.getUser()]);
    if(aErr)throw aErr;if(uErr)throw uErr;if(!user)throw new Error("Sign in again.");
    const e=access?.entitlements||{};
    const [{count:aiCount,error:aiErr},{count:deviceCount,error:dErr}]=await Promise.all([
      client.from("edu_ai_usage").select("id",{count:"exact",head:true}).eq("user_id",user.id).gte("created_at",new Date(Date.now()-86400000).toISOString()),
      client.from("device_records").select("id",{count:"exact",head:true}).eq("user_id",user.id)
    ]);
    if(aiErr)throw aiErr;if(dErr)throw dErr;
    el("apcPlanBadge").textContent="PLATFORM OWNER";
    el("apcPlanBadge").className="pill online";
    el("apcPlanSummary").innerHTML="<b>"+esc(access?.display_name||access?.plan_key||"Developer complimentary access")+"</b> · Private owner entitlement status: "+esc(access?.status||"active")+".";
    const items=[["Registered devices",(deviceCount??0)+" / "+(Number(e.max_devices)<0?"Unlimited":Number(e.max_devices??1))],["Cloud storage allowance",Number(e.cloud_storage_mb??0).toLocaleString()+" MB"],["AI requests · last 24 hours",(aiCount??0)+" / "+(Number(e.ai_requests_per_day)<0?"Unlimited":Number(e.ai_requests_per_day??10))],["Health history",Number(e.device_health_history_days??7)+" days"]];
    el("apcPlanUsage").innerHTML=items.map(([k,v])=>'<div class="stat"><div class="label">'+esc(k)+'</div><div class="num" style="font-size:20px">'+esc(v)+'</div></div>').join("");
  }catch(e){el("apcPlanError").textContent="Private plan information could not be loaded: "+e.message;}
}