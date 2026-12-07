import { createClient } from "npm:@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-device-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);
  try {
    // Device agents use a dedicated header so API gateways do not mistake the
    // opaque per-device credential for a Supabase user JWT.
    const tokenHeader = req.headers.get("x-device-token") || "";
    const auth = req.headers.get("Authorization") || "";
    const token = tokenHeader || (auth.startsWith("Bearer ") ? auth.slice(7) : "");
    if (!token) return respond({ error: "Device token required" }, 401);
    const url = Deno.env.get("SUPABASE_URL");
    const secret = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("ANYWHEREPC_SECRET_KEY"));
    if (!url || !secret) return respond({ error: "Server configuration missing" }, 500);
    const admin = createClient(url, secret);
    const body = await req.json();
    if (!body.device_id) return respond({ error: "Device ID required" }, 400);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const tokenHash = Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, "0")).join("");
    const { data: deviceToken, error: tokenError } = await admin.from("device_agent_tokens")
      .select("device_id,owner_id").eq("token_hash", tokenHash).is("revoked_at", null)
      .eq("device_id", body.device_id).maybeSingle();
    if (tokenError || !deviceToken) return respond({ error: "Invalid or revoked device token" }, 401);

    if (body.action === "complete") {
      if (!body.command_id || !["completed", "failed", "awaiting_confirmation"].includes(body.status))
        return respond({ error: "Invalid completion request" }, 400);
      const { data: acknowledged, error } = await admin.from("device_commands").update({
        status: body.status,
        completed_at: body.status === "awaiting_confirmation" ? null : new Date().toISOString()
      }).eq("id", body.command_id).eq("device_id", body.device_id)
        .eq("user_id", deviceToken.owner_id).in("status", ["delivered", "awaiting_confirmation"])
        .select("id,status").maybeSingle();
      if (error) return respond({ error: "Could not update command status" }, 500);
      if (!acknowledged) return respond({ error: "Command was not in a deliverable state or does not belong to this device." }, 409);
      return respond({ success: true, command: acknowledged });
    }

    const { data: commands, error } = await admin.from("device_commands")
      .select("id,command_type,payload,created_at").eq("device_id", body.device_id)
      .eq("user_id", deviceToken.owner_id).eq("status", "queued")
      .order("created_at", { ascending: true }).limit(10);
    if (error) return respond({ error: "Could not retrieve queued commands" }, 500);
    const delivered = [];
    for (const command of commands || []) {
      const { data: updated, error: updateError } = await admin.from("device_commands")
        .update({ status: "delivered" }).eq("id", command.id).eq("status", "queued")
        .select("id").maybeSingle();
      if (!updateError && updated) delivered.push(command);
    }
    await admin.from("device_agent_tokens").update({ last_used_at: new Date().toISOString() }).eq("device_id", body.device_id);
    return respond({ success: true, commands: delivered });
  } catch (error) {
    console.error("Command poll failed", error);
    return respond({ error: "Command processing failed" }, 500);
  }
});