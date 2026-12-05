export function initCloudStorage(client) {
  if (document.getElementById("apcCloudPanel")) return;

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
  description.textContent =
    "Your private files, available whenever you sign in.";

  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.style.display = "block";
  input.style.margin = "12px 0";

  const upload = document.createElement("button");
  upload.type = "button";
  upload.textContent = "Upload files";

  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.className = "secondary";
  refresh.textContent = "Refresh files";
  refresh.style.marginLeft = "8px";

  const status = document.createElement("div");
  status.className = "muted";
  status.style.marginTop = "12px";
  status.setAttribute("role", "status");

  const list = document.createElement("div");
  list.style.marginTop = "12px";

  panel.append(heading, description, input, upload, refresh, status, list);
  dashboard.insertBefore(panel, pageError);

  const bucket = client.storage.from("user-files");

  async function getUser() {
    const { data, error } = await client.auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error("Please sign in again.");
    return data.user;
  }

  async function loadFiles() {
    list.replaceChildren();
    status.textContent = "Loading your files...";

    try {
      const user = await getUser();
      const { data, error } = await bucket.list(user.id, {
        limit: 100,
        sortBy: { column: "created_at", order: "desc" }
      });

      if (error) throw error;

      const files = (data || []).filter(file => file.name && file.id !== null);

      if (!files.length) {
        status.textContent = "Your cloud storage is empty.";
        return;
      }

      status.textContent = `${files.length} file(s) found.`;

      for (const file of files) {
        const path = `${user.id}/${file.name}`;
        const row = document.createElement("div");
        row.style.cssText =
          "display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center;padding:12px 0;border-bottom:1px solid #8885";

        const name = document.createElement("span");
        name.textContent = file.name;
        name.style.overflowWrap = "anywhere";

        const actions = document.createElement("div");

        const download = document.createElement("button");
        download.textContent = "Download";
        download.onclick = async () => {
          download.disabled = true;
          try {
            const { data, error } = await bucket.download(path);
            if (error) throw error;

            const url = URL.createObjectURL(data);
            const link = document.createElement("a");
            link.href = url;
            link.download = file.name;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
            status.textContent = "Download started.";
          } catch (e) {
            status.textContent = "Download failed: " + e.message;
          } finally {
            download.disabled = false;
          }
        };

        const remove = document.createElement("button");
        remove.textContent = "Delete";
        remove.className = "secondary";
        remove.style.marginLeft = "6px";
        remove.onclick = async () => {
          if (!confirm(`Delete "${file.name}" from your cloud storage?`)) return;
          remove.disabled = true;
          try {
            const { error } = await bucket.remove([path]);
            if (error) throw error;
            status.textContent = "File deleted.";
            await loadFiles();
          } catch (e) {
            status.textContent = "Delete failed: " + e.message;
            remove.disabled = false;
          }
        };

        actions.append(download, remove);
        row.append(name, actions);
        list.appendChild(row);
      }
    } catch (e) {
      status.textContent = "Could not load files: " + e.message;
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
      const user = await getUser();

      for (const file of files) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${user.id}/${Date.now()}-${crypto.randomUUID()}-${safeName}`;

        status.textContent = `Uploading ${file.name}...`;

        const { error } = await bucket.upload(path, file, {
          upsert: false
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

  refresh.onclick = loadFiles;
  loadFiles();
}
