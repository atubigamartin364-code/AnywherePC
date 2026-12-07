import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const headers = { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (req.method !== "GET") {
    return new Response(JSON.stringify({ status: "error", error: "Method not allowed" }), { status: 405, headers });
  }
  const checkedAt = new Date().toISOString();
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("ANYWHEREPC_SECRET_KEY");
  if (!url || !key) {
    return new Response(JSON.stringify({ service: "AnywherePC Cloud", status: "degraded", checked_at: checkedAt, checks: { database: "not_configured" } }), { status: 503, headers });
  }
  try {
    const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await admin.from("device_records").select("id").limit(1);
    if (error) throw error;
    return new Response(JSON.stringify({
      service: "AnywherePC Cloud",
      status: "healthy",
      checked_at: checkedAt,
      checks: { edge_function: "healthy", database: "healthy" },
      architecture: "Cloud-hosted. Device agents connect directly; no owner's PC or phone is the server.",
    }), { status: 200, headers });
  } catch (error) {
    console.error("Cloud health database check failed:", error);
    return new Response(JSON.stringify({ service: "AnywherePC Cloud", status: "degraded", checked_at: checkedAt, checks: { edge_function: "healthy", database: "unavailable" } }), { status: 503, headers });
  }
});