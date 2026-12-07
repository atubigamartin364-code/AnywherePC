import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

function reply(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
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
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return reply({ error: "Your sign-in session is invalid or expired." }, 401);

    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) return reply({
      error: "The EduVault AI service is built, but its server-side AI key has not been configured yet. An administrator must add OPENAI_API_KEY in Supabase Edge Function secrets."
    }, 503);

    const body = await req.json().catch(() => ({}));
    const messages = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
    const clean = messages
      .filter((m: any) => ["user", "assistant"].includes(m?.role) && typeof m?.content === "string")
      .map((m: any) => ({ role: m.role, content: m.content.slice(0, 8000) }));
    if (!clean.length || clean[clean.length - 1].role !== "user") {
      return reply({ error: "Enter a question for the tutor." }, 400);
    }
    if (clean.reduce((n: number, m: any) => n + m.content.length, 0) > 24000) {
      return reply({ error: "This conversation is too long. Start a new conversation." }, 413);
    }

    const promptChars = clean.reduce((n: number, m: any) => n + m.content.length, 0);
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count, error: usageReadError } = await supabase
      .from("edu_ai_usage")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", since);
    if (usageReadError) throw usageReadError;
    if ((count || 0) >= 30) return reply({ error: "You've reached the current limit of 30 AI tutor requests per 24 hours. Try again later." }, 429);
    const { error: usageWriteError } = await supabase.from("edu_ai_usage").insert({ user_id: user.id, prompt_chars: promptChars });
    if (usageWriteError) throw usageWriteError;

    const model = Deno.env.get("EDU_AI_MODEL") || "gpt-6.2-astra";
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        store: false,
        instructions: [
          "You are AnywherePC EduVault, a patient and accurate tutor for learners from JHS through university and adult learners.",
          "Answer general knowledge and academic questions clearly. Adapt the depth to the learner's stated level.",
          "Teach step by step when useful, show worked examples, define technical terms, and check understanding with a short practice question when appropriate.",
          "For calculations, show the method and verify the result. For code, explain errors and provide corrected examples.",
          "Never invent an actual past examination paper, institution policy, citation, official answer key, or source. Clearly label generated practice questions as AI-generated practice, not genuine past questions.",
          "If information is uncertain or current, say so and recommend checking an official source. Do not claim to have searched the live web unless a search tool was actually used.",
          "Do not help with cheating during a live or restricted examination. Offer learning-oriented explanations instead."
        ].join(" "),
        input: clean
      })
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("OpenAI Responses API error", response.status, payload?.error?.type || "unknown");
      return reply({ error: "The AI tutor service returned an error. Please try again shortly." }, 502);
    }
    let answer = typeof payload.output_text === "string" ? payload.output_text : "";
    if (!answer && Array.isArray(payload.output)) {
      answer = payload.output.flatMap((item: any) =>
        item?.type === "message" && Array.isArray(item.content)
          ? item.content.filter((part: any) => part.type === "output_text").map((part: any) => part.text)
          : []
      ).join("\n");
    }
    if (!answer.trim()) return reply({ error: "The AI tutor returned an empty answer. Please try again." }, 502);
    return reply({ answer: answer.trim(), model });
  } catch (error) {
    console.error("EduVault tutor error", error);
    return reply({ error: "The tutor could not process that request. Please try again." }, 500);
  }
});
