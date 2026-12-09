import { Capacitor, registerPlugin } from "@capacitor/core";

const NativeScreenCapture = registerPlugin("ScreenCapture");

export function initRemoteStreaming(client) {
  if (document.getElementById("apcStreamPanel")) return;

  const panel = document.createElement("section");
  panel.id = "apcStreamPanel";
  panel.style.cssText = "margin:24px auto;padding:20px;max-width:850px;border:1px solid #2b628b;border-radius:16px;color:#eaf5ff;background:linear-gradient(145deg,#103e68,#092846);box-shadow:0 12px 30px #00172b66";
  panel.innerHTML = `
    <h2>Live Screen Sharing</h2>
    <p>Enter the ID of an approved active session. Screen sharing requires the device owner's permission.</p>
    <select id="apcSessionId" aria-label="Approved active remote session" style="width:100%;padding:12px;margin:8px 0;background:#061d34;color:#f2f8ff;border:1px solid #39729b;border-radius:10px"><option value="">Loading approved active sessions…</option></select>
    <button id="apcRefreshSessions" class="secondary" type="button">Refresh sessions</button>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button id="apcShare">Share my screen</button>
      <button id="apcAndroidCapture" type="button" hidden>Start Android capture</button>
      <button id="apcAndroidStop" type="button" hidden>Stop Android capture</button>
      <button id="apcView">View shared screen</button>
      <button id="apcStop">End connection</button>
    </div>
    <video id="apcRemoteVideo" autoplay playsinline controls
      style="display:block;width:100%;margin-top:15px;background:#111;border-radius:10px"></video>
    <p id="apcStreamStatus" role="status">Not connected.</p>
  `;
  (document.getElementById("dashboard") || document.body).appendChild(panel);

  const $ = id => panel.querySelector("#" + id);
  const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
  const isNativeIOS = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios";
  $("apcAndroidCapture").hidden = !isNativeAndroid;
  $("apcAndroidStop").hidden = !isNativeAndroid;
  let pc = null;
  let timer = null;
  let localStream = null;
  let sessionId = "";
  let userId = "";
  let lastMessageAt = "";
  let lastMessageId = "";
  let polling = false;
  const seen = new Set();
  const pendingCandidates = [];
  let pendingNativeOffer = null;
  let nativeOfferStarted = false;
  const pendingNativeIce = [];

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

  async function flushNativeIce() {
    while (pendingNativeIce.length) {
      const candidate = pendingNativeIce.shift();
      await NativeScreenCapture.addRemoteIce(candidate);
    }
  }

  async function connectNativeOffer(offerPayload) {
    if (!isNativeAndroid || nativeOfferStarted || !offerPayload?.sdp) return;
    nativeOfferStarted = true;
    try {
      const nativeAnswer = await NativeScreenCapture.connectToOffer({ sdp: offerPayload.sdp });
      await send("answer", nativeAnswer);
      await flushNativeIce();
      status("Android WebRTC answer sent. Establishing the screen connection...");
    } catch (e) {
      nativeOfferStarted = false;
      status("Android WebRTC negotiation failed: " + e.message);
    }
  }

  async function setup() {
    sessionId = $("apcSessionId").value;
    if (!sessionId) throw new Error("Enter an active session ID.");

    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError) throw authError;
    if (!user) throw new Error("Please sign in.");

    userId = user.id;

    const { data, error } = await client.from("remote_access_sessions")
      .select("id,status,owner_id,requester_id,created_at")
      .eq("id", sessionId)
      .single();

    if (error) throw error;
    if (data.status !== "active") throw new Error("This session is not active.");
    if (![data.owner_id, data.requester_id].includes(userId))
      throw new Error("You are not a participant in this session.");

    seen.clear();
    pendingCandidates.length = 0;
    // Start at session creation so a viewer joining after the offer was sent
    // can still receive that offer. The session is unique, so older rows are safe.
    lastMessageAt = data.created_at;
    lastMessageId = "";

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
    receiveMessages();
  }

  async function receiveMessages() {
    if (!pc || polling) return;
    polling = true;
    try {
      // Fetch only new signalling rows. The previous implementation repeatedly
      // fetched the oldest 100 rows, which could permanently hide later ICE data.
      const { data, error } = await client.from("remote_signaling_messages")
        .select("id,sender_id,message_type,payload,created_at")
        .eq("session_id", sessionId)
        .or(`created_at.gt.${lastMessageAt},and(created_at.eq.${lastMessageAt},id.gt.${lastMessageId || "00000000-0000-0000-0000-000000000000"})`)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(100);

      if (error) throw error;

      for (const message of data || []) {
        lastMessageAt = message.created_at;
        lastMessageId = message.id;
        if (seen.has(message.id)) continue;
        seen.add(message.id);
        if (message.sender_id === userId) continue;

        if (message.message_type === "offer") {
          if (isNativeAndroid) {
            const captureState = await NativeScreenCapture.getStatus();
            if (captureState.state !== "capturing-local") {
              pendingNativeOffer = message.payload;
              status("Screen-sharing offer received. Approve Android screen capture to connect.");
              continue;
            }
            await connectNativeOffer(message.payload);
            continue;
          }
          if (pc.signalingState !== "stable") continue;
          await pc.setRemoteDescription(message.payload);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await send("answer", pc.localDescription.toJSON());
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
          if (isNativeAndroid) {
            const nativeIce = {
              candidate: message.payload.candidate,
              sdpMid: message.payload.sdpMid,
              sdpMLineIndex: message.payload.sdpMLineIndex
            };
            const captureState = await NativeScreenCapture.getStatus();
            if (captureState.state === "capturing-local" && nativeOfferStarted)
              await NativeScreenCapture.addRemoteIce(nativeIce);
            else pendingNativeIce.push(nativeIce);
          } else if (pc.remoteDescription) {
            await pc.addIceCandidate(message.payload);
          } else {
            pendingCandidates.push(message.payload);
          }
        } else if (message.message_type === "bye") {
          if (isNativeAndroid) NativeScreenCapture.stop().catch(() => {});
          stop("The other participant ended the connection.");
        }
      }
    } catch (e) {
      status("Signaling error: " + e.message);
    } finally {
      polling = false;
    }
  }

  // Android WebView cannot rely on getDisplayMedia. Use the native
  // MediaProjection permission flow and report its real local state. This
  // does not pretend that a remote WebRTC transport is already connected.
  $("apcAndroidCapture").onclick = async () => {
    const button = $("apcAndroidCapture");
    button.disabled = true;
    try {
      status("Checking approved session and requesting Android screen-capture permission...");
      await setup();
      const result = await NativeScreenCapture.requestPermission();
      if (!result?.granted) {
        status("Android screen capture was not approved.");
        return;
      }
      status("Android capture service starting. Waiting for the approved remote session...");
      let attempts = 0;
      const checkCapture = async () => {
        try {
          const state = await NativeScreenCapture.getStatus();
          if (state.state === "capturing-local") {
            status("Android screen capture is active. Waiting for the remote viewer's offer...");
            if (pendingNativeOffer) {
              const offer = pendingNativeOffer;
              pendingNativeOffer = null;
              await connectNativeOffer(offer);
            }
            return;
          }
          if (state.state === "error") {
            status("Android capture error: " + (state.error || "Unknown error"));
            return;
          }
          if (state.state === "stopped-by-system") {
            status("Android stopped screen capture: " + (state.error || "Permission ended."));
            return;
          }
          if (++attempts < 8) setTimeout(checkCapture, 750);
          else status(`Android capture state: ${state.state}.`);
        } catch (e) { status("Could not read Android capture status: " + e.message); }
      };
      setTimeout(checkCapture, 500);
    } catch (e) {
      status("Android capture failed: " + e.message);
    } finally {
      button.disabled = false;
    }
  };

  $("apcAndroidStop").onclick = async () => {
    try {
      await NativeScreenCapture.stop();
      status("Android screen capture stopped.");
    } catch (e) { status("Could not stop Android capture: " + e.message); }
  };

  $("apcShare").onclick = async () => {
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        const ua = navigator.userAgent || "";
        const androidBrowser = /Android/i.test(ua) && !isNativeAndroid;
        const iosBrowser = /iPhone|iPad|iPod/i.test(ua) && !isNativeAndroid;
        if (isNativeIOS) {
          throw new Error("iPhone screen broadcasting is not enabled yet. This build supports the AnywherePC dashboard and approved sessions, but native ReplayKit broadcasting and its WebRTC broadcast extension are still under development. No screen is being captured.");
        }
        if (androidBrowser) {
          throw new Error("You are using AnywherePC in a mobile browser. Android browser tabs cannot share the device screen here. Open the installed AnywherePC Android app, sign in, approve the active session, then use 'Start Android capture' and approve the Android screen-recording prompt.");
        }
        if (iosBrowser) {
          throw new Error("This mobile browser does not expose screen capture to AnywherePC. Use a supported desktop browser or a supported native app.");
        }
        throw new Error("Screen capture is unavailable in this browser or page context. Open AnywherePC over HTTPS in a supported desktop browser and allow screen sharing.");
      }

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
      await send("offer", pc.localDescription.toJSON());
      status("Screen shared. Waiting for the other participant...");
    } catch (e) {
      stop("Could not start sharing: " + e.message);
    }
  };

  $("apcView").onclick = async () => {
    try {
      status("Joining approved session...");
      await setup();
      // A viewer must offer a receive-only video transceiver so a native
      // Windows/Android sender can negotiate its outgoing screen track.
      pc.addTransceiver("video", { direction: "recvonly" });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await send("offer", pc.localDescription.toJSON());
      status("Viewer offer sent. Waiting for the device owner's approval...");
    } catch (e) {
      stop("Could not join: " + e.message);
    }
  };

  function stop(message = "Connection ended.") {
    if (timer) clearInterval(timer);
    timer = null;

    polling = false;
    seen.clear();
    pendingCandidates.length = 0;
    pendingNativeOffer = null;
    nativeOfferStarted = false;
    pendingNativeIce.length = 0;
    lastMessageAt = "";
    lastMessageId = "";
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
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
    if (isNativeAndroid) NativeScreenCapture.stop().catch(() => {});
    stop();
  };

  async function loadSessions() {
    const select = $("apcSessionId");
    const previous = select.value;
    select.innerHTML = '<option value="">Loading approved active sessions…</option>';
    try {
      const { data: { user }, error: authError } = await client.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error("Please sign in.");
      const { data, error } = await client.from("remote_access_sessions")
        .select("id,device_name,status,owner_id,requester_id,created_at")
        .eq("status", "active")
        .or("owner_id.eq." + user.id + ",requester_id.eq." + user.id)
        .order("created_at", { ascending: false }).limit(30);
      if (error) throw error;
      select.innerHTML = "";
      if (!data?.length) {
        select.add(new Option("No approved active sessions yet", ""));
        status("Request access and wait for the device owner to approve a session before sharing a screen.");
        return;
      }
      select.add(new Option("Select an active session", ""));
      data.forEach(session => select.add(new Option((session.device_name || "Device") + " · " + session.id.slice(0, 8), session.id)));
      if (data.some(session => session.id === previous)) select.value = previous;
      else select.value = data[0].id;
    } catch (e) {
      select.innerHTML = "";
      select.add(new Option("Could not load active sessions", ""));
      status("Session lookup failed: " + e.message);
    }
  }
  $("apcRefreshSessions").onclick = loadSessions;
  loadSessions();
}
