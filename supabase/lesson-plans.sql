-- Lesson plans: private plans Caleb writes for one student at a time.
--
-- Run this once in Supabase (SQL Editor > New query > paste > Run), AFTER schema.sql.
-- It only adds one table and its rules. Safe to run again.
--
-- Who can do what
--   * Only the coach can write, change or delete a plan.
--   * A plan can be read by the coach, that student's own login and a linked parent
--     (same can_see_student() rule as the rest of the portal). Nobody else.
--   * A plan can't be moved to another student after it is saved.

create table if not exists public.lesson_plans (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  -- Plain text. The website turns "# " lines into headings and "- " lines into bullets.
  body text not null check (char_length(btrim(body)) >= 1 and char_length(body) <= 10000),
  lesson_on date not null default current_date
    check (lesson_on between date '2020-01-01' and date '2100-01-01'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()   -- set by the database
);
create index if not exists lesson_plans_student_idx
  on public.lesson_plans (student_id, lesson_on desc, created_at desc);

create or replace function public.touch_lesson_plan()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists lesson_plan_touch on public.lesson_plans;
create trigger lesson_plan_touch
  before update on public.lesson_plans
  for each row execute function public.touch_lesson_plan();

alter table public.lesson_plans enable row level security;

drop policy if exists lesson_plans_read on public.lesson_plans;
create policy lesson_plans_read on public.lesson_plans
  for select to authenticated using (public.can_see_student(student_id));

drop policy if exists lesson_plans_coach_insert on public.lesson_plans;
create policy lesson_plans_coach_insert on public.lesson_plans
  for insert to authenticated with check (public.is_coach());

drop policy if exists lesson_plans_coach_update on public.lesson_plans;
create policy lesson_plans_coach_update on public.lesson_plans
  for update to authenticated using (public.is_coach()) with check (public.is_coach());

drop policy if exists lesson_plans_coach_delete on public.lesson_plans;
create policy lesson_plans_coach_delete on public.lesson_plans
  for delete to authenticated using (public.is_coach());

-- student_id is left out of the update list on purpose: a plan stays with its student.
revoke all on public.lesson_plans from anon, authenticated;
grant select, delete on public.lesson_plans to authenticated;
grant insert (student_id, title, body, lesson_on),
      update (title, body, lesson_on)
  on public.lesson_plans to authenticated;
