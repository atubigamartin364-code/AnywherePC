export function initSubscriptionCenter(client) {
  if (document.getElementById("apcSubscriptionCenter")) return;
  const root=document.createElement("section");
  root.id="apcSubscriptionCenter";
  root.className="panel";
  root.style.cssText="margin:20px 0;padding:22px;border:1px solid var(--line);border-radius:18px;background:var(--panel);color:var(--text)";
  root.innerHTML=`
    <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap">
      <div><div class="eyebrow">ACCOUNT & BILLING</div><h2 style="margin:7px 0">My Plan & Usage</h2><p class="muted">Your current AnywherePC subscription, allowances and plan options.</p></div>
      <span id="apcPlanBadge" class="pill unknown">Checking plan…</span>
    </div>
    <div id="apcPlanSummary" class="notice" style="margin:14px 0">Loading your subscription details…</div>
    <div id="apcPlanUsage" class="stats" style="margin:14px 0"></div>
    <h3 style="margin:22px 0 10px">Available plans</h3>
    <div id="apcPlanCards" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px"></div>
    <div class="notice" style="margin-top:16px">Payments and automatic plan upgrades are not enabled yet. No payment will be collected from this page. When billing launches, upgrades will be confirmed by the payment provider's server-side webhook.</div>
    <div id="apcOwnerAdminLink" style="margin-top:14px"></div>
    <p id="apcPlanError" class="error" role="status"></p>
  `;
  const dashboard=document.getElementById("dashboard")||document.querySelector("main");
  dashboard.appendChild(root);
  const el=id=>root.querySelector("#"+id);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fmtLimit=(n,suffix="")=>Number(n)<0?"Unlimited":Number(n||0).toLocaleString()+suffix;
  const money=p=>"GHS "+(Number(p||0)/100).toFixed(2);
  async function refresh(){
    el("apcPlanError").textContent="";
    const [{data:access,error:aErr},{data:plans,error:pErr},{data:{user},error:uErr}]=await Promise.all([
      client.rpc("get_effective_subscription"),
      client.from("subscription_plans").select("plan_key,display_name,scope,price_monthly_pesewas,price_yearly_pesewas,trial_days,entitlements").eq("is_active",true).eq("is_public",true).order("price_monthly_pesewas"),
      client.auth.getUser()
    ]);
    if(aErr)throw aErr;if(pErr)throw pErr;if(uErr)throw uErr;if(!user)throw new Error("Sign in again to view your plan.");
    const e=access?.entitlements||{};
    const {count:aiCount,error:aiErr}=await client.from("edu_ai_usage").select("id",{count:"exact",head:true}).eq("user_id",user.id).gte("created_at",new Date(Date.now()-86400000).toISOString());
    if(aiErr)throw aiErr;
    const {count:deviceCount,error:dErr}=await client.from("device_records").select("id",{count:"exact",head:true}).eq("user_id",user.id);
    if(dErr)throw dErr;
    const unlimited=!!access?.grant_all_features;
    const aiLimit=Number(e.ai_requests_per_day??10),deviceLimit=Number(e.max_devices??1),storage=Number(e.cloud_storage_mb??250);
    el("apcPlanBadge").textContent=unlimited?"PLATFORM OWNER":String(access?.display_name||access?.plan_key||"FREE").toUpperCase();
    el("apcPlanBadge").className="pill online";
    el("apcPlanSummary").innerHTML="<b>"+esc(access?.display_name||access?.plan_key||"Personal Free")+"</b> · "+(unlimited?"Lifetime complimentary access with all premium features.":esc(access?.status||"active")+" subscription.")+(access?.expires_at?"<br>Complimentary access expires: "+esc(new Date(access.expires_at).toLocaleString()):"");
    const cards=[
      ["Registered devices",fmtLimit(deviceCount??0)+" / "+fmtLimit(deviceLimit)],
      ["Cloud storage allowance",fmtLimit(storage," MB")],
      ["AI requests · last 24 hours",fmtLimit(aiCount??0)+" / "+fmtLimit(aiLimit)],
      ["Health history",fmtLimit(e.device_health_history_days??7," days")]
    ];
    el("apcPlanUsage").innerHTML=cards.map(([k,v])=>'<div class="stat"><div class="label">'+esc(k)+'</div><div class="num" style="font-size:20px">'+esc(v)+'</div></div>').join("");
    el("apcPlanCards").innerHTML=(plans||[]).map(p=>{
      const ent=p.entitlements||{};
      const features=[
        fmtLimit(ent.max_devices??1)+" devices",
        fmtLimit(ent.cloud_storage_mb??250," MB")+" cloud storage",
        fmtLimit(ent.ai_requests_per_day??10)+" AI requests / day",
        fmtLimit(ent.device_health_history_days??7," days")+" health history",
        ent.advanced_analytics?"Advanced analytics":"Standard analytics",
        ent.priority_support?"Priority support":"Standard support"
      ];
      return '<article style="border:1px solid var(--line);border-radius:14px;padding:15px;background:var(--panel2)"><b>'+esc(p.display_name)+'</b><div style="font-size:20px;font-weight:800;margin:9px 0">'+money(p.price_monthly_pesewas)+'<small class="muted" style="font-size:11px"> / month</small></div><small class="muted">'+money(p.price_yearly_pesewas)+' / year</small><ul style="padding-left:18px;line-height:1.8;font-size:12px">'+features.map(x=>"<li>"+esc(x)+"</li>").join("")+'</ul><span class="pill">'+(p.plan_key===access?.plan_key?"CURRENT PLAN":"AVAILABLE")+'</span></article>';
    }).join("");
    const {data:isOwner,error:ownerErr}=await client.rpc("is_platform_owner");
    if(!ownerErr&&isOwner===true)el("apcOwnerAdminLink").innerHTML='<a class="link" href="./admin.html">👑 Open Platform Owner Control Centre</a>';
  }
  refresh().catch(error=>{el("apcPlanError").textContent="Could not load plan information: "+error.message;});
  const refreshButton=document.createElement("button");refreshButton.type="button";refreshButton.className="secondary";refreshButton.textContent="Refresh plan and usage";refreshButton.style.marginTop="10px";refreshButton.onclick=()=>refresh().catch(e=>el("apcPlanError").textContent=e.message);root.querySelector("#apcPlanSummary").after(refreshButton);
}