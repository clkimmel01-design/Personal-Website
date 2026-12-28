-- Practice: golfer profiles and saved practice sessions for portal students.
--
-- Run this once in Supabase (SQL Editor > New query > paste > Run), AFTER schema.sql.
-- It only adds two tables and their rules. Safe to run again.
--
-- Who can do what
--   * A signed-in student, or a linked parent, can see, save and change that student's
--     practice profile and sessions (same can_see_student() rule as the rest of the portal).
--   * The coach can do that for every student. Only the coach can write the coach note,
--     and only the coach can delete.
--   * Nobody can change who saved a session or when it was saved. The database sets both.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.practice_profiles (
  student_id uuid primary key references public.students (id) on delete cascade,
  -- Empty only when the coach writes a note before the golfer has filled in the form.
  level text check (level in ('beginner', 'intermediate', 'advanced')),
  typical_score text check (char_length(typical_score) <= 40),
  -- Hours a week they plan to practice. 6 means "6 or more".
  weekly_hours int check (weekly_hours between 1 and 6),
  -- Every place they can practice. Each session then uses one of them.
  places text[] not null default '{}' check (
    cardinality(places) <= 5 and places <@ array['trackman', 'range', 'short_game', 'putting_green', 'home']),
  -- Up to 3 picks from the list on the form (IMPROVE in dashboard/js/practice.js).
  improve_on text[] not null default '{}' check (
    cardinality(improve_on) <= 3 and improve_on <@ array['solid', 'farther', 'straighter', 'fairways', 'greens',
      'chipping', 'bunkers', 'putting', 'decisions', 'pressure']),
  long_term_goal text check (char_length(long_term_goal) <= 300),
  coach_note text check (char_length(coach_note) <= 500),
  coach_note_at timestamptz,   -- when the note was last written. Set by the database.
  updated_at timestamptz not null default now()
);

-- For a table made before this column existed.
alter table public.practice_profiles add column if not exists coach_note_at timestamptz;

create table if not exists public.practice_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  practiced_on date not null default current_date
    check (practiced_on between date '2020-01-01' and date '2100-01-01'),
  goal text not null,
  part text not null,
  minutes int not null check (minutes in (30, 45, 60, 90)),
  place text not null check (place in ('trackman', 'range', 'short_game', 'putting_green', 'home')),
  used_trackman boolean not null default false,
  level text not null check (level in ('beginner', 'intermediate', 'advanced')),
  -- The session as it was shown: {"blocks": [...], "test": {...}}
  session jsonb not null
    check (jsonb_typeof(session) = 'object' and octet_length(session::text) <= 20000),
  test_key text check (char_length(test_key) between 1 and 40),
  -- The raw numbers typed in, for example {"ft3": 9, "ft6": 5, "ft10": 2}. Empty = test skipped.
  test_result jsonb
    check (jsonb_typeof(test_result) = 'object' and octet_length(test_result::text) <= 2000),
  -- One number per test, worked out by the app, so it can be charted.
  test_score numeric check (test_score between -1000 and 1000),
  -- Which of the three good habits they did: picked a target, pictured the shot, let bad shots go.
  habits text[] not null default '{}' check (
    cardinality(habits) <= 3 and habits <@ array['target', 'picture', 'let_go']),
  note text check (char_length(note) <= 300),
  check ((test_result is null) = (test_score is null)),
  check (
    (goal = 'ball_striking' and part in ('contact', 'start_line', 'curve')) or
    (goal = 'distance' and part in ('speed', 'carry')) or
    (goal = 'short_game' and part in ('wedges', 'chipping', 'bunkers', 'putting')) or
    (goal = 'scoring' and part in ('course', 'osvea', 'pressure'))
  )
);
create index if not exists practice_sessions_student_idx
  on public.practice_sessions (student_id, practiced_on desc);

