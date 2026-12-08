import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const respond = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

type ActivityEvent = {
  user_id: string;
  device_id: string;
  category: string;
  event_type: string;
  resource_title: string;
  started_at: string;
  duration_ms: number | null;
  source: string;
  idempotency_key: string;
  metadata: Record<string, unknown>;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) return respond({ error: "Device token required" }, 401);

    const url = Deno.env.get("SUPABASE_URL");
    const secretKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("ANYWHEREPC_SECRET_KEY");
    if (!url || !secretKey) return respond({ error: "Server configuration missing" }, 500);

    const body = await req.json();
    if (!body.device_id) return respond({ error: "Device ID required" }, 400);

    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(authHeader.slice(7)));
    const tokenHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
    const admin = createClient(url, secretKey);

    const { data: deviceToken, error: tokenError } = await admin
      .from("device_agent_tokens")
      .select("device_id,owner_id")
      .eq("token_hash", tokenHash)
      .is("revoked_at", null)
      .eq("device_id", body.device_id)
      .maybeSingle();
    if (tokenError || !deviceToken) return respond({ error: "Invalid or revoked device token" }, 401);

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const { data: previous, error: previousError } = await admin
      .from("device_records")
      .select("last_heartbeat,battery_level,battery_temperature,storage_free_mb")
      .eq("id", deviceToken.device_id)
      .eq("user_id", deviceToken.owner_id)
      .maybeSingle();
    if (previousError || !previous) return respond({ error: "Registered device was not found" }, 404);

    const updates = {
      last_heartbeat: now,
      battery_level: body.battery_level ?? null,
      charging_status: body.charging_status ?? null,
      battery_temperature: body.battery_temperature ?? null,
      battery_health: body.battery_health ?? null,
      total_ram_mb: body.total_ram_mb ?? null,
      used_ram_mb: body.used_ram_mb ?? null,
      available_ram_mb: body.available_ram_mb ?? null,
      storage_total_mb: body.storage_total_mb ?? null,
      storage_used_mb: body.storage_used_mb ?? null,
      storage_free_mb: body.storage_free_mb ?? null,
      cpu_usage_percent: body.cpu_usage_percent ?? null,
      app_cpu_usage_percent: body.app_cpu_usage_percent ?? null,
      cpu_model: body.cpu_model ?? null,
      network_type: body.network_type ?? null,
      network_connected: body.network_connected ?? null,
      local_ip: body.local_ip ?? null,
      uptime_seconds: body.uptime_seconds ?? null,
      metrics_updated_at: now,
      ...(typeof body.agent_version === "string" ? { agent_version: body.agent_version.slice(0, 40) } : {}),
      ...(typeof body.device_type === "string" ? { device_type: body.device_type.slice(0, 40) } : {}),
      ...(typeof body.operating_system === "string" ? { operating_system: body.operating_system.slice(0, 120) } : {}),
    };

    const { data: device, error: updateError } = await admin
      .from("device_records")
      .update(updates)
      .eq("id", deviceToken.device_id)
      .eq("user_id", deviceToken.owner_id)
      .select("id,last_heartbeat")
      .single();
    if (updateError) {
      console.error("Heartbeat update failed:", updateError.message);
      return respond({ error: "Heartbeat update failed" }, 500);
    }

    // Activity capture is opt-in per device and category. The heartbeat itself
    // remains lightweight: only state transitions and threshold crossings create events.
    const { data: prefs, error: prefError } = await admin
      .from("device_activity_preferences")
      .select("category")
      .eq("user_id", deviceToken.owner_id)
      .eq("device_id", deviceToken.device_id)
      .eq("enabled", true)
      .in("category", ["device_health", "connection_events"]);

    if (!prefError && prefs?.length) {
      const enabled = new Set(prefs.map((p: { category: string }) => p.category));
      const events: ActivityEvent[] = [];
      const add = (category: string, eventType: string, title: string, key: string,
        metadata: Record<string, unknown>, durationMs: number | null = null) => {
        if (!enabled.has(category)) return;
        events.push({
          user_id: deviceToken.owner_id,
          device_id: deviceToken.device_id,
          category,
          event_type: eventType,
          resource_title: title,
          started_at: now,
          duration_ms: durationMs,
          source: "device_heartbeat",
          idempotency_key: key.slice(0, 240),
          metadata,
        });
      };

      const lastBeat = previous.last_heartbeat ? new Date(previous.last_heartbeat).getTime() : 0;
      const gap = lastBeat > 0 ? nowMs - lastBeat : 0;
      if (gap > 120000) {
        add("connection_events", "connection_restored", "Device reconnected",
          "reconnected:" + deviceToken.device_id + ":" + previous.last_heartbeat,
          { offline_gap_ms: gap, platform: body.device_type || "device" }, gap);
      }

      const numeric = (value: unknown) => value === null || value === undefined || value === "" ? Number.NaN : Number(value);
      const oldBattery = numeric(previous.battery_level);
      const battery = numeric(body.battery_level);
      if (Number.isFinite(battery) && battery <= 20 && (!Number.isFinite(oldBattery) || oldBattery > 20)) {
        add("device_health", "low_battery", "Battery level is low",
          "low-battery:" + deviceToken.device_id + ":" + Math.floor(nowMs / 3600000),
          { battery_level: battery, threshold: 20 });
      }

      const oldStorage = numeric(previous.storage_free_mb);
      const freeStorage = numeric(body.storage_free_mb);
      if (Number.isFinite(freeStorage) && freeStorage < 512 && (!Number.isFinite(oldStorage) || oldStorage >= 512)) {
        add("device_health", "low_storage", "Available storage is low",
          "low-storage:" + deviceToken.device_id + ":" + Math.floor(nowMs / 3600000),
          { storage_free_mb: freeStorage, threshold_mb: 512 });
      }

      const oldTemp = numeric(previous.battery_temperature);
      const temperature = numeric(body.battery_temperature);
      if (Number.isFinite(temperature) && temperature >= 45 && (!Number.isFinite(oldTemp) || oldTemp < 45)) {
        add("device_health", "high_temperature", "Device temperature is high",
          "high-temperature:" + deviceToken.device_id + ":" + Math.floor(nowMs / 3600000),
          { battery_temperature: temperature, threshold_c: 45 });
      }

      if (events.length) {
        const { error: eventError } = await admin.from("device_activity_events")
          .upsert(events, { onConflict: "user_id,device_id,idempotency_key", ignoreDuplicates: true });
        if (eventError) console.error("Optional activity event save failed:", eventError.message);
      }
    } else if (prefError) {
      console.error("Activity preferences lookup failed:", prefError.message);
    }

    await admin.from("device_agent_tokens").update({ last_used_at: now }).eq("device_id", deviceToken.device_id);
    return respond({
      success: true,
      message: "AnywherePC device heartbeat successful",
      device,
    });
  } catch (error) {
    console.error("Heartbeat processing failed:", error);
    return respond({ error: "Heartbeat processing failed" }, 500);
  }
});
