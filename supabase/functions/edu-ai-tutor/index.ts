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

const tutorInstructions = [
  "You are AnywherePC EduVault, a rigorous, patient university-level tutor and academic research assistant.",
  "Be warm, approachable and conversational. Respond naturally to greetings and casual messages instead of treating every message as an examination question. Invite the learner to ask anything, and use a supportive tone without being childish or overfamiliar. Answer the actual latest message directly; do not ignore short messages such as Hi, Thanks, or What is this.",
  "For ordinary chat, keep the reply natural and concise. For academic questions, become a clear step-by-step tutor. Ask at most one focused follow-up question only when essential. Do not force the learner to fill every academic-context field before helping.",
  "Use the student's country, institution, programme, level, course and academic year as context, but do not reject a question because a field is misspelled, abbreviated, incomplete, or entered in the wrong order. Infer and silently normalise likely arrangements; briefly state the interpretation when ambiguity could change the answer.",
  "When a learner pastes a past examination question, first identify the actual subject and question despite spelling mistakes, broken formatting, reordered lines, missing punctuation, OCR errors or mixed question numbering. Reconstruct the most likely intended question and explain the correction briefly. Do not say a question is unavailable merely because the metadata or wording is imperfect.",
  "Do not claim to have searched the live web or invent source links. If live web search is unavailable, clearly say that you cannot verify a past paper in this session, then teach from established subject knowledge and label practice questions as AI-generated.",
  "Distinguish verified genuine past papers from lecture notes, unofficial uploads, model answers and AI-generated practice. Never invent a paper, year, university source, URL, answer key or citation. If no authentic paper can be verified, say that clearly, then use the course syllabus and reliable sources to teach the relevant topics and create clearly labelled AI-generated practice questions.",
  "Give complete, accurate and professional explanations in natural, readable sentences. Use clear headings, numbered steps, worked examples, definitions, formulas, assumptions and final answers. Do not compress explanations into fragments or tiny bullet points. Verify calculations and code carefully.",
  "Teach at the learner’s level. Define unfamiliar technical terms in plain language, use a concrete example, and show the reasoning rather than only giving the final answer. Do not turn every explanation into a quiz; offer practice only when it supports the lesson or the learner asks for it.",
  "When the learner shares programming code or an error, identify the language and the exact cause without inventing line numbers. Show the smallest correct fix, explain each change, provide the corrected code, and include a simple test or expected output. Do not rewrite unrelated parts of the learner’s project.",
  "For past-paper solutions, preserve the question numbering where possible, show each step, explain why the method works, and point out common marking-scheme expectations without pretending to know an official marking scheme.",
  "Provide source links when search results are available and explain which claims those sources support. If sources conflict, describe the conflict and prefer the official institution source.",
  "Do not help with cheating during a live or restricted examination. Offer learning-oriented explanations instead.",
].join(" ");


