import { createClient } from "npm:@supabase/supabase-js@2";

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

    const roomName = "apc-" + roomId;
    const now = Math.floor(Date.now() / 1000);
    const toBase64Url = (value: Uint8Array) =>
      btoa(String.fromCharCode(...value)).replace(/=/g, "").replaceAll("+", "-").replaceAll("/", "_");
    const encodeJson = (value: unknown) =>
      toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
    const header = encodeJson({ alg: "HS256", typ: "JWT" });
    const payload = encodeJson({
      iss: livekitApiKey,
      sub: authData.user.id,
      name: participant.participant_name || "Lecture participant",
      nbf: now - 5,
      iat: now,
      exp: now + 900,
      video: {
        roomJoin: true,
        room: roomName,
        canPublish: participant.can_publish === true,
        canPublishSources: participant.participant_role === "lecturer"
          ? ["camera", "microphone", "screen_share"]
          : participant.can_publish === true ? ["microphone"] : [],
        canSubscribe: true,
        canPublishData: true,
      },
    });
    const signingInput = header + "." + payload;
    const signingKey = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(livekitApiSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const signature = new Uint8Array(await crypto.subtle.sign(
      "HMAC",
      signingKey,
      new TextEncoder().encode(signingInput),
    ));
    const participantToken = signingInput + "." + toBase64Url(signature);
    return respond({
      server_url: livekitUrl,
      participant_token: participantToken,
      room_name: roomName,
      participant_role: participant.participant_role,
      can_publish: participant.can_publish === true,
      token_expires_in_seconds: 900,
    });
  } catch (error) {
    console.error("livekit-token error", error);
    return respond({ error: "Unable to authorize live video right now" }, 500);
  }
});