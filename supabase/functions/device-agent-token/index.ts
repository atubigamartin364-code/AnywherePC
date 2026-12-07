import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers":
        "authorization, apikey, x-client-info, content-type, x-supabase-api-version",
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
                                                                      return respond({ error: "Authentication required" }, 401);
                                                                          }

                                                                              const accessToken = authHeader.slice(7);

                                                                                  const url = Deno.env.get("SUPABASE_URL");
                                                                                      const secretKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("ANYWHEREPC_SECRET_KEY"));

                                                                                          if (!url || !secretKey) {
                                                                                                return respond({ error: "Server configuration missing" }, 500);
                                                                                                    }

                                                                                                        const admin = createClient(url, secretKey);

                                                                                                            const { data: authData, error: authError } =
                                                                                                                  await admin.auth.getUser(accessToken);

                                                                                                                      if (authError || !authData.user) {
                                                                                                                            return respond({ error: "Invalid login session" }, 401);
                                                                                                                                }

                                                                                                                                    const body = await req.json();
                                                                                                                                        const deviceId = body.device_id;

                                                                                                                                            if (!deviceId) {
                                                                                                                                                  return respond({ error: "Device ID required" }, 400);
                                                                                                                                                      }

                                                                                                                                                          const { data: device, error: deviceError } = await admin
                                                                                                                                                                .from("device_records")
                                                                                                                                                                      .select("id, user_id")
                                                                                                                                                                            .eq("id", deviceId)
                                                                                                                                                                                  .eq("user_id", authData.user.id)
                                                                                                                                                                                        .maybeSingle();

                                                                                                                                                                                            if (deviceError || !device) {
                                                                                                                                                                                                  return respond({ error: "Device not found or not owned by you" }, 403);
                                                                                                                                                                                                      }

                                                                                                                                                                                                          const randomBytes = crypto.getRandomValues(new Uint8Array(32));

                                                                                                                                                                                                              const deviceToken = Array.from(randomBytes)
                                                                                                                                                                                                                    .map((b) => b.toString(16).padStart(2, "0"))
                                                                                                                                                                                                                          .join("");

                                                                                                                                                                                                                              const hashBuffer = await crypto.subtle.digest(
                                                                                                                                                                                                                                    "SHA-256",
                                                                                                                                                                                                                                          new TextEncoder().encode(deviceToken),
                                                                                                                                                                                                                                              );

                                                                                                                                                                                                                                                  const tokenHash = Array.from(new Uint8Array(hashBuffer))
                                                                                                                                                                                                                                                        .map((b) => b.toString(16).padStart(2, "0"))
                                                                                                                                                                                                                                                              .join("");

                                                                                                                                                                                                                                                                  const { error: saveError } = await admin
                                                                                                                                                                                                                                                                        .from("device_agent_tokens")
                                                                                                                                                                                                                                                                              .upsert(
                                                                                                                                                                                                                                                                                      {
                                                                                                                                                                                                                                                                                                device_id: device.id,
                                                                                                                                                                                                                                                                                                          owner_id: authData.user.id,
                                                                                                                                                                                                                                                                                                                    token_hash: tokenHash,
                                                                                                                                                                                                                                                                                                                              created_at: new Date().toISOString(),
                                                                                                                                                                                                                                                                                                                                        revoked_at: null,
                                                                                                                                                                                                                                                                                                                                                  last_used_at: null,
                                                                                                                                                                                                                                                                                                                                                          },
                                                                                                                                                                                                                                                                                                                                                                  { onConflict: "device_id" },
                                                                                                                                                                                                                                                                                                                                                                        );

                                                                                                                                                                                                                                                                                                                                                                            if (saveError) {
                                                                                                                                                                                                                                                                                                                                                                                  console.error("Token save failed:", saveError.message);
                                                                                                                                                                                                                                                                                                                                                                                        return respond({ error: "Could not save device token" }, 500);
                                                                                                                                                                                                                                                                                                                                                                                            }

                                                                                                                                                                                                                                                                                                                                                                                                return respond({
                                                                                                                                                                                                                                                                                                                                                                                                      success: true,
                                                                                                                                                                                                                                                                                                                                                                                                            device_id: device.id,
                                                                                                                                                                                                                                                                                                                                                                                                                  device_token: deviceToken,
                                                                                                                                                                                                                                                                                                                                                                                                                        message: "Device token generated. Save it securely.",
                                                                                                                                                                                                                                                                                                                                                                                                                            });

                                                                                                                                                                                                                                                                                                                                                                                                                              } catch (error) {
                                                                                                                                                                                                                                                                                                                                                                                                                                  console.error("Token function error:", error);
                                                                                                                                                                                                                                                                                                                                                                                                                                      return respond({ error: "Token generation failed" }, 500);
                                                                                                                                                                                                                                                                                                                                                                                                                                        }
                                                                                                                                                                                                                                                                                                                                                                                                                                        });