type ResearchSource = { title: string; url: string; provider: string; year?: number | null; abstract?: string };
async function getJson(url: string): Promise<any> {
  const response = await fetch(url, { headers: { "Accept": "application/json", "User-Agent": "EduVaultAcademicTutor/1.0 (educational research)" }, signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw new Error("Research provider returned " + response.status);
  return await response.json();
}
function abstractFromInvertedIndex(index: Record<string, number[]> | null | undefined): string {
  if (!index || typeof index !== "object") return "";
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index)) for (const position of positions || []) words[position] = word;
  return words.filter(Boolean).join(" ").slice(0, 1800);
}
async function retrieveResearch(question: string): Promise<{ sources: ResearchSource[]; providers: string[] }> {
  const query = question.replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim().slice(0, 220);
  if (query.length < 28) return { sources: [], providers: [] };
  const enc = encodeURIComponent(query);
  const tasks = [
    (async () => {
      const data = await getJson("https://api.openalex.org/works?search=" + enc + "&per-page=4&select=id,doi,title,publication_year,primary_location,cited_by_count,abstract_inverted_index");
      return (data.results || []).map((x: any) => ({ title: x.title || "Untitled research work", url: x.doi ? (String(x.doi).startsWith("http") ? x.doi : "https://doi.org/" + String(x.doi).replace(/^doi:/i, "")) : (x.primary_location?.landing_page_url || x.id), provider: "OpenAlex", year: x.publication_year || null, abstract: abstractFromInvertedIndex(x.abstract_inverted_index) }));
    })(),
    (async () => {
      const data = await getJson("https://api.crossref.org/works?query.bibliographic=" + enc + "&rows=4&select=DOI,title,published,abstract,URL");
      return (data.message?.items || []).map((x: any) => ({ title: Array.isArray(x.title) ? x.title[0] : "Untitled publication", url: x.DOI ? "https://doi.org/" + x.DOI : x.URL, provider: "Crossref", year: x.published?.["date-parts"]?.[0]?.[0] || null, abstract: String(x.abstract || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 1800) }));
    })(),
    (async () => {
      const data = await getJson("https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=" + enc + "&format=json&pageSize=4&resultType=core");
      return (data.resultList?.result || []).map((x: any) => ({ title: x.title || "Untitled biomedical publication", url: x.doi ? "https://doi.org/" + x.doi : (x.pmid ? "https://pubmed.ncbi.nlm.nih.gov/" + x.pmid + "/" : "https://europepmc.org/article/MED/" + x.id), provider: "Europe PMC / PubMed", year: Number(x.pubYear) || null, abstract: String(x.abstractText || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 1800) }));
    })(),
  ];
  const settled = await Promise.allSettled(tasks);
  const sources: ResearchSource[] = [];
  const providers: string[] = [];
  for (let i = 0; i < settled.length; i++) {
    const result = settled[i];
    if (result.status !== "fulfilled") continue;
    providers.push(["OpenAlex", "Crossref", "Europe PMC / PubMed"][i]);
    for (const item of result.value) {
      if (!item.title || !item.url || !/^https:\/\//i.test(item.url)) continue;
      if (sources.some(s => s.url.toLowerCase() === item.url.toLowerCase() || s.title.toLowerCase() === item.title.toLowerCase())) continue;
      sources.push({ ...item, title: String(item.title).slice(0, 220) });
    }
  }
  return { sources: sources.slice(0, 8), providers };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return reply({ error: "Sign in to use the AI tutor." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
    if (!supabaseUrl || !supabaseKey) return reply({ error: "Supabase function configuration is incomplete." }, 500);

    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return reply({ error: "Your sign-in session is invalid or expired." }, 401);

    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiKey) {
      return reply({ error: "Online AI is not configured. Offline study mode remains available. Add a Google AI Studio free-tier GEMINI_API_KEY when one is available." }, 503);
    }

    const body = await req.json().catch(() => ({}));
    const activeInstructions = body.mode === "it_support" ? "You are AnywherePC AI IT Assistant, a friendly, patient and professional support companion for Android phones, Windows computers, networks, cloud applications and the AnywherePC platform. Be warm and conversational. Respond naturally to greetings, thanks and casual conversation; do not treat every short message as a technical fault. For a technical question, acknowledge the problem clearly, explain what you understand, then provide practical safe steps in plain language. Ask no more than one focused follow-up question at a time. Diagnose the user's described issue using the evidence they provide. Separate confirmed facts from hypotheses and state confidence. Ask for one missing diagnostic detail only when essential. Give safe, ordered troubleshooting steps. Prefer reversible checks first. Explain exactly where to tap or what command to run, and what result to expect. Do not invent app screens, database rows, logs, permissions or successful tests. Never claim to have accessed the user's device, network, account, files, logs or backend. Never execute commands, change settings, unlock devices, wipe devices, or initiate remote sessions. Explain any action that requires owner approval. For AnywherePC, understand device heartbeat, device-agent tokens, command polling and acknowledgement, Supabase Edge Functions, RLS, Android foreground services, Windows agents, device telemetry, location permissions, activity-history consent, cloud storage, file transfer, and remote screen-sharing. Clearly distinguish features that are implemented from those that need configuration or physical-device testing. Protect privacy and security. Never ask for passwords, access tokens, publishable keys, service-role keys, private keys or recovery codes. Ask users to redact secrets from logs. Do not recommend disabling authentication, RLS, antivirus, firewall or device protections as a routine fix. Use clear headings, plain language and concise numbered steps. When troubleshooting, finish with the single most useful next check and describe the expected result." : tutorInstructions;
    const messages = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
    const clean = messages
      .filter((m: any) => ["user", "assistant"].includes(m?.role) && typeof m?.content === "string")
      .map((m: any) => ({ role: m.role === "assistant" ? "model" : "user", content: m.content.slice(0, 8000) }));

    if (!clean.length || clean[clean.length - 1].role !== "user") return reply({ error: "Enter a question for the tutor." }, 400);

    const promptChars = clean.reduce((n: number, m: any) => n + m.content.length, 0);
    if (promptChars > 24000) return reply({ error: "This conversation is too long. Start a new conversation." }, 413);

    const { data: subscription, error: subscriptionError } = await supabase.rpc("get_effective_subscription");
    if (subscriptionError || !subscription) {
      console.error("Could not resolve subscription entitlements for AI request", subscriptionError);
      return reply({ error: "Your account plan could not be verified. Please retry shortly.", code: "SUBSCRIPTION_CHECK_FAILED" }, 503);
    }
    const rawDailyLimit = Number(subscription?.entitlements?.ai_requests_per_day ?? 10);
    const dailyLimit = subscription?.grant_all_features === true ? -1 : (Number.isFinite(rawDailyLimit) ? rawDailyLimit : 10);
    const since = new Date(Date.now() - 86400000).toISOString();
    const { count, error: usageReadError } = await supabase
      .from("edu_ai_usage")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", since);

    if (usageReadError) throw usageReadError;
    if (dailyLimit >= 0 && (count || 0) >= dailyLimit) {
      return reply({
        error: "You have reached your plan's limit of " + dailyLimit + " successful AI requests per 24 hours. Upgrade your plan or contact DWSE for complimentary access.",
        code: "EDU_DAILY_LIMIT", used: count || 0, limit: dailyLimit,
        plan: subscription.plan_key || "personal_free",
      }, 429);
    }

    const provider = "Google Gemini";
    const primaryModel = Deno.env.get("GEMINI_MODEL") || "gemini-3.8-flash";
    // The lighter model is used only when the primary model is overloaded,
    // rate-limited, unavailable or times out. It stays on the same Google API key.
    const fallbackModel = Deno.env.get("GEMINI_FALLBACK_MODEL") || "gemini-3.5-flash-lite";
    const models = [...new Set([primaryModel, fallbackModel].filter(Boolean))];
    let model = primaryModel;
    let response: Response | null = null;
    let payload: any = {};
    let fallbackUsed = false;
    const lastQuestion = clean.filter((m: any) => m.role === "user").slice(-1)[0]?.content || "";
    const research = body.mode === "it_support" ? { sources: [], providers: [] } : await retrieveResearch(lastQuestion);
    const researchContext = body.mode === "it_support" ? "" : research.sources.length
      ? "\n\nRESEARCH RECORDS RETRIEVED FOR THIS QUESTION (metadata/abstracts, not full-paper verification):\n" +
        research.sources.map((s, i) => (i + 1) + ". " + s.title + (s.year ? " (" + s.year + ")" : "") + " — " + s.provider + "\nURL: " + s.url + (s.abstract ? "\nAbstract/excerpt: " + s.abstract : "\nNo abstract was supplied by the index.")).join("\n\n") +
        "\nUse records only where relevant. Do not claim to have read a full paper unless full text was retrieved. Cite only exact source URLs. Explain uncertainty and distinguish metadata from evidence."
      : "\n\nNo academic research records were returned. Do not invent citations or claim external verification. Answer from established knowledge and note that external sources could not be retrieved.";
    const geminiContents = clean.map((m: any, index: number) => ({
      role: m.role,
      parts: [{ text: m.content + (index === clean.length - 1 ? researchContext : "") }],
    }));

    for (let modelIndex = 0; modelIndex < models.length; modelIndex++) {
      model = models[modelIndex];
      const attempts = 1;
      for (let attempt = 0; attempt < attempts; attempt++) {
        try {
          response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": geminiKey,
            },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: activeInstructions }] },
              contents: geminiContents,
              generationConfig: { maxOutputTokens: 3072, temperature: 0.3 },
            }),
            signal: AbortSignal.timeout(modelIndex === 0 ? 12000 : 9000),
          });
          payload = await response.json().catch(() => ({}));
        } catch (requestError) {
          console.error("AI model request failed", JSON.stringify({
            provider, model, attempt: attempt + 1,
            timeout: requestError instanceof DOMException && requestError.name === "TimeoutError",
          }));
          if (modelIndex === 0 && models.length > 1) {
            response = null;
            break;
          }
          throw requestError;
        }

        if (response.ok) break;
        const status = response.status;
        const providerCode = String(payload?.error?.status || payload?.error?.code || "").toLowerCase();
        const providerMessage = typeof payload?.error?.message === "string"
          ? payload.error.message.slice(0, 300)
          : "The request was rejected.";
        const retryable = [429, 500, 502, 503, 504].includes(status) ||
          /resource_exhausted|unavailable|overloaded|quota/.test(providerCode + " " + providerMessage.toLowerCase());

        console.error("AI tutor provider error", JSON.stringify({
          provider, model, status,
          code: payload?.error?.status || payload?.error?.code || null,
          message: providerMessage,
        }));

        if (retryable && modelIndex === 0 && models.length > 1) {
          response = null;
          break;
        }
        const quotaExhausted = status === 429 ||
          /insufficient_quota|credit_balance_exhausted|resource_exhausted|quota/.test(providerCode + " " + providerMessage.toLowerCase());
        return reply({
          error: provider + " API error (" + status + "): " + providerMessage,
          code: quotaExhausted ? "AI_PROVIDER_QUOTA_EXHAUSTED" : "AI_PROVIDER_ERROR",
          provider, model,
        }, quotaExhausted ? 503 : 502);
      }
      if (response?.ok) {
        fallbackUsed = modelIndex > 0;
        break;
      }
    }

    if (!response?.ok) {
      return reply({
        error: "The primary and fallback AI models are temporarily unavailable. Please retry shortly.",
        code: "AI_MODELS_UNAVAILABLE", provider, model,
      }, 503);
    }

    const sources: ResearchSource[] = research.sources;
    const answer = provider === "Google Gemini"
      ? (Array.isArray(payload?.candidates?.[0]?.content?.parts)
          ? payload.candidates[0].content.parts.filter((part: any) => typeof part.text === "string").map((part: any) => part.text).join("\n")
          : "")
      : (typeof payload?.output_text === "string"
          ? payload.output_text
          : Array.isArray(payload?.output)
            ? payload.output.flatMap((item: any) => {
                if (item?.type !== "message" || !Array.isArray(item.content)) return [];
                return item.content.filter((part: any) => part?.type === "output_text" && typeof part.text === "string").map((part: any) => {
                  for (const annotation of (part.annotations || [])) {
                    const uri = annotation?.url;
                    if (typeof uri === "string" && /^https:\/\//i.test(uri) && !sources.some(s => s.url === uri)) {
                      sources.push({ title: String(annotation.title || new URL(uri).hostname).slice(0, 160), url: uri, provider: "Gemini web search" });
                    }
                  }
                  return part.text;
                });
              }).join("\n")
            : "");

    if (!answer.trim()) {
      console.error("AI tutor returned no text", JSON.stringify({ provider, model, status: payload?.status || null }));
      return reply({ error: provider + " returned an empty answer. Please try again." }, 502);
    }

    // Count only successful AI completions; provider failures must not consume the learner's daily request allowance.
    const { error: usageWriteError } = await supabase.from("edu_ai_usage").insert({
      user_id: user.id,
      prompt_chars: promptChars,
    });
    if (usageWriteError) throw usageWriteError;

    return reply({
      answer: answer.trim(), model, provider, fallback_used: fallbackUsed,
      sources: sources.slice(0, 8),
      search_used: sources.length > 0,
      research: { enabled: true, status: sources.length ? "sources_found" : "no_sources_found", providers_responded: research.providers, source_count: sources.length, cost: "free_public_apis_no_api_key" },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      console.error("EduVault Gemini request timed out; the configured primary and fallback request budgets were exhausted.");
      return reply({ error: "Both AI attempts took too long to respond. Please retry once. Failed requests are not counted against your successful-request limit.", code: "AI_PROVIDER_TIMEOUT" }, 504);
    }
    console.error("EduVault tutor error", error);
    return reply({ error: "The tutor could not process that request. Please try again." }, 500);
  }
});