// Shared navigation for every multi-page AnywherePC screen.
(() => {
  if (document.getElementById("apcGlobalPageNav")) return;
  const storageKey = "apc-internal-navigation-v1";
  const current = location.pathname + location.search + location.hash;
  let stack = [];
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
    if (Array.isArray(saved)) stack = saved.filter(x => typeof x === "string" && x.startsWith("/"));
  } catch {}
  if (stack[stack.length - 1] !== current) stack.push(current);
  if (stack.length > 30) stack = stack.slice(-30);
  try { sessionStorage.setItem(storageKey, JSON.stringify(stack)); } catch {}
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
    let pages = [];
    try { pages = JSON.parse(sessionStorage.getItem(storageKey) || "[]"); } catch {}
    if (history.state?.apcDashboard && history.state.feature && history.state.feature !== "apcOverview") { history.back(); return; }
    if (Array.isArray(pages) && pages.length > 1) {
      pages.pop();
      const previous = pages[pages.length - 1];
      try { sessionStorage.setItem(storageKey, JSON.stringify(pages)); } catch {}
      location.assign(previous);
    } else {
      location.assign(new URL("./index.html", location.href).href);
    }
  });
})();