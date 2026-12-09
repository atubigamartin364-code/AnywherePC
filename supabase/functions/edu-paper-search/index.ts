import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function reply(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function clean(value: unknown, max = 120): string {
  return typeof value === "string" ? value.replace(/[<>\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) return reply({ error: "Sign in to search EduVault." }, 401);
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
    if (!supabaseUrl || !anonKey) return reply({ error: "EduVault search authentication is not configured." }, 503);
    const supabase = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return reply({ error: "Your sign-in session is invalid. Sign in again." }, 401);

    const apiKey = Deno.env.get("FIRECRAWL_API_KEY");
    if (!apiKey) return reply({ error: "Live Past Question Search is not configured yet. DWSE must add the FIRECRAWL_API_KEY secret to enable live web discovery. The local approved archive remains available." }, 503);

    const body = await req.json().catch(() => ({}));
    const search = clean(body.search, 180);
    const institution = clean(body.institution, 120);
    const course = clean(body.course, 120);
    const programme = clean(body.programme, 100);
    const level = clean(body.level, 40);
    const year = clean(body.year, 20);
    if (!search && !institution && !course) return reply({ error: "Enter a subject, course code or institution to search." }, 400);

    const parts = [search, course, programme, level, year, institution, "past examination question paper"].filter(Boolean);
    const query = parts.join(" ").slice(0, 420);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    let response: Response;
    try {
      response = await fetch("https://api.firecrawl.dev/v2/search", {
        method: "POST",
        headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ query, limit: 8, country: "GH", location: "Ghana", sources: ["web"] }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("Firecrawl search failed", response.status, detail.slice(0, 500));
      return reply({ error: response.status === 429 ? "The live search provider is busy or its quota is temporarily exhausted. Try again later." : "The live search provider could not complete this search. Please try again shortly." }, 502);
    }
    const payload = await response.json();
    const raw = Array.isArray(payload?.data?.web) ? payload.data.web : (Array.isArray(payload?.data) ? payload.data : []);
    const results = raw.slice(0, 8).flatMap((item: any) => {
      const url = typeof item?.url === "string" ? item.url : "";
      if (!/^https:\/\//i.test(url)) return [];
      let host = "";
      try { host = new URL(url).hostname.toLowerCase(); } catch { return []; }
      const title = clean(item.title || "Untitled result", 220);
      const description = clean(item.description || item.snippet || "", 500);
      const pdf = /\.pdf(?:$|[?#])/i.test(url) || item.category === "pdf";
      const institutionDomainCandidate = /\.(edu\.gh|ac\.gh|edu|ac\.[a-z]{2})$/i.test(host);
      return [{ title, url, domain: host, description, isPdf: pdf, institutionDomainCandidate, verified: false,
        status: "Unverified web result — check the institution and access conditions before relying on it." }];
    });
    return reply({ query, results, count: results.length, provider: "Firecrawl", note: "Search results are discovery leads, not verified past papers. EduVault has not authenticated the document, institution, examination year, or permission to redistribute it." });
  } catch (error) {
    console.error("EduVault paper search error", error);
    return reply({ error: error instanceof Error && error.name === "AbortError" ? "Search timed out. Please try a shorter query." : "Unable to complete the paper search right now." }, 500);
  }
});
