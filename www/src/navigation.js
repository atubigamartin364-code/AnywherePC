(() => {
  if (document.getElementById("apcGlobalPageNav")) return;
  const nav = document.createElement("nav");
  nav.id = "apcGlobalPageNav";
  nav.className = "apc-global-page-nav";
  nav.setAttribute("aria-label", "Page navigation");
  nav.innerHTML = '<button type="button" class="apc-nav-back" aria-label="Go back to the previous page">← Back</button><a class="apc-nav-dashboard" href="./index.html">⌂ Dashboard</a>';
  const style = document.createElement("style");
  style.textContent = `
    .apc-global-page-nav{position:sticky;top:0;z-index:10000;display:flex;align-items:center;gap:9px;padding:8px max(14px,env(safe-area-inset-left));background:rgba(247,249,252,.97);border-bottom:1px solid #dce4ee;backdrop-filter:blur(10px)}
    .apc-global-page-nav button,.apc-global-page-nav a{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:8px 14px;border:1px solid #cbd7e4;border-radius:9px;background:#fff;color:#29445f;font:700 13px system-ui,sans-serif;text-decoration:none;cursor:pointer;touch-action:manipulation}
    .apc-global-page-nav button:hover,.apc-global-page-nav a:hover{border-color:#087f72;color:#087f72}
    .apc-global-page-nav button:focus-visible,.apc-global-page-nav a:focus-visible{outline:3px solid #087f7240;outline-offset:2px}
  `;
  document.head.appendChild(style);
  document.querySelectorAll('header a[href="./index.html"]').forEach(a => { if (a.textContent.trim().toLowerCase() === "dashboard") a.remove(); });
  document.body.prepend(nav);
  nav.querySelector(".apc-nav-back").addEventListener("click", () => {
    let safe = false;
    try { const ref = new URL(document.referrer); safe = ref.origin === location.origin && ref.href !== location.href; } catch {}
    if (safe && history.length > 1) history.back();
    else location.assign(new URL("./index.html", location.href).href);
  });
})();