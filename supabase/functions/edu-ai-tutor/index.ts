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
  "You are AnywherePC EduVault, a patient and accurate tutor for learners from JHS through university and adult learners.",
  "Answer general knowledge and academic questions clearly. Adapt the depth to the learner's stated level.",
  "Teach step by step when useful, show worked examples, define technical terms, and check understanding with a short practice question when appropriate.",
  "For calculations, show the method and verify the result. For code, explain errors and provide corrected examples.",
  "Never invent an actual past examination paper, institution policy, citation, official answer key, or source. Clearly label generated practice questions as AI-generated practice, not genuine past questions.",
  "If information is uncertain or current, say so and recommend checking an official source. Do not claim to have searched the live web unless a search tool was actually used.",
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

    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) return reply({ error: "The EduVault OpenAI service key is not configured. Add OPENAI_API_KEY to Supabase Edge Function secrets." }, 503);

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
    if ((count || 0) >= 30) return reply({ error: "You've reached the current limit of 30 AI tutor requests per 24 hours. Try again later." }, 429);

    const { error: usageWriteError } = await supabase.from("edu_ai_usage").insert({
      user_id: user.id,
      prompt_chars: promptChars,
    });
    if (usageWriteError) throw usageWriteError;

    const model = Deno.env.get("EDU_AI_MODEL") || "gpt-6-sol";
    const input = clean.map((m: any) => ({
      role: m.role,
      content: [{ type: "input_text", text: m.content }],
    }));

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        instructions: tutorInstructions,
        input,
        max_output_tokens: 2048,
        store: false,
      }),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("OpenAI API error", JSON.stringify({
        status: response.status,
        code: payload?.error?.status || null,
        message: typeof payload?.error?.message === "string" ? payload.error.message.slice(0, 500) : null,
      }));
      return reply({
        error: "OpenAI API error (" + response.status + "): " +
          (typeof payload?.error?.message === "string" ? payload.error.message.slice(0, 300) : "The request was rejected. Check the API key, model access, and free-tier quota."),
      }, 502);
    }

    const answer = typeof payload?.output_text === "string"
      ? payload.output_text
      : Array.isArray(payload?.output)
        ? payload.output.flatMap((item: any) =>
            item?.type === "message" && Array.isArray(item.content)
              ? item.content.filter((part: any) => part?.type === "output_text" && typeof part.text === "string").map((part: any) => part.text)
              : []
          ).join("\n")
        : "";

    if (!answer.trim()) {
      console.error("OpenAI returned no text", JSON.stringify({ status: payload?.status || null }));
      return reply({ error: "OpenAI returned an empty answer. Please try again." }, 502);
    }

    return reply({ answer: answer.trim(), model });
  } catch (error) {
    console.error("EduVault tutor error", error);
    return reply({ error: "The tutor could not process that request. Please try again." }, 500);
  }
});