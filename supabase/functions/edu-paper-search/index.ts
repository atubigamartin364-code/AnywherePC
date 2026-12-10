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
  const blockedSearchHosts = ["google.com","bing.com","yahoo.com","duckduckgo.com","search.brave.com"];
  if (blockedSearchHosts.some(domain => host === domain || host.endsWith("." + domain))) return null;
  const title = clean(item.title || "Untitled result", 220);
  const description = clean(item.description || item.snippet || "", 500);
  const titleDesc = normalise(title+" "+description);
  if(/admission list|admissions list|admission notice|admitted students|application form|fee schedule/.test(titleDesc)) return null;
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
  const hasPastPaperSignal = /past question|past paper|past examination|exam paper|examination paper|question paper|course material/.test(hay);
  if (!hasPastPaperSignal) return null;
  const genericInstitutionWords = new Set(["college","education","university","technical","school","of","the","and","nursing","training","midwifery","ghana"]);
  const identityTerms = normalise(c.institution).split(" ").filter((term: string) => term.length > 2 && !genericInstitutionWords.has(term));
  const exactInstitutionMatch = !c.institution || (identityTerms.length
    ? identityTerms.every((term: string) => hay.includes(term))
    : hay.includes(normalise(c.institution)));
  if (!exactInstitutionMatch && !known) return null;
  const socialOrLoginHost = /(^|\.)(facebook\.com|instagram\.com|tiktok\.com|linkedin\.com|x\.com|twitter\.com)$/.test(host);
  if (socialOrLoginHost) return null;
  const sourceClass = known ? "Institution-domain candidate" : ghEdu ? "Ghanaian education-domain candidate" : edu ? "Education-domain candidate" : "Institution-specific third-party source";
  const directoryPage = /directory|index|all colleges|universities and colleges|past questions across/.test(hay);
  return { title, url, domain: host, description, isPdf, readableCandidate: true, directoryPage, institutionDomainCandidate: known || ghEdu, sourceClass, relevanceScore: score + (exactInstitutionMatch ? 15 : 0), matchReasons: reasons.slice(0, 4), verified: false, status: "Institution-matched discovery lead — verify the exact paper, course, year and sharing permissions." };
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
    if (body?.mode === "read") {
      const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
      let target: URL;
      try { target = new URL(rawUrl); } catch { return reply({ error: "A valid source URL is required." }, 400); }
      const host = target.hostname.toLowerCase();
      if (target.protocol !== "https:" || target.username || target.password ||
          /^(localhost|127\\.|10\\.|192\\.168\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.|169\\.254\\.|\\[::1\\])/.test(host) ||
          !host.includes(".")) {
        return reply({ error: "Only public HTTPS websites and document links can be read." }, 400);
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch("https://api.firecrawl.dev/v2/scrape", {
          method: "POST",
          headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
          body: JSON.stringify({ url: target.toString(), formats: ["markdown"], onlyMainContent: true, parsers: ["pdf"], maxAge: 0 }),
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload?.success === false) {
          console.error("EduVault source extraction failed", response.status, JSON.stringify(payload).slice(0, 500));
          return reply({ error: response.status === 403 || response.status === 401
            ? "The source restricts automated reading or requires access. Open it through the institution's authorised access route."
            : "The source could not be extracted. It may be blocked, unavailable or unsupported." }, 502);
        }
        const data = payload?.data || payload;
        const content = typeof data?.markdown === "string" ? data.markdown.trim() : "";
        if (!content) return reply({ error: "No readable text was found. The source may be scanned or image-only." }, 422);
        const limit = 18000;
        const institution = clean(body.institution, 120);
        const directoryPage = /choose your institution|across universities and colleges|past questions across|university and college past questions|nursing and colleges of education/i.test(content) || (content.match(/\[[^\]]+past questions?\]\(https?:\/\//gi)||[]).length>=5;
        const institutionTerms = normalise(institution).split(" ").filter((term: string) => term.length > 2);
        const relatedSources: Array<{ title: string; url: string; domain: string }> = [];
        const linkPattern = /\[([^\]]{3,180})\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g;
        for (const match of content.matchAll(linkPattern)) {
          if (relatedSources.length >= 8) break;
          const label = clean(match[1], 180);
          let linked: URL;
          try { linked = new URL(match[2], target); } catch { continue; }
          if (linked.protocol !== "https:" || linked.username || linked.password) continue;
          const linkText = normalise(label + " " + linked.pathname + " " + linked.hostname);
          const institutionMatch = institutionTerms.length > 0 && institutionTerms.some((term: string) => linkText.includes(term));
          const paperSignal = /past question|past questions|past paper|past papers|examination|question paper|course material/.test(linkText);
          if (!institutionMatch || !paperSignal || relatedSources.some(item => item.url === linked.toString())) continue;
          relatedSources.push({ title: label, url: linked.toString(), domain: linked.hostname });
        }
        return reply({
          title: clean(data?.metadata?.title || target.hostname, 220),
          domain: target.hostname,
          relatedSources,
          directoryPage,
          content: content.slice(0, limit),
          truncated: content.length > limit,
          contentType: /\\.pdf(?:$|[?#])/i.test(target.pathname) ? "PDF text extraction" : "Web page text extraction",
          sourceUrl: target.toString(),
          attribution: "Original source retained; extraction is for in-app study preview only."
        });
      } finally { clearTimeout(timer); }
    }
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
    queries.push([`"${c.institution}"`, subject, "Ghana past questions examination paper"].filter(Boolean).join(" ").slice(0, 420));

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
      ranking: "Only institution-name-matched past-question discovery leads are returned; generic results from other schools are excluded.",
      note: results.length ? "Every result matched the searched institution and past-question terms. Results remain unverified until the actual paper and permissions are checked." : "No matching past-question source was found for this exact institution. EduVault will not substitute another school or show unrelated papers. Try another course term or contribute an authorised paper."
    });
  } catch (error) {
    console.error("EduVault paper search error", error);
    return reply({ error: error instanceof Error && error.name === "AbortError" ? "Search timed out. Please try again with a shorter query." : "Unable to complete the paper search right now." }, 500);
  }
});