import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      };

      Deno.serve(async (req) => {
        const respond = (data: unknown, status = 200) =>
            new Response(JSON.stringify(data), {
                  status,
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                            });

                              if (req.method === "OPTIONS") {
                                  return new Response("ok", { headers: corsHeaders });
                                    }

                                      try {
                                          if (req.method !== "POST") {
                                                return respond({ error: "Method not allowed" }, 405);
                                                    }

                                                        const authHeader = req.headers.get("Authorization");

                                                            if (!authHeader?.startsWith("Bearer ")) {
                                                                  return respond({ error: "Device token required" }, 401);
                                                                      }

                                                                          const token = authHeader.slice(7);

                                                                              const url = Deno.env.get("SUPABASE_URL");
                                                                                  const secretKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("ANYWHEREPC_SECRET_KEY"));

                                                                                      if (!url || !secretKey) {
                                                                                            return respond({ error: "Server configuration missing" }, 500);
                                                                                                }

                                                                                                    const admin = createClient(url, secretKey);
                                                                                                        const body = await req.json();

                                                                                                            if (!body.device_id) {
                                                                                                                  return respond({ error: "Device ID required" }, 400);
                                                                                                                      }

                                                                                                                          const hashBuffer = await crypto.subtle.digest(
                                                                                                                                "SHA-256",
                                                                                                                                      new TextEncoder().encode(token),
                                                                                                                                          );

                                                                                                                                              const tokenHash = Array.from(new Uint8Array(hashBuffer))
                                                                                                                                                    .map((b) => b.toString(16).padStart(2, "0"))
                                                                                                                                                          .join("");

                                                                                                                                                              const { data: deviceToken, error: tokenError } = await admin
                                                                                                                                                                    .from("device_agent_tokens")
                                                                                                                                                                          .select("device_id, owner_id")
                                                                                                                                                                                .eq("token_hash", tokenHash)
                                                                                                                                                                                      .is("revoked_at", null)
                                                                                                                                                                                            .eq("device_id", body.device_id)
                                                                                                                                                                                                  .maybeSingle();

                                                                                                                                                                                                      if (tokenError || !deviceToken) {
                                                                                                                                                                                                            return respond({ error: "Invalid or revoked device token" }, 401);
                                                                                                                                                                                                                }

                                                                                                                                                                                                                    await admin
                                                                                                                                                                                                                          .from("device_agent_tokens")
                                                                                                                                                                                                                                .update({ last_used_at: new Date().toISOString() })
                                                                                                                                                                                                                                      .eq("device_id", deviceToken.device_id);

                                                                                                                                                                                                                                          const now = new Date().toISOString();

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
                                                                                                                                                                                                                                                                                                                            cpu_model: body.cpu_model ?? null,
                                                                                                                                                                                                                                                                                                                                  network_type: body.network_type ?? null,
                                                                                                                                                                                                                                                                                                                                        network_connected: body.network_connected ?? null,
                                                                                                                                                                                                                                                                                                                                              local_ip: body.local_ip ?? null,
                                                                                                                                                                                                                                                                                                                                                    uptime_seconds: body.uptime_seconds ?? null,
                                                                                                                                                                                                                                                                                                                                                          metrics_updated_at: now,
                                                                                                                                                                                                                                                                                                                                                              };

                                                                                                                                                                                                                                                                                                                                                                  const { data, error } = await admin
                                                                                                                                                                                                                                                                                                                                                                        .from("device_records")
                                                                                                                                                                                                                                                                                                                                                                              .update(updates)
                                                                                                                                                                                                                                                                                                                                                                                    .eq("id", deviceToken.device_id)
                                                                                                                                                                                                                                                                                                                                                                                          .eq("user_id", deviceToken.owner_id)
                                                                                                                                                                                                                                                                                                                                                                                                .select("id, last_heartbeat")
                                                                                                                                                                                                                                                                                                                                                                                                      .single();

                                                                                                                                                                                                                                                                                                                                                                                                          if (error) {
                                                                                                                                                                                                                                                                                                                                                                                                                console.error(error.message);
                                                                                                                                                                                                                                                                                                                                                                                                                      return respond({ error: "Heartbeat update failed" }, 500);
                                                                                                                                                                                                                                                                                                                                                                                                                          }

                                                                                                                                                                                                                                                                                                                                                                                                                              return respond({
                                                                                                                                                                                                                                                                                                                                                                                                                                    success: true,
                                                                                                                                                                                                                                                                                                                                                                                                                                          message: "AnywherePC device heartbeat successful",
                                                                                                                                                                                                                                                                                                                                                                                                                                                device: data,
                                                                                                                                                                                                                                                                                                                                                                                                                                                    });

                                                                                                                                                                                                                                                                                                                                                                                                                                                      } catch (error) {
                                                                                                                                                                                                                                                                                                                                                                                                                                                          console.error(error);
                                                                                                                                                                                                                                                                                                                                                                                                                                                              return respond({ error: "Heartbeat processing failed" }, 500);
                                                                                                                                                                                                                                                                                                                                                                                                                                                                }
                                                                                                                                                                                                                                                                                                                                                                                                                                                                });