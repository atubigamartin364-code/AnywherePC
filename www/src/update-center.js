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
      cache: "no-store",
      headers: { Accept: "application/json" }
    });
    if (!response.ok) throw new Error("Update information is temporarily unavailable.");
    const manifest = await response.json();
    const versions = manifest.latest || {};
    const newer = Object.entries(versions).filter(([, version]) =>
      compareVersions(version, CURRENT_VERSION) > 0
    );
    if (!newer.length || sessionStorage.getItem("apc-update-dismissed") === newer.map(x => x.join(":")).join("|")) return;

    const banner = document.createElement("aside");
    banner.id = "apcUpdateNotice";
    banner.setAttribute("role", "status");
    banner.style.cssText = [
      "position:fixed","z-index:10000","left:14px","right:14px","bottom:14px",
      "max-width:760px","margin:0 auto","padding:16px 18px",
      "border:1px solid #4b91c1","border-radius:16px",
      "background:linear-gradient(135deg,#103b63,#071c34)",
      "color:#f3f8ff","box-shadow:0 18px 50px #000b",
      "font:14px/1.55 system-ui,sans-serif"
    ].join(";");
    const title = document.createElement("strong");
    title.textContent = "AnywherePC update available";
    title.style.cssText = "display:block;font-size:16px;margin-bottom:4px";
    const detail = document.createElement("p");
    detail.textContent = newer.map(([platform, version]) => platform.toUpperCase() + " " + version).join(" · ") + " is ready. Review the changes before installing.";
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
    if (newer.some(([platform]) => platform === "android")) actions.append(makeLink("Android download", manifest.downloads?.android || "https://github.com/atubigamartin364-code/AnywherePC/releases"));
    if (newer.some(([platform]) => platform === "windows")) actions.append(makeLink("Windows download", manifest.downloads?.windows || "https://github.com/atubigamartin364-code/AnywherePC/releases"));
    const close = document.createElement("button");
    close.type = "button"; close.textContent = "Later";
    close.style.cssText = "padding:9px 12px;border-radius:9px;background:#294766;color:#fff;border:0;font-weight:700";
    close.onclick = () => {
      sessionStorage.setItem("apc-update-dismissed", newer.map(x => x.join(":")).join("|"));
      banner.remove();
    };
    actions.append(close);
    banner.append(title, detail, actions);
    document.body.append(banner);
  } catch (error) {
    console.info("AnywherePC update check:", error.message);
  }
}
