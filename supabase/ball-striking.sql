-- Ball Striking Challenge: saved tests for portal students.
--
-- Run this once in Supabase (SQL Editor > New query > paste > Run), AFTER schema.sql.
-- It only adds one table and its rules. Safe to run again.
--
-- Who can do what
--   * A signed-in student, or a linked parent, can save a test for that student
--     and see that student's tests (same can_see_student() rule as the rest of the portal).
--   * The coach can save a test for any student, see everyone's tests and delete a test.
--   * Nobody can edit a saved test. The database works out the score from the shots.

create table if not exists public.ball_striking_tests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  entered_by uuid default auth.uid() references auth.users (id) on delete set null,
  played_on date not null default current_date
    check (played_on between date '2020-01-01' and date '2100-01-01'),   -- the day the test was hit
  taken_at timestamptz not null default now(),                           -- when it was saved
  level text not null check (level in ('beginner', 'intermediate', 'skilled', 'pro')),
  -- One entry per club: {"club": "PW", "shots": [[9, -6], null, ...]} with exactly 10 shots.
  -- A shot is [offset, height] in whole mm from the center of the face:
  --   offset + = toe, - = heel.  height + = up, - = down.  null = no reading (a miss).
  clubs jsonb not null,
  goal_mm int not null,   -- set by the database
  good int not null,      -- set by the database
  shots int not null      -- set by the database
);
create index if not exists ball_striking_student_idx on public.ball_striking_tests (student_id, played_on desc, taken_at desc);

-- Checks every shot and works out the score.
create or replace function public.score_ball_striking()
returns trigger language plpgsql set search_path = public as $$
declare
  c jsonb;
  s jsonb;
  names text[] := '{}';
begin
  new.goal_mm := case new.level when 'beginner' then 10 when 'intermediate' then 7
                                when 'skilled' then 5 when 'pro' then 3 end;
  new.good := 0;
  new.shots := 0;
  -- One day of slack, because the student's "today" can be ahead of the server's.
  if new.played_on > current_date + 1 then raise exception 'Date played is in the future'; end if;
  if new.goal_mm is null then raise exception 'Unknown skill level'; end if;
  if jsonb_typeof(new.clubs) is distinct from 'array' then raise exception 'Clubs must be a list'; end if;
  if jsonb_array_length(new.clubs) not between 1 and 14 then raise exception 'Use 1 to 14 clubs'; end if;

  for c in select value from jsonb_array_elements(new.clubs) loop
    if jsonb_typeof(c) <> 'object' or jsonb_typeof(c->'club') is distinct from 'string'
       or char_length(c->>'club') not between 1 and 20 then
      raise exception 'Bad club name';
    end if;
    if c->>'club' = any (names) then raise exception 'Each club can only be used once'; end if;
    names := names || (c->>'club');
    if jsonb_typeof(c->'shots') is distinct from 'array' then raise exception 'Shots must be a list'; end if;
    if jsonb_array_length(c->'shots') <> 10 then raise exception 'Each club needs 10 shots'; end if;

    for s in select value from jsonb_array_elements(c->'shots') loop
      new.shots := new.shots + 1;
      if jsonb_typeof(s) = 'null' then continue; end if;
      if jsonb_typeof(s) <> 'array' then raise exception 'Bad shot'; end if;
      if jsonb_array_length(s) <> 2
         or s->>0 is null or s->>1 is null
         or s->>0 !~ '^-?[0-9]{1,2}$' or s->>1 !~ '^-?[0-9]{1,2}$' then
        raise exception 'Bad shot';
      end if;
      if abs((s->>0)::int) <= new.goal_mm and abs((s->>1)::int) <= new.goal_mm then
        new.good := new.good + 1;
      end if;
    end loop;
  end loop;
  return new;
end;
$$;
drop trigger if exists ball_striking_score on public.ball_striking_tests;
create trigger ball_striking_score
  before insert or update on public.ball_striking_tests
  for each row execute function public.score_ball_striking();

alter table public.ball_striking_tests enable row level security;

drop policy if exists ball_striking_read on public.ball_striking_tests;
create policy ball_striking_read on public.ball_striking_tests
  for select to authenticated using (public.can_see_student(student_id));

drop policy if exists ball_striking_insert on public.ball_striking_tests;
create policy ball_striking_insert on public.ball_striking_tests
  for insert to authenticated
  with check (public.can_see_student(student_id) and entered_by = auth.uid());

drop policy if exists ball_striking_coach_delete on public.ball_striking_tests;
create policy ball_striking_coach_delete on public.ball_striking_tests
  for delete to authenticated using (public.is_coach());

revoke all on public.ball_striking_tests from anon, authenticated;
grant select, delete on public.ball_striking_tests to authenticated;
grant insert (id, student_id, level, clubs, played_on) on public.ball_striking_tests to authenticated;
