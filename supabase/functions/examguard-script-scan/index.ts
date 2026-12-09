import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return reply({ error: "Sign in with an approved lecturer or assessment monitor account." }, 401);
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
    const geminiKey = Deno.env.get("GEMINI_API_KEY") || "";
    if (!supabaseUrl || !supabaseKey || !geminiKey) return reply({ error: "Script scanner is not fully configured on the server." }, 503);

    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return reply({ error: "Your sign-in session is invalid or expired." }, 401);

    const body = await req.json().catch(() => ({}));
    const sessionId = String(body.session_id || "");
    const matrixNumber = String(body.matrix_number || "").trim().toUpperCase();
    const mimeType = String(body.mime_type || "").toLowerCase();
    const imageBase64 = String(body.image_base64 || "").replace(/^data:[^,]+,/, "");
    const compareMarkingScheme = body.compare_marking_scheme !== false;
    if (!sessionId || !matrixNumber || !imageBase64) return reply({ error: "Choose an ended assessment, enter the student's matrix number and attach a scanned script." }, 400);
    if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(mimeType)) return reply({ error: "Use a JPEG, PNG, WebP image or PDF scan." }, 415);
    if (imageBase64.length > 11_000_000) return reply({ error: "The scan is too large. Use a file under 8 MB." }, 413);

    const { data: session, error: sessionError } = await supabase
      .from("examguard_sessions").select("id,title,course_code,status,ends_at")
      .eq("id", sessionId).maybeSingle();
    if (sessionError) throw sessionError;
    if (!session || session.status !== "ended") return reply({ error: "Script scanning is enabled only after the lecturer ends the assessment." }, 403);

    const { data: studentRows, error: studentError } = await supabase
      .from("examguard_participants").select("student_id,matrix_number,full_name")
      .eq("session_id", sessionId);
    if (studentError) throw studentError;
    const student = (studentRows || []).find((row: any) => String(row.matrix_number).trim().toUpperCase() === matrixNumber);
    if (!student) return reply({ error: "That matrix number is not a participant in this assessment." }, 404);

    const [{ data: questions, error: questionError }, { data: markingKey, error: keyError }] = await Promise.all([
      supabase.from("examguard_questions").select("id,question_number,question_text,max_marks,question_type,choices")
        .eq("session_id", sessionId).order("question_number"),
      supabase.rpc("examguard_get_marking_key", { p_session_id: sessionId }),
    ]);
    if (questionError) throw questionError;
    if (keyError) throw keyError;
    if (!questions?.length) return reply({ error: "This assessment has no questions to compare against." }, 400);

    const { data: subscription, error: subscriptionError } = await supabase.rpc("get_effective_subscription");
    if (subscriptionError || !subscription) return reply({ error: "Your AI usage entitlement could not be verified." }, 503);
    const rawLimit = Number(subscription?.entitlements?.ai_requests_per_day ?? 10);
    const dailyLimit = subscription?.grant_all_features === true ? -1 : (Number.isFinite(rawLimit) ? rawLimit : 10);
    const since = new Date(Date.now() - 86400000).toISOString();
    const { count, error: usageError } = await supabase.from("edu_ai_usage")
      .select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since);
    if (usageError) throw usageError;
    if (dailyLimit >= 0 && (count || 0) >= dailyLimit) return reply({
      error: "Your plan's successful AI request allowance for the last 24 hours has been reached.",
      code: "EDU_DAILY_LIMIT", used: count || 0, limit: dailyLimit,
    }, 429);

    const keyById = new Map((markingKey || []).map((row: any) => [row.question_id, row]));
    const assessment = questions.map((q: any) => {
      const key: any = keyById.get(q.id) || {};
      return {
        question_number: q.question_number,
        question_type: q.question_type,
        question: q.question_text,
        options: q.choices || [],
        maximum_marks: q.max_marks,
        accepted_objective_answers: compareMarkingScheme ? (key.accepted_answers || []) : [],
        theory_marking_scheme: compareMarkingScheme ? (key.marking_scheme || "") : "",
      };
    });
    const prompt = [
      "You are a careful post-examination script transcription and marking assistant working for the authenticated lecturer.",
      "Read the attached photographed/scanned student answer script. Match answers to the supplied assessment questions.",
      "Comparison mode is " + (compareMarkingScheme ? "ON. Mark objective questions against accepted_objective_answers and theory/essay answers only against theory_marking_scheme. If a theory rubric is empty, do not invent one: set needs_lecturer_review=true and suggest no score." : "OFF. Only transcribe and extract the student answers; do not compare, score or assign marks. Set suggested_marks=null and needs_lecturer_review=true for every question."),
      "Do not infer unreadable handwriting or missing text. Quote short evidence from the visible script for every suggested score. State OCR uncertainty, ambiguous question numbers, missing pages and unreadable areas.",
      "Return JSON only with keys: student_name_on_script, matrix_number_detected, transcription, question_results, total_suggested_marks, total_possible_marks, overall_confidence, review_flags.",
      "question_results must be an array of objects with question_number, detected_answer, suggested_marks, maximum_marks, marking_rationale, evidence_excerpt, confidence, needs_lecturer_review.",
      "This is a recommendation only. Never claim misconduct from handwriting or answer similarity. Never publish marks or update records.",
      "Assessment: " + JSON.stringify({ title: session.title, course_code: session.course_code, student: { full_name: student.full_name, matrix_number: student.matrix_number }, questions: assessment, compare_marking_scheme: compareMarkingScheme }),
    ].join("\n\n");

    const model = Deno.env.get("GEMINI_MODEL") || "gemini-3.8-flash";
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: "You are a cautious university assessment transcription and marking assistant. Follow the lecturer's supplied marking scheme exactly. Flag uncertainty. Never fabricate text, answers or marks." }] },
        contents: [{ role: "user", parts: [
          { text: prompt },
          { inline_data: { mime_type: mimeType, data: imageBase64 } },
        ] }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 4096, responseMimeType: "application/json" },
      }),
      signal: AbortSignal.timeout(45000),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("ExamGuard script scan AI provider error", JSON.stringify({ status: response.status, model }));
      return reply({ error: "The script-reading service is temporarily unavailable. Try again later.", code: "SCRIPT_SCAN_PROVIDER_ERROR" }, 502);
    }
    const output = Array.isArray(payload?.candidates?.[0]?.content?.parts)
      ? payload.candidates[0].content.parts.filter((part: any) => typeof part.text === "string").map((part: any) => part.text).join("\n")
      : "";
    if (!output.trim()) return reply({ error: "The scanner could not read a usable response from this scan. Try a clearer image." }, 502);
    const { error: usageWriteError } = await supabase.from("edu_ai_usage").insert({ user_id: user.id, prompt_chars: prompt.length });
    if (usageWriteError) throw usageWriteError;
    let report: any = output;
    try {
      report = JSON.parse(output);
      if (report && typeof report === "object" && Array.isArray(report.question_results)) {
        let totalSuggested = 0;
        let totalPossible = 0;
        const reviewFlags = Array.isArray(report.review_flags) ? report.review_flags : [];
        for (const question of assessment) totalPossible += Number(question.maximum_marks) || 0;
        report.question_results = report.question_results.map((result: any) => {
          const question = assessment.find((item: any) => String(item.question_number) === String(result.question_number));
          const maximum = Number(question?.maximum_marks);
          const theory = ["short_answer", "essay"].includes(String(question?.question_type));
          const hasRubric = !!String(question?.theory_marking_scheme || "").trim();
          const hasObjectiveKey = Array.isArray(question?.accepted_objective_answers) && question.accepted_objective_answers.length > 0;
          const rawMark = result.suggested_marks;
          const mark = rawMark === null || rawMark === undefined || rawMark === "" ? Number.NaN : Number(rawMark);
          let reason = "";
          if (!compareMarkingScheme) reason = "Comparison was disabled; no mark can be assigned.";
          else if (!question) reason = "Question number could not be matched to the lecturer's assessment.";
          else if (theory && !hasRubric) reason = "Lecturer has not supplied a theory marking scheme.";
          else if (!theory && !hasObjectiveKey) reason = "Lecturer has not supplied an objective answer key.";
          else if (!Number.isFinite(mark) || mark < 0 || mark > maximum) reason = "Suggested mark is missing or outside the question's maximum.";
          if (reason) {
            reviewFlags.push("Q" + String(result.question_number) + ": " + reason);
            return { ...result, maximum_marks: Number.isFinite(maximum) ? maximum : result.maximum_marks, suggested_marks: null, needs_lecturer_review: true, marking_rationale: reason };
          }
          totalSuggested += mark;
          return { ...result, maximum_marks: maximum, suggested_marks: mark, needs_lecturer_review: true };
        });
        report.total_possible_marks = totalPossible;
        report.total_suggested_marks = compareMarkingScheme ? totalSuggested : null;
        report.review_flags = [...new Set(reviewFlags)];
      }
    } catch {
      report = compareMarkingScheme ? output : {
        transcription: output,
        question_results: [],
        total_suggested_marks: null,
        comparison_disabled: true,
        review_flags: ["The scan response could not be parsed as structured results. Review the transcription manually."],
      };
    }
    return reply({
      report,
      student: { full_name: student.full_name, matrix_number: student.matrix_number },
      assessment: { title: session.title, course_code: session.course_code },
      compare_marking_scheme: compareMarkingScheme,
      notice: (compareMarkingScheme ? "AI-assisted transcription and suggested marking only. Lecturer must verify the scan and approve every mark." : "Transcription-only mode. No answers were compared and no marks were suggested.") + " The uploaded file is processed for this request and is not stored by this function.",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") return reply({ error: "Script scanning took too long. Try a smaller or clearer scan.", code: "SCRIPT_SCAN_TIMEOUT" }, 504);
    console.error("ExamGuard script scanner error", error);
    return reply({ error: "The script scanner could not complete this request." }, 500);
  }
});