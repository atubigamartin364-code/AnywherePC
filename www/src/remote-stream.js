export function initRemoteStreaming(client) {
  if (document.getElementById("apcStreamPanel")) return;

  const panel = document.createElement("section");
  panel.id = "apcStreamPanel";
  panel.style.cssText = "margin:24px auto;padding:20px;max-width:850px;border:1px solid #8885;border-radius:14px;color:inherit";
  panel.innerHTML = `
    <h2>Live Screen Sharing</h2>
    <p>Enter the ID of an approved active session. Screen sharing requires the device owner's permission.</p>
    <input id="apcSessionId" placeholder="Active session UUID"
      style="width:100%;padding:12px;margin:8px 0">
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button id="apcShare">Share my screen</button>
      <button id="apcView">View shared screen</button>
      <button id="apcStop">End connection</button>
    </div>
    <video id="apcRemoteVideo" autoplay playsinline controls
      style="display:block;width:100%;margin-top:15px;background:#111;border-radius:10px"></video>
    <p id="apcStreamStatus" role="status">Not connected.</p>
  `;
  document.body.appendChild(panel);

  const $ = id => panel.querySelector("#" + id);
  let pc = null;
  let timer = null;
  let localStream = null;
  let sessionId = "";
  let userId = "";
  const seen = new Set();
  const pendingCandidates = [];

  function status(message) {
    $("apcStreamStatus").textContent = message;
  }

  async function send(type, payload) {
    const { error } = await client.from("remote_signaling_messages").insert({
      session_id: sessionId,
      sender_id: userId,
      message_type: type,
      payload
    });
    if (error) throw error;
  }

  async function setup() {
    sessionId = $("apcSessionId").value.trim();
    if (!sessionId) throw new Error("Enter an active session ID.");

    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError) throw authError;
    if (!user) throw new Error("Please sign in.");

    userId = user.id;

    const { data, error } = await client.from("remote_access_sessions")
      .select("id,status,owner_id,requester_id")
      .eq("id", sessionId)
      .single();

    if (error) throw error;
    if (data.status !== "active") throw new Error("This session is not active.");
    if (![data.owner_id, data.requester_id].includes(userId))
      throw new Error("You are not a participant in this session.");

    seen.clear();
    pendingCandidates.length = 0;

    const iceServers = [
      { urls: "stun:stun.l.google.com:19302" }
    ];

    const turnUrl = import.meta.env.VITE_TURN_URL;
    const turnUsername = import.meta.env.VITE_TURN_USERNAME;
    const turnCredential = import.meta.env.VITE_TURN_CREDENTIAL;

    if (turnUrl && turnUsername && turnCredential) {
      iceServers.push({
        urls: turnUrl.split(",").map(url => url.trim()),
        username: turnUsername,
        credential: turnCredential
      });
    }

    pc = new RTCPeerConnection({ iceServers });

    pc.onicecandidate = event => {
      if (event.candidate) {
        send("ice", event.candidate.toJSON()).catch(e => status(e.message));
      }
    };

    pc.ontrack = event => {
      $("apcRemoteVideo").srcObject = event.streams[0];
      status("Live screen stream received.");
    };

    pc.onconnectionstatechange = () => {
      status("Connection: " + pc.connectionState);
    };

    timer = setInterval(receiveMessages, 1200);
  }

  async function receiveMessages() {
    if (!pc) return;
    try {
      const { data, error } = await client.from("remote_signaling_messages")
        .select("id,sender_id,message_type,payload")
        .eq("session_id", sessionId)
        .order("created_at", { ascending: true })
        .limit(100);

      if (error) throw error;

      for (const message of data || []) {
        if (seen.has(message.id)) continue;
        seen.add(message.id);
        if (message.sender_id === userId) continue;

        if (message.message_type === "offer") {
          if (pc.signalingState !== "stable") continue;
          await pc.setRemoteDescription(message.payload);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await send("answer", answer);
          while (pendingCandidates.length) {
            await pc.addIceCandidate(pendingCandidates.shift());
          }
          status("Answer sent. Connecting to screen...");
        } else if (message.message_type === "answer") {
          if (pc.signalingState === "have-local-offer") {
            await pc.setRemoteDescription(message.payload);
            while (pendingCandidates.length) {
              await pc.addIceCandidate(pendingCandidates.shift());
            }
            status("Answer received. Connecting...");
          }
        } else if (message.message_type === "ice") {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(message.payload);
          } else {
            pendingCandidates.push(message.payload);
          }
        } else if (message.message_type === "bye") {
          stop("The other participant ended the connection.");
        }
      }
    } catch (e) {
      status("Signaling error: " + e.message);
    }
  }

  $("apcShare").onclick = async () => {
    try {
      if (!navigator.mediaDevices?.getDisplayMedia)
        throw new Error("This browser does not support screen capture. Use a supported desktop browser.");

      status("Requesting screen-sharing permission...");
      await setup();

      localStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false
      });

      localStream.getTracks().forEach(track => {
        pc.addTrack(track, localStream);
        track.onended = () => stop("Screen sharing stopped.");
      });

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await send("offer", offer);
      status("Screen shared. Waiting for the other participant...");
    } catch (e) {
      stop("Could not start sharing: " + e.message);
    }
  };

  $("apcView").onclick = async () => {
    try {
      status("Joining approved session...");
      await setup();
      status("Connected to signaling. Waiting for the screen owner...");
    } catch (e) {
      stop("Could not join: " + e.message);
    }
  };

  function stop(message = "Connection ended.") {
    if (timer) clearInterval(timer);
    timer = null;

    if (pc) {
      pc.onicecandidate = null;
      pc.close();
    }
    pc = null;

    if (localStream) localStream.getTracks().forEach(track => track.stop());
    localStream = null;
    $("apcRemoteVideo").srcObject = null;
    status(message);
  }

  $("apcStop").onclick = async () => {
    if (pc && sessionId && userId) {
      try { await send("bye", {}); } catch {}
    }
    stop();
  };
}
