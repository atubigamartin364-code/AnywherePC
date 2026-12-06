export function initRemoteFiles(client) {
  if (document.getElementById("apcFilesPanel")) return;

  const panel = document.createElement("section");
  panel.id = "apcFilesPanel";
  panel.style.cssText = "margin:24px auto;padding:20px;max-width:850px;border:1px solid #8885;border-radius:14px;color:inherit";
  panel.innerHTML = `
    <h2>Secure File Transfer</h2>
    <p>Transfer files between participants in an approved active session.</p>
    <input id="apcFileSession" placeholder="Active session UUID"
      style="width:100%;padding:12px;margin:8px 0">
    <input id="apcFileInput" type="file" style="display:block;margin:12px 0">
    <button id="apcUploadFile">Upload file</button>
    <button id="apcRefreshFiles">Refresh files</button>
    <p id="apcFileStatus" role="status">Waiting.</p>
    <div id="apcFileList"></div>
  `;
  (document.getElementById("dashboard") || document.body).appendChild(panel);

  const $ = id => panel.querySelector("#" + id);
  const bucket = "anywherepc-transfers";

  async function getSession() {
    const sessionId = $("apcFileSession").value.trim();
    if (!sessionId) throw new Error("Enter an active session ID.");

    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError) throw authError;
    if (!user) throw new Error("Please sign in.");

    const { data, error } = await client.from("remote_access_sessions")
      .select("id,status,owner_id,requester_id")
      .eq("id", sessionId).single();

    if (error) throw error;
    if (data.status !== "active") throw new Error("Session is not active.");
    if (![data.owner_id, data.requester_id].includes(user.id))
      throw new Error("You are not a session participant.");

    return { sessionId, user, session: data };
  }

  $("apcUploadFile").onclick = async () => {
    try {
      const file = $("apcFileInput").files[0];
      if (!file) throw new Error("Choose a file first.");

      const { sessionId, user } = await getSession();
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${sessionId}/${user.id}/${Date.now()}-${safeName}`;

      $("apcFileStatus").textContent = "Uploading...";
      const { error } = await client.storage.from(bucket).upload(path, file);
      if (error) throw error;

      $("apcFileStatus").textContent = "Upload successful.";
      $("apcFileInput").value = "";
      await refreshFiles();
    } catch (e) {
      $("apcFileStatus").textContent = "Upload failed: " + e.message;
    }
  };

  async function refreshFiles() {
    try {
      const { sessionId, session } = await getSession();
      const list = $("apcFileList");
      list.replaceChildren();

      for (const uid of [session.owner_id, session.requester_id]) {
        const { data, error } = await client.storage.from(bucket)
          .list(`${sessionId}/${uid}`, {
            limit: 100,
            sortBy: { column: "created_at", order: "desc" }
          });
        if (error) throw error;

        for (const file of data || []) {
          if (!file.name || file.id === null) continue;
          const path = `${sessionId}/${uid}/${file.name}`;
          const row = document.createElement("div");
          row.style.cssText = "display:flex;justify-content:space-between;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid #8885";

          const name = document.createElement("span");
          name.textContent = file.name;
          const button = document.createElement("button");
          button.textContent = "Download";
          button.onclick = async () => {
            try {
              const { data, error } = await client.storage.from(bucket).download(path);
              if (error) throw error;
              const url = URL.createObjectURL(data);
              const a = document.createElement("a");
              a.href = url;
              a.download = file.name;
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 60000);
              $("apcFileStatus").textContent = "Download started.";
            } catch (e) {
              $("apcFileStatus").textContent = "Download failed: " + e.message;
            }
          };

          row.append(name, button);
          list.appendChild(row);
        }
      }
      $("apcFileStatus").textContent = "File list updated.";
    } catch (e) {
      $("apcFileStatus").textContent = "Could not load files: " + e.message;
    }
  }

  $("apcRefreshFiles").onclick = refreshFiles;
}
