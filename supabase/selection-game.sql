-- The Selection Game: saved rounds for portal students.
--
-- Run this once in Supabase (SQL Editor > New query > paste > Run), AFTER schema.sql.
-- It only adds one table and its rules. Safe to run again.
--
-- Who can do what
--   * A signed-in student, or a linked parent, can save a round for that student
--     and see that student's rounds (same can_see_student() rule as the rest of the portal).
--   * The coach can see everyone's rounds and delete a round.
--   * Nobody can edit a saved round, and the time and "played by" are set by the database.

create table if not exists public.game_rounds (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  played_by uuid default auth.uid() references auth.users (id) on delete set null,
  game text not null default 'selection' check (game in ('selection')),
  played_at timestamptz not null default now(),
  holes_played int not null check (holes_played between 1 and 18),
  score_to_par int not null check (score_to_par between -18 and 36),
  birdies int not null default 0 check (birdies between 0 and 18),
  pars int not null default 0 check (pars between 0 and 18),
  bogeys int not null default 0 check (bogeys between 0 and 18),
  doubles int not null default 0 check (doubles between 0 and 18),
  observe_right int not null default 0 check (observe_right between 0 and 54),
  observe_total int not null default 0 check (observe_total between 0 and 54),
  -- One entry per hole: {"green": "...", "pin": "...", "result": "birdie|par|bogey|double"}
  holes jsonb not null default '[]'::jsonb
    check (jsonb_typeof(holes) = 'array' and jsonb_array_length(holes) <= 18 and pg_column_size(holes) < 8000),
  check (birdies + pars + bogeys + doubles = holes_played),
  check (observe_right <= observe_total)
);
create index if not exists game_rounds_student_idx on public.game_rounds (student_id, played_at desc);

alter table public.game_rounds enable row level security;

drop policy if exists game_rounds_read on public.game_rounds;
create policy game_rounds_read on public.game_rounds
  for select to authenticated using (public.can_see_student(student_id));

drop policy if exists game_rounds_insert on public.game_rounds;
create policy game_rounds_insert on public.game_rounds
  for insert to authenticated
  with check (public.can_see_student(student_id) and played_by = auth.uid());

drop policy if exists game_rounds_coach_delete on public.game_rounds;
create policy game_rounds_coach_delete on public.game_rounds
  for delete to authenticated using (public.is_coach());

revoke all on public.game_rounds from anon, authenticated;
grant select, delete on public.game_rounds to authenticated;
grant insert (student_id, holes_played, score_to_par, birdies, pars, bogeys, doubles,
              observe_right, observe_total, holes)
  on public.game_rounds to authenticated;
