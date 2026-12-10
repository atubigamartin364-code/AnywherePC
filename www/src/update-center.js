import { createClient } from "@supabase/supabase-js";
import packageInfo from "../../package.json";

const CURRENT_VERSION = packageInfo.version || "1.0.0";
const $ = (id) => document.getElementById(id);

function compareVersions(a, b) {
  const left = String(a || "0").split(".").map(Number);
  const right = String(b || "0").split(".").map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const x = Number.isFinite(left[i]) ? left[i] : 0;
    const y = Number.isFinite(right[i]) ? right[i] : 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

export async function initUpdateCenter() {
  const footer = document.querySelector("footer");
  if (footer && !$("apcReleaseNotesLink")) {
    const link = document.createElement("a");
    link.id = "apcReleaseNotesLink";
    link.href = "./updates.html";
    link.textContent = "Updates & release notes";
    link.style.cssText = "color:var(--mint);margin-left:10px";
    footer.append(" · ", link);
  }

  try {
    const response = await fetch("./updates.json?check=" + Date.now(), {
      cache: "no-store", headers: { Accept: "application/json" }
    });
    if (!response.ok) throw new Error("Update information is temporarily unavailable.");
    const manifest = await response.json();
    let settings = {};
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (url && key) {
      try {
        const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
        const { data } = await client.rpc("get_public_app_settings");
        settings = data || {};
      } catch (error) { console.info("Public app settings unavailable:", error.message); }
    }
    const platform = /Android/i.test(navigator.userAgent) ? "android" :
      /Windows/i.test(navigator.userAgent) ? "windows" : "web";
    const versions = manifest.latest || {};
    const latest = versions[platform] || manifest.currentVersion || CURRENT_VERSION;
    const minimum = settings["minimum_" + platform + "_version"] || "0.0.0";
    const available = compareVersions(latest, CURRENT_VERSION) > 0;
    const required = compareVersions(CURRENT_VERSION, minimum) < 0;
    if (!available && !required) return;
    const dismissed = sessionStorage.getItem("apc-update-dismissed") === platform + ":" + latest;
    if (dismissed && !required) return;

    const banner = document.createElement("aside");
    banner.id = "apcUpdateNotice";
    banner.setAttribute("role", required ? "alert" : "status");
    banner.style.cssText = "position:fixed;z-index:10000;left:14px;right:14px;bottom:14px;max-width:760px;margin:0 auto;padding:16px 18px;border:1px solid #4b91c1;border-radius:16px;background:linear-gradient(135deg,#103b63,#071c34);color:#f3f8ff;box-shadow:0 18px 50px #000b;font:14px/1.55 system-ui,sans-serif";
    const title = document.createElement("strong");
    title.textContent = required ? "AnywherePC update required" : "AnywherePC update available";
    title.style.cssText = "display:block;font-size:16px;margin-bottom:4px";
    const detail = document.createElement("p");
    detail.textContent = required
      ? "This client is below the minimum supported version (" + minimum + "). Update before continuing."
      : platform.toUpperCase() + " " + latest + " is ready. Review the changes before installing.";
    detail.style.cssText = "margin:0 0 12px;color:#c7d9eb";
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;align-items:center";
    const makeLink = (label, href) => {
      const a = document.createElement("a");
      a.href = href; a.textContent = label; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.style.cssText = "display:inline-block;padding:9px 12px;border-radius:9px;background:#58dfae;color:#062117;text-decoration:none;font-weight:750";
      return a;
    };
    actions.append(makeLink("View release notes", "./updates.html"));
    const download = platform === "android" ? settings.android_download_url || manifest.downloads?.android :
      platform === "windows" ? settings.windows_download_url || manifest.downloads?.windows : null;
    if (download) actions.append(makeLink(platform === "android" ? "Android download" : "Windows download", download));
    if (!required) {
      const close = document.createElement("button");
      close.type = "button"; close.textContent = "Later";
      close.style.cssText = "padding:9px 12px;border-radius:9px;background:#294766;color:#fff;border:0;font-weight:700";
      close.onclick = () => { sessionStorage.setItem("apc-update-dismissed", platform + ":" + latest); banner.remove(); };
      actions.append(close);
    }
    banner.append(title, detail, actions);
    document.body.append(banner);
  } catch (error) {
    console.info("AnywherePC update check:", error.message);
  }
}
