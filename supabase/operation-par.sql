-- Operation Par: 9-hole TrackMan rounds at Longleaf, one tee longer each time you shoot par or better.
-- Rules: Caleb's Google Sheet "Operation Par" (2027-01-01).
--
-- Run this once in Supabase (SQL Editor > New query > paste > Run), AFTER schema.sql.
-- It only adds two tables and their rules. Safe to run again.
--
-- Who can do what (same can_see_student() rule as the rest of the portal)
--   * A student, a linked parent and the coach can see, add and remove that student's rounds.
--   * Nobody can edit a saved round. Fix a typo by removing it and saving again.

create table if not exists public.operation_par_rounds (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  entered_by uuid default auth.uid() references auth.users (id) on delete set null,
  played_on date not null default current_date
    check (played_on between date '2020-01-01' and date '2100-01-01'),
  saved_at timestamptz not null default now(),   -- set by the database. Rounds count in this order
  -- Shortest to longest. Same names as dashboard/js/operation-par.js
  tee text not null check (tee in ('50 yards', '100 yards', 'Right Start', '150 yards',
    'Tee 1', 'Tee 2', 'Tee 3', 'Tee 4', 'Tee 5', 'Tee 6', 'Tee 7')),
  nine text not null check (nine in ('front', 'back')),
  score int not null check (score between 9 and 150),
  to_par int generated always as (score - case nine when 'front' then 35 else 37 end) stored
);
create index if not exists operation_par_student_idx
  on public.operation_par_rounds (student_id, saved_at desc);

alter table public.operation_par_rounds enable row level security;

drop policy if exists operation_par_read on public.operation_par_rounds;
create policy operation_par_read on public.operation_par_rounds
  for select to authenticated using (public.can_see_student(student_id));

-- One day of slack on the date, because the student's "today" can be ahead of the server's.
drop policy if exists operation_par_insert on public.operation_par_rounds;
create policy operation_par_insert on public.operation_par_rounds
  for insert to authenticated
  with check (public.can_see_student(student_id) and entered_by = auth.uid()
              and played_on <= current_date + 1);

drop policy if exists operation_par_delete on public.operation_par_rounds;
create policy operation_par_delete on public.operation_par_rounds
  for delete to authenticated using (public.can_see_student(student_id));

revoke all on public.operation_par_rounds from anon, authenticated;
grant select, delete on public.operation_par_rounds to authenticated;
grant insert (id, student_id, played_on, tee, nine, score) on public.operation_par_rounds to authenticated;

-- The tee last picked by hand: the starting tee, or a change later (Caleb, 2027-01-01: golfers can change tees any time).
-- It counts until the next round is saved. One row per student.
create table if not exists public.operation_par_tees (
  student_id uuid primary key references public.students (id) on delete cascade,
  tee text not null check (tee in ('50 yards', '100 yards', 'Right Start', '150 yards',
    'Tee 1', 'Tee 2', 'Tee 3', 'Tee 4', 'Tee 5', 'Tee 6', 'Tee 7')),
  set_at timestamptz not null default now()      -- set by the database
);

create or replace function public.stamp_operation_par_tee()
returns trigger language plpgsql set search_path = public as $$
begin
  new.set_at := now();
  return new;
end;
$$;
drop trigger if exists operation_par_tee_stamp on public.operation_par_tees;
create trigger operation_par_tee_stamp
  before insert or update on public.operation_par_tees
  for each row execute function public.stamp_operation_par_tee();

alter table public.operation_par_tees enable row level security;

drop policy if exists operation_par_tees_all on public.operation_par_tees;
create policy operation_par_tees_all on public.operation_par_tees
  for all to authenticated
  using (public.can_see_student(student_id)) with check (public.can_see_student(student_id));

revoke all on public.operation_par_tees from anon, authenticated;
grant select on public.operation_par_tees to authenticated;
grant insert (student_id, tee), update (student_id, tee) on public.operation_par_tees to authenticated;
