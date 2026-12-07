const ENABLED_KEY = "anywherepc_history_enabled";
const HISTORY_KEY = "anywherepc_history_entries";
const MAX_ENTRIES = 500;
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

async function recordVisit(item) {
  const settings = await chrome.storage.local.get(ENABLED_KEY);
  if (settings[ENABLED_KEY] !== true || !item?.url) return;
  let url;
  try { url = new URL(item.url); } catch { return; }
  if (!["http:", "https:"].includes(url.protocol)) return;
  const now = Date.now();
  const saved = await chrome.storage.local.get(HISTORY_KEY);
  const entries = Array.isArray(saved[HISTORY_KEY]) ? saved[HISTORY_KEY] : [];
  entries.push({
    url: url.href,
    title: String(item.title || url.hostname).slice(0, 240),
    visited_at: Number(item.lastVisitTime) || now
  });
  const cutoff = now - RETENTION_MS;
  await chrome.storage.local.set({
    [HISTORY_KEY]: entries.filter(entry => Number(entry.visited_at) >= cutoff).slice(-MAX_ENTRIES)
  });
}

chrome.history.onVisited.addListener(recordVisit);
chrome.runtime.onInstalled.addListener(async () => {
  const state = await chrome.storage.local.get(ENABLED_KEY);
  if (typeof state[ENABLED_KEY] !== "boolean") {
    await chrome.storage.local.set({ [ENABLED_KEY]: false });
  }
});
