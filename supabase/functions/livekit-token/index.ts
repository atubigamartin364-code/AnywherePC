import { createClient } from "npm:@supabase/supabase-js@2";
import { AccessToken, RoomServiceClient } from "npm:livekit-server-sdk@2.20.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) return respond({ error: "Sign in is required" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const livekitUrl = Deno.env.get("LIVEKIT_URL");
    const livekitApiKey = Deno.env.get("LIVEKIT_API_KEY");
    const livekitApiSecret = Deno.env.get("LIVEKIT_API_SECRET");
    if (!supabaseUrl || !anonKey) return respond({ error: "Supabase function configuration is incomplete" }, 500);
    if (!livekitUrl || !livekitApiKey || !livekitApiSecret) {
      return respond({ error: "Live video is not configured yet. The administrator must add the LiveKit Cloud URL, API key and API secret to Supabase function secrets." }, 503);
    }

    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) return respond({ error: "Your sign-in session is invalid or expired" }, 401);

    const body = await req.json().catch(() => ({}));
    const roomId = String(body?.room_id || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomId)) {
      return respond({ error: "A valid lecture room ID is required" }, 400);
    }

    const { data: membership, error: membershipError } = await supabase
      .rpc("lecture_livekit_authorize", { p_room_id: roomId });
    if (membershipError) return respond({ error: membershipError.message || "You are not allowed into this live video room" }, 403);
    const participant = Array.isArray(membership) ? membership[0] : membership;
    if (!participant?.room_id || !participant?.participant_role) {
      return respond({ error: "Active lecture membership was not found" }, 403);
    }

    if (!/^wss:\/\//i.test(livekitUrl)) {
      return respond({ error: "LiveKit URL must be the secure WebSocket URL beginning with wss://." }, 503);
    }

    // Verify that this API key/secret pair belongs to the configured LiveKit project
    // before issuing a participant token. Never log or return either credential.
    const livekitHttpUrl = livekitUrl.replace(/^wss:/i, "https:").replace(/^ws:/i, "http:");
    try {
      const roomService = new RoomServiceClient(livekitHttpUrl, livekitApiKey, livekitApiSecret);
      await roomService.listRooms([]);
    } catch (credentialError) {
      console.error("LiveKit server credential preflight failed", credentialError);
      return respond({
        error: "LiveKit rejected the configured API key/secret for this project. In LiveKit Cloud, verify that LIVEKIT_API_KEY and LIVEKIT_API_SECRET are the matching pair for the project URL, then update the Supabase function secrets.",
        code: "LIVEKIT_CREDENTIALS_REJECTED",
      }, 503);
    }

    const roomName = "apc-" + roomId;
    const canPublish = participant.can_publish === true;
    const canPublishMic = participant.participant_role === "lecturer" || participant.can_publish_mic === true;
    const canPublishCamera = participant.participant_role === "lecturer" || participant.can_publish_video === true;
    const accessToken = new AccessToken(livekitApiKey, livekitApiSecret, {
      identity: authData.user.id,
      name: participant.participant_name || "Lecture participant",
      ttl: "15m",
    });
    const grant: Record<string, unknown> = {roomJoin:true,room:roomName,canPublish,canSubscribe:true,canPublishData:true};
    if (participant.participant_role !== "lecturer") {
      const sources: string[] = [];
      if (canPublishMic) sources.push("microphone");
      if (canPublishCamera) sources.push("camera");
      grant.canPublishSources = sources;
    }
    accessToken.addGrant(grant as any);
    const participantToken = await accessToken.toJwt();
    return respond({
      server_url: livekitUrl,
      participant_token: participantToken,
      room_name: roomName,
      participant_role: participant.participant_role,
      can_publish: canPublish,
      can_publish_mic: canPublishMic,
      can_publish_camera: canPublishCamera,
      token_expires_in_seconds: 900,
    });
  } catch (error) {
    console.error("livekit-token error", error);
    return respond({ error: "Unable to authorize live video right now" }, 500);
  }
});