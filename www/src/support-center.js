const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stamp = value => value ? new Date(value).toLocaleString() : "Time unavailable";

export function initSupportCenter(client) {
  if (!client || document.getElementById("apcSupportCenter")) return;
  const root = document.createElement("section");
  root.id = "apcSupportCenter";
  root.style.cssText = "margin:14px 0;color:#eaf5ff";
  root.innerHTML = `
    <div class="support-shell">
      <div class="support-kicker">DWSE TECHNOLOGIES · SUPPORT & CASE MANAGEMENT</div>
      <h2>Support Requests</h2>
      <p class="support-intro">Create a case, attach it to one of your registered devices and track its status. Requests are private to your account.</p>
      <div class="support-note">Case tracking is active. Human support-team dispatch and technician assignment are not connected yet.</div>
      <section class="support-card">
        <h3>Open a support request</h3>
        <label for="apcSupportSubject">Subject</label>
        <input id="apcSupportSubject" maxlength="140" placeholder="Example: My Windows PC stopped sending heartbeats">
        <label for="apcSupportDevice">Related device (optional)</label>
        <select id="apcSupportDevice"><option value="">No specific device</option></select>
        <label for="apcSupportPriority">Priority</label>
        <select id="apcSupportPriority"><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="critical">Critical</option></select>
        <label for="apcSupportDescription">Describe the issue</label>
        <textarea id="apcSupportDescription" maxlength="5000" rows="5" placeholder="What happened? When did it start? Include any error message. Do not include passwords or access tokens."></textarea>
        <button id="apcSupportSubmit" type="button">Create support case</button>
        <div id="apcSupportStatus" class="support-status" role="status" aria-live="polite"></div>
      </section>
      <section class="support-card">
        <div class="support-head"><h3>Your cases</h3><button id="apcSupportRefresh" class="secondary" type="button">Refresh</button></div>
        <div id="apcSupportList"><div class="support-empty">Loading support cases…</div></div>
      </section>
    </div>`;
  root.querySelector("style")?.remove();
  const style = document.createElement("style");
  style.textContent = `
    #apcSupportCenter .support-shell{padding:clamp(16px,3vw,25px);border:1px solid #28618e;border-radius:20px;background:radial-gradient(ellipse at 15% 0%,#1b5a91 0%,transparent 48%),linear-gradient(145deg,#103e68,#092a4b 58%,#071e39);box-shadow:0 14px 38px #00172b88}
    #apcSupportCenter h2{font-size:25px;margin:8px 0;color:#f1f8ff}#apcSupportCenter h3{font-size:17px;margin:0 0 12px;color:#f1f8ff}
    #apcSupportCenter p{color:#b9d2e8;line-height:1.55}#apcSupportCenter .support-kicker{font-size:11px;letter-spacing:1px;color:#7bd3ff;font-weight:700}
    #apcSupportCenter .support-note{padding:11px 13px;border:1px solid #3976a4;border-radius:12px;background:#092846;color:#b9d9f0;font-size:13px}
    #apcSupportCenter .support-card{padding:16px;margin-top:14px;border:1px solid #285579;border-radius:15px;background:linear-gradient(145deg,#123f67,#092846)}
    #apcSupportCenter label{display:block;margin:12px 0 5px;color:#d9edff;font-weight:600}
    #apcSupportCenter input,#apcSupportCenter select,#apcSupportCenter textarea{width:100%;box-sizing:border-box;padding:12px;border-radius:10px;background:#061d34!important;color:#f2f8ff!important;border:1px solid #39729b!important;font:inherit}
    #apcSupportCenter textarea{resize:vertical;min-height:110px}
    #apcSupportCenter button{border-radius:10px;padding:10px 14px;margin-top:12px;background:linear-gradient(135deg,#1689d5,#1760a7);color:#fff;border:1px solid #4ca7e5;font-weight:650}
    #apcSupportCenter button.secondary{background:#103453;border-color:#356a91}
    #apcSupportCenter .support-status{min-height:22px;margin-top:8px;color:#a9c8e1;font-size:13px}
    #apcSupportCenter .support-head{display:flex;justify-content:space-between;align-items:center;gap:10px}
    #apcSupportCenter .support-case{padding:13px 0;border-top:1px solid #285579;display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
    #apcSupportCenter .support-case small{display:block;color:#b3cce2;margin-top:5px;line-height:1.5}
    #apcSupportCenter .support-badge{display:inline-block;padding:4px 8px;border-radius:20px;background:#123b5d;color:#c7e5fa;font-size:11px;font-weight:700}
    #apcSupportCenter .support-badge.resolved,#apcSupportCenter .support-badge.closed{background:#123f39;color:#8ce0ba}
    #apcSupportCenter .support-empty{padding:14px;border:1px dashed #356a91;border-radius:10px;color:#b3cce2;font-size:13px}
    @media(max-width:650px){#apcSupportCenter .support-case{flex-direction:column}#apcSupportCenter .support-card{padding:14px}}
  `;
  root.prepend(style);
  document.getElementById("dashboard")?.append(root);
  const el = id => root.querySelector("#" + id);
  let user = null;

  async function getUser() {
    const { data, error } = await client.auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error("Your sign-in session has expired. Sign in again.");
    user = data.user;
    return user;
  }

  async function loadDevices() {
    await getUser();
    const { data, error } = await client.from("device_records").select("id,device_name,device_type").eq("user_id", user.id).order("device_name");
    if (error) throw error;
    const select = el("apcSupportDevice"), previous = select.value;
    select.innerHTML = '<option value="">No specific device</option>';
    (data || []).forEach(device => select.add(new Option((device.device_name || "Device") + " · " + (device.device_type || "Device"), device.id)));
    if ((data || []).some(device => device.id === previous)) select.value = previous;
  }

  async function loadRequests() {
    await getUser();
    const { data, error } = await client.from("device_support_requests")
      .select("id,device_id,subject,description,priority,status,created_at,updated_at,resolved_at")
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(100);
    if (error) throw error;
    const list = el("apcSupportList");
    if (!data?.length) { list.innerHTML = '<div class="support-empty">No support cases yet. Create one above to start tracking an issue.</div>'; return; }
    list.innerHTML = data.map(item => {
      const status = String(item.status || "open");
      const action = status === "resolved" || status === "closed"
        ? '<button class="secondary" data-reopen="' + esc(item.id) + '" type="button">Reopen</button>'
        : '<button class="secondary" data-resolve="' + esc(item.id) + '" type="button">Mark resolved</button>';
      return '<article class="support-case"><div><b>' + esc(item.subject) + '</b><small>' + esc(stamp(item.created_at)) + ' · ' + esc(item.priority) + ' priority · ' + esc(item.device_id ? "Linked device" : "Account case") + '</small><small>' + esc(item.description) + '</small></div><div><span class="support-badge ' + esc(status) + '">' + esc(status.replaceAll("_"," ")) + '</span><br>' + action + '</div></article>';
    }).join("");
    list.querySelectorAll("[data-resolve]").forEach(button => button.addEventListener("click", () => updateStatus(button.dataset.resolve, "resolved")));
    list.querySelectorAll("[data-reopen]").forEach(button => button.addEventListener("click", () => updateStatus(button.dataset.reopen, "open")));
  }

  async function updateStatus(id, status) {
    try {
      await getUser();
      const now = new Date().toISOString();
      const { error } = await client.from("device_support_requests").update({
        status, updated_at: now, resolved_at: status === "resolved" ? now : null
      }).eq("id", id).eq("user_id", user.id);
      if (error) throw error;
      el("apcSupportStatus").textContent = status === "resolved" ? "Case marked resolved." : "Case reopened.";
      await loadRequests();
    } catch (e) { el("apcSupportStatus").textContent = e.message || String(e); }
  }

  el("apcSupportSubmit").onclick = async () => {
    const button = el("apcSupportSubmit");
    button.disabled = true;
    try {
      const subject = el("apcSupportSubject").value.trim();
      const description = el("apcSupportDescription").value.trim();
      if (subject.length < 5) throw new Error("Enter a subject of at least 5 characters.");
      if (description.length < 10) throw new Error("Describe the issue in at least 10 characters.");
      await getUser();
      const { error } = await client.from("device_support_requests").insert({
        user_id: user.id, device_id: el("apcSupportDevice").value || null,
        subject, description, priority: el("apcSupportPriority").value, status: "open"
      });
      if (error) throw error;
      el("apcSupportSubject").value = "";
      el("apcSupportDescription").value = "";
      el("apcSupportStatus").textContent = "Support case created and saved to your account.";
      await loadRequests();
    } catch (e) { el("apcSupportStatus").textContent = e.message || String(e); }
    finally { button.disabled = false; }
  };
  el("apcSupportRefresh").onclick = async () => { try { await loadRequests(); el("apcSupportStatus").textContent = "Cases refreshed."; } catch (e) { el("apcSupportStatus").textContent = e.message; } };
  Promise.all([loadDevices(), loadRequests()]).catch(e => { el("apcSupportStatus").textContent = e.message || String(e); });
}
