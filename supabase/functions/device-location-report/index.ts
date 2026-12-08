import { createClient } from "npm:@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const respond = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) {
      return respond({ error: "Device token required" }, 401);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("ANYWHEREPC_SECRET_KEY");
    if (!url || !secret) return respond({ error: "Server configuration missing" }, 500);

    const body = await req.json();
    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    if (!body.device_id || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return respond({ error: "Device ID and valid coordinates required" }, 400);
    }
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return respond({ error: "Coordinates out of range" }, 400);
    }

    const capturedAt = body.captured_at ? new Date(body.captured_at) : new Date();
    const capturedMs = capturedAt.getTime();
    const nowMs = Date.now();
    if (!Number.isFinite(capturedMs) || capturedMs > nowMs + 300_000 || nowMs - capturedMs > 30 * 86400_000) {
      return respond({ error: "Location timestamp is invalid or outside the 30-day offline recovery window" }, 400);
    }

    const accuracy = body.accuracy_m == null ? null : Number(body.accuracy_m);
    if (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 5_000)) {
      return respond({ error: "Location accuracy is too poor for recovery. Enable Precise location and GPS, then try again." }, 400);
    }
    const areaName = typeof body.area_name === "string"
      ? body.area_name.replace(/[\\u0000-\\u001f\\u007f]/g, "").trim().slice(0, 180) || null
      : null;

    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(authorization.slice(7)),
    );
    const tokenHash = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    const admin = createClient(url, secret);
    const { data: token, error: tokenError } = await admin
      .from("device_agent_tokens")
      .select("device_id,owner_id")
      .eq("token_hash", tokenHash)
      .is("revoked_at", null)
      .eq("device_id", body.device_id)
      .maybeSingle();

    if (tokenError || !token) return respond({ error: "Invalid or revoked device token" }, 401);

    const { data: enrollment, error: enrollmentError } = await admin
      .from("device_recovery_enrollments")
      .select("enrollment_status,location_recovery_enabled")
      .eq("device_id", token.device_id)
      .eq("owner_id", token.owner_id)
      .maybeSingle();
    if (enrollmentError) throw enrollmentError;
    if (!enrollment || enrollment.enrollment_status !== "active" || !enrollment.location_recovery_enabled) {
      return respond({ error: "Owner-approved location recovery is not enabled for this device" }, 403);
    }

    const { data: location, error: insertError } = await admin
      .from("device_locations")
      .insert({
        device_id: token.device_id,
        user_id: token.owner_id,
        latitude,
        longitude,
        accuracy_m: accuracy,
        captured_at: capturedAt.toISOString(),
        area_name: areaName,
        source: "user-consented-android-location",
      })
      .select("id,captured_at,area_name,latitude,longitude,accuracy_m")
      .single();

    if (insertError) {
      console.error("Location insert failed:", insertError.message);
      return respond({ error: "Could not save device location" }, 500);
    }

    await admin.from("device_agent_tokens")
      .update({ last_used_at: new Date().toISOString() })
      .eq("device_id", token.device_id);

    return respond({ success: true, location });
  } catch (error) {
    console.error("Location report failed:", error);
    return respond({ error: "Location report failed" }, 500);
  }
});
