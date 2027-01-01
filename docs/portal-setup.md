# Student portal: one-time setup

The portal pages are in `dashboard/`. They stay in "being set up" mode until
steps 1 to 5 are done. Claude can walk through each step with you.

## 1. Create the Supabase project (free)
1. Sign up at https://supabase.com (use "Continue with GitHub").
2. New project. Name: `caleb-golf-portal`. Region: East US (Ohio or N. Virginia).
3. Save the database password somewhere safe (a password manager). You rarely need it.

## 2. Create the tables and privacy rules
1. In Supabase: SQL Editor > New query.
2. Paste all of `supabase/schema.sql` and press Run.
3. Then run `supabase/002_add_students.sql` the same way (done 2026-12-16).
4. Edge Functions > Deploy a new function > Via editor: name it `invite-student`,
   paste `supabase/functions/invite-student/index.ts`, Deploy. In its Settings,
   turn off "Verify JWT with legacy secret" (the function checks the coach itself). Done 2026-12-16.

## 3. Login settings (Authentication in the left menu)
- Sign In / Providers > Email: Email on, "Confirm email" on.
- "Allow new users to sign up": OFF (invite only).
- Minimum password length: 10.
- Leaked password protection: on (needs the Pro plan; turn on at launch).
- URL Configuration:
  - Site URL: `https://calebkimmel.com`
  - Redirect URLs: `https://calebkimmel.com/dashboard/*`
- Emails > Templates. In each template, replace the link `{{ .ConfirmationURL }}` with:
  - Invite user: `{{ .SiteURL }}/dashboard/set-password.html?token_hash={{ .TokenHash }}&type=invite`
  - Reset password: `{{ .SiteURL }}/dashboard/set-password.html?token_hash={{ .TokenHash }}&type=recovery`
  - Magic link: `{{ .SiteURL }}/dashboard/index.html?token_hash={{ .TokenHash }}&type=magiclink`
  The page checks the link itself, so email scanners can't use it up.

## 4. Sign-in emails from your own domain (Resend, free)
Supabase's built-in email is for testing only (a few emails per hour).
1. Sign up at https://resend.com, add domain `calebkimmel.com`.
2. Add the DNS records Resend shows in Netlify (Domains > calebkimmel.com > DNS).
3. In Supabase: Authentication > Emails > SMTP Settings. Host `smtp.resend.com`,
   port 465, user `resend`, password = a Resend API key. Sender `no-reply@calebkimmel.com`,
   name "Caleb Kimmel Golf".

## 5. Connect the website
In Supabase: Project Settings > API. Copy the Project URL and the anon / publishable
key into `dashboard/js/config.js`. Never use the service_role / secret key.

## 6. Make yourself the coach
1. Authentication > Users > Invite user > your email. Open the email and set a password.
2. SQL Editor, run (with your email):
   `update public.profiles set role = 'coach' where email = 'you@example.com';`
3. Turn on two-step login for your account (Profile > Security in Supabase,
   and MFA in the portal once that phase is built).

## Add the Practice feature
Do this once, before the Practice page goes live. It needs step 2 done first.
1. In Supabase, open SQL Editor and click New query.
2. Open `supabase/practice-sessions.sql`, copy all of it, and paste it in.
3. Press Run. It should say "Success. No rows returned".
4. Open Table Editor. You should see `practice_profiles` and `practice_sessions`.

It only adds these two tables and their privacy rules. Running it twice is safe.
Until it is run, the Practice page says it couldn't load. Nothing else is affected.

To check the session builder, open `dashboard/js/practice-engine.test.html` in a
browser. It should say all tests passed.

To see what golfers practiced: Dashboard > Practice. It lists every golfer's sessions, newest
first. Choose a golfer at the top, or tap a session to see the score and what they did.

## Add Lesson plans
Do this once, before the Plans page goes live. It needs step 2 done first.
1. In Supabase, open SQL Editor and click New query.
2. Open `supabase/lesson-plans.sql`, copy all of it, and paste it in.
3. Press Run. It should say "Success. No rows returned".

It only adds one table and its privacy rules. Running it twice is safe.
Until it is run, the Plans page says it couldn't load. Nothing else is affected.

To write a plan: Dashboard > Plans, choose the golfer, press Write a plan.
Only you, that student and a linked parent can read it.

## Add Driver Speed
Do this once, before the Driver Speed page goes live. It needs step 2 done first.
1. In Supabase, open SQL Editor and click New query.
2. Open `supabase/speed-sessions.sql`, copy all of it, and paste it in.
3. Press Run. It should say "Success. No rows returned".

It only adds one table and its privacy rules. Running it twice is safe.
Until it is run, the Driver Speed page says it couldn't load. Nothing else is affected.

## Add the Putting Test and Operation Par
Do this once, before they go live. It needs step 2 done first.
1. In Supabase, open SQL Editor and click New query.
2. Open `supabase/putting-tests.sql`, copy all of it, and paste it in. Press Run.
3. Do the same with `supabase/operation-par.sql`.

Each one should say "Success. No rows returned". Running them twice is safe.
Until they are run, both pages say they couldn't load, and Home says some scores couldn't load.

## Add Tasks
Do this once, before Tasks goes live. It needs step 2 done first.
1. In Supabase, open SQL Editor and click New query.
2. Open `supabase/student-tasks.sql`, copy all of it, and paste it in.
3. Press Run. It should say "Success. No rows returned".

It only adds one table, one function and their privacy rules. Running it twice is safe.
Until it is run, the Tasks page says it couldn't load. Nothing else is affected.

To give a task: Dashboard > Students > Give a task. Pick one golfer, several, or everyone.
It shows on their Home until they tick it off. No email or text is sent.

## Adding a student
Dashboard > Students > Add a student. Pick "New student" or an existing
student (to add a parent or second login), choose who will log in, enter the
email, and press Send invite. Under 13: invite the parent.
Until Resend (step 4) is set up, Supabase only emails your own address.
