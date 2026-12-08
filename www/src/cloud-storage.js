export function initCloudStorage(client) {
  const existingPanel = document.getElementById("apcCloudPanel");
  if (existingPanel?.querySelector('[data-apc-create-folder="true"]')) return;
  if (existingPanel) existingPanel.remove();

  const dashboard = document.getElementById("dashboard");
  const pageError = document.getElementById("pageError");

  const panel = document.createElement("section");
  panel.id = "apcCloudPanel";
  panel.className = "panel";
  panel.style.marginTop = "18px";

  const heading = document.createElement("h3");
  heading.textContent = "My Cloud Files";

  const description = document.createElement("p");
  description.className = "muted";
  description.textContent = "Your private files, available whenever you sign in.";

  const usage = document.createElement("div");
  usage.className = "muted";
  usage.style.margin = "12px 0";

  const usageBar = document.createElement("div");
  usageBar.style.cssText = "height:8px;background:#8884;border-radius:8px;overflow:hidden;margin-bottom:14px";

  const usageFill = document.createElement("div");
  usageFill.style.cssText = "height:100%;width:0%;background:#269b70;transition:width .3s";
  usageBar.appendChild(usageFill);

  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.style.cssText = "display:block;margin:12px 0";

  const upload = document.createElement("button");
  upload.type = "button";
  upload.textContent = "Upload files";

  const chooseSync = document.createElement("button");
  chooseSync.type = "button";
  chooseSync.className = "secondary";
  chooseSync.textContent = "Choose folder for automatic sync";
  chooseSync.style.marginLeft = "6px";
  const syncNow = document.createElement("button");
  syncNow.type = "button";
  syncNow.className = "secondary";
  syncNow.textContent = "Sync now";
  syncNow.style.marginLeft = "6px";
  const autoSync = document.createElement("button");
  autoSync.type = "button";
  autoSync.className = "secondary";
  autoSync.textContent = "Start auto sync";
  autoSync.style.marginLeft = "6px";
  const syncInfo = document.createElement("div");
  syncInfo.className = "muted";
  syncInfo.style.margin = "8px 0";
  syncInfo.textContent = "Sync runs while this browser tab is open. Deletions are never propagated; conflicting copies are preserved.";

  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.className = "secondary";
  refresh.textContent = "Refresh files";
  refresh.style.marginLeft = "6px";

  const createFolder = document.createElement("button");
  createFolder.type = "button";
  createFolder.className = "secondary";
  createFolder.textContent = "New folder";
  createFolder.dataset.apcCreateFolder = "true";
  createFolder.style.cssText = "display:inline-block !important;visibility:visible !important;opacity:1;margin:6px;padding:11px 16px;position:relative;z-index:2;";

  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search all your cloud files...";
  search.style.cssText = "display:block;width:100%;box-sizing:border-box;margin:14px 0;padding:10px";

  const breadcrumb = document.createElement("div");
  breadcrumb.style.margin = "12px 0";

  const preview = document.createElement("div");
  preview.style.margin = "12px 0";

  const status = document.createElement("div");
  status.className = "muted";
  status.style.margin = "12px 0";
  status.setAttribute("role", "status");

  const list = document.createElement("div");

  panel.append(
    heading, description, usage, usageBar,
    input, upload, chooseSync, syncNow, autoSync, syncInfo, refresh, createFolder,
    search, breadcrumb, preview, status, list
  );

  dashboard.insertBefore(panel, pageError);

  // Force the New folder button into a separate, visible DOM position.
  refresh.insertAdjacentElement("afterend", createFolder);
  createFolder.style.setProperty("display", "inline-block", "important");
  createFolder.style.setProperty("visibility", "visible", "important");
  createFolder.style.setProperty("opacity", "1", "important");
  createFolder.style.setProperty("position", "relative", "important");
  createFolder.style.setProperty("z-index", "10", "important");
  createFolder.style.setProperty("color", "#ffffff", "important");
  createFolder.style.setProperty("background", "#2a3e5d", "important");
  createFolder.style.setProperty("min-height", "42px", "important");

  const bucket = client.storage.from("user-files");
  let syncDirectory = null;
  let autoSyncTimer = null;
  let syncing = false;
  let currentFolder = "";
  let allFiles = [];
  let currentUser = null;

  const safeName = name =>
    name.trim().replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/^\.+$/, "");

  const fullPath = relative =>
    `${currentUser.id}/${relative}`.replace(/\/+/g, "/");

  const formatSize = bytes => {
    if (!bytes) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 4);
    return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${units[i]}`;
  };

  const uniqueId = () =>
    globalThis.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  async function getUser() {
    const { data, error } = await client.auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error("Please sign in again.");
    currentUser = data.user;
    return currentUser;
  }

  window.apcOpenCloudFile=async(relativePath)=>{
    await getUser();
    const clean=String(relativePath||"").split("/").filter(part=>part&&part!=="."&&part!=="..").join("/");
    if(!clean)throw new Error("No cloud file path was saved.");
    const {data,error}=await bucket.download(fullPath(clean));if(error)throw error;
    const url=URL.createObjectURL(data),link=document.createElement("a");
    link.href=url;link.download=clean.split("/").pop()||"download";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    if(typeof window.apcNavigateTo==="function")window.apcNavigateTo("apcCloudPanel");
  };

  async function listFolder(folder) {
    const results = [];
    let offset = 0;

    while (true) {
      const { data, error } = await bucket.list(fullPath(folder), {
        limit: 1000,
        offset,
        sortBy: { column: "name", order: "asc" }
      });

      if (error) throw error;

      const page = data || [];
      results.push(...page);

      if (page.length < 1000) break;
      offset += page.length;
    }

    return results;
  }

  async function scanAllFiles(folder = "") {
    const entries = await listFolder(folder);
    const files = [];

    for (const entry of entries) {
      if (!entry.name || entry.name === ".folder") continue;

      if (entry.id === null) {
        const child = folder ? `${folder}/${entry.name}` : entry.name;
        files.push(...await scanAllFiles(child));
      } else {
        files.push({
          ...entry,
          name: entry.name,
          path: folder ? `${folder}/${entry.name}` : entry.name
        });
      }
    }

    return files;
  }

  function showPreview(file, url) {
    preview.replaceChildren();

    const title = document.createElement("p");
    title.textContent = `Preview: ${file.name}`;

    const close = document.createElement("button");
    close.textContent = "Close preview";
    close.className = "secondary";
    close.onclick = () => preview.replaceChildren();

    const element = document.createElement(
      file.metadata?.mimetype?.startsWith("video/") ? "video" : "img"
    );

    element.src = url;
    element.style.cssText = "display:block;max-width:100%;max-height:420px;margin:10px 0;border-radius:8px";

    if (element.tagName === "VIDEO") {
      element.controls = true;
      element.playsInline = true;
    } else {
      element.alt = file.name;
    }

    preview.append(title, close, element);
  }

  async function makeButton(label, action, secondary = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    if (secondary) button.className = "secondary";

    button.onclick = async () => {
      button.disabled = true;
      try {
        await action();
      } catch (e) {
        status.textContent = `${label} failed: ${e.message}`;
      } finally {
        button.disabled = false;
      }
    };

    return button;
  }

  async function renderFiles() {
    list.replaceChildren();
    breadcrumb.replaceChildren();

    const root = document.createElement("button");
    root.textContent = "My Cloud Files";
    root.className = "secondary";
    root.onclick = () => {
      currentFolder = "";
      renderFiles();
    };
    breadcrumb.append(root);

    if (currentFolder) {
      const parts = currentFolder.split("/");
      let accumulated = "";

      for (const part of parts) {
        accumulated = accumulated ? `${accumulated}/${part}` : part;
        const path = accumulated;

        const button = document.createElement("button");
        button.textContent = ` / ${part}`;
        button.className = "secondary";
        button.onclick = () => {
          currentFolder = path;
          renderFiles();
        };
        breadcrumb.append(button);
      }
    }

    const query = search.value.trim().toLowerCase();

    let entries;

    if (query) {
      entries = allFiles.filter(file =>
        file.name.toLowerCase().includes(query) ||
        file.path.toLowerCase().includes(query)
      );
      status.textContent = `${entries.length} matching file(s) found across your folders.`;
    } else {
      entries = await listFolder(currentFolder);
      status.textContent = `${entries.filter(x => x.id !== null && x.name !== ".folder").length} file(s) in this folder.`;
    }

    if (!entries.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = query
        ? "No matching files found."
        : "This folder is empty.";
      list.append(empty);
      return;
    }

    for (const entry of entries) {
      if (entry.name === ".folder") continue;

      const isFolder = entry.id === null;
      const filePath = isFolder
        ? ""
        : entry.path || (currentFolder ? `${currentFolder}/${entry.name}` : entry.name);

      const row = document.createElement("div");
      row.style.cssText = "display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center;padding:12px 0;border-bottom:1px solid #8885";

      const name = document.createElement("span");
      name.style.overflowWrap = "anywhere";
      name.textContent = isFolder
        ? `📁 ${entry.name}`
        : `📄 ${entry.name} · ${formatSize(entry.metadata?.size || 0)}`;

      const actions = document.createElement("div");

      if (isFolder && !query) {
        const open = await makeButton("Open", async () => {
          currentFolder = currentFolder
            ? `${currentFolder}/${entry.name}`
            : entry.name;
          search.value = "";
          await renderFiles();
        });
        actions.append(open);
      }

      if (!isFolder) {
        const download = await makeButton("Download", async () => {
          const { data, error } = await bucket.download(fullPath(filePath));
          if (error) throw error;

          const url = URL.createObjectURL(data);
          const link = document.createElement("a");
          link.href = url;
          link.download = entry.name;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
          status.textContent = "Download started.";
        });

        const rename = await makeButton("Rename", async () => {
          const newName = safeName(prompt("Enter the new filename:", entry.name) || "");
          if (!newName || newName === entry.name) return;

          const destination = filePath.includes("/")
            ? `${filePath.slice(0, filePath.lastIndexOf("/") + 1)}${newName}`
            : newName;

          const { data, error } = await bucket.download(fullPath(filePath));
          if (error) throw error;

          const { error: uploadError } = await bucket.upload(
            fullPath(destination), data, { upsert: false }
          );
          if (uploadError) throw uploadError;

          const { error: removeError } = await bucket.remove([fullPath(filePath)]);
          if (removeError) {
            status.textContent = "New file uploaded, but the old file could not be removed.";
            return;
          }

          status.textContent = "File renamed.";
          await loadFiles();
        }, true);

        const remove = await makeButton("Delete", async () => {
          if (!confirm(`Permanently delete "${entry.name}"?`)) return;

          const { error } = await bucket.remove([fullPath(filePath)]);
          if (error) throw error;

          preview.replaceChildren();
          status.textContent = "File deleted.";
          await loadFiles();
        }, true);

        const saveForLater = await makeButton("Save for later", async () => {
          await getUser();
          const {error}=await client.from("device_sync_items").insert({
            user_id:currentUser.id,item_type:"file",title:entry.name,content:filePath,storage_path:filePath,
            metadata:{kind:"workspace_history",record_type:"file",action:"bookmark",bucket:"user-files"}
          });
          if(error)throw error;
          status.textContent="File saved to Activity Centre · Continue Anywhere.";
        }, true);

        const previewButton = await makeButton("Preview", async () => {
          const type = entry.metadata?.mimetype || "";
          if (!type.startsWith("image/") && !type.startsWith("video/")) {
            status.textContent = "Preview is available for images and videos.";
            return;
          }

          const { data, error } = await bucket.createSignedUrl(fullPath(filePath), 300);
          if (error) throw error;
          showPreview(entry, data.signedUrl);
        }, true);

        actions.append(saveForLater, previewButton, download, rename, remove);
      }

      row.append(name, actions);
      list.append(row);
    }
  }

  const syncDb = () => new Promise((resolve, reject) => {
    const request = indexedDB.open("anywherepc-folder-sync", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("handles");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  async function saveDirectoryHandle(handle) {
    const db = await syncDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("handles", "readwrite");
      tx.objectStore("handles").put(handle, "sync-folder");
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    db.close();
  }
  async function loadDirectoryHandle() {
    const db = await syncDb();
    const handle = await new Promise((resolve, reject) => {
      const tx = db.transaction("handles", "readonly");
      const req = tx.objectStore("handles").get("sync-folder");
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close(); return handle;
  }
  async function hashFile(file) {
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2, "0")).join("");
  }
  async function walkLocal(dir, prefix = "") {
    const result = [];
    for await (const [name, handle] of dir.entries()) {
      if (name.startsWith(".") || name.endsWith("~")) continue;
      const rel = prefix ? prefix + "/" + name : name;
      if (handle.kind === "directory") result.push(...await walkLocal(handle, rel));
      else if (handle.kind === "file") {
        const file = await handle.getFile();
        result.push({ path: rel, file, hash: await hashFile(file) });
      }
    }
    return result;
  }
  async function walkCloud(folder = "") {
    const prefix = fullPath(folder ? "Sync/" + folder : "Sync");
    const { data, error } = await bucket.list(prefix, { limit: 1000, sortBy: { column: "name", order: "asc" } });
    if (error) throw error;
    const result = [];
    for (const entry of data || []) {
      if (!entry.name) continue;
      const rel = folder ? folder + "/" + entry.name : entry.name;
      if (entry.id === null) result.push(...await walkCloud(rel));
      else if (entry.name !== ".folder") result.push({ path: rel, entry });
    }
    return result;
  }
  async function writeLocalFile(root, relative, blob) {
    const parts = relative.split("/");
    let dir = root;
    for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
    const fileHandle = await dir.getFileHandle(parts[parts.length - 1], { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob); await writable.close();
  }
  async function downloadCloudFile(relative, destination = relative) {
    const { data, error } = await bucket.download(fullPath("Sync/" + relative));
    if (error) throw error;
    await writeLocalFile(syncDirectory, destination, data);
  }
  async function runFolderSync() {
    if (syncing) return;
    syncing = true; syncNow.disabled = true;
    try {
      await getUser();
      if (!syncDirectory) throw new Error("Choose a local folder first.");
      let permission = await syncDirectory.queryPermission({ mode: "readwrite" });
      if (permission !== "granted") permission = await syncDirectory.requestPermission({ mode: "readwrite" });
      if (permission !== "granted") throw new Error("Folder permission was not granted.");
      const [localFiles, cloudFiles] = await Promise.all([walkLocal(syncDirectory), walkCloud()]);
      const cloudMap = new Map(cloudFiles.map(x => [x.path, x.entry]));
      const localMap = new Map(localFiles.map(x => [x.path, x]));
      let uploaded = 0, downloaded = 0, conflicts = 0;
      for (const local of localFiles) {
        const remote = cloudMap.get(local.path);
        if (!remote) {
          const { error } = await bucket.upload(fullPath("Sync/" + local.path), local.file, {
            upsert: true, contentType: local.file.type || "application/octet-stream",
            metadata: { sha256: local.hash, lastModified: String(local.file.lastModified) }
          });
          if (error) throw error; uploaded++; continue;
        }
        const remoteHash = remote.metadata?.sha256 || remote.metadata?.metadata?.sha256;
        if (remoteHash && remoteHash === local.hash) continue;
        const remoteModified = Number(remote.metadata?.lastModified ||
          remote.metadata?.metadata?.lastModified || Date.parse(remote.updated_at || remote.created_at || 0));
        if (remoteHash && remoteModified > local.file.lastModified) {
          const conflictName = local.path + ".local-conflict-" + Date.now();
          await writeLocalFile(syncDirectory, conflictName, local.file);
          await downloadCloudFile(local.path); conflicts++; downloaded++;
        } else if (remoteHash) {
          const { error } = await bucket.upload(fullPath("Sync/" + local.path), local.file, {
            upsert: true, contentType: local.file.type || "application/octet-stream",
            metadata: { sha256: local.hash, lastModified: String(local.file.lastModified) }
          });
          if (error) throw error; uploaded++;
        } else {
          syncInfo.textContent = "Skipped " + local.path + " because the cloud copy has no hash metadata; download it or resolve it manually.";
        }
      }
      for (const remote of cloudFiles) {
        if (localMap.has(remote.path)) continue;
        await downloadCloudFile(remote.path); downloaded++;
      }
      syncInfo.textContent = "Last sync " + new Date().toLocaleTimeString() + " · " +
        uploaded + " uploaded · " + downloaded + " downloaded · " + conflicts +
        " conflict copy/copies. Deletions are not propagated.";
      await loadFiles();
    } catch (e) { syncInfo.textContent = "Folder sync paused: " + e.message; }
    finally { syncing = false; syncNow.disabled = false; }
  }
  chooseSync.onclick = async () => {
    try {
      if (!window.showDirectoryPicker) throw new Error("Automatic folder sync requires desktop Chrome or Edge with File System Access support.");
      syncDirectory = await window.showDirectoryPicker({ mode: "readwrite" });
      const permission = await syncDirectory.requestPermission({ mode: "readwrite" });
      if (permission !== "granted") throw new Error("Folder permission was not granted.");
      await saveDirectoryHandle(syncDirectory);
      syncInfo.textContent = "Selected folder: " + syncDirectory.name + ".";
      await runFolderSync();
    } catch (e) { syncInfo.textContent = e.message; }
  };
  syncNow.onclick = runFolderSync;
  autoSync.onclick = () => {
    if (autoSyncTimer) {
      clearInterval(autoSyncTimer); autoSyncTimer = null;
      autoSync.textContent = "Start auto sync"; syncInfo.textContent = "Automatic sync stopped.";
    } else {
      autoSyncTimer = setInterval(runFolderSync, 60000);
      autoSync.textContent = "Stop auto sync"; runFolderSync();
    }
  };

  async function loadFiles() {
    list.replaceChildren();
    status.textContent = "Loading your cloud storage...";

    try {
      await getUser();
      allFiles = await scanAllFiles();

      const total = allFiles.reduce(
        (sum, file) => sum + Number(file.metadata?.size || 0), 0
      );

      usage.textContent =
        `${allFiles.length} files · Approximately ${formatSize(total)} used`;

      usageFill.style.width = `${total ? Math.min(100, total / (1024 ** 3) * 100) : 0}%`;

      await renderFiles();
    } catch (e) {
      status.textContent = "Could not load cloud files: " + e.message;
    }
  }

  upload.onclick = async () => {
    const files = Array.from(input.files || []);
    if (!files.length) {
      status.textContent = "Choose at least one file.";
      return;
    }

    upload.disabled = true;

    try {
      await getUser();

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const name = safeName(file.name);
        if (!name) throw new Error("Invalid filename.");

        const relative = currentFolder
          ? `${currentFolder}/${Date.now()}-${uniqueId()}-${name}`
          : `${Date.now()}-${uniqueId()}-${name}`;

        status.textContent = `Uploading ${i + 1}/${files.length}: ${file.name}`;

        const { error } = await bucket.upload(fullPath(relative), file, {
          upsert: false,
          contentType: file.type || "application/octet-stream"
        });

        if (error) throw error;
        const historyId=globalThis.crypto?.randomUUID?.();
        if(historyId){
          const {error:historyError}=await client.from("device_sync_items").insert({
            id:historyId,user_id:currentUser.id,item_type:"file",title:file.name,content:relative,storage_path:relative,
            metadata:{kind:"workspace_history",record_type:"file",action:"upload",bucket:"user-files"}
          });
          if(historyError)console.warn("Uploaded file, but its resume record could not be saved:",historyError);
        }
      }

      input.value = "";
      status.textContent = "Upload successful.";
      await loadFiles();
    } catch (e) {
      status.textContent = "Upload failed: " + e.message;
    } finally {
      upload.disabled = false;
    }
  };

  createFolder.onclick = async () => {
    const name = safeName(prompt("Enter folder name:") || "");
    if (!name) return;

    try {
      await getUser();

      const relative = currentFolder
        ? `${currentFolder}/${name}/.folder`
        : `${name}/.folder`;

      const { error } = await bucket.upload(
        fullPath(relative),
        new Blob(["AnywherePC folder"]),
        { upsert: false, contentType: "text/plain" }
      );

      if (error) throw error;

      status.textContent = "Folder created.";
      await loadFiles();
    } catch (e) {
      status.textContent = "Folder creation failed: " + e.message;
    }
  };

  refresh.onclick = loadFiles;
  search.addEventListener("input", renderFiles);

  loadFiles();
  loadDirectoryHandle().then(async handle => {
    if (!handle) return;
    syncDirectory = handle;
    const permission = await handle.queryPermission({ mode: "readwrite" });
    syncInfo.textContent = "Saved sync folder: " + handle.name +
      (permission === "granted" ? ". Ready." : ". Click Choose folder to grant access again.");
  }).catch(() => {});
}
