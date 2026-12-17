create table public.v1_scores (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 20),
  score int not null check (score between 1 and 2000),
  created_at timestamptz not null default now()
);
alter table public.v1_scores enable row level security;
create policy "anyone can read v1 scores" on public.v1_scores for select to anon, authenticated using (true);
create policy "anyone can add a v1 score" on public.v1_scores for insert to anon, authenticated with check (true);
grant select, insert on public.v1_scores to anon, authenticated;
create index v1_scores_score_idx on public.v1_scores (score desc);
