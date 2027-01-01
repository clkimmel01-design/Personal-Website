-- Putting Test (18 holes, every hole a par 2): saved tests for portal students.
-- Rules: Caleb's Google Sheet "Putting test rules" (2027-01-01).
--
-- Run this once in Supabase (SQL Editor > New query > paste > Run), AFTER schema.sql.
-- It only adds one table and its rules. Safe to run again.
--
-- Who can do what (same can_see_student() rule as the rest of the portal)
--   * A student, a linked parent and the coach can see, add and remove that student's tests.
--   * Nobody can edit a saved test. Fix a typo by removing it and saving again.

create table if not exists public.putting_tests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  entered_by uuid default auth.uid() references auth.users (id) on delete set null,
  played_on date not null default current_date
    check (played_on between date '2020-01-01' and date '2100-01-01'),
  saved_at timestamptz not null default now(),                 -- set by the database
  low_ft int not null check (low_ft between 1 and 100),        -- shortest putt
  high_ft int not null check (high_ft between 1 and 100),      -- longest putt
  target int check (target between -18 and 36),                -- to par. Null = no target
  round_no int check (round_no between 1 and 9999),            -- the same number gives the same 18 distances
  -- Null when only the totals were typed in. Otherwise 18 entries, in order:
  --   {"ft": 13, "putts": 2, "speed": -1.5, "side": "L"}
  -- speed = feet the first putt stopped past the hole, minus = short. "S" or "L" in "end" when the feet weren't typed.
  -- speed, end and side are left out when not recorded, and always when putts is 1.
  holes jsonb,
  to_par int not null,       -- worked out by the database when holes are saved
  one_putts int not null,    -- same
  three_putts int not null,  -- same. Three putts or more
  check (low_ft <= high_ft)
);
create index if not exists putting_tests_student_idx
  on public.putting_tests (student_id, played_on desc, saved_at desc);

create or replace function public.score_putting_test()
returns trigger language plpgsql set search_path = public as $$
declare
  h jsonb;
  n int;
begin
  -- One day of slack, because the student's "today" can be ahead of the server's.
  if new.played_on > current_date + 1 then raise exception 'Date played is in the future'; end if;

  if new.holes is not null then
    if jsonb_typeof(new.holes) <> 'array' then raise exception 'Holes must be a list'; end if;
    if jsonb_array_length(new.holes) <> 18 then raise exception 'The test has 18 holes'; end if;
    new.to_par := 0; new.one_putts := 0; new.three_putts := 0;
    for h in select value from jsonb_array_elements(new.holes) loop
      if jsonb_typeof(h) <> 'object'
         or coalesce(h->>'ft', '') !~ '^[0-9]{1,3}$' or coalesce(h->>'putts', '') !~ '^[1-9]$'
         or (h->>'speed' is not null and h->>'speed' !~ '^-?[0-9]{1,3}(\.[0-9])?$')
         or (h->>'end' is not null and h->>'end' not in ('S', 'L'))
         or (h->>'side' is not null and h->>'side' not in ('L', 'R')) then
        raise exception 'Bad hole';
      end if;
      if (h->>'ft')::int not between new.low_ft and new.high_ft then raise exception 'Bad distance'; end if;
      n := (h->>'putts')::int;
      if n = 1 and (h->>'speed' is not null or h->>'end' is not null or h->>'side' is not null) then
        raise exception 'A made putt has no miss';
      end if;
      new.to_par := new.to_par + n - 2;
      if n = 1 then new.one_putts := new.one_putts + 1; end if;
      if n >= 3 then new.three_putts := new.three_putts + 1; end if;
    end loop;
  else
    -- Totals only: the same check as the sheet, so the three numbers can't disagree.
    if new.to_par is null or new.one_putts is null or new.three_putts is null
       or new.one_putts < 0 or new.three_putts < 0 or new.one_putts + new.three_putts > 18
       or new.to_par < new.three_putts - new.one_putts or new.to_par > new.three_putts * 7 - new.one_putts then
      raise exception 'The totals do not add up';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists putting_tests_score on public.putting_tests;
create trigger putting_tests_score
  before insert or update on public.putting_tests
  for each row execute function public.score_putting_test();

alter table public.putting_tests enable row level security;

drop policy if exists putting_tests_read on public.putting_tests;
create policy putting_tests_read on public.putting_tests
  for select to authenticated using (public.can_see_student(student_id));

drop policy if exists putting_tests_insert on public.putting_tests;
create policy putting_tests_insert on public.putting_tests
  for insert to authenticated
  with check (public.can_see_student(student_id) and entered_by = auth.uid());

drop policy if exists putting_tests_delete on public.putting_tests;
create policy putting_tests_delete on public.putting_tests
  for delete to authenticated using (public.can_see_student(student_id));

revoke all on public.putting_tests from anon, authenticated;
grant select, delete on public.putting_tests to authenticated;
grant insert (id, student_id, played_on, low_ft, high_ft, target, round_no, holes, to_par, one_putts, three_putts)
  on public.putting_tests to authenticated;
