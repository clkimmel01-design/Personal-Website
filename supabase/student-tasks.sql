-- Tasks: things Caleb asks a student to do. The student ticks them off.
--
-- Run this once in Supabase (SQL Editor > New query > paste > Run), AFTER schema.sql.
-- It only adds one table, one function and their rules. Safe to run again.
--
-- Who can do what
--   * Only the coach can give a task or remove one.
--   * A task can be read by the coach, that student's own login and a linked parent
--     (same can_see_student() rule as the rest of the portal). Nobody else.
--   * The student and a linked parent can only tick a task off, or untick it.
--     They do that through set_task_done(), so they can never change the words.
--   * A task given to five students is five rows, so each one is ticked on its own.

create table if not exists public.student_tasks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  details text check (char_length(details) <= 1000),
  -- A page to open, like 'ball-striking' or 'learning/options'. The website only links the
  -- pages it knows (PAGES in dashboard/js/tasks.js). Stories can be added there later.
  goes_to text check (char_length(goes_to) <= 80 and goes_to ~ '^[a-z-]+(/[a-z0-9-]+)?$'),
  due_on date check (due_on between date '2020-01-01' and date '2100-01-01'),
  created_at timestamptz not null default now(),   -- set by the database
  done_at timestamptz                              -- set by set_task_done()
);
create index if not exists student_tasks_student_idx
  on public.student_tasks (student_id, done_at, created_at desc);

alter table public.student_tasks enable row level security;

drop policy if exists student_tasks_read on public.student_tasks;
create policy student_tasks_read on public.student_tasks
  for select to authenticated using (public.can_see_student(student_id));

drop policy if exists student_tasks_coach_insert on public.student_tasks;
create policy student_tasks_coach_insert on public.student_tasks
  for insert to authenticated with check (public.is_coach());

drop policy if exists student_tasks_coach_delete on public.student_tasks;
create policy student_tasks_coach_delete on public.student_tasks
  for delete to authenticated using (public.is_coach());

-- No update right for anyone: ticking goes through the function below.
revoke all on public.student_tasks from anon, authenticated;
grant select, delete on public.student_tasks to authenticated;
grant insert (student_id, title, details, goes_to, due_on) on public.student_tasks to authenticated;

create or replace function public.set_task_done(task_id uuid, is_done boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.student_tasks
     set done_at = case when is_done then coalesce(done_at, now()) end
   where id = task_id and public.can_see_student(student_id);
  if not found then
    raise exception 'Task not found';   -- same answer for a missing task and someone else's
  end if;
end;
$$;
revoke all on function public.set_task_done(uuid, boolean) from public, anon;
grant execute on function public.set_task_done(uuid, boolean) to authenticated;
