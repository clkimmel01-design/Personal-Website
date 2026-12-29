-- Driver speed training: one number saved per session.
--
-- Run this once in Supabase (SQL Editor > New query > paste > Run), AFTER schema.sql.
-- It only adds one table and its rules. Safe to run again.
--
-- Who can do what (same can_see_student() rule as the rest of the portal)
--   * A student, a linked parent and the coach can see, add and remove that student's sessions.
--   * Nobody can edit a saved session. Fix a typo by removing it and saving again.

create table if not exists public.speed_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  entered_by uuid default auth.uid() references auth.users (id) on delete set null,
  practiced_on date not null default current_date
    check (practiced_on between date '2020-01-01' and date '2100-01-01'),
  saved_at timestamptz not null default now(),               -- set by the database
  -- speed  = a speed training session, mph is the fastest driver club speed of the day
  -- cruise = the test at the start and after every 8 speed sessions, mph is the average of 5 normal drives
  kind text not null check (kind in ('speed', 'cruise')),
  mph numeric(4, 1) not null check (mph between 20 and 170)  -- same limits as dashboard/js/speed.js
);
create index if not exists speed_sessions_student_idx
  on public.speed_sessions (student_id, practiced_on desc, saved_at desc);

alter table public.speed_sessions enable row level security;

drop policy if exists speed_sessions_read on public.speed_sessions;
create policy speed_sessions_read on public.speed_sessions
  for select to authenticated using (public.can_see_student(student_id));

-- One day of slack on the date, because the student's "today" can be ahead of the server's.
drop policy if exists speed_sessions_insert on public.speed_sessions;
create policy speed_sessions_insert on public.speed_sessions
  for insert to authenticated
  with check (public.can_see_student(student_id) and entered_by = auth.uid()
              and practiced_on <= current_date + 1);

drop policy if exists speed_sessions_delete on public.speed_sessions;
create policy speed_sessions_delete on public.speed_sessions
  for delete to authenticated using (public.can_see_student(student_id));

revoke all on public.speed_sessions from anon, authenticated;
grant select, delete on public.speed_sessions to authenticated;
grant insert (id, student_id, practiced_on, kind, mph) on public.speed_sessions to authenticated;
