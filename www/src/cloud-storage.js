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
    input, upload, refresh, createFolder,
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

        actions.append(previewButton, download, rename, remove);
      }

      row.append(name, actions);
      list.append(row);
    }
  }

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
}
