-- M1: 초기 스키마 (기술명세서 5절) + RLS (8절)
-- 모든 접근은 백엔드(service_role)가 한다. anon/authenticated에는 권한을 주지 않는다.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null,
  grade smallint not null check (grade between 1 and 3),
  created_at timestamptz not null default now(),
  constraint profiles_nickname_len check (char_length(nickname) between 2 and 10),
  constraint profiles_nickname_key unique (nickname)
);

create table public.passages (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) > 0),
  body text not null check (char_length(body) > 0),
  grade smallint not null check (grade between 1 and 3),
  char_count integer not null check (char_count > 0),
  time_limit_sec smallint not null check (time_limit_sec in (30, 60, 120)),
  source_note text
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  passage_id uuid not null references public.passages (id) on delete cascade,
  seq smallint not null check (seq between 1 and 3),
  type text not null default 'choice',
  prompt text not null check (char_length(prompt) > 0),
  choices jsonb not null check (jsonb_typeof(choices) = 'array' and jsonb_array_length(choices) = 4),
  unique (passage_id, seq)
);

create table public.question_answers (
  question_id uuid primary key references public.questions (id) on delete cascade,
  correct_index smallint not null check (correct_index between 0 and 3),
  explanation text not null
);

create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  passage_id uuid not null references public.passages (id),
  kst_date date not null,
  status text not null default 'reading'
    check (status in ('reading', 'answering', 'submitted', 'abandoned')),
  read_window_started_at timestamptz not null default now(),
  read_window_used_sec numeric not null default 0 check (read_window_used_sec >= 0),
  paused_at timestamptz,
  pause_count integer not null default 0 check (pause_count >= 0),
  reading_sec numeric check (reading_sec >= 0),
  finish_reason text check (finish_reason in ('early', 'timeout')),
  reread_count smallint not null default 0 check (reread_count between 0 and 4),
  correct_count smallint check (correct_count between 0 and 3),
  score numeric check (score between 0 and 100),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (user_id, passage_id)
);

create table public.attempt_answers (
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  question_id uuid not null references public.questions (id),
  selected_index smallint not null check (selected_index between 0 and 3),
  is_correct boolean not null,
  primary key (attempt_id, question_id)
);

create index attempts_user_date_idx on public.attempts (user_id, kst_date);
create index attempts_date_user_idx on public.attempts (kst_date, user_id);
create index passages_grade_idx on public.passages (grade);
create index profiles_grade_idx on public.profiles (grade);
create index questions_passage_idx on public.questions (passage_id);

-- RLS: 전 테이블 ON (+ FORCE 는 쓰지 않음: service_role 은 BYPASSRLS)
alter table public.profiles enable row level security;
alter table public.passages enable row level security;
alter table public.questions enable row level security;
alter table public.question_answers enable row level security;
alter table public.attempts enable row level security;
alter table public.attempt_answers enable row level security;

-- 정책은 만들지 않는다 → 클라이언트 역할은 어떤 행도 볼 수 없다.
-- 권한도 명시적으로 회수한다 (기본 grant 방어).
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

grant all on all tables in schema public to service_role;
