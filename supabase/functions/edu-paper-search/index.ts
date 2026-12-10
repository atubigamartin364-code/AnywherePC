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
function normalise(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9.]+/g, " ").trim();
}
function institutionDomain(institution: string): string {
  const value = normalise(institution);
  const known: Array<[RegExp, string]> = [
    [/tamale technical university|\btatu\b/, "tatu.edu.gh"],
    [/university of ghana|\bug\b/, "ug.edu.gh"],
    [/accra technical university|\batu\b/, "atu.edu.gh"],
    [/ghana communication technology university|\bgctu\b/, "gctu.edu.gh"],
    [/ho technical university|\bhtu\b/, "htu.edu.gh"],
    [/kumasi technical university|\bkstu\b/, "ktu.edu.gh"],
    [/university of cape coast|\bucc\b/, "ucc.edu.gh"],
    [/kwame nkrumah university|\bknust\b/, "knust.edu.gh"],
    [/gbewaa college of education|\bgbewaa\b/, ""],
  ];
  return known.find(([pattern]) => pattern.test(value))?.[1] || "";
}
function scoreResult(item: any, c: { institution: string; domain: string; course: string; search: string; programme: string; level: string; year: string }) {
  const url = typeof item?.url === "string" ? item.url : "";
  if (!/^https:\/\//i.test(url)) return null;
  let parsed: URL;
  try { parsed = new URL(url); } catch { return null; }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const title = clean(item.title || "Untitled result", 220);
  const description = clean(item.description || item.snippet || "", 500);
  const hay = normalise([title, description, host, url].join(" "));
  const reasons: string[] = [];
  let score = 0;
  const known = !!c.domain && (host === c.domain || host.endsWith("." + c.domain));
  const ghEdu = host.endsWith(".edu.gh") || host.endsWith(".ac.gh");
  const edu = ghEdu || /\.(edu|ac\.[a-z]{2})$/i.test(host);
  if (known) { score += 16; reasons.push("Matches the institution's known domain"); }
  else if (ghEdu) { score += 9; reasons.push("Ghanaian education-domain candidate"); }
  else if (edu) { score += 4; reasons.push("Education-domain candidate"); }
  const courseTerms = normalise(c.course).split(" ").filter(x => x.length > 1);
  const searchTerms = normalise(c.search).split(" ").filter(x => x.length > 3);
  const terms = [...new Set([...courseTerms, ...searchTerms])].slice(0, 12);
  const matched = terms.filter(term => hay.includes(term));
  if (courseTerms.length && courseTerms.every(term => hay.includes(term))) { score += 12; reasons.push("Exact course/code terms appear"); }
  else if (matched.length) { score += Math.min(8, matched.length * 2); reasons.push("Matches " + matched.slice(0, 4).join(", ")); }
  if (c.institution && hay.includes(normalise(c.institution))) { score += 8; reasons.push("Institution name appears"); }
  if (/past question|past paper|past examination|exam paper|examination paper|question paper/.test(hay)) { score += 5; reasons.push("Mentions examination material"); }
  if (c.programme && hay.includes(normalise(c.programme))) { score += 2; reasons.push("Programme match"); }
  if (c.level && hay.includes(normalise(c.level))) { score += 2; reasons.push("Level match"); }
  if (c.year && hay.includes(normalise(c.year))) { score += 2; reasons.push("Academic-year match"); }
  if (/nepal|india|pakistan|muranga|kenya|bangladesh/.test(hay) && !ghEdu && !known) { score -= 5; reasons.push("Lowered: likely unrelated country or institution"); }
  const isPdf = /\.pdf(?:$|[?#])/i.test(url) || item.category === "pdf";
  const sourceClass = known ? "Institution-domain candidate" : ghEdu ? "Ghana education-domain candidate" : edu ? "Education-domain candidate" : "Third-party / general web source";
  return { title, url, domain: host, description, isPdf, institutionDomainCandidate: known || ghEdu, sourceClass, relevanceScore: score, matchReasons: reasons.slice(0, 4), verified: false, status: "Unverified web result — confirm the document with the institution and check sharing rights." };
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
    if (!apiKey) return reply({ error: "Live Past Paper Search is not configured. The local approved archive remains available." }, 503);

    const body = await req.json().catch(() => ({}));
    const c = {
      search: clean(body.search, 180), institution: clean(body.institution, 120),
      course: clean(body.course, 120), programme: clean(body.programme, 100),
      level: clean(body.level, 40), year: clean(body.year, 20), domain: ""
    };
    if (!c.search && !c.institution && !c.course) return reply({ error: "Enter a subject, course code or institution to search." }, 400);
    c.domain = institutionDomain(c.institution);
    const subject = [c.course, c.search].filter(Boolean).join(" ");
    const academic = [c.programme, c.level, c.year].filter(Boolean).join(" ");
    const queries: string[] = [];
    queries.push(['"' + c.institution + '"', subject, academic, "(past questions OR past papers OR examination paper)"].filter(Boolean).join(" ").slice(0, 420));
    if (c.domain) queries.push(["site:" + c.domain, subject, "(past questions OR past papers OR examination)"].filter(Boolean).join(" ").slice(0, 420));
    if (/college of education|teacher training|nursing|midwifery|health training|agriculture college/i.test(c.institution)) {
      queries.push(['"' + c.institution + '"', '"past questions" OR "past examination papers" OR "course materials"'].join(" ").slice(0, 420));
      queries.push(['"' + c.institution + '"', subject, "Ghana examination questions"].filter(Boolean).join(" ").slice(0, 420));
    }
    queries.push([subject, "Ghana university technical university", "past questions examination paper"].filter(Boolean).join(" ").slice(0, 420));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    let settled: PromiseSettledResult<Response>[];
    try {
      settled = await Promise.allSettled(queries.map(query => fetch("https://api.firecrawl.dev/v2/search", {
        method: "POST",
        headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ query, limit: 6, country: "GH", location: "Ghana", sources: ["web"] }),
        signal: controller.signal,
      })));
    } finally { clearTimeout(timer); }
    const responses = settled.filter((item): item is PromiseFulfilledResult<Response> => item.status === "fulfilled").map(item => item.value);
    const successful = responses.filter(response => response.ok);
    for (const failed of responses.filter(response => !response.ok)) {
      const detail = await failed.text().catch(() => "");
      console.error("Firecrawl search failed", failed.status, detail.slice(0, 300));
    }
    if (!successful.length) {
      const rateLimited = responses.some(response => response.status === 429);
      return reply({ error: rateLimited ? "The live search provider is busy or its quota is temporarily exhausted. Try again later." : "The live search provider could not complete this search. Please try again shortly." }, 502);
    }
    const payloads = await Promise.all(successful.map(response => response.json()));
    const merged = payloads.flatMap(payload => Array.isArray(payload?.data?.web) ? payload.data.web : (Array.isArray(payload?.data) ? payload.data : []));
    const unique = new Map<string, any>();
    for (const item of merged) {
      const scored = scoreResult(item, c);
      if (!scored) continue;
      const key = scored.url.split("#")[0].replace(/\/$/, "").toLowerCase();
      const prior = unique.get(key);
      if (!prior || scored.relevanceScore > prior.relevanceScore) unique.set(key, scored);
    }
    const results = [...unique.values()].sort((a, b) => b.relevanceScore - a.relevanceScore || Number(b.institutionDomainCandidate) - Number(a.institutionDomainCandidate) || Number(b.isPdf) - Number(a.isPdf)).slice(0, 8);
    return reply({
      query: queries[0], queriesRun: queries.length, results, count: results.length, provider: "Firecrawl",
      ranking: "Institutional-domain and course relevance ranking; third-party sources are retained but ranked lower.",
      note: "Search results are discovery leads, not verified past papers. EduVault has not authenticated the document, institution, examination year, or permission to redistribute it."
    });
  } catch (error) {
    console.error("EduVault paper search error", error);
    return reply({ error: error instanceof Error && error.name === "AbortError" ? "Search timed out. Please try again with a shorter query." : "Unable to complete the paper search right now." }, 500);
  }
});