-- Student portal: step 2 (coach "Add student" form)
-- Run once in Supabase SQL Editor, after schema.sql.
--
-- * Adds an optional phone number (contact info only, not used to log in).
-- * Birth year is no longer asked for. Kids under 13 are invited through a parent.
-- * Lets the coach see invites that haven't been accepted yet (pending_invites).

alter table public.students add column if not exists phone text
  check (phone is null or char_length(phone) <= 30);
alter table public.invites add column if not exists student_phone text
  check (student_phone is null or char_length(student_phone) <= 30);
alter table public.invites add column if not exists invited_at timestamptz not null default now();

-- Linked accounts and the coach may edit the phone number too.
grant update (first_name, last_name, home_course, phone) on public.students to authenticated;

-- New account: also copy the phone number from the invite.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  inv public.invites%rowtype;
  sid uuid;
  allow_u13 boolean;
  has_invite boolean;
begin
  select * into inv from public.invites where email = lower(new.email);
  has_invite := found;

  if has_invite then
    select allow_under13_own_login into allow_u13 from public.portal_settings;
    if inv.relation = 'self' and not coalesce(allow_u13, false)
       and public.maybe_under_13(inv.student_birth_year) then
      raise exception 'This student may be under 13. Invite a parent instead (set relation to parent).';
    end if;
  end if;

  insert into public.profiles (id, email, role)
  values (new.id, lower(new.email), case when inv.relation = 'parent' then 'parent' else 'student' end);

  if has_invite then
    sid := inv.existing_student_id;
    if sid is null then
      insert into public.students (first_name, last_name, birth_year, phone)
      values (inv.student_first_name, inv.student_last_name, inv.student_birth_year, inv.student_phone)
      returning id into sid;
    end if;
    insert into public.student_access (student_id, user_id, relation)
    values (sid, new.id, inv.relation) on conflict do nothing;
    update public.invites set accepted_at = now(), existing_student_id = sid where email = inv.email;
  end if;

  return new;
end;
$$;

-- Invites whose person hasn't set a password yet. Coach only.
-- (Supabase creates the account when the invite is sent, so "accepted" means
-- the email link was used and the account is confirmed.)
create or replace function public.pending_invites()
returns table (email text, relation text, student_first_name text, student_last_name text,
               existing_student_id uuid, invited_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.email, i.relation, i.student_first_name, i.student_last_name, i.existing_student_id, i.invited_at
  from public.invites i
  left join auth.users u on lower(u.email) = i.email
  where public.is_coach() and (u.id is null or u.email_confirmed_at is null)
  order by i.invited_at desc;
$$;
revoke all on function public.pending_invites() from public, anon;
grant execute on function public.pending_invites() to authenticated;
