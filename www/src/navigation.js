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
  nav.innerHTML = '<button type="button" class="apc-nav-back" aria-label="Return to the previous page">← Return</button><a class="apc-nav-dashboard" href="./index.html#dashboard" aria-label="Go to dashboard or page beginning">⌂ Dashboard</a>';
  const style = document.createElement("style");
  style.textContent = `
    .apc-global-page-nav{position:fixed;top:0;left:0;right:0;z-index:10000;display:flex;align-items:center;justify-content:space-between;gap:9px;padding:calc(7px + env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) 7px max(14px,env(safe-area-inset-left));background:rgba(247,249,252,.97);border-bottom:1px solid #dce4ee;backdrop-filter:blur(10px);pointer-events:none}.apc-global-page-nav>*{pointer-events:auto}.apc-global-page-nav .apc-nav-dashboard{margin-left:auto}
    .apc-global-page-nav button,.apc-global-page-nav a{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:8px 14px;border:1px solid #cbd7e4;border-radius:9px;background:#fff;color:#29445f;font:700 13px system-ui,sans-serif;text-decoration:none;cursor:pointer;touch-action:manipulation}
    .apc-global-page-nav button:hover,.apc-global-page-nav a:hover{border-color:#087f72;color:#087f72}
    .apc-global-page-nav button:focus-visible,.apc-global-page-nav a:focus-visible{outline:3px solid #087f7240;outline-offset:2px}
  `;
  document.head.appendChild(style);
  document.querySelectorAll('header a[href="./index.html"]').forEach(a => { if (a.textContent.trim().toLowerCase() === "dashboard") a.remove(); });
  document.body.prepend(nav);
  document.body.style.paddingTop = "54px";
  nav.querySelector(".apc-nav-dashboard").addEventListener("click", event => {
    const dashboard = document.getElementById("dashboard");
    if (location.pathname.endsWith("/index.html") || location.pathname.endsWith("/")) {
      event.preventDefault();
      const target = dashboard && !dashboard.classList.contains("hidden") ? dashboard : document.getElementById("landing") || document.body;
      target.scrollIntoView({behavior:"smooth",block:"start"});
    }
  });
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