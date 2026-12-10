create table public.snake_scores (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 20),
  score int not null check (score between 1 and 2000),
  created_at timestamptz not null default now()
);
alter table public.snake_scores enable row level security;
create policy "anyone can read scores" on public.snake_scores for select to anon, authenticated using (true);
create policy "anyone can add a score" on public.snake_scores for insert to anon, authenticated with check (true);
grant select, insert on public.snake_scores to anon, authenticated;
create index snake_scores_score_idx on public.snake_scores (score desc);
