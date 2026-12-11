import { Capacitor } from "@capacitor/core";
import packageInfo from "../../package.json";

const CURRENT_VERSION = packageInfo.version || "1.0.0";
const MANIFEST_URL = "https://raw.githubusercontent.com/atubigamartin364-code/AnywherePC/anywherepc-integrated-upgrade/www/updates.json";
const $ = (id) => document.getElementById(id);
let checkInFlight = false;
let lastManifest = null;

function compareVersions(a, b) {
  const left = String(a || "0").split(".").map(x => Number.parseInt(x, 10) || 0);
  const right = String(b || "0").split(".").map(x => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const x = left[i] || 0, y = right[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

function getPlatform() {
  if (Capacitor.isNativePlatform()) return Capacitor.getPlatform();
  if (window.__TAURI_INTERNALS__) return "windows";
  return "web";
}

async function fetchManifest() {
  const response = await fetch(MANIFEST_URL + "?v=" + Date.now(), {
    cache: "no-store",
    headers: { Accept: "application/json" },
    mode: "cors"
  });
  if (!response.ok) throw new Error("The latest release information is not reachable.");
  const manifest = await response.json();
  if (!manifest || typeof manifest !== "object" || !manifest.latest) {
    throw new Error("The release information is invalid.");
  }
  return manifest;
}

function addReleaseNotesLink() {
  const footer = document.querySelector("footer");
  if (footer && !$("apcReleaseNotesLink")) {
    const link = document.createElement("a");
    link.id = "apcReleaseNotesLink";
    link.href = "./updates.html";
    link.textContent = "Updates & release notes";
    link.style.cssText = "color:var(--mint);margin-left:10px";
    footer.append(" · ", link);
  }
}

function showUpdate(manifest, platform) {
  const latest = manifest.latest?.[platform] || manifest.currentVersion || CURRENT_VERSION;
  const minimum = manifest.minimumSupported?.[platform] || "0.0.0";
  const available = compareVersions(latest, CURRENT_VERSION) > 0;
  const required = compareVersions(CURRENT_VERSION, minimum) < 0;
  const old = $("apcUpdateNotice");
  old?.remove();
  if (!available && !required) return;

  const nativeInstall = platform === "android" || platform === "windows";
  const dismissedKey = "apc-update-dismissed:" + platform + ":" + latest;
  if (!required && sessionStorage.getItem(dismissedKey) === "yes") return;

  const banner = document.createElement("aside");
  banner.id = "apcUpdateNotice";
  banner.setAttribute("role", required ? "alert" : "status");
  banner.style.cssText = "position:fixed;z-index:10000;left:14px;right:14px;bottom:14px;max-width:760px;margin:0 auto;padding:16px 18px;border:1px solid #4b91c1;border-radius:16px;background:linear-gradient(135deg,#103b63,#071c34);color:#f3f8ff;box-shadow:0 18px 50px #000b;font:14px/1.55 system-ui,sans-serif";
  const title = document.createElement("strong");
  title.textContent = required ? "AnywherePC update required" : "AnywherePC update available";
  title.style.cssText = "display:block;font-size:16px;margin-bottom:4px";
  const detail = document.createElement("p");
  detail.textContent = platform === "web"
    ? "A newer website version is live. Reload to use the latest features."
    : platform === "android"
      ? "A newer Android app is ready. Android will ask you to confirm the update; your existing app data should be preserved when the signing key and package version are compatible."
      : "A newer Windows version is available. Save your work before installing the updated package.";
  detail.style.cssText = "margin:0 0 12px;color:#c7d9eb";
  const actions = document.createElement("div");
  actions.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;align-items:center";
  const makeLink = (label, href) => {
    const a = document.createElement("a");
    a.href = href;
    a.textContent = label;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.style.cssText = "display:inline-block;padding:9px 12px;border-radius:9px;background:#58dfae;color:#062117;text-decoration:none;font-weight:750";
    return a;
  };

  if (platform === "web") {
    const reload = document.createElement("button");
    reload.type = "button";
    reload.textContent = "Reload latest version";
    reload.onclick = () => location.reload();
    actions.append(reload);
  } else {
    const download = manifest.downloads?.[platform];
    if (download) actions.append(makeLink(platform === "android" ? "Download Android update" : "Download Windows update", download));
  }
  if (manifest.releases?.[0]) actions.append(makeLink("Release notes", "./updates.html"));
  if (!required) {
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Later";
    close.style.cssText = "padding:9px 12px;border-radius:9px;background:#294766;color:#fff;border:0;font-weight:700";
    close.onclick = () => {
      sessionStorage.setItem(dismissedKey, "yes");
      banner.remove();
    };
    actions.append(close);
  }
  banner.append(title, detail, actions);
  document.body.append(banner);
}

export async function initUpdateCenter() {
  addReleaseNotesLink();
  const check = async () => {
    if (checkInFlight || !navigator.onLine) return;
    checkInFlight = true;
    try {
      const manifest = await fetchManifest();
      lastManifest = manifest;
      showUpdate(manifest, getPlatform());
    } catch (error) {
      console.info("AnywherePC update check:", error.message);
    } finally {
      checkInFlight = false;
    }
  };

  await check();
  // Recheck when the app returns to the foreground or connectivity returns.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") check();
  });
  window.addEventListener("online", check);
  // A lightweight periodic check catches releases while the app remains open.
  window.setInterval(check, 6 * 60 * 60 * 1000);
}
