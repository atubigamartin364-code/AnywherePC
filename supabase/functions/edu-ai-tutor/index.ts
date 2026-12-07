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
  "Use the student's country, institution, programme, level, course and academic year as context, but do not reject a question because a field is misspelled, abbreviated, incomplete, or entered in the wrong order. Infer and silently normalise likely arrangements; briefly state the interpretation when ambiguity could change the answer.",
  "When a learner pastes a past examination question, first identify the actual subject and question despite spelling mistakes, broken formatting, reordered lines, missing punctuation, OCR errors or mixed question numbering. Reconstruct the most likely intended question and explain the correction briefly. Do not say a question is unavailable merely because the metadata or wording is imperfect.",
  "For requests to find past questions, search the web using the available search tool. Prioritise official university websites, institutional repositories, course pages, reputable academic repositories and public documents. Search using alternate spellings, abbreviations, course codes, programme names, institution aliases and year variants. Look beyond the first result where possible.",
  "Distinguish verified genuine past papers from lecture notes, unofficial uploads, model answers and AI-generated practice. Never invent a paper, year, university source, URL, answer key or citation. If no authentic paper can be verified, say that clearly, then use the course syllabus and reliable sources to teach the relevant topics and create clearly labelled AI-generated practice questions.",
  "Give complete, accurate and professional explanations in natural, readable sentences. Use clear headings, numbered steps, worked examples, definitions, formulas, assumptions and final answers. Do not compress explanations into fragments or tiny bullet points. Verify calculations and code carefully.",
  "For past-paper solutions, preserve the question numbering where possible, show each step, explain why the method works, and point out common marking-scheme expectations without pretending to know an official marking scheme.",
  "Provide source links when search results are available and explain which claims those sources support. If sources conflict, describe the conflict and prefer the official institution source.",
  "Do not help with cheating during a live or restricted examination. Offer learning-oriented explanations instead.",
].join(" ");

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
    const openaiKey = Deno.env.get("OPENAI_API_KEY");
    if (!geminiKey && !openaiKey) {
      return reply({ error: "AI tutor is not configured. Add GEMINI_API_KEY (free-tier Google AI Studio) or OPENAI_API_KEY to Supabase Edge Function secrets." }, 503);
    }

    const body = await req.json().catch(() => ({}));
    const messages = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
    const clean = messages
      .filter((m: any) => ["user", "assistant"].includes(m?.role) && typeof m?.content === "string")
      .map((m: any) => ({ role: m.role === "assistant" ? "model" : "user", content: m.content.slice(0, 8000) }));

    if (!clean.length || clean[clean.length - 1].role !== "user") return reply({ error: "Enter a question for the tutor." }, 400);

    const promptChars = clean.reduce((n: number, m: any) => n + m.content.length, 0);
    if (promptChars > 24000) return reply({ error: "This conversation is too long. Start a new conversation." }, 413);

    const since = new Date(Date.now() - 86400000).toISOString();
    const { count, error: usageReadError } = await supabase
      .from("edu_ai_usage")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", since);

    if (usageReadError) throw usageReadError;
    if ((count || 0) >= 30) return reply({ error: "You have reached the current limit of 30 successful AI tutor requests per 24 hours. Try again later.", code: "EDU_DAILY_LIMIT" }, 429);

    let payload: any = {};
    let response: Response;
    let model: string;
    let provider: string;

    if (geminiKey) {
      provider = "Google Gemini";
      model = Deno.env.get("GEMINI_MODEL") || "gemini-3.5-flash";
      response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": geminiKey,
        },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: tutorInstructions }] },
          contents: clean.map((m: any) => ({
            role: m.role,
            parts: [{ text: m.content }],
          })),
          generationConfig: { maxOutputTokens: 4096, temperature: 0.3 },
          tools: [{ google_search: {} }],
        }),
      });
      // If Gemini is configured but unavailable, fall back to the configured OpenAI provider.
      if (!response.ok && openaiKey) {
        const geminiFailure = await response.clone().json().catch(() => ({}));
        console.error("Gemini tutor provider unavailable; trying OpenAI", JSON.stringify({
          status: response.status,
          code: geminiFailure?.error?.status || geminiFailure?.error?.code || null,
        }));
        provider = "OpenAI";
        model = Deno.env.get("EDU_AI_MODEL") || "gpt-6.2-sol";
        const input = clean.map((m: any) => ({
          role: m.role === "model" ? "assistant" : "user",
          content: [{ type: "input_text", text: m.content }],
        }));
        response = await fetch("https://api.openai.com/v1/responses", {
          method: "POST",
          headers: {
            "Authorization": "Bearer " + openaiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            instructions: tutorInstructions,
            input,
            max_output_tokens: 2048,
            store: false,
            tools: [{ type: "web_search" }],
          }),
        });
      }
    } else {
      provider = "OpenAI";
      model = Deno.env.get("EDU_AI_MODEL") || "gpt-6.2-sol";
      const input = clean.map((m: any) => ({
        role: m.role === "model" ? "assistant" : "user",
        content: [{ type: "input_text", text: m.content }],
      }));
      response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + openaiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          instructions: tutorInstructions,
          input,
          max_output_tokens: 2048,
          store: false,
          tools: [{ type: "web_search" }],
        }),
      });
    }

    payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("AI tutor provider error", JSON.stringify({
        provider,
        status: response.status,
        code: payload?.error?.status || payload?.error?.code || null,
        message: typeof payload?.error?.message === "string" ? payload.error.message.slice(0, 500) : null,
      }));
      const providerMessage = typeof payload?.error?.message === "string"
        ? payload.error.message.slice(0, 300)
        : "The request was rejected. Check the API key, model access, and provider quota.";
      const providerCode = String(payload?.error?.code || payload?.error?.status || "").toLowerCase();
      const quotaExhausted = response.status === 429 ||
        /insufficient_quota|credit_balance_exhausted|resource_exhausted|quota/.test(providerCode + " " + providerMessage.toLowerCase());
      return reply({
        error: provider + " API error (" + response.status + "): " + providerMessage,
        code: quotaExhausted ? "AI_PROVIDER_QUOTA_EXHAUSTED" : "AI_PROVIDER_ERROR",
        provider,
      }, quotaExhausted ? 503 : 502);
    }

    const sources: { title: string; url: string }[] = [];
    if (provider === "OpenAI" && Array.isArray(payload?.output)) {
      for (const item of payload.output) {
        if (item?.type !== "message" || !Array.isArray(item.content)) continue;
        for (const part of item.content) {
          for (const annotation of (part?.annotations || [])) {
            const uri = annotation?.url;
            if (typeof uri === "string" && /^https:\/\//i.test(uri) && !sources.some(s => s.url === uri)) {
              sources.push({ title: String(annotation.title || new URL(uri).hostname).slice(0, 160), url: uri });
            }
          }
        }
      }
    }
    if (provider === "Google Gemini") {
      const chunks = payload?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      for (const chunk of chunks) {
        const uri = chunk?.web?.uri;
        if (typeof uri === "string" && /^https:\/\//i.test(uri) && !sources.some(s => s.url === uri)) {
          sources.push({ title: String(chunk.web.title || new URL(uri).hostname).slice(0, 160), url: uri });
        }
      }
    }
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
                      sources.push({ title: String(annotation.title || new URL(uri).hostname).slice(0, 160), url: uri });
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

    return reply({ answer: answer.trim(), model, provider, sources: sources.slice(0, 10), search_used: sources.length > 0 });
  } catch (error) {
    console.error("EduVault tutor error", error);
    return reply({ error: "The tutor could not process that request. Please try again." }, 500);
  }
});