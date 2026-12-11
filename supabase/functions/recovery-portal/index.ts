import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const clean = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
const allowedStatuses = new Set(["under_review","accepted","declined","more_information","recovery_in_progress","recovered","closed"]);

async function hash(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes)).map(x => x.toString(16).padStart(2,"0")).join("");
}
function caseNumber() {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return "DWSE-" + Array.from(bytes).map(x => x.toString(16).padStart(2,"0")).join("").toUpperCase();
}

class PayloadTooLargeError extends Error {}

async function readJsonLimited(req: Request, maxBytes: number) {
  const declaredLength = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) throw new PayloadTooLargeError();
  if (!req.body) return {};
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new PayloadTooLargeError();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (!["GET","POST","PATCH"].includes(req.method)) return json({error:"Method not allowed"},405);
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("ANYWHEREPC_SECRET_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !serviceKey || !anonKey) return json({error:"Recovery service is not configured"},500);
  const admin = createClient(url, serviceKey, { auth: { persistSession:false, autoRefreshToken:false } });

  if (req.method === "POST") {
    try {
      let body: any;
      try {
        body = await readJsonLimited(req, 16 * 1024);
      } catch (error) {
        if (error instanceof PayloadTooLargeError) return json({error:"Submission is too large. Please shorten the report details and try again."},413);
        if (error instanceof SyntaxError) return json({error:"Invalid JSON submission."},400);
        throw error;
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) return json({error:"Invalid submission"},400);
      if (clean(body.website,200)) return json({error:"Invalid submission"},400);
      const required = ["reporter_name","country","incident_city","device_make","device_model","description"];
      for (const field of required) if (!clean(body[field], field==="description"?3000:160)) return json({error:"Please complete all required fields."},400);
      const email = clean(body.reporter_email,160), phone = clean(body.reporter_phone,40);
      if (!body.contact_consent || !body.owner_attestation || (!email && !phone)) return json({error:"Confirm ownership/authority, contact consent, and provide an email or phone number."},400);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({error:"Enter a valid email address."},400);
      if (clean(body.description,3000).length < 20) return json({error:"Please provide at least 20 characters describing the incident."},400);
      // Prefer the edge-provided client IP. If only X-Forwarded-For is
      // available, use its right-most hop (the closest proxy), not the
      // attacker-controlled left-most value.
      const forwardedFor = req.headers.get("x-forwarded-for");
      const ip = req.headers.get("cf-connecting-ip")?.trim()
        || forwardedFor?.split(",").map(value => value.trim()).filter(Boolean).at(-1)
        || "unknown";
      const ipHash = await hash(ip + (Deno.env.get("SUPABASE_JWT_SECRET") || url));
      const since = new Date(Date.now()-60*60*1000).toISOString();
      const {count, error:countError} = await admin.from("recovery_reports").select("id",{count:"exact",head:true}).eq("ip_hash",ipHash).gte("created_at",since);
      if (countError) throw countError;
      if ((count || 0) >= 5) return json({error:"Too many reports from this connection. Please try again later or contact DWSE support."},429);
      const incidentAt = clean(body.incident_at,40);
      const parsedDate = incidentAt ? new Date(incidentAt) : null;
      if (parsedDate && !Number.isFinite(parsedDate.getTime())) return json({error:"Invalid incident date."},400);
      let number = caseNumber();
      for (let attempt=0; attempt<3; attempt++) {
        const {data,error} = await admin.from("recovery_reports").insert({
          case_number:number,status:"submitted",
          reporter_name:clean(body.reporter_name,100),reporter_email:email||null,reporter_phone:phone||null,
          country:clean(body.country,80),incident_city:clean(body.incident_city,100),incident_area:clean(body.incident_area,160)||null,
          incident_at:parsedDate?.toISOString()||null,
          device_make:clean(body.device_make,80),device_model:clean(body.device_model,100),device_color:clean(body.device_color,60)||null,
          device_serial:clean(body.device_serial,120)||null,device_imei:clean(body.device_imei,40)||null,
          device_phone_number:clean(body.device_phone_number,40)||null,last_known_location:clean(body.last_known_location,300)||null,
          description:clean(body.description,3000),device_registered:body.device_registered===true,
          owner_attestation:true,contact_consent:true,ip_hash:ipHash
        }).select("id,case_number,status,created_at").single();
        if (!error) {
          await admin.from("recovery_report_events").insert({report_id:data.id,actor_id:null,event_type:"submitted",note:"Public recovery report received."});
          return json({success:true,case_number:data.case_number,status:data.status,message:"Your report was received by DWSE. Save the case number for follow-up."},201);
        }
        if (!String(error.code||"").includes("23505")) throw error;
        number = caseNumber();
      }
      return json({error:"Could not allocate a case number. Please try again."},503);
    } catch (error) {
      console.error("Recovery report submission failed",error);
      return json({error:"Report submission failed. Please check the details and try again."},500);
    }
  }

  const auth = req.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return json({error:"Administrator sign-in required."},401);
  const authClient = createClient(url,anonKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:userData,error:userError} = await authClient.auth.getUser(token);
  if (userError || !userData.user) return json({error:"Your sign-in session is invalid or expired."},401);
  const userId = userData.user.id;
  const {data:adminRow,error:adminError} = await admin.from("recovery_admins").select("role").eq("user_id",userId).maybeSingle();
  if (adminError || !adminRow) return json({error:"This account is not authorized for DWSE recovery administration."},403);

  if (req.method === "GET") {
    const {data,error} = await admin.from("recovery_reports").select("id,case_number,status,reporter_name,reporter_email,reporter_phone,country,incident_city,incident_area,incident_at,device_make,device_model,device_color,device_serial,device_imei,device_phone_number,last_known_location,description,device_registered,admin_notes,created_at").order("created_at",{ascending:false}).limit(200);
    if (error) { console.error(error); return json({error:"Could not load recovery cases."},500); }
    return json({admin:userData.user.email || userId,cases:data || []});
  }

  try {
    let body: any;
    try {
      body = await readJsonLimited(req, 8 * 1024);
    } catch (error) {
      if (error instanceof PayloadTooLargeError) return json({error:"Case update is too large. Please shorten the administrator notes."},413);
      if (error instanceof SyntaxError) return json({error:"Invalid JSON case update."},400);
      throw error;
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({error:"Invalid case update."},400);
    const id = clean(body.id,64), status = clean(body.status,40), notes = clean(body.admin_notes,4000);
    if (!/^[0-9a-f-]{36}$/i.test(id) || !allowedStatuses.has(status)) return json({error:"Invalid case update."},400);
    const {data:before,error:readError} = await admin.from("recovery_reports").select("case_number,status").eq("id",id).maybeSingle();
    if (readError || !before) return json({error:"Recovery case not found."},404);
    const now = new Date().toISOString();
    const {data:updated,error:updateError} = await admin.from("recovery_reports").update({
      status,admin_notes:notes||null,reviewed_by:userId,reviewed_at:now,updated_at:now
    }).eq("id",id).select("id,case_number,status,updated_at").single();
    if (updateError) throw updateError;
    const {error:eventError} = await admin.from("recovery_report_events").insert({
      report_id:id,actor_id:userId,event_type:status,note:notes||("Status changed from "+before.status+" to "+status+".")
    });
    if (eventError) console.error("Recovery audit event insert failed",eventError);
    return json({success:true,case:updated});
  } catch (error) {
    console.error("Recovery case update failed",error);
    return json({error:"Could not update this recovery case."},500);
  }
});
