const DESKTOP_REDIRECT = "anywherepc://auth/callback";
let initializedClient = null;

export function isDesktopShell() {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
}

export async function startDesktopGoogleOAuth(client) {
  if (!isDesktopShell()) throw new Error("Desktop sign-in is available only in the AnywherePC desktop application.");
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: DESKTOP_REDIRECT, skipBrowserRedirect: true }
  });
  if (error) throw error;
  if (!data?.url) throw new Error("Google did not return an authorization URL.");
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await openUrl(data.url);
}

export async function initDesktopAuth(client, reportError = () => {}) {
  if (!isDesktopShell() || initializedClient === client) return;
  initializedClient = client;
  const { getCurrent, onOpenUrl } = await import("@tauri-apps/plugin-deep-link");

  const handleUrl = async (rawUrl) => {
    let callback;
    try { callback = new URL(rawUrl); } catch { return; }
    if (callback.protocol !== "anywherepc:" || callback.hostname !== "auth" || callback.pathname !== "/callback") return;
    const providerError = callback.searchParams.get("error_description") || callback.searchParams.get("error");
    if (providerError) throw new Error(providerError);
    const code = callback.searchParams.get("code");
    if (!code) throw new Error("The Google sign-in callback did not contain an authorization code.");
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (error) throw error;
  };

  await onOpenUrl((urls) => {
    for (const url of urls) {
      void handleUrl(url).catch((error) => reportError(error?.message || String(error)));
    }
  });

  const initialUrls = await getCurrent();
  if (initialUrls?.length) {
    for (const url of initialUrls) {
      try { await handleUrl(url); }
      catch (error) { reportError(error?.message || String(error)); }
    }
  }
}
