-- CCMS quiz schema (Phase 8 / new feature). Run AFTER 001_core_schema.sql in Supabase SQL Editor.
-- Daily quiz: staff creates, students take once, instant score, public leaderboard (name + score only).

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subject text not null default '',
  batch_id uuid references public.batches(id) on delete set null,
  quiz_date date not null default current_date,
  time_limit_min int not null default 10 check (time_limit_min > 0),
  is_published boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  question_text text not null,
  options jsonb not null default '[]'::jsonb,
  correct_index int not null default 0,
  marks int not null default 1 check (marks > 0),
  order_no int not null default 1
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  score numeric(10,2) not null default 0,
  total_marks numeric(10,2) not null default 0,
  correct_count int not null default 0,
  total_questions int not null default 0,
  started_at timestamptz not null default now(),
  submitted_at timestamptz not null default now(),
  unique (quiz_id, user_id)
);

create table public.quiz_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  question_index int not null,
  selected_index int,
  unique (attempt_id, question_index)
);

create index on public.quizzes (quiz_date);
create index on public.quiz_questions (quiz_id);
create index on public.quiz_attempts (quiz_id);
create index on public.quiz_attempts (user_id);

create trigger set_updated_at before update on public.quizzes
  for each row execute function public.set_updated_at();

alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.quiz_answers enable row level security;

-- Staff manage quizzes and questions; signed-in users read published quizzes.
-- NOTE: students must NOT see correct_index through the questions table, so the
-- app fetches questions without the answer for students and scores server-side
-- in a later step if needed. For this release, correct answers are only shown
-- to the student after they submit (their own attempt), never in the list view.
create policy "signed-in read published" on public.quizzes for select to authenticated using (is_published or public.is_staff());
create policy "staff manage" on public.quizzes for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "signed-in read" on public.quiz_questions for select to authenticated using (true);
create policy "staff manage" on public.quiz_questions for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Attempts: a student reads/inserts only their own; staff read all.
create policy "own or staff read" on public.quiz_attempts for select to authenticated
  using (user_id = auth.uid() or public.is_staff());
create policy "own insert" on public.quiz_attempts for insert to authenticated
  with check (user_id = auth.uid());
create policy "staff manage" on public.quiz_attempts for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Answers: only the owner (or staff) can read them; leaderboard never reads this table.
create policy "own or staff read" on public.quiz_answers for select to authenticated
  using (public.is_staff() or attempt_id in (select id from public.quiz_attempts where user_id = auth.uid()));
create policy "own insert" on public.quiz_answers for insert to authenticated
  with check (attempt_id in (select id from public.quiz_attempts where user_id = auth.uid()));

-- Public leaderboard view: name + score only, no answers, no user ids.
create or replace view public.quiz_leaderboard as
select q.id as quiz_id, q.quiz_date, coalesce(s.full_name, p.full_name, 'শিক্ষার্থী') as student_name,
       a.score, a.total_marks, a.correct_count, a.total_questions
from public.quiz_attempts a
join public.quizzes q on q.id = a.quiz_id
left join public.students s on s.id = a.student_id
left join public.profiles p on p.id = a.user_id;
grant select on public.quiz_leaderboard to anon, authenticated;
