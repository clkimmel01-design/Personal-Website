-- Student portal: database setup (Phase 1, foundation)
--
-- Run this once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
-- It is safe to read: it only creates tables, rules and helper functions.
--
-- How access works
--   * Every signed-in person has a row in `profiles` (role: student, parent or coach).
--   * Golf data belongs to a row in `students`, not to a login. A student can be
--     reached by their own login ('self') and/or a parent's login ('parent').
--     That is what lets Caleb choose later whether kids under 13 get their own login.
--   * Row-level security is on for every table. The database itself refuses to show
--     a student's rows to anyone except linked accounts and the coach.
--   * Nobody can make themselves a coach from the website. The coach role is set by
--     hand in the SQL editor (see the last line of this file).

-- ---------------------------------------------------------------------------
-- Settings (one row)
-- ---------------------------------------------------------------------------
create table if not exists public.portal_settings (
  id boolean primary key default true check (id),
  -- false = kids who may be under 13 cannot have their own login; a parent holds it.
  allow_under13_own_login boolean not null default false
);
insert into public.portal_settings (id) values (true) on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'student' check (role in ('student', 'parent', 'coach')),
  created_at timestamptz not null default now()
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  first_name text not null check (char_length(first_name) between 1 and 60),
  last_name text check (char_length(last_name) <= 60),
  -- Birth year only (no full birthday): enough to know if someone may be under 13.
  birth_year int check (birth_year between 1900 and 2100),
  home_course text check (char_length(home_course) <= 120),
  created_at timestamptz not null default now()
);

create table if not exists public.student_access (
  student_id uuid not null references public.students (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  relation text not null check (relation in ('self', 'parent')),
  created_at timestamptz not null default now(),
  primary key (student_id, user_id)
);
create index if not exists student_access_user_idx on public.student_access (user_id);

-- Caleb fills this in before sending an invite. When the invited person's account
-- is created, they are linked to the right student automatically.
create table if not exists public.invites (
  email text primary key check (email = lower(email)),
  relation text not null default 'self' check (relation in ('self', 'parent')),
  student_first_name text not null,
  student_last_name text,
  student_birth_year int,
  -- Fill this to link a second account (e.g. a parent) to a student who already exists.
  existing_student_id uuid references public.students (id) on delete cascade,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so they can read past row-level security,
-- but they only ever answer yes/no about the person who is signed in)
-- ---------------------------------------------------------------------------
create or replace function public.is_coach()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'coach');
$$;

create or replace function public.can_see_student(sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_coach()
      or exists (select 1 from public.student_access where student_id = sid and user_id = auth.uid());
$$;

-- "May be under 13" uses birth year only, so it errs on the safe side.
create or replace function public.maybe_under_13(by int)
returns boolean language sql stable as $$
  select by is not null and (extract(year from now())::int - by) <= 13;
$$;

-- ---------------------------------------------------------------------------
-- New account: create the profile and link the student from `invites`
-- ---------------------------------------------------------------------------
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
      insert into public.students (first_name, last_name, birth_year)
      values (inv.student_first_name, inv.student_last_name, inv.student_birth_year)
      returning id into sid;
    end if;
    insert into public.student_access (student_id, user_id, relation)
    values (sid, new.id, inv.relation) on conflict do nothing;
    update public.invites set accepted_at = now() where email = inv.email;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- "Delete my account": removes the login and any student data that no other
-- linked account still needs.
-- ---------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  if public.is_coach() then
    raise exception 'The coach account cannot be deleted this way';
  end if;
  delete from public.students s
  where exists (select 1 from public.student_access a where a.student_id = s.id and a.user_id = me)
    and not exists (select 1 from public.student_access a where a.student_id = s.id and a.user_id <> me);
  delete from auth.users where id = me;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.portal_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.students enable row level security;
alter table public.student_access enable row level security;
alter table public.invites enable row level security;

-- Settings: coach only.
drop policy if exists settings_coach on public.portal_settings;
create policy settings_coach on public.portal_settings
  for all to authenticated using (public.is_coach()) with check (public.is_coach());

-- Profiles: see and edit your own; coach sees all.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_coach());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Students: linked accounts and coach can read; linked accounts can edit basic
-- fields; only the coach can add or remove students.
drop policy if exists students_read on public.students;
create policy students_read on public.students
  for select to authenticated using (public.can_see_student(id));
drop policy if exists students_update on public.students;
create policy students_update on public.students
  for update to authenticated using (public.can_see_student(id)) with check (public.can_see_student(id));
drop policy if exists students_coach_insert on public.students;
create policy students_coach_insert on public.students
  for insert to authenticated with check (public.is_coach());
drop policy if exists students_coach_delete on public.students;
create policy students_coach_delete on public.students
  for delete to authenticated using (public.is_coach());

-- Access links: you can see your own links; coach manages all.
drop policy if exists access_read on public.student_access;
create policy access_read on public.student_access
  for select to authenticated using (user_id = auth.uid() or public.is_coach());
drop policy if exists access_coach_write on public.student_access;
create policy access_coach_write on public.student_access
  for all to authenticated using (public.is_coach()) with check (public.is_coach());

-- Invites: coach only.
drop policy if exists invites_coach on public.invites;
create policy invites_coach on public.invites
  for all to authenticated using (public.is_coach()) with check (public.is_coach());

-- ---------------------------------------------------------------------------
-- Column limits: people can change their own name, never their role or email.
-- ---------------------------------------------------------------------------
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

revoke all on public.students, public.student_access, public.invites, public.portal_settings from anon;
revoke update on public.students from authenticated;
grant select, insert, delete on public.students to authenticated;
grant update (first_name, last_name, home_course) on public.students to authenticated;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------------
-- Make Caleb the coach. Run this ONCE, after Caleb's own account exists,
-- with his sign-in email in place of the example:
--
--   update public.profiles set role = 'coach' where email = 'coach@example.com';
-- ---------------------------------------------------------------------------
