// One navigation contract for every AnywherePC page and dashboard workspace.
(() => {
  const storageKey = "apc-internal-navigation-v2";
  const dashboardUrl = new URL("./index.html", location.href);
  const dashboardPath = dashboardUrl.pathname;
  const current = location.pathname + location.search + location.hash;
  const navEntry = performance.getEntriesByType("navigation")[0];
  let pages = [];
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
    if (Array.isArray(saved)) pages = saved.filter(x => typeof x === "string" && x.startsWith("/"));
  } catch {}

  // A browser Back/Forward load revisits an existing history entry; trim the
  // in-app trail to that point instead of adding a duplicate page.
  if (navEntry?.type === "back_forward") {
    const priorIndex = pages.lastIndexOf(current);
    if (priorIndex >= 0) pages = pages.slice(0, priorIndex + 1);
    else if (pages[pages.length - 1] !== current) pages.push(current);
  } else if (pages[pages.length - 1] !== current) {
    pages.push(current);
  }
  if (pages.length > 50) pages = pages.slice(-50);
  const savePages = () => { try { sessionStorage.setItem(storageKey, JSON.stringify(pages)); } catch {} };
  savePages();

  if (document.getElementById("apcGlobalPageNav")) return;
  const nav = document.createElement("nav");
  nav.id = "apcGlobalPageNav";
  nav.className = "apc-global-page-nav";
  nav.setAttribute("aria-label", "Page navigation");
  nav.innerHTML = '<button type="button" class="apc-nav-back" aria-label="Return to the previous page">← Back</button><button type="button" class="apc-nav-dashboard" aria-label="Go to the main dashboard">⌂ Dashboard</button>';
  const style = document.createElement("style");
  style.textContent = `
    .apc-global-page-nav{position:fixed;top:0;left:0;right:0;z-index:20000;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:calc(7px + env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) 7px max(14px,env(safe-area-inset-left));background:rgba(8,21,37,.97);border-bottom:1px solid #29415f;backdrop-filter:blur(12px)}
    .apc-global-page-nav button{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:8px 15px;border:1px solid #42617f;border-radius:9px;background:#19314b;color:#eef6ff;font:700 13px system-ui,sans-serif;cursor:pointer;touch-action:manipulation}
    .apc-global-page-nav .apc-nav-dashboard{margin-left:auto;background:#58dfae;color:#06251b;border-color:#58dfae}
    .apc-global-page-nav button:hover{filter:brightness(1.1)}
    .apc-global-page-nav button:focus-visible{outline:3px solid #58dfae66;outline-offset:2px}
  `;
  document.head.appendChild(style);
  document.querySelectorAll('header a[href="./index.html"],header a[href="./index.html#dashboard"]').forEach(a => {
    if (/dashboard|anywherepc/i.test(a.textContent.trim())) a.remove();
  });
  document.body.prepend(nav);
  document.body.style.paddingTop = Math.max(parseInt(getComputedStyle(document.body).paddingTop,10)||0,54) + "px";

  nav.querySelector(".apc-nav-dashboard").addEventListener("click", () => {
    pages = [dashboardPath];
    savePages();
    if (location.pathname === dashboardPath || location.pathname.endsWith("/index.html") || location.pathname.endsWith("/")) {
      history.replaceState({apcDashboard:true,feature:"apcOverview"}, "", dashboardUrl.href);
      if (typeof window.apcNavigateTo === "function") window.apcNavigateTo("apcOverview");
      else location.assign(dashboardUrl.href);
    } else {
      location.assign(dashboardUrl.href);
    }
  });

  nav.querySelector(".apc-nav-back").addEventListener("click", () => {
    // Dashboard workspaces are entries in the browser's own history stack.
    if ((location.pathname === dashboardPath || location.pathname.endsWith("/index.html") || location.pathname.endsWith("/")) &&
        history.state?.apcDashboard && history.state.feature && history.state.feature !== "apcOverview") {
      history.back();
      return;
    }
    if (pages[pages.length - 1] === current) pages.pop();
    const previous = pages[pages.length - 1];
    savePages();
    if (previous) location.assign(new URL(previous, location.origin).href);
    else if (location.pathname !== dashboardPath) location.assign(dashboardUrl.href);
    else if (typeof window.apcNavigateTo === "function") window.apcNavigateTo("apcOverview");
  });
})();