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

## Adding a student (until the coach screen can do it)
1. Table Editor > `invites` > Insert row:
   - `email`: the login email, lowercase
   - `relation`: `self` for the student's own login, `parent` for a parent's login
   - `student_first_name`, `student_last_name`, `student_birth_year`
   - To add a parent to a student who already exists, fill `existing_student_id`.
2. Authentication > Users > Invite user > same email.

Kids who may be under 13 (by birth year) can't get a `self` login while
`portal_settings.allow_under13_own_login` is false. Invite a parent instead.
