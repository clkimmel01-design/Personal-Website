-- The Process learning module: saved lesson progress for portal students.
--
-- Run this once in Supabase (SQL Editor > New query > paste > Run), AFTER schema.sql.
-- It only adds one table and its rules. Safe to run again.
--
-- Who can do what
--   * A signed-in student, or a linked parent, can save and see that student's
--     progress (same can_see_student() rule as the rest of the portal).
--   * The coach can see everyone's progress and clear a row so a student can start over.

create table if not exists public.learning_progress (
  student_id uuid not null references public.students (id) on delete cascade,
  module text not null check (module in ('process')),
  lesson text not null check (char_length(lesson) between 1 and 40),
  score int not null check (score between 0 and 50),       -- best first-try score
  total int not null check (total between 1 and 50),
  cue text check (char_length(cue) <= 40),                 -- the student's chosen Execution cue
  updated_at timestamptz not null default now(),
  primary key (student_id, module, lesson),
  check (score <= total)
);

-- The database sets the time, not the browser.
create or replace function public.touch_learning_progress()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists learning_progress_touch on public.learning_progress;
create trigger learning_progress_touch
  before insert or update on public.learning_progress
  for each row execute function public.touch_learning_progress();

alter table public.learning_progress enable row level security;

drop policy if exists learning_progress_read on public.learning_progress;
create policy learning_progress_read on public.learning_progress
  for select to authenticated using (public.can_see_student(student_id));

drop policy if exists learning_progress_insert on public.learning_progress;
create policy learning_progress_insert on public.learning_progress
  for insert to authenticated with check (public.can_see_student(student_id));

drop policy if exists learning_progress_update on public.learning_progress;
create policy learning_progress_update on public.learning_progress
  for update to authenticated
  using (public.can_see_student(student_id)) with check (public.can_see_student(student_id));

drop policy if exists learning_progress_coach_delete on public.learning_progress;
create policy learning_progress_coach_delete on public.learning_progress
  for delete to authenticated using (public.is_coach());

revoke all on public.learning_progress from anon, authenticated;
grant select, delete on public.learning_progress to authenticated;
grant insert (student_id, module, lesson, score, total, cue),
      update (student_id, module, lesson, score, total, cue)
  on public.learning_progress to authenticated;
