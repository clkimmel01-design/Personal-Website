// Supabase Edge Function: invite-student
// Called from the coach's Students tab. Only the coach can use it.
// Uses the secret service key, which lives only on Supabase's servers.
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE = "https://calebkimmel.com";
const ALLOWED_ORIGINS = ["https://calebkimmel.com", "https://www.calebkimmel.com"];

function cors(origin: string | null) {
  const allow = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function serviceKey(): string {
  const k = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (k) return k;
  // Newer projects: secret keys arrive as JSON { "default": "sb_secret_..." }.
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    try { const o = JSON.parse(raw); return o.default || Object.values(o)[0] as string; } catch { /* fall through */ }
  }
  throw new Error("No service key available");
}

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get("origin")), "Content-Type": "application/json" };
  const reply = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers });

  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });

  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 1. Who is calling? Must be the coach.
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: who } = await admin.auth.getUser(token);
    if (!who?.user) return reply(401, { error: "Please sign in again." });
    const { data: me } = await admin.from("profiles").select("role").eq("id", who.user.id).maybeSingle();
    if (me?.role !== "coach") return reply(403, { error: "Only the coach can add students." });

    // 2. Check the form.
    const body = await req.json().catch(() => ({}));
    const email = clean(body.email, 254).toLowerCase();
    const relation = body.relation === "parent" ? "parent" : "self";
    const firstName = clean(body.first_name, 60);
    const lastName = clean(body.last_name, 60) || null;
    const phone = clean(body.phone, 30) || null;
    const existingId = clean(body.existing_student_id, 40) || null;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, { error: "That email doesn't look right." });

    let studentFirst = firstName;
    let studentLast = lastName;
    if (existingId) {
      const { data: s } = await admin.from("students").select("id, first_name, last_name").eq("id", existingId).maybeSingle();
      if (!s) return reply(400, { error: "That student wasn't found." });
      studentFirst = s.first_name;
      studentLast = s.last_name;
    } else if (!firstName) {
      return reply(400, { error: "Add the student's first name." });
    }

    // 3. Does this email already have an account?
    const { data: prof } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
    if (prof) {
      const { data: u } = await admin.auth.admin.getUserById(prof.id);
      const confirmed = Boolean(u?.user?.email_confirmed_at);
      if (confirmed) {
        if (!existingId) return reply(409, { error: "That email already has an account. To link it to a student, pick the student first." });
        await admin.from("student_access").upsert({ student_id: existingId, user_id: prof.id, relation });
        return reply(200, { ok: true, linked: true, message: `Linked ${email} to ${studentFirst}. They can sign in now.` });
      }
      // Invited before but never accepted: fall through and send a fresh invite.
    }

    // 4. Save the invite, then send the email.
    const { error: invErr } = await admin.from("invites").upsert({
      email, relation,
      student_first_name: studentFirst, student_last_name: studentLast,
      student_phone: phone, existing_student_id: existingId,
      accepted_at: null, invited_at: new Date().toISOString(),
    });
    if (invErr) return reply(500, { error: "Couldn't save the invite." });

    const { error: sendErr } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${SITE}/dashboard/set-password.html`,
    });
    if (sendErr && !/already been registered|already registered/i.test(sendErr.message)) {
      return reply(502, { error: "The invite email couldn't be sent: " + sendErr.message });
    }
    if (sendErr) {
      // Pending user: re-send as a password setup email instead.
      const { error: resetErr } = await admin.auth.resetPasswordForEmail(email, {
        redirectTo: `${SITE}/dashboard/set-password.html`,
      });
      if (resetErr) return reply(502, { error: "The invite email couldn't be sent: " + resetErr.message });
    }
    return reply(200, { ok: true, message: `Invite sent to ${email}.` });
  } catch (e) {
    return reply(500, { error: "Something went wrong. Please try again." });
  }
});