-- ---------------------------------------------------------------------------
-- Checks the database makes on every save
-- ---------------------------------------------------------------------------
create or replace function public.check_practice_profile()
returns trigger language plpgsql set search_path = public as $$
declare
  old_note text;
begin
  if tg_op = 'UPDATE' then
    if new.student_id <> old.student_id then raise exception 'A profile cannot move to another student'; end if;
    old_note := old.coach_note;
  end if;
  -- auth.uid() is empty only in the Supabase SQL Editor.
  if new.coach_note is distinct from old_note and auth.uid() is not null and not public.is_coach() then
    raise exception 'Only the coach can write the coach note';
  end if;
  if new.coach_note is distinct from old_note then new.coach_note_at := now(); end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists practice_profile_check on public.practice_profiles;
create trigger practice_profile_check
  before insert or update on public.practice_profiles
  for each row execute function public.check_practice_profile();

create or replace function public.check_practice_session()
returns trigger language plpgsql set search_path = public as $$
begin
  -- One day of slack, because the golfer's "today" can be ahead of the server's.
  if new.practiced_on > current_date + 1 then raise exception 'Practice date is in the future'; end if;
  return new;
end;
$$;
drop trigger if exists practice_session_check on public.practice_sessions;
create trigger practice_session_check
  before insert or update of practiced_on on public.practice_sessions
  for each row execute function public.check_practice_session();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.practice_profiles enable row level security;
alter table public.practice_sessions enable row level security;

drop policy if exists practice_profiles_read on public.practice_profiles;
create policy practice_profiles_read on public.practice_profiles
  for select to authenticated using (public.can_see_student(student_id));

drop policy if exists practice_profiles_insert on public.practice_profiles;
create policy practice_profiles_insert on public.practice_profiles
  for insert to authenticated with check (public.can_see_student(student_id));

drop policy if exists practice_profiles_update on public.practice_profiles;
create policy practice_profiles_update on public.practice_profiles
  for update to authenticated
  using (public.can_see_student(student_id)) with check (public.can_see_student(student_id));

drop policy if exists practice_profiles_coach_delete on public.practice_profiles;
create policy practice_profiles_coach_delete on public.practice_profiles
  for delete to authenticated using (public.is_coach());

drop policy if exists practice_sessions_read on public.practice_sessions;
create policy practice_sessions_read on public.practice_sessions
  for select to authenticated using (public.can_see_student(student_id));

drop policy if exists practice_sessions_insert on public.practice_sessions;
create policy practice_sessions_insert on public.practice_sessions
  for insert to authenticated
  with check (public.can_see_student(student_id) and created_by = auth.uid());

drop policy if exists practice_sessions_update on public.practice_sessions;
create policy practice_sessions_update on public.practice_sessions
  for update to authenticated
  using (public.can_see_student(student_id)) with check (public.can_see_student(student_id));

drop policy if exists practice_sessions_coach_delete on public.practice_sessions;
create policy practice_sessions_coach_delete on public.practice_sessions
  for delete to authenticated using (public.is_coach());

-- ---------------------------------------------------------------------------
-- Column limits: created_by, created_at, updated_at and coach_note_at are not listed, so no one
-- signed in to the website can set or change them (the coach included).
-- ---------------------------------------------------------------------------
revoke all on public.practice_profiles, public.practice_sessions from anon, authenticated;
grant select, delete on public.practice_profiles, public.practice_sessions to authenticated;
grant insert (student_id, level, typical_score, weekly_hours, places, improve_on, long_term_goal, coach_note),
      update (student_id, level, typical_score, weekly_hours, places, improve_on, long_term_goal, coach_note)
  on public.practice_profiles to authenticated;
grant insert (id, student_id, practiced_on, goal, part, minutes, place, used_trackman, level,
              session, test_key, test_result, test_score, habits, note),
      update (practiced_on, goal, part, minutes, place, used_trackman, level,
              session, test_key, test_result, test_score, habits, note)
  on public.practice_sessions to authenticated;
